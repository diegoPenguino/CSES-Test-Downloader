/* =========================================================
   CSES Test Case Downloader — content.js
   ========================================================= */
(function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // Entry point: only activate when this is a submission result page that has
  // downloadable test inputs (save/1/...).
  // ---------------------------------------------------------------------------
  if (!document.querySelector('a.save[href^="/save/1/"]')) return;

  // ---------------------------------------------------------------------------
  // Button injection
  // ---------------------------------------------------------------------------
  function injectButton() {
    if (document.getElementById('cses-dl-btn')) return;

    const btn = document.createElement('button');
    btn.id = 'cses-dl-btn';
    btn.textContent = 'Download Test Cases';
    btn.addEventListener('click', handleDownload);

    // Try to place the button just before the "Test details" collapsible section.
    const testDetailsHeader = [...document.querySelectorAll('h3.caption')]
      .find(h => h.textContent.trim() === 'Test details');

    if (testDetailsHeader && testDetailsHeader.closest('.closeable')) {
      testDetailsHeader.closest('.closeable').before(btn);
    } else {
      // Fallback: prepend to main content area.
      const content = document.querySelector('.content') || document.body;
      content.prepend(btn);
    }
  }

  // ---------------------------------------------------------------------------
  // Click handler
  // ---------------------------------------------------------------------------
  async function handleDownload() {
    const btn = document.getElementById('cses-dl-btn');
    btn.disabled = true;

    try {
      const pairs = extractPairs();

      if (pairs.length === 0) {
        alert('No test case pairs found on this page.');
        return;
      }

      btn.textContent = `Fetching 0 / ${pairs.length} test cases…`;

      const zipFiles = [];
      const BATCH = 5; // concurrent fetch limit

      for (let i = 0; i < pairs.length; i += BATCH) {
        const batch = pairs.slice(i, i + BATCH);
        const results = await Promise.all(
          batch.map(({ inputUrl, outputUrl }) =>
            Promise.all([fetchText(inputUrl), fetchText(outputUrl)])
          )
        );
        results.forEach(([inputText, outputText], j) => {
          const idx = i + j;
          zipFiles.push({ name: `input${idx}.txt`,  content: inputText  });
          zipFiles.push({ name: `output${idx}.txt`, content: outputText });
        });
        btn.textContent = `Fetching ${Math.min(i + BATCH, pairs.length)} / ${pairs.length} test cases…`;
      }

      btn.textContent = 'Building ZIP…';
      const zipBytes = buildZip(zipFiles);
      triggerDownload(zipBytes, 'test_cases.zip');
      btn.textContent = `Downloaded ${pairs.length} test cases ✓`;
      setTimeout(() => { btn.textContent = 'Download Test Cases'; }, 3000);

    } catch (err) {
      console.error('[CSES Downloader]', err);
      alert(`Download failed: ${err.message}`);
      btn.textContent = 'Download Test Cases';
    } finally {
      btn.disabled = false;
    }
  }

  // ---------------------------------------------------------------------------
  // Pair extraction
  // ---------------------------------------------------------------------------

  /**
   * Collects all input (/save/1/) and correct-output (/save/2/) save links
   * in DOM order and pairs them by index.
   *
   * @returns {{ inputUrl: string, outputUrl: string }[]}
   */
  function extractPairs() {
    const toAbsolute = href => 'https://cses.fi' + href;

    const inputUrls  = [...document.querySelectorAll('a.save[href^="/save/1/"]')]
      .map(a => toAbsolute(a.getAttribute('href')));
    const outputUrls = [...document.querySelectorAll('a.save[href^="/save/2/"]')]
      .map(a => toAbsolute(a.getAttribute('href')));

    const count = Math.min(inputUrls.length, outputUrls.length);

    if (inputUrls.length !== outputUrls.length) {
      console.warn(
        `[CSES Downloader] Mismatched counts — inputs: ${inputUrls.length}, ` +
        `outputs: ${outputUrls.length}. Downloading first ${count} pairs.`
      );
    }

    return Array.from({ length: count }, (_, i) => ({
      inputUrl:  inputUrls[i],
      outputUrl: outputUrls[i],
    }));
  }

  // ---------------------------------------------------------------------------
  // Network
  // ---------------------------------------------------------------------------

  async function fetchText(url) {
    const res = await fetch(url, { credentials: 'include' });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} for ${url}`);
    }
    return res.text();
  }

  // ---------------------------------------------------------------------------
  // Download trigger
  // ---------------------------------------------------------------------------

  function triggerDownload(bytes, filename) {
    const blob = new Blob([bytes], { type: 'application/zip' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // ===========================================================================
  // Minimal ZIP builder — STORED (no compression), pure JS, no libraries
  // ===========================================================================

  /**
   * @param {{ name: string, content: string }[]} files
   * @returns {Uint8Array}
   */
  function buildZip(files) {
    const enc = new TextEncoder();

    const entries = files.map(f => ({
      nameBytes: enc.encode(f.name),
      dataBytes: enc.encode(f.content),
    }));

    // Build local-file sections and collect central-directory entries.
    const localSections  = [];
    const centralEntries = [];
    let localOffset = 0;

    for (const entry of entries) {
      const crc  = crc32(entry.dataBytes);
      const size = entry.dataBytes.length;

      const localHeader = makeLocalFileHeader(entry.nameBytes, size, crc);
      localSections.push(localHeader, entry.dataBytes);
      centralEntries.push(makeCentralDirEntry(entry.nameBytes, size, crc, localOffset));
      localOffset += localHeader.length + size;
    }

    const centralDir  = concatBuffers(centralEntries);
    const endRecord   = makeEndOfCentralDir(entries.length, centralDir.length, localOffset);

    return concatBuffers([...localSections, centralDir, endRecord]);
  }

  // --- Local file header (30 bytes fixed + filename) ---
  function makeLocalFileHeader(nameBytes, size, crc) {
    const buf  = new Uint8Array(30 + nameBytes.length);
    const view = new DataView(buf.buffer);
    view.setUint32( 0, 0x04034b50, true); // Local file header signature
    view.setUint16( 4, 20,         true); // Version needed to extract (2.0)
    view.setUint16( 6, 0,          true); // General purpose bit flag
    view.setUint16( 8, 0,          true); // Compression method: STORED
    view.setUint16(10, 0,          true); // Last mod time
    view.setUint16(12, 0,          true); // Last mod date
    view.setUint32(14, crc,        true); // CRC-32
    view.setUint32(18, size,       true); // Compressed size
    view.setUint32(22, size,       true); // Uncompressed size
    view.setUint16(26, nameBytes.length, true); // File name length
    view.setUint16(28, 0,          true); // Extra field length
    buf.set(nameBytes, 30);
    return buf;
  }

  // --- Central directory entry (46 bytes fixed + filename) ---
  function makeCentralDirEntry(nameBytes, size, crc, localHeaderOffset) {
    const buf  = new Uint8Array(46 + nameBytes.length);
    const view = new DataView(buf.buffer);
    view.setUint32( 0, 0x02014b50, true); // Central directory file header signature
    view.setUint16( 4, 20,         true); // Version made by
    view.setUint16( 6, 20,         true); // Version needed to extract
    view.setUint16( 8, 0,          true); // General purpose bit flag
    view.setUint16(10, 0,          true); // Compression method: STORED
    view.setUint16(12, 0,          true); // Last mod time
    view.setUint16(14, 0,          true); // Last mod date
    view.setUint32(16, crc,        true); // CRC-32
    view.setUint32(20, size,       true); // Compressed size
    view.setUint32(24, size,       true); // Uncompressed size
    view.setUint16(28, nameBytes.length, true); // File name length
    view.setUint16(30, 0,          true); // Extra field length
    view.setUint16(32, 0,          true); // File comment length
    view.setUint16(34, 0,          true); // Disk number start
    view.setUint16(36, 0,          true); // Internal file attributes
    view.setUint32(38, 0,          true); // External file attributes
    view.setUint32(42, localHeaderOffset, true); // Relative offset of local header
    buf.set(nameBytes, 46);
    return buf;
  }

  // --- End of central directory record (22 bytes) ---
  function makeEndOfCentralDir(entryCount, centralDirSize, centralDirOffset) {
    const buf  = new Uint8Array(22);
    const view = new DataView(buf.buffer);
    view.setUint32( 0, 0x06054b50,       true); // End of central directory signature
    view.setUint16( 4, 0,                true); // Disk number
    view.setUint16( 6, 0,                true); // Disk with start of central directory
    view.setUint16( 8, entryCount,       true); // Number of entries on this disk
    view.setUint16(10, entryCount,       true); // Total number of entries
    view.setUint32(12, centralDirSize,   true); // Size of central directory
    view.setUint32(16, centralDirOffset, true); // Offset of start of central directory
    view.setUint16(20, 0,                true); // Comment length
    return buf;
  }

  // --- CRC-32 (standard polynomial 0xEDB88320) ---

  /** @type {Uint32Array} */
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      }
      t[n] = c;
    }
    return t;
  })();

  /** @param {Uint8Array} data @returns {number} */
  function crc32(data) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < data.length; i++) {
      crc = CRC_TABLE[(crc ^ data[i]) & 0xFF] ^ (crc >>> 8);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  // --- Utility: concatenate an array of Uint8Arrays ---
  /** @param {Uint8Array[]} arrays @returns {Uint8Array} */
  function concatBuffers(arrays) {
    const total  = arrays.reduce((s, a) => s + a.length, 0);
    const result = new Uint8Array(total);
    let offset   = 0;
    for (const a of arrays) {
      result.set(a, offset);
      offset += a.length;
    }
    return result;
  }

  // ---------------------------------------------------------------------------
  // Bootstrap
  // ---------------------------------------------------------------------------
  injectButton();

})();

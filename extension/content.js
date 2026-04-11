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
    if (document.getElementById('cses-dl-wrap')) return;

    const wrap = document.createElement('div');
    wrap.id = 'cses-dl-wrap';

    const flatBtn = document.createElement('button');
    flatBtn.id = 'cses-dl-btn';
    flatBtn.textContent = 'Download Test Cases';
    flatBtn.addEventListener('click', handleDownloadFlat);

    const italianBtn = document.createElement('button');
    italianBtn.id = 'cses-dl-italian-btn';
    italianBtn.textContent = 'Download Italian CMS ZIP';
    italianBtn.addEventListener('click', handleDownloadItalian);

    wrap.append(flatBtn, italianBtn);

    // Try to place the button just before the "Test details" collapsible section.
    const testDetailsHeader = [...document.querySelectorAll('h3.caption')]
      .find(h => h.textContent.trim() === 'Test details');

    if (testDetailsHeader && testDetailsHeader.closest('.closeable')) {
      testDetailsHeader.closest('.closeable').before(wrap);
    } else {
      // Fallback: prepend to main content area.
      const content = document.querySelector('.content') || document.body;
      content.prepend(wrap);
    }
  }

  // ---------------------------------------------------------------------------
  // Click handler
  // ---------------------------------------------------------------------------
  async function handleDownloadFlat() {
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

  async function handleDownloadItalian() {
    const btn = document.getElementById('cses-dl-italian-btn');
    btn.disabled = true;

    try {
      let tests = extractTestsWithSubtasks();

      // No-subtask fallback: if the page carries no subtask info, treat every
      // test as belonging to a single subtask worth 100 points.
      if (tests.length === 0) {
        const pairs = extractPairs();
        if (pairs.length === 0) {
          alert('No test case pairs found on this page.');
          return;
        }
        tests = pairs.map(p => ({ ...p, subtasks: [1] }));
      }

      const pointsBySubtask = extractSubtaskPoints();
      const uniqueByPair = new Map();
      for (const t of tests) {
        const key = `${t.inputUrl}|${t.outputUrl}`;
        if (!uniqueByPair.has(key)) uniqueByPair.set(key, t);
      }

      const uniqueTests = [...uniqueByPair.values()];
      const contentsByPair = await fetchPairContents(
        uniqueTests,
        (done, total) => {
          btn.textContent = `Italian ZIP: fetching ${done} / ${total} unique pairs…`;
        }
      );

      let subtasks = [...new Set(tests.flatMap(t => t.subtasks))].sort((a, b) => a - b);
      // Safety net: if subtask membership is still absent, lump everything together.
      if (subtasks.length === 0) {
        for (const t of tests) t.subtasks = [1];
        subtasks = [1];
      }

      // When the page has no subtask data at all, default points to 100.
      const defaultPoints = pointsBySubtask.size === 0 ? '100' : '<POINTS>';
      const taskMeta = extractTaskMetadata();
      const zipFiles = [];
      const genLines = [];
      let caseIdx = 0;

      for (const subtask of subtasks) {
        const points = pointsBySubtask.get(subtask) ?? defaultPoints;
        genLines.push(`# ST: ${points}`);

        for (const test of tests) {
          if (!test.subtasks.includes(subtask)) continue;

          const key = `${test.inputUrl}|${test.outputUrl}`;
          const cached = contentsByPair.get(key);
          if (!cached) continue;

          zipFiles.push({ name: `input/input${caseIdx}.txt`, content: cached.inputText });
          zipFiles.push({ name: `output/output${caseIdx}.txt`, content: cached.outputText });
          genLines.push(String(caseIdx+1));
          caseIdx++;
        }
      }

      zipFiles.push({ name: 'gen/GEN', content: `${genLines.join('\n')}\n` });
      zipFiles.push({ name: 'statement/', content: '' });
      zipFiles.push({ name: 'statement/statement.pdf', content: buildPlaceholderStatementPdf() });
      zipFiles.push({
        name: 'task.yaml',
        content: [
          `name: ${yamlQuote(taskMeta.name)}`,
          `title: ${yamlQuote(taskMeta.title)}`,
          'time_limit: 1',
          'memory_limit: 256',
          `n_input: ${caseIdx}`,
          'public_testcases: all',
          'score_mod: max_subtask',
          'infile: ""',
          'outfile: ""',
          'token_mode: disabled',
        ].join('\n') + '\n',
      });

      btn.textContent = 'Italian ZIP: building archive…';
      const zipBytes = buildZip(zipFiles);
      triggerDownload(zipBytes, 'test_cases_italian.zip');
      btn.textContent = `Italian ZIP: downloaded ${caseIdx} cases ✓`;
      setTimeout(() => { btn.textContent = 'Download Italian CMS ZIP'; }, 3000);

    } catch (err) {
      console.error('[CSES Downloader]', err);
      alert(`Italian ZIP download failed: ${err.message}`);
      btn.textContent = 'Download Italian CMS ZIP';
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

  function extractTestsWithSubtasks() {
    const detailed = extractDetailedTestsWithSubtasks();
    if (detailed.length > 0) return detailed;

    // Fallback: derive one subtask per test from the summary table.
    const pairs = extractPairs();
    const rows = getTestResultRows();
    const tests = [];

    const count = Math.min(pairs.length, rows.length);
    for (let i = 0; i < count; i++) {
      const subtask = parseSingleSubtaskFromResultRow(rows[i]);
      if (!Number.isFinite(subtask)) continue;

      tests.push({
        inputUrl: pairs[i].inputUrl,
        outputUrl: pairs[i].outputUrl,
        subtasks: [subtask],
      });
    }

    return tests;
  }

  function extractDetailedTestsWithSubtasks() {
    const toAbsolute = href => 'https://cses.fi' + href;
    const headers = [...document.querySelectorAll('h4[id^="test"]')];
    const tests = [];

    for (const header of headers) {
      let cursor = header.nextElementSibling;
      let inputUrl = null;
      let outputUrl = null;
      let subtasks = [];

      while (cursor && cursor.tagName !== 'H4') {
        if (cursor.tagName === 'P') {
          const parsed = parseSubtasksFromText(cursor.textContent || '');
          if (parsed.length > 0) subtasks = parsed;
        }

        if (!inputUrl) {
          const inputLink = cursor.querySelector('a.save[href^="/save/1/"]');
          if (inputLink) inputUrl = toAbsolute(inputLink.getAttribute('href'));
        }

        if (!outputUrl) {
          const outputLink = cursor.querySelector('a.save[href^="/save/2/"]');
          if (outputLink) outputUrl = toAbsolute(outputLink.getAttribute('href'));
        }

        cursor = cursor.nextElementSibling;
      }

      if (!inputUrl || !outputUrl || subtasks.length === 0) continue;
      tests.push({ inputUrl, outputUrl, subtasks });
    }

    return tests;
  }

  function parseSubtasksFromText(text) {
    if (!text) return [];
    if (!/^\s*Subtask\s*:/i.test(text)) return [];

    const matches = text.match(/\d+/g) || [];
    return [...new Set(matches.map(n => Number(n)).filter(Number.isFinite))].sort((a, b) => a - b);
  }

  function getTestResultRows() {
    const tables = [...document.querySelectorAll('table')];
    const testResults = tables.find(t => {
      const caption = t.querySelector('caption');
      return caption && /Test\s*results/i.test((caption.textContent || '').replace(/\u00a0/g, ' '));
    });
    return testResults ? [...testResults.querySelectorAll('tbody tr')] : [];
  }

  function parseSingleSubtaskFromResultRow(row) {
    const cells = row.querySelectorAll('td');
    if (cells.length < 4) return NaN;
    const m = (cells[3].textContent || '').match(/\d+/);
    return m ? Number(m[0]) : NaN;
  }

  function extractSubtaskPoints() {
    const result = new Map();
    const tables = [...document.querySelectorAll('table')];
    const feedbackTable = tables.find(t => {
      const caption = t.querySelector('caption');
      return caption && /Feedback/i.test(caption.textContent || '');
    });

    if (!feedbackTable) return result;

    const rows = feedbackTable.querySelectorAll('tbody tr');
    rows.forEach(row => {
      const cells = row.querySelectorAll('td');
      if (cells.length < 3) return;

      const subtaskMatch = (cells[0].textContent || '').match(/\d+/);
      if (!subtaskMatch) return;
      const subtask = Number(subtaskMatch[0]);

      const pointsText = (cells[2].textContent || '').trim();
      if (!pointsText) return;
      result.set(subtask, pointsText);
    });

    return result;
  }

  function extractTaskMetadata() {
    const title = extractTaskTitle();
    const name = slugifyTaskName(title);
    return { title, name };
  }

  function extractTaskTitle() {
    const titleNode = document.querySelector('.title-block h1') || document.querySelector('h1');
    const fromNode = (titleNode?.textContent || '').trim();
    if (fromNode) return fromNode;

    const fromDocTitle = (document.title || '').replace(/\s*-\s*CSES\s*$/i, '').trim();
    return fromDocTitle || 'CSES Task';
  }

  function slugifyTaskName(title) {
    const normalized = (title || 'task')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    return normalized || 'task';
  }

  function yamlQuote(value) {
    return `"${String(value).replace(/"/g, '\\"')}"`;
  }

  function buildPlaceholderStatementPdf() {
    return [
      '%PDF-1.4',
      '1 0 obj',
      '<< /Type /Catalog /Pages 2 0 R >>',
      'endobj',
      '2 0 obj',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      'endobj',
      '3 0 obj',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
      'endobj',
      '4 0 obj',
      '<< /Length 43 >>',
      'stream',
      'BT',
      '/F1 36 Tf',
      '120 700 Td',
      '(FILL ME!) Tj',
      'ET',
      'endstream',
      'endobj',
      '5 0 obj',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
      'endobj',
      'xref',
      '0 6',
      '0000000000 65535 f ',
      '0000000010 00000 n ',
      '0000000063 00000 n ',
      '0000000120 00000 n ',
      '0000000246 00000 n ',
      '0000000338 00000 n ',
      'trailer',
      '<< /Root 1 0 R /Size 6 >>',
      'startxref',
      '408',
      '%%EOF',
      '',
    ].join('\n');
  }

  async function fetchPairContents(tests, onProgress) {
    const BATCH = 5;
    const entries = new Map();

    for (let i = 0; i < tests.length; i += BATCH) {
      const batch = tests.slice(i, i + BATCH);
      const results = await Promise.all(
        batch.map(({ inputUrl, outputUrl }) =>
          Promise.all([fetchText(inputUrl), fetchText(outputUrl)])
            .then(([inputText, outputText]) => ({ inputUrl, outputUrl, inputText, outputText }))
        )
      );

      for (const r of results) {
        const key = `${r.inputUrl}|${r.outputUrl}`;
        entries.set(key, { inputText: r.inputText, outputText: r.outputText });
      }

      if (onProgress) {
        onProgress(Math.min(i + BATCH, tests.length), tests.length);
      }
    }

    return entries;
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

# CSES Test Case Downloader

Chrome extension that extracts all input and correct output test cases from a CSES submission result page and downloads them as a single ZIP archive.

> ⚠️ This project was fully vibe coded.

## Preview

![Download button on a CSES result page](new_button.png)

## Features

- Works on `cses.fi` pages only
- Injects two buttons into the submission result page:
  - `Download Test Cases` (original flat format)
  - `Download Italian CMS ZIP` (Italian CMS-ready format)
- Fetches test inputs and correct outputs with session credentials included
- Flat mode downloads files as:
  - `input0.txt`
  - `output0.txt`
  - `input1.txt`
  - `output1.txt`
- Italian CMS mode creates:
  - `input/input0.txt`, `input/input1.txt`, ...
  - `output/output0.txt`, `output/output1.txt`, ...
  - `gen/GEN` file with subtask sections (`# ST: <POINTS>`)
  - `task.yaml` with CMS task metadata (`name`, `title`, limits, scoring mode, etc.)
  - `statement/statement.pdf` placeholder containing `FILL ME!`
- Italian CMS mode duplicates test cases across subtasks when needed (for cases like `Subtask: 1, 2, 3, 6`)
- Bundles archives as:
  - `test_cases.zip` (flat)
  - `test_cases_italian.zip` (Italian CMS)

Fill accordingly the files `task.yaml`, `gen/GEN` and `statement/statement.pdf` after downloading the Italian CMS ZIP, since these files are generated with placeholder content mostly for demonstration purposes.

## Load In Chrome

### Option A: From release (recommended)

1. Download the `.zip` file from the [Releases](../../releases) page
2. Open `chrome://extensions`
3. Enable `Developer mode`
4. Click `Load unpacked`
5. Extract the `.zip` and select the extracted folder
6. Open a CSES submission result page and click `Download Test Cases`

### Option B: From CRX file

> ⚠️ Chrome may block installation of `.crx` files from outside the Web Store. If it does, use Option A instead.

1. Download the `.crx` file from the [Releases](../../releases) page
2. Open `chrome://extensions`
3. Enable `Developer mode`
4. Drag and drop the `.crx` file onto the extensions page

### Option C: From source

1. Open `chrome://extensions`
2. Enable `Developer mode`
3. Click `Load unpacked`
4. Select the `extension/` folder
5. Open a CSES submission result page and click `Download Test Cases`

## Notes

- The extension depends on your existing logged-in CSES session.

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE).

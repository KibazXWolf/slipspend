# SlipSpend

Tracks spending from bank transfer slips. There are two versions:

- **`web/`: the web app, the one in use.** Install it on the iPhone from Safari (Add to Home Screen). No Mac or App Store needed.
- **`SlipSpend/`: the native iOS app.** Kept for later. Building it needs a Mac with Xcode.

## Web app (`web/`)

Tap **Add slips**, choose slip pictures in the iPhone photo picker (as many as you like), and each one is read on the phone:

1. **Text recognition.** `js/ocr.js` runs Tesseract.js, in Thai and English, inside the browser. The first pass uses a black-and-white image at threshold 140, which drops the K PLUS building watermark. If a field is still missing, a second pass reads the plain grayscale image and the two results are merged. The engine downloads once from jsDelivr (a few MB); slip pictures never leave the phone.
2. **Parsing.** `js/parser.js` reads K PLUS slips in English and Thai: amount (plus fee), date and time (Buddhist-era years handled), sender, recipient name, bank and account, and transaction ID. Pictures that aren't slips are skipped. Anything it couldn't read is flagged with a "Check" tag.
3. **Storage.** `js/db.js` keeps records, slip thumbnails and settings in IndexedDB on the phone. Duplicates are caught by file hash and by transaction ID.
4. **Learning categories.** Once you set a category for a recipient, later slips to that recipient get it automatically.

Also included: cash and card entry with a keypad; a dashboard with a running-total chart, categories, and an optional month comparison (same number of days for a month in progress); backup and restore as JSON; CSV export; offline use via `sw.js`; and light and dark modes that follow the system.

**Tests:** `cd web && npm test`. The parser tests use real recognition output from a sample K PLUS slip (`tests/fixtures/`).

**Try it on a PC:** `cd web && npm start`, then open http://localhost:5173.

**Put it online (needed to install on the iPhone):**
- *GitHub Pages:* push this repo to GitHub, then go to Settings › Pages › Source and choose "GitHub Actions". `.github/workflows/pages.yml` runs the tests and publishes `web/` on every push to `main`.
- *No git:* drag the `web` folder onto https://app.netlify.com/drop.

Then open the URL in Safari on the iPhone, tap Share › **Add to Home Screen**, and use **Settings › Back up everything** now and then.

After changing app files, bump `VERSION` in `web/sw.js` so installed copies pick up the update. Regenerate the icons with `node tools/make-icons.mjs`.

## Native iOS app (`SlipSpend/`)

### How it works

1. **Find new photos.** `PhotoLibraryScanner` uses PhotoKit to fetch images added since the last scan, from all photos or from one chosen album.
2. **Read the text.** `SlipTextRecognizer` runs Apple Vision OCR on the device, in Thai and English.
3. **Parse the slip.** `SlipParser` pulls out the amount, date, recipient and so on. Photos that are not slips are skipped.
4. **Save the record.** `SlipImportService` stores a `Transaction` in SwiftData. Each slip's photo ID is unique, so the same slip is never imported twice. A record with missing fields is flagged for review.

Spending with no slip (cash, card) is added by hand with the + button (`AddTransactionView`). These records are marked `source = .manual` and get an ID like `manual-<UUID>`.

The **Dashboard** tab (`DashboardView`, using Swift Charts) shows one month at a time: the total, the average per day, a running-total chart, spending by category, and slip vs hand-entered totals. You can turn on a comparison with another month. A month still in progress is compared with the same number of days of the other month. The math is in `SpendingStats`, which has tests.

### Design

The look is premium and clean, built from native iOS parts, and follows the iPhone's light/dark setting. The colors, category icons and status pill are in `Views/Theme.swift`.

- The Spending tab opens on a graphite **budget card** (`BudgetCard`). It tilts in 3D under your finger and shows spent against your monthly budget (set in Settings), money left, days to go and a per-day amount.
- Scanning and results appear in a black **status pill** that drops in at the top.
- **Add Spending** uses a built-in keypad, like Apple Cash, with a segmented control for how you paid, plus date and category chips.
- Categories are shown as colored tiles with white icons, like iOS Settings, always next to the category name.

### Status

- [x] Project skeleton, photo scanning, OCR, storage, list, detail and edit screens
- [ ] **Slip parser.** `GenericSlipParser` is still a placeholder. The web app's K PLUS parser (`web/js/parser.js`) is the reference to port.
- [x] Manual entry for cash and card payments
- [x] Categories and a monthly dashboard, with an optional month comparison
- [ ] Background import (BGTaskScheduler) and a Shortcuts automation

### Build

You need a Mac with Xcode 15 or later. The app needs iOS 17 or later.

```sh
brew install xcodegen
xcodegen generate
open SlipSpend.xcodeproj
```

Change `PRODUCT_BUNDLE_IDENTIFIER` in `project.yml` and pick your signing team in Xcode.

### Layout

```
SlipSpend/
  App/        app entry point and SwiftData container
  Models/     Transaction (slip or manual), ScanState
  Services/   photo scanning, OCR, slip parsing, import pipeline, dashboard math
  Views/      tabs, spending list, add form, detail, dashboard, settings
SlipSpendTests/  parser and dashboard-math tests
```

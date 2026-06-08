# BlackLedger — Advanced Trading Journal

> Offline-first, zero-cost, AI-powered trading journal. No server. No subscription. Runs from a local file or any free static host.

## Files

| File | Purpose |
|---|---|
| `BlackLedger.html` | **Single-file version** — everything inlined. Double-click to open. |
| `index.html` | Multi-file version (needs `styles.css` and `app.js` in the same folder) |
| `styles.css` | All styling |
| `app.js` | All application logic |

## How to Open Locally

1. Download `BlackLedger.html`
2. Double-click it — opens in any browser
3. No internet required after load (except AI features and news feed)

## How to Host Free (GitHub Pages)

1. Push `index.html`, `styles.css`, `app.js` to a GitHub repo
2. Go to repo Settings → Pages → Source: main branch / root
3. Your journal is live at `https://yourusername.github.io/reponame`

## AI Setup

The AI panel supports **4 providers**:

| Provider | Key Source | Model |
|---|---|---|
| Gemini | [aistudio.google.com](https://aistudio.google.com) — free tier | `gemini-2.5-flash` |
| OpenAI | [platform.openai.com](https://platform.openai.com) | `gpt-4o` |
| Claude | [console.anthropic.com](https://console.anthropic.com) | `claude-sonnet-4-20250514` |
| Custom | Any OpenAI-compatible endpoint | configurable |

Keys are stored in your browser's localStorage only — never sent to any BlackLedger server.

## Export Formats

- **JSON** — Full backup, loadable in any AI
- **CSV (Trades)** — Opens in Excel, Google Sheets
- **Excel CSV** — Full field export, all properties
- **Notion Markdown** — Import directly to Notion
- **Markdown Journal** — AI-readable format
- **Print / PDF** — Opens print dialog

## How to Give This to Another AI for Editing

### Option 1 — Upload the file
Upload `BlackLedger.html` to ChatGPT, Claude, or Gemini and say what you want changed.

### Option 2 — Share the GitHub link
If hosted on GitHub, paste the raw URL:
```
https://raw.githubusercontent.com/YOURUSERNAME/REPONAME/main/index.html
```
Any AI with web access can read and edit it.

### Option 3 — Paste specific functions
Open `app.js`, find the function name (e.g. `renderTrades`), paste just that function and ask for changes.

## Data

All data is stored in your browser's `localStorage` under the key `blackledger:v1`.

**Export JSON before clearing your browser data** — there is no cloud recovery.

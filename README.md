# Write IT (TypeScript / Electron Edition)

Migrated from the original Python Tkinter app (`notes_app.py`) to **TypeScript + Electron + React + Tailwind CSS + Tiptap + SQLite**, designed for the **EKYRA** ecosystem alongside **RYN-IDE** and **LocalGPT**.

## What Changed from Python (`notes_app.py`)
- **UI**: Replaced Tkinter/`ttkbootstrap` with a 3-column dark/light React + Tailwind interface (Left Sidebar for Documents/Drafts/Folders, Center Serif Tiptap Canvas with Focus Mode, Right Icon Toolbar).
- **Database**: Replaced Python `sqlite3` (`advanced_notes.db`) with `sql.js` SQLite (`electron/db/database.ts`), including automatic migration of legacy `notes` rows.
- **AI & Ecosystem**: Added `LocalGptClient` (offline inference through LocalGPT, `127.0.0.1:5000` by default), `WriteItMcpServer` (10 MCP document tools on `127.0.0.1:3942`), and `EcosystemBridge` (`~/.ekyra/ecosystem.json`) for zero-cloud discovery with **RYN-IDE** and **LocalGPT**.
- **Import / Export**: Added DOCX, PDF, Markdown, and TXT support (`electron/services/exportService.ts`).

## Running Locally
```bash
npm install
npm run electron:dev
```

## Building Desktop Installer
```bash
npm run electron:build
```

## Browser mode
`npm run dev` and opening http://localhost:5173 in a normal browser also works: documents are then kept in
that browser's localStorage (`src/lib/webApi.ts`). Use `npm run electron:dev` for the full desktop app
(SQLite, LocalGPT, MCP, DOCX/PDF export).

## Saving
Edits autosave ~0.8 s after you stop typing, when you switch documents or leave the window.
Ctrl/Cmd + S saves a restorable checkpoint (Version history panel).

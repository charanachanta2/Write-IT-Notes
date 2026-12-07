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
Autosave can be turned off in Settings; a Save button then appears in the top bar and the status reads "Unsaved changes" until you save (Ctrl/Cmd + S, the button, switching documents or closing).
Ctrl/Cmd + S saves a restorable checkpoint (Version history panel).


## What is new in this version
- **Layout**: sidebar (documents, drafts, folders) · page · tools along the **top bar**. Formatting and insert tools sit in a strip above the page.
- **Insert**: pictures (button, paste or drag in), tables (hover grid, add/remove rows and columns), to-do lists with tick boxes, bar / line / pie charts (click a chart, then Edit, to change its numbers).
- **Save location**: on first run the app asks you to pick a folder. Documents are kept in `write_it.db` inside it, and exports start there. Change it in Settings. Existing documents move with you.
- **Sign-in is optional**: write without an account. Sign in to LocalGPT (Settings) only for the AI tools. The LocalGPT button in the top bar appears only while you are signed in.
- **Settings**: save folder, LocalGPT sign-in, autosave on/off, editor font (17 families, grouped, with preview), font size, privacy policy and terms. Autosave delay and the connection port are under *Advanced*.
- **Privacy policy and terms** are shown on first start (`src/legal.ts`). Set `LEGAL_CONTACT` there and have the texts reviewed before release; bump `LEGAL_VERSION` to ask users to accept again.
- **Text style menu**: the old paragraph select is now a custom dropdown with live previews of each style.
- **Logo**: new mark in `build/` (icon.svg, png, ico) and `src/components/Brand.tsx`; used for the app icon, favicon and sidebar.
- **Claude connection**: top bar > Connections > *Add to Claude*. This writes a `write-it` entry into `claude_desktop_config.json` (the old file is backed up once) pointing at `write-it-mcp.js`, a dependency-free connector kept in the app data folder. Restart Claude Desktop afterwards; Write It must be open. Claude can read, create, edit, move and delete documents and folders. For Claude Code use the command from *Set it up by hand*.
- **Folders can be deleted**: hover a folder and press the bin. Keep the documents (they move out) or delete them too.
- **Freezing fix**: the app no longer uses the browser's `confirm` / `alert` / `prompt`, which stole keyboard focus in Electron. All of them are in-app dialogs now.

## Tests
`npm run typecheck`. The main-process pieces (database, MCP bridge, Claude connector, exports) were exercised with a scripted test that is not part of this zip.

## Windows package (.appx)
Run on **Windows** (electron-builder cannot make AppX elsewhere): `npm install` then `npm run dist:appx`. The package lands in `dist/`.
Before publishing, edit `build.appx` in package.json: these are already set to the Store identity CharanAchanta.WriteITNotes; they must match your Microsoft Partner Center values for Store upload.
For local testing, sign with a self-signed certificate whose subject equals `publisher`, or enable Developer Mode and install unsigned via `Add-AppxPackage -Register`.
Tile images are in `build/appx/`. `npm run dist:win` makes a normal installer (.exe) instead.

### Claude connection in the Store (AppX) build
Windows redirects a Store app's writes under %APPDATA% and %LOCALAPPDATA% to a private copy, so Write It cannot edit Claude's config directly there. In that build *Add to Claude* instead puts the connector, key and an installer in `%USERPROFILE%\.write-it\claude-mcp\` and opens that folder. Double-click **Add Write It to Claude.cmd** and read what it prints. It adds the entry to every Claude config it finds:
- `%LOCALAPPDATA%\Claude-Data\<package id>\claude_desktop_config.json` (e.g. `claude_pzs8sxrjxfjjc`)
- `%LOCALAPPDATA%\Packages\Claude_*\LocalCache\Roaming\Claude\`
- the classic `%APPDATA%\Claude\` (only if it exists, or nothing else was found)

To target one file yourself, drag it (or its folder) onto the .cmd, or run `node add-to-claude.js "C:\path\to\claude_desktop_config.json"`. The installer uses the full path of your node.exe so Claude does not depend on PATH, backs the config up once (`.write-it-backup`), then starts the connector the way Claude will and reports how many tools Write It offers. Finally fully quit Claude Desktop (tray icon > Quit) and reopen it. Node.js must be installed, and Write It must be open while you use it from Claude. In Claude, Settings > Developer lists `write-it` when it works.

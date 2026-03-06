# Amomitto GRC Workspace — VS Code Extension

GRC analyst daily driver. Document-first defaults, skill invocation, context manifest, workspace switching.

## Quick Start (Dev Mode)

### Prerequisites

- VS Code 1.85+
- Node.js 18+
- Backend API running (`npx tsx src/api/server.ts` in the project root)

### Install & Launch

```bash
# 1. Install extension dependencies
cd extension
npm install

# 2. Compile TypeScript
npm run compile

# 3. Launch in VS Code
#    - Open the `extension/` folder in VS Code
#    - Press F5 (or Run → Start Debugging)
#    - Select "VS Code Extension Development Host"
#    - In the new window, open a folder containing .amomitto/workspace.yaml
```

### Test with Sample Workspace

The project root already contains `.amomitto/workspace.yaml` configured for Firmscribe. Open the project root in the Extension Development Host to test.

## Features

### 1. Workspace Switcher
- Status bar (bottom left) shows active tenant: `🛡 Firmscribe Inc`
- **Command Palette** → `GRC: Switch Workspace` to open a different workspace or reload

### 2. Context Manifest Panel
- Sidebar panel in the GRC activity bar (shield icon)
- Shows: skills loaded, docs in scope, token budget (progress bar), confidence score
- Refresh and Clear Context buttons
- Updates automatically when skills are loaded/unloaded

### 3. Skill Browser
- **Command Palette** → `GRC: Load Skill`
- Shows all 29 available skills with descriptions and token counts
- Select a skill to load into context → manifest panel updates
- Search/filter by name or description

### 4. Document-First Defaults
Applied automatically when a GRC workspace is detected:
- MD files open in preview mode (not raw text)
- Word wrap enabled
- Line numbers hidden
- Side-by-side editing opens below (not to the right)

## Architecture

```
extension/
├── package.json          Extension manifest (commands, views, settings)
├── tsconfig.json         TypeScript config
├── src/
│   ├── extension.ts      Entry point, activation, command registration
│   ├── workspace.ts      .amomitto/workspace.yaml reader, settings
│   ├── api-client.ts     HTTP wrapper for backend API
│   ├── manifest-panel.ts Sidebar webview (HTML/CSS)
│   └── skill-browser.ts  Quick pick skill loader
└── media/
    └── grc-icon.svg      Activity bar icon
```

## Configuration

In VS Code Settings:

| Setting | Default | Description |
|---------|---------|-------------|
| `amomitto.apiEndpoint` | `http://localhost:3000` | Backend API URL |
| `amomitto.autoLoadSkills` | `false` | Auto-load skills based on framework |

## Backend API Required

The extension communicates with the backend via REST. Start the API:

```bash
# From project root
npx tsx src/api/server.ts
```

Endpoints used:
- `GET /skills` — list available skills
- `POST /skills/:id/load` — load skill into context
- `GET /context/manifest` — get current manifest
- `DELETE /context` — clear context
- `GET /health` — health check

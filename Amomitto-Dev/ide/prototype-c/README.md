# Amomitto GRC Desktop — Prototype C

macOS glass UI desktop app for GRC analyst workflows. Three-panel layout (skills, document canvas, chat), four dark themes, manifest bar with token budget tracking, embedded browser, and RAG pipeline via Qdrant + Claude.

## Starting the Platform

One command starts everything — backend API and Electron desktop app:

```bash
cd prototype-c/
npm run start
```

This uses `concurrently` to:
1. Launch the backend API server (`tsx watch src/api/server.ts` from `ide/`)
2. Wait 3 seconds for the backend to be ready
3. Start the Electron app via `electron-vite dev`

Verify the backend is running:

```bash
curl http://localhost:3000/health
```

### Development (Electron only)

If the backend is already running separately:

```bash
npm run dev
```

## Build

```bash
npm run build
```

## Stack

- **Electron** + **electron-vite** — desktop shell with macOS vibrancy
- **React 19** + **TypeScript** — renderer UI
- **Tailwind CSS** — glass UI styling
- **Fastify** — backend REST API (port 3000)
- **Qdrant** — vector search for knowledge base
- **Claude (Anthropic)** — completions with skill-based context

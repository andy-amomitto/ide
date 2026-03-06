# Amomitto IDE

Electron-based GRC analyst workspace. Agentic chat powered by the Claude Code SDK, skill-based context loading, per-engagement tenant isolation, and a glass UI designed for all-day consulting work.

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│  Electron App (prototype-c/)                            │
│  ┌──────────┐ ┌─────────────┐ ┌───────────────────────┐ │
│  │ Explorer │ │ Document    │ │ Agentic Chat          │ │
│  │ Panel    │ │ Canvas      │ │ (Claude Code SDK)     │ │
│  │          │ │             │ │                       │ │
│  │ Files    │ │ Code View   │ │ Streaming SSE         │ │
│  │ Drag/Drop│ │ PDF Render  │ │ Tool use + approval   │ │
│  │ Context  │ │ Cmd+S Save  │ │ Session persistence   │ │
│  │ Menu     │ │ Cmd+L Chat  │ │ Skill auto-routing    │ │
│  └──────────┘ └─────────────┘ └───────────────────────┘ │
│  ┌──────────────────────────────────────────────────────┐│
│  │ Integration Engine (Jira, Vanta, Linear)             ││
│  └──────────────────────────────────────────────────────┘│
└───────────┬─────────────────────────────────────────────┘
            │ IPC / REST
┌───────────▼─────────────────────────────────────────────┐
│  Backend API (src/)                                     │
│  Fastify REST · Qdrant (vectors) · PostgreSQL (state)   │
│  Skill discovery · Context manifest · Model router      │
└─────────────────────────────────────────────────────────┘
```

### Chat Path

```
ChatPanel → POST /chat/stream (SSE) → claude-interface.ts → @anthropic-ai/claude-agent-sdk
```

The SDK handles CLAUDE.md loading, skill discovery via `.claude/skills/`, multi-turn agent loop, tool use, context compaction, and session persistence. Tool permissions are scoped per-engagement — reads to the engagement directory, writes to `working/`, `staging/`, `deliverables/`, `evidence/`.

## Prerequisites

| Requirement | Version | Notes |
|-------------|---------|-------|
| Node.js | 18+ | `node --version` |
| Docker Desktop | 4.0+ | Must be running |
| OpenAI API Key | — | Embeddings (text-embedding-3-large) |
| Anthropic API Key | — | Claude Code SDK |

## Quick Start

```bash
# 1. Environment
cp .env.example .env
# Edit .env — set OPENAI_API_KEY and ANTHROPIC_API_KEY

# 2. Infrastructure
docker compose up -d

# 3. Install + seed
npm install
npx tsx scripts/seed.ts

# 4. Run everything (backend + Electron app)
npm run start
```

`npm run start` uses `concurrently` to launch the backend API first, then starts the Electron app via `electron-vite dev`.

### Verify

```bash
docker compose ps                        # qdrant + postgres running
curl http://localhost:3000/health         # {"status":"healthy",...}
```

## Repository Structure

```
ide/
├── prototype-c/                    Electron app (electron-vite)
│   ├── src/main/index.ts           Main process — IPC handlers, integration engine
│   ├── src/preload/index.ts        Preload bridge — IPC to renderer
│   ├── src/renderer/src/
│   │   ├── App.tsx                 Root layout — workspace picker, panels
│   │   ├── api.ts                  REST client for backend
│   │   └── components/
│   │       ├── ChatPanel.tsx       Agentic chat with streaming + tool steps
│   │       ├── SkillsPanel.tsx     File explorer with drag-drop + context menu
│   │       ├── DocumentViewer.tsx  Code/doc viewer with Cmd+S save, Cmd+L chat
│   │       ├── DocumentCanvas.tsx  Tab-based center pane
│   │       ├── AnalystDashboard.tsx Quick actions, Vanta tests, Jira tickets
│   │       ├── ManifestBar.tsx     Context manifest + integration status
│   │       └── WorkspacePicker.tsx Engagement folder selector with recents
│   └── src/integrations/           Integration engine (Jira, Vanta, Linear)
├── src/                            Backend API
│   ├── api/
│   │   ├── server.ts              Fastify REST API
│   │   ├── claude-interface.ts    Claude Code SDK wrapper (SSE events)
│   │   ├── integrations.ts        Vanta + Jira API proxies
│   │   ├── access-audit.ts        File access boundary enforcement
│   │   └── session-logger.ts      Session logs + cost ledger
│   ├── db/
│   │   ├── conversations.ts       Conversation persistence + content blocks
│   │   ├── qdrant.ts              Vector search client
│   │   └── postgres.ts            PostgreSQL pool
│   ├── skills/
│   │   ├── discovery.ts           Skill scanning from .agent/skills/
│   │   ├── context.ts             Context manifest + token budget
│   │   └── router.ts              Task-to-skill matching
│   └── router/
│       └── model-router.ts        Model-agnostic LLM routing
├── extension/                      VS Code extension (legacy)
├── desktop/                        Desktop prototype (legacy, pre-electron-vite)
├── scripts/                        CLI tools (seed, ingest, query)
├── tests/                          Integration + isolation tests
├── config/routing.yaml             Model routing configuration
├── schema/                         PostgreSQL schema
└── docker-compose.yml              Qdrant + PostgreSQL
```

## Themes

Three built-in themes via CSS custom properties: **Midnight** (default), **Slate**, **Ember**.

## Documentation

- **[User Manual](docs/USER_MANUAL.md)** — workflows, skill reference
- **[Architecture](docs/ARCHITECTURE.md)** — system internals, data model

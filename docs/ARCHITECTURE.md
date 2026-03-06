# Architecture

How the platform works. Read this if you're extending, debugging, or onboarding.

## System Overview

```
┌─────────────────────────────────────────────────┐
│                 VS Code Extension                │
│  ┌──────────┐ ┌──────────┐ ┌──────────────────┐ │
│  │Workspace │ │  Skill   │ │ Manifest Panel   │ │
│  │Switcher  │ │ Browser  │ │ (sidebar webview) │ │
│  └────┬─────┘ └────┬─────┘ └────────┬─────────┘ │
│       │             │                │           │
│       └─────────────┼────────────────┘           │
│                     │  HTTP (api-client.ts)       │
└─────────────────────┼───────────────────────────┘
                      │
                      ▼
┌─────────────────────────────────────────────────┐
│              API Server (Fastify :3000)           │
│  ┌──────────┐ ┌──────────┐ ┌──────────────────┐ │
│  │  Skill   │ │ Context  │ │  Model Router    │ │
│  │Discovery │ │ Manager  │ │ (Anthropic/      │ │
│  │          │ │          │ │  Bedrock/Google)  │ │
│  └────┬─────┘ └────┬─────┘ └────────┬─────────┘ │
│       │             │                │           │
│  ┌────┴─────┐       │         ┌──────┴──────┐   │
│  │  Skill   │       │         │  Provider   │   │
│  │  Router  │       │         │  APIs       │   │
│  │(cos sim +│       │         │             │   │
│  │ LLM)     │       │         │             │   │
│  └──────────┘       │         └─────────────┘   │
└─────────────────────┼───────────────────────────┘
                      │
          ┌───────────┼───────────┐
          ▼                       ▼
┌──────────────────┐   ┌──────────────────┐
│    Qdrant :6333   │   │ PostgreSQL :5433  │
│                  │   │                  │
│ Document chunks  │   │ Tenants          │
│ Skill embeddings │   │ Frameworks       │
│ Framework text   │   │ Controls         │
│                  │   │ CCM mappings     │
│ Per-tenant       │   │ Gap analysis     │
│ collections      │   │ functions        │
└──────────────────┘   └──────────────────┘
```

## Backend Services

| Service | Port | Owner | What It Stores |
|---------|------|-------|----------------|
| **Qdrant** | 6333 (REST), 6334 (gRPC) | Unstructured retrieval | Document chunks with embeddings, framework text, skill content. Vector similarity search. |
| **PostgreSQL** | 5433 | Structured data | Tenants, frameworks, controls, control-framework mappings, CCM records, gap analysis functions. |
| **API Server** | 3000 | Intelligence layer | No persistent state — routes to Qdrant/PostgreSQL and providers. Context is in-memory per process. |

Docker Compose manages Qdrant and PostgreSQL. The API server runs as a Node process.

## Data Architecture

Two stores exist because they solve different problems:

**Qdrant** answers: *"What chunks of text are semantically relevant to this question?"*
- Stores document chunks as vectors (text-embedding-3-large, 3072 dimensions)
- Each chunk has metadata: source document, framework, skill tags, content hash, tenant ID
- Collections are namespaced per tenant: `{tenant_id}_methodology`, `{tenant_id}_client_docs`
- Searches use cosine similarity with optional framework filtering

**PostgreSQL** answers: *"What controls exist, which frameworks require them, and where are the gaps?"*
- Relational schema: tenants → frameworks → requirements → controls → mappings
- Functions like `analyze_framework_gap()` compute coverage programmatically
- Seed data includes SOC 2, ISO 27001, NIST CSF, NIST 800-53 frameworks
- CCM (Continuous Control Monitoring) tables for ongoing compliance tracking

**Why not just one store?** You can't do relational gap analysis across framework crosswalks in a vector database. You can't do semantic search over unstructured PDF text in PostgreSQL. Both are required for GRC work.

## Tenant Isolation

Cross-tenant access is architecturally impossible, not just policy.

**Qdrant:** Collections are physically separate per tenant. `firmscribe_methodology` and `serval_methodology` are independent collections. There is no shared collection. The `collectionName()` function enforces the naming convention — there is no code path that queries without a tenant prefix.

**PostgreSQL:** All rows are scoped by `tenant_id` (UUID foreign key). Queries always filter on tenant. The seed script creates tenants and their framework linkages independently. The `analyze_framework_gap()` function requires `p_tenant_id` as a parameter.

**Extension layer:** The workspace `.amomitto/workspace.yaml` sets the tenant ID. The API client passes it on every request. There is no "all tenants" mode.

## Skill System

### Discovery

On API server startup, `src/skills/discovery.ts` scans the configured skills directory (default: `../Amomitto-Git/amomitto-grc/.agent/skills/`). For each subdirectory containing a `SKILL.md`:

1. Reads the file content
2. Parses YAML frontmatter for `name` and `description`
3. Counts tokens using tiktoken
4. Caches the result in memory

Currently discovers 29 skills. Cache refreshes on server restart.

### Skill File Structure

```
.agent/skills/[skill-name]/
└── SKILL.md
```

A skill file follows the Domain Expert pattern:

```markdown
---
name: skill-name
description: "One-line description"
---

# Skill Title

## Core Principle
[The single most important rule]

## [Domain Knowledge Sections]
[Structured knowledge, mappings, references]

## Output Pattern
[Template for what the skill produces]

## Anti-Patterns
[What not to do]

## Session Workflow
[Step-by-step task execution]
```

### Routing

When you call `POST /skills/route` with a task description:

1. **Option A (primary):** Embed the task description → cosine similarity against cached skill description embeddings → return ranked matches with confidence scores
2. **Option B (fallback):** If all Option A results are below 0.7 confidence, send the task description + skill list to Claude → get LLM-suggested matches → merge with Option A results

Option A is faster (~200ms) and cheaper (one embedding call). Option B is more accurate for ambiguous tasks (~2.5s, one LLM call).

### Manifest

The manifest is the context state. It tracks:
- Which skills are loaded (by ID)
- Total token count across all loaded skills
- Token limit (200K)
- Confidence score (heuristic: 0.5 base + 0.1 per skill up to 0.3 + 0.1 for docs + 0.1 for reasonable utilization)
- Timestamp of last update

Confidence is a heuristic, not a measurement. It tells you "have you loaded enough context?" not "will the answer be correct?"

## Model Routing

```yaml
# config/routing.yaml
routing:
  default: anthropic        # Standard clients
  regulated_clients: bedrock # Clients requiring data residency
  experimental: google       # Testing new models

task_overrides:
  document_drafting: anthropic
  retrieval_synthesis: anthropic
  code_generation: anthropic
```

**Provider hierarchy:**

| Provider | Status | When Used |
|----------|--------|-----------|
| Anthropic | ✅ Active | Default for all tasks. Claude Sonnet 4. |
| Bedrock | ⭕ Stubbed | For regulated clients (data stays in your AWS account). Falls back to Anthropic when AWS creds not configured. |
| Google AI Studio | ⭕ Stubbed | For experimental model testing. Falls back to Anthropic when key not configured. |

**Changing routing:** Edit `config/routing.yaml`. No code change required. The router reads config at startup (cached after first read).

**Fallback:** If the selected provider is unavailable (missing credentials), the router logs a warning and routes to the `default` provider. If the default is also unavailable, it throws.

**Overhead:** Routing decision takes 0.04ms average. The bottleneck is always the provider API call, not the router.

## Adding a New Skill

1. Create the directory and skill file:
```bash
mkdir -p ../Amomitto-Git/amomitto-grc/.agent/skills/my-new-skill/
```

2. Write `SKILL.md` following the Domain Expert pattern (see Skill File Structure above). Required YAML frontmatter:
```yaml
---
name: my-new-skill
description: "What this skill does in one line"
---
```

3. Restart the API server:
```bash
# Ctrl+C the running server, then:
npx tsx src/api/server.ts
```

4. Verify:
```bash
curl http://localhost:3000/skills | jq '.skills[] | select(.id == "my-new-skill")'
```

## Adding a New Tenant

1. Add the tenant to the seed script or run directly:
```bash
npx tsx scripts/seed.ts
# Currently seeds firmscribe and serval
# To add more: edit scripts/seed.ts → add to the tenants array
```

2. Create `.amomitto/workspace.yaml` in the client repo:
```yaml
tenant_id: new-client-id
client_name: New Client Inc
framework: soc2
phase: readiness
api_endpoint: http://localhost:3000
```

3. Verify collections created:
```bash
curl http://localhost:6333/collections | jq '.result.collections[].name'
# Should show new-client-id_methodology and new-client-id_client_docs
```

## Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `OPENAI_API_KEY` | **Yes** | — | OpenAI API key for text-embedding-3-large |
| `ANTHROPIC_API_KEY` | **Yes** | — | Anthropic API key for Claude completions |
| `DATABASE_URL` | No | `postgresql://amomitto:amomitto@localhost:5433/grc_platform` | PostgreSQL connection string |
| `QDRANT_URL` | No | `http://localhost:6333` | Qdrant REST endpoint |
| `API_PORT` | No | `3000` | API server port |
| `SKILLS_PATH` | No | `../Amomitto-Git/amomitto-grc/.agent/skills` | Path to skills directory |
| `EMBEDDING_PROVIDER` | No | `openai` | Embedding provider: `openai` or `bedrock` |
| `EMBEDDING_MODEL` | No | `text-embedding-3-large` | OpenAI embedding model |
| `EMBEDDING_DIMENSIONS` | No | `3072` (OpenAI) / `1024` (Bedrock) | Embedding vector dimensions |
| `AWS_ACCESS_KEY_ID` | No | — | Required for Bedrock provider |
| `AWS_SECRET_ACCESS_KEY` | No | — | Required for Bedrock provider |
| `AWS_REGION` | No | `us-east-1` | AWS region for Bedrock |
| `BEDROCK_EMBEDDING_MODEL` | No | `amazon.titan-embed-text-v2:0` | Bedrock embedding model |
| `GOOGLE_AI_KEY` | No | — | Required for Google AI Studio provider |

## Reference

- **[README](../README.md)** — setup guide, prerequisites
- **[User Manual](USER_MANUAL.md)** — daily use, workflows, skill reference

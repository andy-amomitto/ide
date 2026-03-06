# User Manual

Setup complete, extension loaded. Here's how to work.

## Workspaces

A workspace is a client engagement. It's defined by `.amomitto/workspace.yaml` in the root of a project folder:

```yaml
tenant_id: firmscribe
client_name: Firmscribe Inc
framework: soc2
phase: type2_preparation
api_endpoint: http://localhost:3000
```

**Creating a workspace for a new client:**
1. Create `.amomitto/` directory in the client repo root
2. Add `workspace.yaml` with the fields above
3. Ensure the tenant exists in the backend (`npx tsx scripts/seed.ts --tenant [id]`)
4. Open the folder in VS Code

**What happens on open:**
- Extension detects `workspace.yaml` → loads tenant context
- Status bar shows `🛡 [Client Name]`
- Document-first settings applied (MD preview mode, word wrap, no line numbers)
- Manifest panel becomes available in the GRC sidebar
- Backend health check runs — warning if API is unreachable

**Switching workspaces:** Command palette → `GRC: Switch Workspace` → Open a different folder or reload current workspace.

## The Manifest Panel

The manifest is the answer to: *"What does the agent know right now?"*

Open it from the GRC activity bar (shield icon) in the sidebar. It shows:

| Field | What It Means |
|-------|---------------|
| **Skills Loaded** | Skills currently in the context window, shown as badges |
| **Documents in Scope** | Client documents referenced in context (not yet wired — see Known Limitations) |
| **Token Count** | Total tokens consumed by loaded skills vs. the 200K limit |
| **Token Budget Bar** | Green (< 40%), yellow (40-75%), red (> 75%) |
| **Confidence** | How well-equipped the context is for the current work. 0.5 = bare minimum, 0.7+ = good, 0.9+ = comprehensive |

**Check the manifest before starting a task.** If confidence is below 0.5, load relevant skills first. If token budget is above 75%, consider unloading skills you don't need.

**Refresh:** Click the ↻ button or `GRC: Refresh Manifest` from command palette.

**Clear:** Click "Clear Context" to unload all skills and reset.

## Loading Skills

### Method 1: Command Palette

`Cmd+Shift+P` → `GRC: Load Skill` → search/select from 29 available skills → skill loads into context → manifest updates.

### Method 2: @skill-name (planned)

Type `@evidence-automation` in chat to trigger inline skill loading. Not yet wired — use command palette for now.

### Top 10 Skills

| Skill | When To Use |
|-------|-------------|
| `policy-drafting` | Creating or reviewing any of the 12 core policy types |
| `evidence-automation` | Preparing evidence for SOC 2 or ISO 27001 audit |
| `soc2-evidence` | SOC 2 specific evidence collection and gap analysis |
| `vendor-compliance-expert` | Vendor security assessments and TPRM |
| `questionnaire-response` | Completing security questionnaires |
| `client-persona` | Setting up agent identity for a specific client engagement |
| `ai` | AI governance, NIST AI RMF, AIUC-1 compliance |
| `fedramp` | FedRAMP authorization and continuous monitoring |
| `differential-review` | Reviewing changes between document versions |
| `iso27001-annex-a` | ISO 27001 Annex A control assessments |

**What loading a skill actually does:** The skill's full content (markdown instructions, frameworks, patterns, anti-patterns) gets added to the active context window. This gives the model domain-specific knowledge for your task. Each skill consumes tokens — the manifest shows the running total.

## Working with Documents

**MD files open in preview by default.** This is intentional — GRC work is document-first.

**To edit raw markdown:** Right-click the tab → `Open With...` → `Text Editor`.

**Adding a client document to context:** This is a known gap. Document-to-context loading is not yet automated. Workaround: open the document, copy the relevant section, paste it into the chat/prompt along with your question.

## Common Workflows

### 1. Completing a Vendor Questionnaire

**Load skills:**
- `questionnaire-response`
- `vendor-compliance-expert`

**Source documents to have open:**
- The questionnaire (Excel/PDF)
- `CLIENT_CONTEXT.md` (for company-specific answers)
- Relevant policies (access control, incident response, encryption)

**What to ask:**
> "Here's a vendor security questionnaire. I've loaded the questionnaire-response and vendor-compliance-expert skills. The client is [from workspace context]. Please help me complete these questions, citing our policies and framework controls where applicable."

**Output:** Completed questionnaire responses with framework references. Each answer traces to a policy or control — never fabricated.

---

### 2. Drafting an Access Control Policy

**Load skills:**
- `policy-drafting`

**Source documents to have open:**
- `CLIENT_CONTEXT.md` (tech stack, scope, current state)
- Any existing access control policy in `current-state/`

**What to ask:**
> "Draft an Access Control Policy for this client. Use the policy-drafting skill output pattern. Framework targets are SOC 2 and ISO 27001. Tech stack uses Okta for IdP and AWS for infrastructure."

**Output:** Complete policy document with YAML metadata header, CC6.1/CC6.2/CC6.3 and A.5.15 references, role assignments, and review cycle. Any uncertain clause references flagged with `[VERIFY REF]`.

---

### 3. SOC 2 Evidence Collection for CC6

**Load skills:**
- `evidence-automation`
- `soc2-evidence`

**Source documents to have open:**
- Audit scope letter (for observation period dates)
- Previous evidence package (for comparison)

**What to ask:**
> "We need CC6 evidence for SOC 2 Type II. The observation period is July 1 2025 through June 30 2026. The client uses AWS and Okta. Generate the collection runbook with AWS CLI commands."

**Output:** Evidence collection runbook with specific commands for IAM credential reports, security group exports, MFA enrollment, access review evidence. Each piece of evidence mapped to CC6.1/6.2/6.3 controls. Gap report for any missing evidence.

---

### 4. Framework Gap Assessment

**Load skills:**
- `client-persona` (if not already loaded via workspace)

**Source documents to have open:**
- `CLIENT_CONTEXT.md`
- Current control matrix or risk register

**What to ask:**
> "Run a gap assessment against ISO 27001 Annex A for this client. Identify which controls are covered, partially covered, and gaps. Use the current state from CLIENT_CONTEXT.md."

**Output:** Control-by-control assessment with coverage status (covered/partial/gap), existing evidence, and remediation priorities. References the `analyze_framework_gap()` function in the backend for programmatic gap analysis.

## Terminal REPL

Until the VS Code `@grc` chat panel is your daily interface, the terminal REPL is fully functional:

```bash
npx tsx scripts/chat.ts --tenant firmscribe
```

On launch it shows your manifest (skills loaded, token count). Then type questions or use slash commands:

```
> /load soc2-evidence
  ✅ Loaded soc2-evidence (2,838 tokens)

> What evidence do I need for CC6.1?
  grc → [Full grounded response with SOC 2 TSC sources]

  📚 Sources:
     [soc2] Trust-services-criteria.pdf (0.43)

  ⚙ claude-sonnet-4-20250514 | 21522ms | 5 chunks retrieved

> /manifest
  Skills loaded: soc2-evidence
  Token count:   2,838 / 200,000
  Confidence:    60%

> /clear
  Context and history cleared.

> /skills
  Available skills (29):
    policy-drafting          2758 tokens  ...
    evidence-automation      2929 tokens  ...
    ...
```

### Example Queries by Workflow

| Workflow | Load Skills | Example Query |
|----------|------------|---------------|
| Vendor questionnaire | `questionnaire-response`, `vendor-compliance-expert` | "Help me answer: Does your org have an incident response plan?" |
| Policy drafting | `policy-drafting` | "Draft an Access Control Policy for a SOC 2 Type II client using Okta and AWS" |
| Evidence collection | `soc2-evidence`, `evidence-automation` | "What evidence do I need for CC6.1?" |
| Gap assessment | `client-persona` | "Run a gap assessment against ISO 27001 Annex A" |

## Known Limitations

| Limitation | Impact | Workaround |
|-----------|--------|------------|
| Context doesn't persist across server restarts | Loaded skills reset when API restarts | Reload skills after restart — takes < 10 seconds |
| Manifest panel requires manual refresh | Panel doesn't auto-update on external changes | Click ↻ Refresh button after loading skills |
| Document-to-context loading not automated | Can't click a file to add it to context | Copy-paste relevant sections into chat |
| @skill-name inline loading not wired | Can't type @skill in chat to load | Use `GRC: Load Skill` command palette instead |
| No skill unloading via UI | Can't remove individual skills | Use `GRC: Clear Context` and reload what you need |

## Reference

- **[README](../README.md)** — setup guide, prerequisites
- **[Architecture](ARCHITECTURE.md)** — system internals, data model, extending the platform

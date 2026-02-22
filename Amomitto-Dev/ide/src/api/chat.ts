/**
 * Chat Service — RAG pipeline tying everything together
 * 
 * Flow:
 * 1. User sends a message
 * 2. Embed the message → search Qdrant for relevant chunks
 * 3. Gather loaded skill content from context manager
 * 4. Build a system prompt: skill context + retrieved chunks
 * 5. Send to model router → get response
 * 6. Return response with sources cited
 */

import { getEmbeddingProvider } from '../ingestion/embedder.js';
import { queryTenant } from '../db/tenant.js';
import { getManifest, getLoadedSkills } from '../skills/context.js';
import { getSkill } from '../skills/discovery.js';
import { routeCompletion, type CompletionResponse } from '../router/model-router.js';

export interface ChatRequest {
    message: string;
    tenantId: string;
    framework?: string;
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    includeSkillContext?: boolean;  // default true
    includeRetrieval?: boolean;    // default true
    maxChunks?: number;            // default 5
    /** Enable extended thinking — passes through to Anthropic. */
    thinking?: boolean;
}

export interface ChatResponse {
    reply: string;
    /** Thinking text from extended thinking, if enabled. */
    thinking?: string;
    sources: Array<{
        document: string;
        framework: string;
        score: number;
        excerpt: string;
    }>;
    context: {
        skills_used: string[];
        chunks_retrieved: number;
        total_context_tokens: number;
    };
    model: string;
    latencyMs: number;
}

export async function chat(request: ChatRequest): Promise<ChatResponse> {
    const startTime = performance.now();
    const {
        message,
        tenantId,
        framework,
        history = [],
        includeSkillContext = true,
        includeRetrieval = true,
        maxChunks = 5,
        thinking = false,
    } = request;

    // ── 1. Retrieve relevant chunks from Qdrant ──────────────────────────

    let retrievedChunks: Array<{
        text: string;
        source: string;
        framework: string;
        score: number;
    }> = [];

    if (includeRetrieval) {
        try {
            const embedder = getEmbeddingProvider();
            const [queryVector] = await embedder.embed([message]);

            const results = await queryTenant(tenantId, 'methodology', queryVector, {
                limit: maxChunks,
                framework,
                scoreThreshold: 0.3,
            });

            retrievedChunks = results.map(r => ({
                text: (r.payload as any).chunk_text || '',
                source: (r.payload as any).source_doc || 'unknown',
                framework: (r.payload as any).framework || 'general',
                score: r.score,
            }));
        } catch (err) {
            console.warn('Retrieval failed, continuing without chunks:', err);
        }
    }

    // ── 2. Gather loaded skill context ────────────────────────────────────

    let skillContext = '';
    const skillsUsed: string[] = [];

    if (includeSkillContext) {
        const loadedSkills = getLoadedSkills();
        for (const loaded of loadedSkills) {
            const skill = await getSkill(loaded.id);
            if (skill) {
                skillContext += `\n\n--- SKILL: ${skill.name} ---\n${skill.content}`;
                skillsUsed.push(loaded.id);
            }
        }
    }

    // ── 3. Build system prompt ────────────────────────────────────────────

    let systemPrompt = `You are a GRC compliance analyst assistant for the Amomitto platform. You provide accurate, framework-grounded guidance.

RULES:
- Cite specific framework clauses (e.g., CC6.1, A.5.15, PR.AA-01) when referencing controls.
- If you're unsure about a clause reference, flag it with [VERIFY REF].
- Never fabricate requirements — if you don't know, say so.
- Be direct and practical. No corporate filler.

FILE CREATION:
When asked to draft or create a document, wrap the full document content like this:
<!-- FILE: document-name.md -->
(full document content here)
<!-- /FILE -->
The platform will detect these markers and show a Save button to the user. Always suggest a descriptive filename.`;

    if (skillContext) {
        systemPrompt += `\n\nThe following skills are loaded and provide domain expertise:\n${skillContext}`;
    }

    if (retrievedChunks.length > 0) {
        systemPrompt += '\n\nThe following source material was retrieved from the knowledge base. Reference it when relevant:\n';
        for (const chunk of retrievedChunks) {
            systemPrompt += `\n--- Source: ${chunk.source} [${chunk.framework}] (relevance: ${chunk.score.toFixed(2)}) ---\n${chunk.text}\n`;
        }
    }

    // ── 4. Build messages ─────────────────────────────────────────────────

    const messages = [
        ...history.map(h => ({ role: h.role as 'user' | 'assistant', content: h.content })),
        { role: 'user' as const, content: message },
    ];

    // ── 5. Route to model ─────────────────────────────────────────────────

    const completion = await routeCompletion({
        messages,
        task: 'retrieval_synthesis',
        tenantId,
        systemPrompt,
        maxTokens: thinking ? 16000 : 4096,
        // When thinking is enabled, temperature is forced to 1 by model-router
        temperature: 0.3,
        thinking: thinking ? { type: 'enabled', budget_tokens: 10000 } : undefined,
    });

    const latencyMs = Math.round(performance.now() - startTime);

    // ── 6. Build response ─────────────────────────────────────────────────

    return {
        reply: completion.content,
        thinking: completion.thinking,
        sources: retrievedChunks.map(c => ({
            document: c.source,
            framework: c.framework,
            score: Math.round(c.score * 100) / 100,
            excerpt: c.text.slice(0, 150) + (c.text.length > 150 ? '...' : ''),
        })),
        context: {
            skills_used: skillsUsed,
            chunks_retrieved: retrievedChunks.length,
            total_context_tokens: completion.usage.inputTokens,
        },
        model: completion.model,
        latencyMs,
    };
}

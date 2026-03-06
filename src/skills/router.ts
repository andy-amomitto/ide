/**
 * Skill Router — Task-to-skill matching
 * 
 * Hybrid approach (Command Center approved):
 *   Option A (primary): Embed task description → cosine similarity against skill descriptions
 *   Option B (fallback): For matches < 0.7 confidence, use LLM to suggest skills
 * 
 * Option A is faster and cheaper. Option B is more accurate for ambiguous tasks.
 */

import { getEmbeddingProvider } from '../ingestion/embedder.js';
import { listSkills, type SkillMeta } from './discovery.js';
import { routeCompletion } from '../router/model-router.js';

export interface RouteResult {
    skill_id: string;
    skill_name: string;
    description: string;
    confidence: number;
    method: 'embedding' | 'llm';
    token_count: number;
}

// Cache skill embeddings so we don't re-embed on every route call
let skillEmbeddingsCache: Map<string, number[]> | null = null;

/**
 * Route a task description to suggested skills.
 * Returns skills ranked by confidence score.
 */
export async function routeTask(
    taskDescription: string,
    opts: { limit?: number; minConfidence?: number } = {}
): Promise<RouteResult[]> {
    const { limit = 5, minConfidence = 0.3 } = opts;

    // Option A: Embedding-based similarity
    const embeddingResults = await routeByEmbedding(taskDescription, limit);

    // Check if top results are confident enough
    const confidentResults = embeddingResults.filter(r => r.confidence >= 0.7);
    const lowConfResults = embeddingResults.filter(r => r.confidence < 0.7 && r.confidence >= minConfidence);

    // If we have confident results, return them
    if (confidentResults.length >= 1) {
        return [...confidentResults, ...lowConfResults].slice(0, limit);
    }

    // Option B: LLM fallback for low-confidence matches
    try {
        const llmResults = await routeByLLM(taskDescription, limit);

        // Merge: LLM results override embedding results for same skill
        const merged = new Map<string, RouteResult>();
        for (const r of embeddingResults) {
            merged.set(r.skill_id, r);
        }
        for (const r of llmResults) {
            const existing = merged.get(r.skill_id);
            if (!existing || r.confidence > existing.confidence) {
                merged.set(r.skill_id, r);
            }
        }

        return Array.from(merged.values())
            .filter(r => r.confidence >= minConfidence)
            .sort((a, b) => b.confidence - a.confidence)
            .slice(0, limit);
    } catch (err) {
        // If LLM fails, return embedding results
        console.warn('LLM routing fallback failed, using embedding results:', err);
        return embeddingResults.filter(r => r.confidence >= minConfidence);
    }
}

/**
 * Option A: Embed task description and compare against skill embeddings.
 */
async function routeByEmbedding(taskDescription: string, limit: number): Promise<RouteResult[]> {
    const embedder = getEmbeddingProvider();
    const skills = await listSkills();

    // Embed the task description
    const [taskVector] = await embedder.embed([taskDescription]);

    // Embed skill descriptions (cached)
    if (!skillEmbeddingsCache) {
        skillEmbeddingsCache = new Map();
        const descriptions = skills.map(s => `${s.name}: ${s.description}`);
        const vectors = await embedder.embed(descriptions);
        skills.forEach((skill, i) => {
            skillEmbeddingsCache!.set(skill.id, vectors[i]);
        });
    }

    // Compute cosine similarity
    const scored: RouteResult[] = [];
    for (const skill of skills) {
        const skillVector = skillEmbeddingsCache.get(skill.id);
        if (!skillVector) continue;

        const similarity = cosineSimilarity(taskVector, skillVector);
        scored.push({
            skill_id: skill.id,
            skill_name: skill.name,
            description: skill.description,
            confidence: Math.round(similarity * 100) / 100,
            method: 'embedding',
            token_count: skill.tokenCount,
        });
    }

    return scored
        .sort((a, b) => b.confidence - a.confidence)
        .slice(0, limit);
}

/**
 * Option B: Use LLM to route ambiguous tasks.
 */
async function routeByLLM(taskDescription: string, limit: number): Promise<RouteResult[]> {
    const skills = await listSkills();
    const skillList = skills
        .map(s => `- ${s.id}: ${s.name} — ${s.description.slice(0, 150)}`)
        .join('\n');

    const response = await routeCompletion({
        messages: [
            {
                role: 'user',
                content: `Given the following task, which skills should be loaded? Return a JSON array of {skill_id, confidence} objects. Only include skills with confidence > 0.5.

Task: "${taskDescription}"

Available skills:
${skillList}

Return ONLY valid JSON, no markdown, no explanation:
[{"skill_id": "...", "confidence": 0.XX}, ...]`,
            },
        ],
        task: 'retrieval_synthesis',
        systemPrompt: 'You are a skill routing engine. Match tasks to skills based on description relevance. Return only JSON.',
        maxTokens: 500,
        temperature: 0,
    });

    try {
        const parsed = JSON.parse(response.content) as Array<{ skill_id: string; confidence: number }>;
        const skillMap = new Map(skills.map(s => [s.id, s]));

        return parsed
            .filter(p => skillMap.has(p.skill_id))
            .map(p => {
                const skill = skillMap.get(p.skill_id)!;
                return {
                    skill_id: p.skill_id,
                    skill_name: skill.name,
                    description: skill.description,
                    confidence: Math.round(p.confidence * 100) / 100,
                    method: 'llm' as const,
                    token_count: skill.tokenCount,
                };
            })
            .slice(0, limit);
    } catch {
        return [];
    }
}

/**
 * Cosine similarity between two vectors.
 */
function cosineSimilarity(a: number[], b: number[]): number {
    let dotProduct = 0;
    let magA = 0;
    let magB = 0;

    for (let i = 0; i < a.length; i++) {
        dotProduct += a[i] * b[i];
        magA += a[i] * a[i];
        magB += b[i] * b[i];
    }

    const magnitude = Math.sqrt(magA) * Math.sqrt(magB);
    return magnitude === 0 ? 0 : dotProduct / magnitude;
}

/**
 * Clear the skill embeddings cache (e.g., when skills are updated).
 */
export function clearRoutingCache(): void {
    skillEmbeddingsCache = null;
}

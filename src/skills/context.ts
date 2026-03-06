/**
 * Context Manager — Track loaded skills, token budget, and manifest
 * 
 * The manifest is the product — it answers:
 * "What does the agent know right now, and how confident are we?"
 */

import { getSkill, type SkillMeta } from './discovery.js';

export interface ContextManifest {
    skills_loaded: string[];
    docs_in_scope: string[];
    token_count: number;
    token_limit: number;
    confidence: number;
    timestamp: string;
}

interface LoadedSkill {
    id: string;
    name: string;
    tokenCount: number;
    loadedAt: string;
}

const TOKEN_LIMIT = 200_000;

// In-memory context state (per-process; in production this would be per-session)
let loadedSkills: Map<string, LoadedSkill> = new Map();
let docsInScope: string[] = [];

/**
 * Load a skill into the active context.
 * Returns the updated manifest or null if skill not found.
 */
export async function loadSkill(skillId: string): Promise<{
    loaded: boolean;
    alreadyLoaded: boolean;
    manifest: ContextManifest;
    skill?: { id: string; name: string; tokenCount: number };
} | null> {
    // Check if already loaded
    if (loadedSkills.has(skillId)) {
        return {
            loaded: false,
            alreadyLoaded: true,
            manifest: getManifest(),
            skill: loadedSkills.get(skillId)!,
        };
    }

    const skill = await getSkill(skillId);
    if (!skill) return null;

    // Check token budget
    const currentTokens = getTotalTokenCount();
    if (currentTokens + skill.tokenCount > TOKEN_LIMIT) {
        return {
            loaded: false,
            alreadyLoaded: false,
            manifest: getManifest(),
            skill: { id: skill.id, name: skill.name, tokenCount: skill.tokenCount },
        };
    }

    loadedSkills.set(skillId, {
        id: skill.id,
        name: skill.name,
        tokenCount: skill.tokenCount,
        loadedAt: new Date().toISOString(),
    });

    return {
        loaded: true,
        alreadyLoaded: false,
        manifest: getManifest(),
        skill: { id: skill.id, name: skill.name, tokenCount: skill.tokenCount },
    };
}

/**
 * Unload a skill from context.
 */
export function unloadSkill(skillId: string): boolean {
    return loadedSkills.delete(skillId);
}

/**
 * Clear all loaded skills and documents.
 */
export function clearContext(): void {
    loadedSkills = new Map();
    docsInScope = [];
}

/**
 * Add a document reference to scope.
 */
export function addDocToScope(docRef: string): void {
    if (!docsInScope.includes(docRef)) {
        docsInScope.push(docRef);
    }
}

/**
 * Remove a document reference from scope.
 */
export function removeDocFromScope(docRef: string): boolean {
    const idx = docsInScope.indexOf(docRef);
    if (idx === -1) return false;
    docsInScope.splice(idx, 1);
    return true;
}

/**
 * Get the current context manifest.
 */
export function getManifest(): ContextManifest {
    const totalTokens = getTotalTokenCount();
    const skillCount = loadedSkills.size;

    // Confidence heuristic:
    // - Base 0.5 if any skills loaded
    // - +0.1 per skill (up to 0.3)
    // - +0.1 if docs in scope
    // - +0.1 if token utilization is reasonable (5-50% of budget)
    let confidence = 0;
    if (skillCount > 0) {
        confidence = 0.5;
        confidence += Math.min(skillCount * 0.1, 0.3);
        if (docsInScope.length > 0) confidence += 0.1;
        const utilization = totalTokens / TOKEN_LIMIT;
        if (utilization > 0.05 && utilization < 0.5) confidence += 0.1;
    }

    return {
        skills_loaded: Array.from(loadedSkills.keys()),
        docs_in_scope: [...docsInScope],
        token_count: totalTokens,
        token_limit: TOKEN_LIMIT,
        confidence: Math.round(confidence * 100) / 100,
        timestamp: new Date().toISOString(),
    };
}

/**
 * Get total token count across all loaded skills.
 */
function getTotalTokenCount(): number {
    let total = 0;
    for (const skill of loadedSkills.values()) {
        total += skill.tokenCount;
    }
    return total;
}

/**
 * Get loaded skill details.
 */
export function getLoadedSkills(): LoadedSkill[] {
    return Array.from(loadedSkills.values());
}

// ---------------------------------------------------------------------------
// Context Budget Manager
// ---------------------------------------------------------------------------

export function estimateTokens(text: string): number {
    return Math.ceil(text.length / 4);
}

export const CONTEXT_PRIORITY = {
    SYSTEM: 100,
    ACTIVE_SKILL: 80,
    HIGH_RELEVANCE_CHUNK: 70,
    HISTORY_RECENT: 60,
    MEDIUM_RELEVANCE_CHUNK: 50,
    HISTORY_OLD: 30,
    LOW_RELEVANCE_CHUNK: 20,
} as const;

interface Allocation {
    tokens: number;
    priority: number;
    category: 'skill' | 'retrieval' | 'history' | 'system';
}

export class ContextBudget {
    private totalTokens: number;
    private reservedForOutput: number;
    private systemPromptBase: number;
    private allocations: Map<string, Allocation>;

    constructor(opts?: {
        totalTokens?: number;
        reservedForOutput?: number;
        systemPromptBase?: number;
    }) {
        this.totalTokens = opts?.totalTokens ?? 180_000;
        this.reservedForOutput = opts?.reservedForOutput ?? 16_000;
        this.systemPromptBase = opts?.systemPromptBase ?? 2_000;
        this.allocations = new Map();
    }

    /** Remaining tokens available for new allocations. */
    get available(): number {
        return this.totalTokens - this.reservedForOutput - this.used;
    }

    /** Sum of all current allocations. */
    get used(): number {
        let sum = 0;
        for (const a of this.allocations.values()) sum += a.tokens;
        return sum;
    }

    /** Fraction of usable budget consumed (0-1). */
    get utilization(): number {
        const usable = this.totalTokens - this.reservedForOutput;
        return usable > 0 ? this.used / usable : 0;
    }

    /**
     * Reserve tokens under `id`. Returns false when the allocation doesn't
     * fit and there's nothing lower-priority to trim.
     */
    allocate(
        id: string,
        tokens: number,
        priority: number,
        category: Allocation['category'],
    ): boolean {
        if (this.canFit(tokens)) {
            this.allocations.set(id, { tokens, priority, category });
            return true;
        }

        const trimmed = this.prioritize(tokens);
        if (this.canFit(tokens)) {
            this.allocations.set(id, { tokens, priority, category });
            return true;
        }

        // Restore trimmed items — we couldn't free enough room
        // (prioritize already deleted them, so nothing to restore)
        return false;
    }

    /** Release a previous allocation. */
    release(id: string): boolean {
        return this.allocations.delete(id);
    }

    /** Check whether `tokens` would fit without trimming. */
    canFit(tokens: number): boolean {
        return this.available >= tokens;
    }

    /**
     * Trim lowest-priority allocations until `requiredTokens` are available.
     * Returns IDs of items that were removed.
     */
    prioritize(requiredTokens?: number): string[] {
        const needed = requiredTokens ?? 0;
        if (this.available >= needed) return [];

        const sorted = [...this.allocations.entries()].sort(
            (a, b) => a[1].priority - b[1].priority,
        );

        const removed: string[] = [];
        for (const [id] of sorted) {
            if (this.available >= needed) break;
            this.allocations.delete(id);
            removed.push(id);
        }
        return removed;
    }

    /** Debugging / display snapshot of the budget state. */
    summary(): {
        total: number;
        reserved: number;
        used: number;
        available: number;
        utilization: number;
        allocations: Array<{
            id: string;
            tokens: number;
            priority: number;
            category: string;
        }>;
    } {
        return {
            total: this.totalTokens,
            reserved: this.reservedForOutput,
            used: this.used,
            available: this.available,
            utilization: Math.round(this.utilization * 1000) / 1000,
            allocations: [...this.allocations.entries()].map(
                ([id, { tokens, priority, category }]) => ({
                    id,
                    tokens,
                    priority,
                    category,
                }),
            ),
        };
    }

    /**
     * Build a prioritised context window from skills, retrieved chunks, and
     * conversation history.
     *
     * Allocation order:
     *   1. History  (priority HISTORY_RECENT)
     *   2. Skills   (priority ACTIVE_SKILL — high-priority first)
     *   3. Chunks   (sorted by score desc, mapped to priority 20-70)
     *
     * When over budget the method:
     *   - Truncates low-priority skill content to 50 %
     *   - Drops low-score chunks
     */
    buildContextWindow(
        skills: Array<{
            id: string;
            content: string;
            tokens: number;
            priority: number;
        }>,
        chunks: Array<{ text: string; tokens: number; score: number }>,
        historyTokens: number,
    ): {
        skillContext: string;
        chunkContext: string;
        trimmedSkills: string[];
        trimmedChunks: number;
    } {
        let remaining =
            this.totalTokens - this.reservedForOutput - this.systemPromptBase;

        // 1. History
        remaining -= historyTokens;

        // 2. Skills — sort by priority descending so the most important go first
        const sortedSkills = [...skills].sort(
            (a, b) => b.priority - a.priority,
        );

        const skillParts: string[] = [];
        const trimmedSkills: string[] = [];

        for (const skill of sortedSkills) {
            if (remaining <= 0) {
                trimmedSkills.push(skill.id);
                continue;
            }

            if (skill.tokens <= remaining) {
                skillParts.push(skill.content);
                remaining -= skill.tokens;
            } else if (remaining >= skill.tokens * 0.5) {
                // Truncate to ~50 % of original content
                const charBudget = remaining * 4; // inverse of estimateTokens
                skillParts.push(skill.content.slice(0, charBudget));
                remaining = 0;
                trimmedSkills.push(skill.id);
            } else {
                trimmedSkills.push(skill.id);
            }
        }

        // 3. Chunks — sorted by score descending
        const sortedChunks = [...chunks].sort(
            (a, b) => b.score - a.score,
        );

        const chunkParts: string[] = [];
        let trimmedChunks = 0;

        for (const chunk of sortedChunks) {
            if (remaining <= 0) {
                trimmedChunks++;
                continue;
            }
            if (chunk.tokens <= remaining) {
                chunkParts.push(chunk.text);
                remaining -= chunk.tokens;
            } else {
                trimmedChunks++;
            }
        }

        return {
            skillContext: skillParts.join('\n\n'),
            chunkContext: chunkParts.join('\n\n'),
            trimmedSkills,
            trimmedChunks,
        };
    }
}

export const contextBudget = new ContextBudget();

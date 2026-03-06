/**
 * LLM Cost Calculator — Pricing table and cost math
 *
 * Pricing per 1M tokens (Anthropic, as of Feb 2026).
 * Update these when pricing changes.
 */

// ─── Pricing Table ──────────────────────────────────────────────────────────

export interface ModelPricing {
    inputPer1M: number;   // $ per 1M input tokens
    outputPer1M: number;  // $ per 1M output tokens
}

export const MODEL_PRICES: Record<string, ModelPricing> = {
    // Claude 4 family
    'claude-sonnet-4-20250514': { inputPer1M: 3.00, outputPer1M: 15.00 },
    'claude-opus-4-20250514': { inputPer1M: 15.00, outputPer1M: 75.00 },

    // Claude 3.5 family
    'claude-3-5-sonnet-20241022': { inputPer1M: 3.00, outputPer1M: 15.00 },
    'claude-3-5-haiku-20241022': { inputPer1M: 0.80, outputPer1M: 4.00 },

    // Claude 3 family
    'claude-3-haiku-20250325': { inputPer1M: 0.25, outputPer1M: 1.25 },

    // Bedrock variants (same pricing)
    'anthropic.claude-sonnet-4-20250514-v1:0': { inputPer1M: 3.00, outputPer1M: 15.00 },

    // OpenAI (if ever routed)
    'gpt-4o': { inputPer1M: 2.50, outputPer1M: 10.00 },
    'gpt-4o-mini': { inputPer1M: 0.15, outputPer1M: 0.60 },

    // Google
    'gemini-2.0-flash': { inputPer1M: 0.10, outputPer1M: 0.40 },
};

// ─── Cost Calculation ───────────────────────────────────────────────────────

export function calculateCost(
    model: string,
    inputTokens: number,
    outputTokens: number,
): { inputCost: number; outputCost: number; totalCost: number } {
    const pricing = MODEL_PRICES[model] ?? { inputPer1M: 3.00, outputPer1M: 15.00 }; // fallback to Sonnet pricing
    const inputCost = (inputTokens / 1_000_000) * pricing.inputPer1M;
    const outputCost = (outputTokens / 1_000_000) * pricing.outputPer1M;
    return { inputCost, outputCost, totalCost: inputCost + outputCost };
}

// ─── Session Cost Accumulator ───────────────────────────────────────────────

export interface SessionCost {
    totalInputTokens: number;
    totalOutputTokens: number;
    totalCost: number;
    callCount: number;
    byModel: Record<string, { inputTokens: number; outputTokens: number; cost: number; calls: number }>;
}

export function emptySessionCost(): SessionCost {
    return { totalInputTokens: 0, totalOutputTokens: 0, totalCost: 0, callCount: 0, byModel: {} };
}

export function accumulateCost(
    session: SessionCost,
    model: string,
    inputTokens: number,
    outputTokens: number,
    costUsd?: number,
): SessionCost {
    // Use SDK-reported cost when available; fall back to token-based calculation
    const totalCost = costUsd ?? calculateCost(model, inputTokens, outputTokens).totalCost;
    const modelEntry = session.byModel[model] ?? { inputTokens: 0, outputTokens: 0, cost: 0, calls: 0 };

    return {
        totalInputTokens: session.totalInputTokens + inputTokens,
        totalOutputTokens: session.totalOutputTokens + outputTokens,
        totalCost: session.totalCost + totalCost,
        callCount: session.callCount + 1,
        byModel: {
            ...session.byModel,
            [model]: {
                inputTokens: modelEntry.inputTokens + inputTokens,
                outputTokens: modelEntry.outputTokens + outputTokens,
                cost: modelEntry.cost + totalCost,
                calls: modelEntry.calls + 1,
            },
        },
    };
}

// ─── Monthly Cost (for persistence) ─────────────────────────────────────────

export interface MonthlyCost {
    month: string;  // e.g. "2026-02"
    totalInputTokens: number;
    totalOutputTokens: number;
    totalCost: number;
    callCount: number;
    byModel: Record<string, { inputTokens: number; outputTokens: number; cost: number; calls: number }>;
}

export function currentMonth(): string {
    return new Date().toISOString().slice(0, 7); // "2026-02"
}

/** Format cost for display: $0.042 or $1.23 */
export function formatCost(cost: number): string {
    if (cost < 0.01) return `$${cost.toFixed(4)}`;
    if (cost < 1) return `$${cost.toFixed(3)}`;
    return `$${cost.toFixed(2)}`;
}

/** Format tokens: 45.2k, 1.3M, etc. */
export function formatTokens(tokens: number): string {
    if (tokens < 1000) return `${tokens}`;
    if (tokens < 1_000_000) return `${(tokens / 1000).toFixed(1)}k`;
    return `${(tokens / 1_000_000).toFixed(2)}M`;
}

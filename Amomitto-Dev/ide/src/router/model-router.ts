/**
 * Model Router — Provider-agnostic LLM routing
 * 
 * Routes completion requests to the appropriate provider based on:
 *   1. Routing config (config/routing.yaml)
 *   2. Task type overrides
 *   3. Tenant classification (regulated → Bedrock)
 *   4. Fallback chain (if primary unavailable → next provider)
 * 
 * Provider swap is config-only. Adding a new provider means:
 *   1. Implement ModelProvider interface
 *   2. Register in PROVIDERS map
 *   3. Add to routing.yaml
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import yaml from 'js-yaml';
import 'dotenv/config';

// ─── Types ──────────────────────────────────────────────────────────────────

export interface CompletionRequest {
    messages: Message[];
    task?: TaskType;
    tenantId?: string;
    tenantClassification?: 'standard' | 'regulated';
    maxTokens?: number;
    temperature?: number;
    systemPrompt?: string;
    /** Enable extended thinking (Anthropic only). */
    thinking?: { type: 'enabled'; budget_tokens: number };
}

export interface Message {
    role: 'system' | 'user' | 'assistant';
    content: string;
}

export interface CompletionResponse {
    content: string;
    /** Thinking text from extended thinking, if enabled. */
    thinking?: string;
    provider: string;
    model: string;
    usage: {
        inputTokens: number;
        outputTokens: number;
    };
    latencyMs: number;
    routingOverheadMs: number;
}

export type TaskType =
    | 'document_drafting'
    | 'retrieval_synthesis'
    | 'code_generation'
    | 'general';

export interface ModelProvider {
    name: string;
    complete(request: ProviderRequest): Promise<ProviderResponse>;
    isAvailable(): boolean;
}

interface ProviderRequest {
    messages: Message[];
    model: string;
    maxTokens: number;
    temperature: number;
    systemPrompt?: string;
    thinking?: { type: 'enabled'; budget_tokens: number };
}

interface ProviderResponse {
    content: string;
    thinking?: string;
    model: string;
    usage: { inputTokens: number; outputTokens: number };
}

interface RoutingConfig {
    routing: {
        default: string;
        regulated_clients: string;
        experimental: string;
    };
    task_overrides: Record<string, string>;
    models: Record<string, {
        default: string;
        tasks?: Record<string, string>;
    }>;
}

// ─── Routing Config ─────────────────────────────────────────────────────────

let cachedConfig: RoutingConfig | null = null;

function loadConfig(): RoutingConfig {
    if (cachedConfig) return cachedConfig;

    const configPath = resolve(process.cwd(), 'config/routing.yaml');
    try {
        const raw = readFileSync(configPath, 'utf-8');
        cachedConfig = yaml.load(raw) as RoutingConfig;
        return cachedConfig;
    } catch {
        // Fallback config if file not found
        cachedConfig = {
            routing: {
                default: 'anthropic',
                regulated_clients: 'bedrock',
                experimental: 'google',
            },
            task_overrides: {},
            models: {
                anthropic: { default: 'claude-sonnet-4-20250514' },
                bedrock: { default: 'anthropic.claude-sonnet-4-20250514-v1:0' },
                google: { default: 'gemini-2.0-flash' },
            },
        };
        return cachedConfig;
    }
}

// ─── Anthropic Provider ─────────────────────────────────────────────────────

class AnthropicProvider implements ModelProvider {
    readonly name = 'anthropic';
    private apiKey: string;

    constructor() {
        this.apiKey = process.env.ANTHROPIC_API_KEY || '';
    }

    isAvailable(): boolean {
        return this.apiKey.length > 0;
    }

    async complete(request: ProviderRequest): Promise<ProviderResponse> {
        if (!this.isAvailable()) {
            throw new Error('Anthropic API key not configured');
        }

        const body: Record<string, unknown> = {
            model: request.model,
            max_tokens: request.maxTokens,
            // Extended thinking requires temperature=1 — Anthropic rejects other values
            temperature: request.thinking ? 1 : request.temperature,
            messages: request.messages.filter(m => m.role !== 'system').map(m => ({
                role: m.role,
                content: m.content,
            })),
        };

        // Add thinking param when enabled
        if (request.thinking) {
            body.thinking = request.thinking;
        }

        if (request.systemPrompt) {
            body.system = request.systemPrompt;
        } else {
            const systemMsg = request.messages.find(m => m.role === 'system');
            if (systemMsg) {
                body.system = systemMsg.content;
            }
        }

        const response = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: {
                'x-api-key': this.apiKey,
                'anthropic-version': '2023-06-01',
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(body),
        });

        if (!response.ok) {
            const error = await response.text();
            throw new Error(`Anthropic API error (${response.status}): ${error}`);
        }

        const data = await response.json() as {
            content: Array<{ type: string; text?: string; thinking?: string }>;
            model: string;
            usage: { input_tokens: number; output_tokens: number };
        };

        // Extract thinking blocks and text blocks separately
        const thinkingText = data.content
            .filter(c => c.type === 'thinking')
            .map(c => c.thinking || '')
            .join('\n');

        const textContent = data.content
            .filter(c => c.type === 'text')
            .map(c => c.text || '')
            .join('');

        return {
            content: textContent,
            thinking: thinkingText || undefined,
            model: data.model,
            usage: {
                inputTokens: data.usage.input_tokens,
                outputTokens: data.usage.output_tokens,
            },
        };
    }
}

// ─── Bedrock Provider (Stub with Fallback) ──────────────────────────────────

class BedrockProvider implements ModelProvider {
    readonly name = 'bedrock';

    isAvailable(): boolean {
        return !!(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY);
    }

    async complete(request: ProviderRequest): Promise<ProviderResponse> {
        if (!this.isAvailable()) {
            throw new Error('AWS credentials not configured for Bedrock');
        }

        // Full implementation — uses AWS SDK
        const { BedrockRuntimeClient, InvokeModelCommand } = await import(
            '@aws-sdk/client-bedrock-runtime'
        );

        const client = new BedrockRuntimeClient({
            region: process.env.AWS_REGION || 'us-east-1',
        });

        const body: Record<string, unknown> = {
            anthropic_version: 'bedrock-2023-05-31',
            max_tokens: request.maxTokens,
            temperature: request.temperature,
            messages: request.messages.filter(m => m.role !== 'system').map(m => ({
                role: m.role,
                content: m.content,
            })),
        };

        const systemMsg = request.messages.find(m => m.role === 'system');
        if (systemMsg || request.systemPrompt) {
            body.system = request.systemPrompt || systemMsg?.content;
        }

        const command = new InvokeModelCommand({
            modelId: request.model,
            contentType: 'application/json',
            accept: 'application/json',
            body: JSON.stringify(body),
        });

        const response = await client.send(command);
        const result = JSON.parse(new TextDecoder().decode(response.body));

        return {
            content: result.content.map((c: any) => c.text).join(''),
            model: request.model,
            usage: {
                inputTokens: result.usage?.input_tokens || 0,
                outputTokens: result.usage?.output_tokens || 0,
            },
        };
    }
}

// ─── Google AI Provider (Stub with Fallback) ────────────────────────────────

class GoogleProvider implements ModelProvider {
    readonly name = 'google';

    isAvailable(): boolean {
        return !!process.env.GOOGLE_AI_KEY;
    }

    async complete(request: ProviderRequest): Promise<ProviderResponse> {
        if (!this.isAvailable()) {
            throw new Error('Google AI key not configured');
        }

        const { GoogleGenerativeAI } = await import('@google/generative-ai');
        const genAI = new GoogleGenerativeAI(process.env.GOOGLE_AI_KEY!);
        const model = genAI.getGenerativeModel({ model: request.model });

        const systemMsg = request.messages.find(m => m.role === 'system');
        const userMessages = request.messages.filter(m => m.role !== 'system');

        const prompt = userMessages.map(m => m.content).join('\n\n');
        const fullPrompt = systemMsg
            ? `${systemMsg.content}\n\n${prompt}`
            : prompt;

        const result = await model.generateContent(fullPrompt);
        const text = result.response.text();

        return {
            content: text,
            model: request.model,
            usage: {
                inputTokens: 0, // Google SDK doesn't expose this easily
                outputTokens: 0,
            },
        };
    }
}

// ─── Provider Registry ──────────────────────────────────────────────────────

const PROVIDERS: Record<string, ModelProvider> = {
    anthropic: new AnthropicProvider(),
    bedrock: new BedrockProvider(),
    google: new GoogleProvider(),
};

// ─── Router ─────────────────────────────────────────────────────────────────

/**
 * Route a completion request to the appropriate provider.
 * 
 * Routing logic:
 * 1. If tenant is regulated → use regulated_clients provider
 * 2. If task has override in config → use that provider
 * 3. Otherwise → use default provider
 * 4. If selected provider unavailable → fallback to default
 * 5. If default unavailable → throw
 */
export async function routeCompletion(
    request: CompletionRequest
): Promise<CompletionResponse> {
    const routingStart = performance.now();
    const config = loadConfig();

    // Determine provider
    let providerName: string;

    if (request.tenantClassification === 'regulated') {
        providerName = config.routing.regulated_clients;
    } else if (request.task && config.task_overrides[request.task]) {
        providerName = config.task_overrides[request.task];
    } else {
        providerName = config.routing.default;
    }

    // Resolve model for this provider + task
    const modelConfig = config.models[providerName];
    let model = modelConfig?.default || 'claude-sonnet-4-20250514';
    if (request.task && modelConfig?.tasks?.[request.task]) {
        model = modelConfig.tasks[request.task];
    }

    // Get provider, with fallback
    let provider = PROVIDERS[providerName];
    if (!provider?.isAvailable()) {
        const fallback = config.routing.default;
        console.log(
            `⚠️  Provider ${providerName} unavailable, falling back to ${fallback}`
        );
        provider = PROVIDERS[fallback];
        providerName = fallback;
        model = config.models[fallback]?.default || model;

        if (!provider?.isAvailable()) {
            throw new Error(`No available provider. ${providerName} and fallback ${fallback} both unavailable.`);
        }
    }

    const routingOverheadMs = performance.now() - routingStart;

    // Build provider request
    const providerRequest: ProviderRequest = {
        messages: request.messages,
        model,
        maxTokens: request.maxTokens || 4096,
        temperature: request.temperature ?? 0.7,
        systemPrompt: request.systemPrompt,
        thinking: request.thinking,
    };

    // Execute
    const completionStart = performance.now();
    const result = await provider.complete(providerRequest);
    const latencyMs = performance.now() - completionStart;

    return {
        content: result.content,
        thinking: result.thinking,
        provider: providerName,
        model: result.model,
        usage: result.usage,
        latencyMs: Math.round(latencyMs),
        routingOverheadMs: Math.round(routingOverheadMs * 100) / 100,
    };
}

/**
 * Get available providers and their status.
 */
export function getProviderStatus(): Array<{
    name: string;
    available: boolean;
    reason?: string;
}> {
    return Object.entries(PROVIDERS).map(([name, provider]) => ({
        name,
        available: provider.isAvailable(),
        reason: provider.isAvailable() ? undefined : `${name.toUpperCase()} credentials not configured`,
    }));
}

/**
 * Get the current routing config.
 */
export function getRoutingConfig(): RoutingConfig {
    return loadConfig();
}

/**
 * Embedding Provider — Abstraction layer for model-agnostic embeddings
 * 
 * Supported providers:
 *   - OpenAI (text-embedding-3-large, text-embedding-3-small)
 *   - Bedrock (for regulated client deployments)
 *   - Local (all-MiniLM-L6-v2 via future integration)
 * 
 * Provider swap is config-only — change EMBEDDING_PROVIDER in .env.
 */

import 'dotenv/config';

export interface EmbeddingProvider {
    embed(texts: string[]): Promise<number[][]>;
    dimensions: number;
    model: string;
    provider: string;
}

/**
 * Get the configured embedding provider.
 * Factory function — returns the right provider based on env config.
 */
export function getEmbeddingProvider(): EmbeddingProvider {
    const provider = process.env.EMBEDDING_PROVIDER || 'openai';

    switch (provider) {
        case 'openai':
            return new OpenAIEmbedder();
        case 'bedrock':
            return new BedrockEmbedder();
        default:
            throw new Error(`Unknown embedding provider: ${provider}. Supported: openai, bedrock`);
    }
}

/**
 * OpenAI Embeddings — text-embedding-3-large (default)
 */
class OpenAIEmbedder implements EmbeddingProvider {
    readonly model: string;
    readonly dimensions: number;
    readonly provider = 'openai';
    private apiKey: string;

    constructor() {
        this.model = process.env.EMBEDDING_MODEL || 'text-embedding-3-large';
        this.dimensions = parseInt(process.env.EMBEDDING_DIMENSIONS || '3072', 10);
        this.apiKey = process.env.OPENAI_API_KEY || '';
        if (!this.apiKey) {
            throw new Error('OPENAI_API_KEY is required for OpenAI embedding provider');
        }
    }

    async embed(texts: string[]): Promise<number[][]> {
        // Batch into groups of 100 (OpenAI limit is 2048, but 100 is safe)
        const allEmbeddings: number[][] = [];
        const batchSize = 100;

        for (let i = 0; i < texts.length; i += batchSize) {
            const batch = texts.slice(i, i + batchSize);

            const response = await fetch('https://api.openai.com/v1/embeddings', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${this.apiKey}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    input: batch,
                    model: this.model,
                    dimensions: this.dimensions,
                }),
            });

            if (!response.ok) {
                const error = await response.text();
                throw new Error(`OpenAI embedding failed (${response.status}): ${error}`);
            }

            const data = await response.json() as {
                data: Array<{ embedding: number[]; index: number }>;
            };

            // Sort by index to maintain order
            const sorted = data.data.sort((a, b) => a.index - b.index);
            allEmbeddings.push(...sorted.map(d => d.embedding));
        }

        return allEmbeddings;
    }
}

/**
 * AWS Bedrock Embeddings — for regulated deployments (FedRAMP, HIPAA)
 * Uses Titan Embeddings V2 by default.
 */
class BedrockEmbedder implements EmbeddingProvider {
    readonly model: string;
    readonly dimensions: number;
    readonly provider = 'bedrock';

    constructor() {
        this.model = process.env.BEDROCK_EMBEDDING_MODEL || 'amazon.titan-embed-text-v2:0';
        this.dimensions = parseInt(process.env.EMBEDDING_DIMENSIONS || '1024', 10);
    }

    async embed(texts: string[]): Promise<number[][]> {
        // Bedrock doesn't support batch — embed one at a time
        const { BedrockRuntimeClient, InvokeModelCommand } = await import(
            '@aws-sdk/client-bedrock-runtime'
        );

        const client = new BedrockRuntimeClient({
            region: process.env.AWS_REGION || 'us-east-1',
        });

        const embeddings: number[][] = [];

        for (const text of texts) {
            const command = new InvokeModelCommand({
                modelId: this.model,
                contentType: 'application/json',
                accept: 'application/json',
                body: JSON.stringify({
                    inputText: text,
                    dimensions: this.dimensions,
                }),
            });

            const response = await client.send(command);
            const body = JSON.parse(new TextDecoder().decode(response.body));
            embeddings.push(body.embedding);
        }

        return embeddings;
    }
}

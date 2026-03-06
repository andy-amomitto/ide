/**
 * Qdrant Client — Connection management and health check
 */

import { QdrantClient } from '@qdrant/js-client-rest';
import 'dotenv/config';

const QDRANT_URL = process.env.QDRANT_URL || 'http://localhost:6333';

let client: QdrantClient | null = null;

export function getQdrantClient(): QdrantClient {
    if (!client) {
        client = new QdrantClient({ url: QDRANT_URL });
    }
    return client;
}

export async function healthCheck(): Promise<boolean> {
    try {
        const qdrant = getQdrantClient();
        // Simple health probe — if we can list collections, Qdrant is alive
        await qdrant.getCollections();
        return true;
    } catch {
        return false;
    }
}

/**
 * Metadata schema for all vectors stored in Qdrant.
 * Every chunk gets these fields as payload.
 */
export interface ChunkMetadata {
    source_doc: string;
    framework: string;         // soc2 | iso27001 | nist_csf | nist_800_53 | fedramp | hipaa | pci | general
    skill_tags: string[];
    chunk_index: number;
    last_updated: string;       // ISO 8601 timestamp
    chunk_text: string;         // The original text for retrieval display
    content_hash: string;       // SHA-256 of chunk text — used for idempotent upsert
    tenant_id: string;          // Redundant with collection name, but useful for filtering
}

/**
 * Standard vector dimensions per embedding model
 */
export const EMBEDDING_DIMENSIONS: Record<string, number> = {
    'text-embedding-3-large': 3072,
    'text-embedding-3-small': 1536,
    'text-embedding-ada-002': 1536,
    'all-MiniLM-L6-v2': 384,
};

export function getEmbeddingDimensions(): number {
    const model = process.env.EMBEDDING_MODEL || 'text-embedding-3-large';
    const override = process.env.EMBEDDING_DIMENSIONS;
    if (override) return parseInt(override, 10);
    return EMBEDDING_DIMENSIONS[model] || 3072;
}

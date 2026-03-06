/**
 * Tenant Provisioning — Qdrant collections per tenant
 * 
 * Each tenant gets two collections:
 *   - {tenant_id}_methodology   → Read-only Amomitto IP (shared content, tenant-scoped copy)
 *   - {tenant_id}_client_docs   → Tenant-private documents (fully isolated)
 * 
 * Namespace isolation: all queries are scoped to the tenant's collections.
 * Cross-tenant access is structurally impossible — different collections.
 */

import { getQdrantClient, getEmbeddingDimensions, type ChunkMetadata } from './qdrant.js';

export type CollectionType = 'methodology' | 'client_docs';

export function collectionName(tenantId: string, type: CollectionType): string {
    return `${tenantId}_${type}`;
}

/**
 * Create both collections for a new tenant.
 * Idempotent — skips if collections already exist.
 */
export async function provisionTenant(tenantId: string): Promise<{
    created: string[];
    skipped: string[];
}> {
    const qdrant = getQdrantClient();
    const dimensions = getEmbeddingDimensions();
    const types: CollectionType[] = ['methodology', 'client_docs'];
    const created: string[] = [];
    const skipped: string[] = [];

    for (const type of types) {
        const name = collectionName(tenantId, type);

        // Check if collection already exists
        const collections = await qdrant.getCollections();
        const exists = collections.collections.some(c => c.name === name);

        if (exists) {
            skipped.push(name);
            continue;
        }

        await qdrant.createCollection(name, {
            vectors: {
                size: dimensions,
                distance: 'Cosine',
            },
            // Payload indexes for efficient filtered search
            optimizers_config: {
                default_segment_number: 2,
            },
        });

        // Create payload indexes for common query patterns
        await qdrant.createPayloadIndex(name, {
            field_name: 'framework',
            field_schema: 'keyword',
        });

        await qdrant.createPayloadIndex(name, {
            field_name: 'skill_tags',
            field_schema: 'keyword',
        });

        await qdrant.createPayloadIndex(name, {
            field_name: 'source_doc',
            field_schema: 'keyword',
        });

        await qdrant.createPayloadIndex(name, {
            field_name: 'content_hash',
            field_schema: 'keyword',
        });

        created.push(name);
    }

    return { created, skipped };
}

/**
 * Delete all collections for a tenant. Use for testing cleanup.
 */
export async function deprovisionTenant(tenantId: string): Promise<string[]> {
    const qdrant = getQdrantClient();
    const types: CollectionType[] = ['methodology', 'client_docs'];
    const deleted: string[] = [];

    for (const type of types) {
        const name = collectionName(tenantId, type);
        try {
            await qdrant.deleteCollection(name);
            deleted.push(name);
        } catch {
            // Collection didn't exist — that's fine
        }
    }

    return deleted;
}

/**
 * List all collections for a tenant.
 */
export async function listTenantCollections(tenantId: string): Promise<string[]> {
    const qdrant = getQdrantClient();
    const collections = await qdrant.getCollections();
    return collections.collections
        .map(c => c.name)
        .filter(name => name.startsWith(`${tenantId}_`));
}

/**
 * Get collection info (point count, vector config).
 */
export async function collectionInfo(tenantId: string, type: CollectionType) {
    const qdrant = getQdrantClient();
    const name = collectionName(tenantId, type);
    return qdrant.getCollection(name);
}

/**
 * Query a tenant's collection by vector similarity.
 * This is the core retrieval function.
 */
export async function queryTenant(
    tenantId: string,
    type: CollectionType,
    vector: number[],
    opts: {
        limit?: number;
        framework?: string;
        skillTags?: string[];
        scoreThreshold?: number;
    } = {}
): Promise<Array<{ id: string | number; score: number; payload: ChunkMetadata }>> {
    const qdrant = getQdrantClient();
    const name = collectionName(tenantId, type);
    const { limit = 10, framework, skillTags, scoreThreshold = 0.5 } = opts;

    // Build filter conditions
    const mustConditions: any[] = [];
    if (framework) {
        mustConditions.push({ key: 'framework', match: { value: framework } });
    }
    if (skillTags && skillTags.length > 0) {
        mustConditions.push({ key: 'skill_tags', match: { any: skillTags } });
    }

    const result = await qdrant.search(name, {
        vector: vector,
        limit,
        score_threshold: scoreThreshold,
        with_payload: true,
        filter: mustConditions.length > 0 ? { must: mustConditions } : undefined,
    });

    return result.map(point => ({
        id: point.id,
        score: point.score ?? 0,
        payload: point.payload as unknown as ChunkMetadata,
    }));
}

/**
 * Upsert chunks into a tenant's collection.
 * Uses content_hash for idempotent updates — same content won't duplicate.
 */
export async function upsertChunks(
    tenantId: string,
    type: CollectionType,
    chunks: Array<{
        id: string | number;
        vector: number[];
        payload: ChunkMetadata;
    }>
): Promise<void> {
    const qdrant = getQdrantClient();
    const name = collectionName(tenantId, type);

    // Batch upsert in groups of 100
    const batchSize = 100;
    for (let i = 0; i < chunks.length; i += batchSize) {
        const batch = chunks.slice(i, i + batchSize);
        await qdrant.upsert(name, {
            wait: true,
            points: batch.map(chunk => ({
                id: chunk.id,
                vector: chunk.vector,
                payload: chunk.payload as Record<string, unknown>,
            })),
        });
    }
}

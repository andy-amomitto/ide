/**
 * Seed Script — Provision test tenants in both Qdrant and PostgreSQL
 * 
 * Run: npx tsx scripts/seed.ts
 */

import 'dotenv/config';
import { healthCheck as qdrantHealth } from '../src/db/qdrant.js';
import { provisionTenant } from '../src/db/tenant.js';
import {
    healthCheck as pgHealth,
    seedTenants,
    seedFrameworks,
    linkTenantFramework,
    closePool,
} from '../src/db/postgres.js';

const TEST_TENANTS = ['firmscribe', 'serval'];

async function main() {
    console.log('=== Amomitto GRC Platform — Seed Script ===\n');

    // 1. Check Qdrant health
    console.log('1. Checking Qdrant health...');
    const qdrantOk = await qdrantHealth();
    if (!qdrantOk) {
        console.error('   ❌ Qdrant is not reachable. Run: docker compose up -d');
        process.exit(1);
    }
    console.log('   ✅ Qdrant is healthy\n');

    // 2. Check PostgreSQL health
    console.log('2. Checking PostgreSQL health...');
    const pgOk = await pgHealth();
    if (!pgOk) {
        console.error('   ❌ PostgreSQL is not reachable. Run: docker compose up -d');
        process.exit(1);
    }
    console.log('   ✅ PostgreSQL is healthy\n');

    // 3. Seed frameworks in PostgreSQL
    console.log('3. Seeding frameworks in PostgreSQL...');
    const frameworks = await seedFrameworks();
    if (frameworks.length > 0) {
        console.log(`   ✅ Seeded frameworks: ${frameworks.join(', ')}`);
    } else {
        console.log('   ⏭️  Frameworks already exist');
    }
    console.log();

    // 4. Seed tenants in PostgreSQL
    console.log('4. Seeding tenants in PostgreSQL...');
    const pgTenants = await seedTenants();
    if (pgTenants.length > 0) {
        console.log(`   ✅ Seeded tenants: ${pgTenants.join(', ')}`);
    } else {
        console.log('   ⏭️  Tenants already exist');
    }
    console.log();

    // 5. Link tenants to frameworks
    console.log('5. Linking tenants to frameworks...');
    await linkTenantFramework('Firmscribe', 'SOC2', 'pursuing');
    await linkTenantFramework('Firmscribe', 'ISO27001', 'pursuing');
    await linkTenantFramework('Serval', 'SOC2', 'certified');
    await linkTenantFramework('Serval', 'NIST_CSF', 'pursuing');
    console.log('   ✅ Firmscribe → SOC 2 (pursuing), ISO 27001 (pursuing)');
    console.log('   ✅ Serval → SOC 2 (certified), NIST CSF (pursuing)\n');

    // 6. Provision Qdrant collections for each tenant
    console.log('6. Provisioning Qdrant collections...');
    for (const tenantId of TEST_TENANTS) {
        const result = await provisionTenant(tenantId);
        if (result.created.length > 0) {
            console.log(`   ✅ ${tenantId}: created ${result.created.join(', ')}`);
        }
        if (result.skipped.length > 0) {
            console.log(`   ⏭️  ${tenantId}: already exists ${result.skipped.join(', ')}`);
        }
    }
    console.log();

    console.log('=== Seed complete ===');
    await closePool();
}

main().catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
});

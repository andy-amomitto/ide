/**
 * Skill Discovery Service — Read and index skills from .agent/skills/
 * 
 * Discovers skills by scanning the skills directory for SKILL.md files,
 * parsing YAML frontmatter, measuring token counts, and making them
 * available for the API and routing layers.
 */

import { readdir, readFile, stat } from 'node:fs/promises';
import { resolve, basename } from 'node:path';
import { countTokens } from '../ingestion/chunker.js';
import 'dotenv/config';

export interface SkillMeta {
    id: string;              // directory name (e.g., "soc2-evidence")
    name: string;            // from YAML frontmatter
    description: string;     // from YAML frontmatter
    path: string;            // absolute path to SKILL.md
    content: string;         // full markdown content
    tokenCount: number;      // tiktoken count of full content
}

let skillCache: Map<string, SkillMeta> | null = null;

/**
 * Discover all skills from the configured skills directory.
 * Caches results on first call.
 */
export async function discoverSkills(forceRefresh = false): Promise<Map<string, SkillMeta>> {
    if (skillCache && !forceRefresh) return skillCache;

    const skillsPath = resolve(
        process.env.SKILLS_PATH || '../../Amomitto-Git/amomitto-grc/.agent/skills'
    );

    skillCache = new Map();

    try {
        const entries = await readdir(skillsPath, { withFileTypes: true });

        for (const entry of entries) {
            if (!entry.isDirectory()) continue;

            const skillDir = resolve(skillsPath, entry.name);
            const skillFile = resolve(skillDir, 'SKILL.md');

            try {
                await stat(skillFile);
            } catch {
                continue; // No SKILL.md in this directory
            }

            const content = await readFile(skillFile, 'utf-8');
            const { name, description } = parseFrontmatter(content);

            skillCache.set(entry.name, {
                id: entry.name,
                name: name || entry.name,
                description: description || '',
                path: skillFile,
                content,
                tokenCount: countTokens(content),
            });
        }
    } catch (err) {
        console.error(`Failed to discover skills at ${skillsPath}:`, err);
    }

    return skillCache;
}

/**
 * Get a single skill by ID.
 */
export async function getSkill(id: string): Promise<SkillMeta | null> {
    const skills = await discoverSkills();
    return skills.get(id) || null;
}

/**
 * List all skills with summary metadata (no content).
 */
export async function listSkills(): Promise<Array<Omit<SkillMeta, 'content'>>> {
    const skills = await discoverSkills();
    return Array.from(skills.values()).map(s => ({
        id: s.id,
        name: s.name,
        description: s.description,
        path: s.path,
        tokenCount: s.tokenCount,
    }));
}

/**
 * Parse YAML frontmatter from a SKILL.md file.
 */
function parseFrontmatter(content: string): { name: string; description: string } {
    const match = content.match(/^---\n([\s\S]*?)\n---/);
    if (!match) return { name: '', description: '' };

    const yaml = match[1];
    let name = '';
    let description = '';

    // Handle multi-line description with quotes
    const nameMatch = yaml.match(/^name:\s*(.+)$/m);
    if (nameMatch) name = nameMatch[1].trim().replace(/^["']|["']$/g, '');

    const descMatch = yaml.match(/^description:\s*["']?([\s\S]*?)["']?\s*$/m);
    if (descMatch) description = descMatch[1].trim().replace(/^["']|["']$/g, '');

    return { name, description };
}

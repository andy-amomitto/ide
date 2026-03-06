/**
 * Metadata Tagger — Framework and clause/control detection
 * 
 * Analyzes document text and chunks to automatically tag with:
 *   - framework (soc2, iso27001, nist_csf, nist_800_53, etc.)
 *   - skill_tags
 *   - clause/control references
 */

export interface TagResult {
    framework: string;
    skill_tags: string[];
}

/**
 * Framework detection patterns.
 * Order matters — most specific patterns first.
 */
const FRAMEWORK_PATTERNS: Array<{ framework: string; patterns: RegExp[]; weight: number }> = [
    {
        framework: 'soc2',
        patterns: [
            /\bCC[1-9]\.\d+\b/i,
            /\bTrust Services?\s+Criteria\b/i,
            /\bSSAE\s*18\b/i,
            /\bSOC\s*2\b/i,
            /\bAT-C\s*205\b/i,
            /\bType\s*(?:I|II|1|2)\s+(?:report|examination)\b/i,
            /\b(?:Availability|Processing Integrity|Confidentiality|Privacy)\s+(?:criteria|category)\b/i,
        ],
        weight: 1,
    },
    {
        framework: 'iso27001',
        patterns: [
            /\bISO\s*(?:\/IEC\s*)?27001\b/i,
            /\bAnnex\s*A\b/i,
            /\bClause\s*[4-9]|10\b/i,
            /\bISMS\b/i,
            /\bA\.\d+\.\d+\b/,                  // Annex A control refs like A.8.2
            /\bStatement\s+of\s+Applicability\b/i,
            /\b27002\b/i,
        ],
        weight: 1,
    },
    {
        framework: 'nist_csf',
        patterns: [
            /\bNIST\s+(?:Cybersecurity\s+)?(?:CSF|Framework)\b/i,
            /\b(?:GV|ID|PR|DE|RS|RC)\.[A-Z]{2}-\d+\b/,  // CSF 2.0 function.category refs (PR.AA-01)
            /\b(?:ID|PR|DE|RS|RC)\.[A-Z]{2}-\d+\b/,      // CSF 1.1 subcategory refs (PR.AC-1)
            /\bCSF\s*[12]\.0\b/i,
            /\b(?:Governance|Identify|Protect|Detect|Respond|Recover)\b/,
            /\bPR\.A[AC]\b/,                               // Common query shorthand (PR.AC or PR.AA)
        ],
        weight: 1,
    },
    {
        framework: 'nist_800_53',
        patterns: [
            /\bNIST\s+(?:SP\s+)?800-53\b/i,
            /\b(?:AC|AT|AU|CA|CM|CP|IA|IR|MA|MP|PE|PL|PM|PS|PT|RA|SA|SC|SI|SR)-\d+\b/, // Control families
            /\bRev(?:ision)?\s*5\b/i,
            /\bFISMA\b/i,
        ],
        weight: 1,
    },
    {
        framework: 'fedramp',
        patterns: [
            /\bFedRAMP\b/i,
            /\bJAB\b/,
            /\bConMon\b/i,
            /\bP-ATO\b/i,
            /\bATO\b/,
        ],
        weight: 1,
    },
    {
        framework: 'hipaa',
        patterns: [
            /\bHIPAA\b/i,
            /\b164\.\d{3}\b/,           // HIPAA section refs
            /\bPHI\b/,
            /\bePHI\b/i,
            /\bcovered\s+entity\b/i,
        ],
        weight: 1,
    },
    {
        framework: 'ai_governance',
        patterns: [
            /\bAIUC-1\b/i,
            /\bISO\s*42001\b/i,
            /\bNIST\s+AI\s+RMF\b/i,
            /\bAI\s+100-1\b/i,
            /\bAI\s+risk\s+management\b/i,
        ],
        weight: 1,
    },
];

/**
 * Skill tag detection patterns.
 */
const SKILL_TAG_PATTERNS: Array<{ tag: string; patterns: RegExp[] }> = [
    { tag: 'evidence', patterns: [/\bevidence\b/i, /\bpopulation\b/i, /\bsample\b/i, /\battachment\b/i] },
    { tag: 'policy', patterns: [/\bpolicy\b/i, /\bprocedure\b/i, /\bguideline\b/i] },
    { tag: 'access-control', patterns: [/\baccess\s+control\b/i, /\bauthentication\b/i, /\bauthorization\b/i, /\bMFA\b/i, /\bleast\s+privilege\b/i] },
    { tag: 'risk', patterns: [/\brisk\s+(?:assessment|management|treatment)\b/i, /\bthreat\b/i, /\bvulnerability\b/i] },
    { tag: 'incident', patterns: [/\bincident\s+(?:response|management|handling)\b/i, /\bbreach\b/i] },
    { tag: 'change-management', patterns: [/\bchange\s+(?:management|control)\b/i, /\bcode\s+review\b/i, /\bdeployment\b/i] },
    { tag: 'monitoring', patterns: [/\bmonitoring\b/i, /\blogging\b/i, /\baudit\s+trail\b/i, /\bdetection\b/i] },
    { tag: 'encryption', patterns: [/\bencryption\b/i, /\bcryptograph\b/i, /\bTLS\b/i, /\bAES\b/i, /\bkey\s+management\b/i] },
    { tag: 'audit', patterns: [/\baudit\b/i, /\bassessment\b/i, /\bexamination\b/i, /\btesting\b/i] },
    { tag: 'vendor', patterns: [/\bvendor\b/i, /\bthird.party\b/i, /\bsupply\s+chain\b/i, /\bsubservice\b/i] },
    { tag: 'ccm', patterns: [/\bcontinuous\s+(?:control\s+)?monitoring\b/i, /\bvalidation\b/i] },
    { tag: 'questionnaire', patterns: [/\bquestionnaire\b/i, /\bSIG\b/, /\bCAIQ\b/, /\bVSA\b/] },
    { tag: 'methodology', patterns: [/\bmethodology\b/i, /\bframework\b/i, /\bapproach\b/i, /\bprocess\b/i] },
];

/**
 * Tag a chunk of text with framework and skill tags.
 */
export function tagChunk(text: string, docTitle: string = ''): TagResult {
    const searchText = docTitle + ' ' + text;

    const framework = detectFramework(searchText);
    const skill_tags = detectSkillTags(searchText);

    return { framework, skill_tags };
}

/**
 * Tag an entire document (uses title + full text for higher accuracy).
 */
export function tagDocument(text: string, title: string): TagResult {
    // Sample the text — first 2000 + last 1000 chars for efficiency on large docs
    const sample = text.length > 3000
        ? text.slice(0, 2000) + '\n' + text.slice(-1000)
        : text;

    return tagChunk(sample, title);
}

function detectFramework(text: string): string {
    let bestFramework = 'general';
    let bestScore = 0;

    for (const { framework, patterns, weight } of FRAMEWORK_PATTERNS) {
        let score = 0;
        for (const pattern of patterns) {
            const matches = text.match(new RegExp(pattern.source, pattern.flags + 'g'));
            if (matches) {
                score += matches.length * weight;
            }
        }
        if (score > bestScore) {
            bestScore = score;
            bestFramework = framework;
        }
    }

    // Require minimum confidence — at least 2 pattern hits
    return bestScore >= 2 ? bestFramework : 'general';
}

function detectSkillTags(text: string): string[] {
    const tags: string[] = [];

    for (const { tag, patterns } of SKILL_TAG_PATTERNS) {
        for (const pattern of patterns) {
            if (pattern.test(text)) {
                tags.push(tag);
                break; // One match per tag is enough
            }
        }
    }

    return tags.length > 0 ? tags : ['general'];
}

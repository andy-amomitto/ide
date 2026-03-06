/**
 * Document Parser — Multi-format text extraction
 * 
 * Supports: PDF, Markdown, DOCX
 * Returns structured text with metadata for downstream chunking.
 */

import { readFile } from 'node:fs/promises';
import { extname, basename } from 'node:path';
import pdf from 'pdf-parse';
import mammoth from 'mammoth';

export interface ParsedDocument {
    text: string;
    title: string;
    format: 'pdf' | 'md' | 'docx';
    pageCount?: number;
    metadata: Record<string, string>;
}

/**
 * Parse a document file into structured text.
 * Automatically detects format from file extension.
 */
export async function parseDocument(filePath: string): Promise<ParsedDocument> {
    const ext = extname(filePath).toLowerCase();
    const title = basename(filePath, ext);

    switch (ext) {
        case '.pdf':
            return parsePdf(filePath, title);
        case '.md':
        case '.markdown':
            return parseMarkdown(filePath, title);
        case '.docx':
            return parseDocx(filePath, title);
        default:
            // Treat as plain text
            return parseMarkdown(filePath, title);
    }
}

async function parsePdf(filePath: string, title: string): Promise<ParsedDocument> {
    const buffer = await readFile(filePath);
    const data = await pdf(buffer);

    return {
        text: data.text,
        title,
        format: 'pdf',
        pageCount: data.numpages,
        metadata: {
            author: data.info?.Author || '',
            creator: data.info?.Creator || '',
            producer: data.info?.Producer || '',
        },
    };
}

async function parseMarkdown(filePath: string, title: string): Promise<ParsedDocument> {
    const content = await readFile(filePath, 'utf-8');

    // Extract YAML frontmatter if present
    const metadata: Record<string, string> = {};
    let text = content;

    const frontmatterMatch = content.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
    if (frontmatterMatch) {
        const frontmatter = frontmatterMatch[1];
        text = frontmatterMatch[2];

        // Simple YAML parsing for flat key-value pairs
        for (const line of frontmatter.split('\n')) {
            const match = line.match(/^(\w+):\s*(.+)$/);
            if (match) {
                metadata[match[1]] = match[2].trim();
            }
        }

        // Use frontmatter title if available
        if (metadata.title) {
            title = metadata.title;
        }
    }

    return {
        text,
        title,
        format: 'md',
        metadata,
    };
}

async function parseDocx(filePath: string, title: string): Promise<ParsedDocument> {
    const buffer = await readFile(filePath);
    const result = await mammoth.extractRawText({ buffer });

    return {
        text: result.value,
        title,
        format: 'docx',
        metadata: {},
    };
}

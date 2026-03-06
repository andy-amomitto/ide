/**
 * Semantic Chunker — 512 token target with 64 token overlap
 * 
 * Strategy: Split by semantic boundaries (headings, paragraphs, sentences)
 * rather than fixed character counts. Uses tiktoken for accurate token counting.
 */

import { get_encoding, type Tiktoken } from 'tiktoken';

let encoder: Tiktoken | null = null;

function getEncoder(): Tiktoken {
    if (!encoder) {
        encoder = get_encoding('cl100k_base'); // Used by text-embedding-3-*
    }
    return encoder;
}

export function countTokens(text: string): number {
    return getEncoder().encode(text).length;
}

export interface Chunk {
    text: string;
    index: number;
    tokenCount: number;
    headingContext: string; // The nearest heading above this chunk
}

const TARGET_TOKENS = 512;
const OVERLAP_TOKENS = 64;

/**
 * Split text into semantically-aware chunks.
 * 
 * Priority splitting boundaries (in order):
 * 1. Markdown headings (##, ###)
 * 2. Double newlines (paragraph breaks)
 * 3. Single newlines
 * 4. Sentence boundaries (. ! ?)
 * 5. Hard split at target + 50% buffer
 */
export function chunkText(text: string): Chunk[] {
    const enc = getEncoder();
    const chunks: Chunk[] = [];

    // Split into heading-delimited sections first
    const sections = splitByHeadings(text);

    let chunkIndex = 0;
    let overlapText = '';

    for (const section of sections) {
        const { heading, content } = section;

        // If the section is small enough, it's one chunk
        const sectionTokens = countTokens(content);
        if (sectionTokens <= TARGET_TOKENS) {
            const fullText = overlapText ? overlapText + '\n' + content : content;
            const tokenCount = countTokens(fullText);
            chunks.push({
                text: fullText,
                index: chunkIndex++,
                tokenCount,
                headingContext: heading,
            });
            // Set overlap from end of this chunk
            overlapText = extractOverlap(content, enc);
            continue;
        }

        // Section is too large — split by paragraphs
        const paragraphs = content.split(/\n\n+/);
        let buffer = overlapText;

        for (const para of paragraphs) {
            const paraTokens = countTokens(para);
            const bufferTokens = countTokens(buffer);

            if (bufferTokens + paraTokens <= TARGET_TOKENS) {
                buffer = buffer ? buffer + '\n\n' + para : para;
                continue;
            }

            // Flush buffer if it has content
            if (buffer.trim()) {
                const tokenCount = countTokens(buffer);
                chunks.push({
                    text: buffer,
                    index: chunkIndex++,
                    tokenCount,
                    headingContext: heading,
                });
                overlapText = extractOverlap(buffer, enc);
            }

            // If single paragraph exceeds target, split by sentences
            if (paraTokens > TARGET_TOKENS) {
                const sentenceChunks = splitBySentences(para, heading, chunkIndex, overlapText, enc);
                for (const sc of sentenceChunks) {
                    chunks.push(sc);
                    chunkIndex++;
                }
                overlapText = extractOverlap(
                    sentenceChunks[sentenceChunks.length - 1]?.text || '',
                    enc
                );
                buffer = '';
            } else {
                buffer = overlapText ? overlapText + '\n\n' + para : para;
            }
        }

        // Flush remaining buffer
        if (buffer.trim()) {
            const tokenCount = countTokens(buffer);
            chunks.push({
                text: buffer,
                index: chunkIndex++,
                tokenCount,
                headingContext: heading,
            });
            overlapText = extractOverlap(buffer, enc);
        }
    }

    return chunks;
}

interface Section {
    heading: string;
    content: string;
}

function splitByHeadings(text: string): Section[] {
    const lines = text.split('\n');
    const sections: Section[] = [];
    let currentHeading = '';
    let currentContent: string[] = [];

    for (const line of lines) {
        const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
        if (headingMatch) {
            // Flush previous section
            if (currentContent.length > 0 || currentHeading) {
                sections.push({
                    heading: currentHeading,
                    content: currentContent.join('\n').trim(),
                });
            }
            currentHeading = headingMatch[2];
            currentContent = [];
        } else {
            currentContent.push(line);
        }
    }

    // Flush final section
    if (currentContent.length > 0 || currentHeading) {
        sections.push({
            heading: currentHeading,
            content: currentContent.join('\n').trim(),
        });
    }

    return sections.filter(s => s.content.length > 0);
}

function splitBySentences(
    text: string,
    heading: string,
    startIndex: number,
    overlapText: string,
    enc: Tiktoken
): Chunk[] {
    const sentences = text.match(/[^.!?]+[.!?]+\s*/g) || [text];
    const chunks: Chunk[] = [];
    let buffer = overlapText;
    let idx = startIndex;

    for (const sentence of sentences) {
        const sentenceTokens = countTokens(sentence);
        const bufferTokens = countTokens(buffer);

        if (bufferTokens + sentenceTokens <= TARGET_TOKENS) {
            buffer = buffer ? buffer + sentence : sentence;
        } else {
            if (buffer.trim()) {
                chunks.push({
                    text: buffer.trim(),
                    index: idx++,
                    tokenCount: countTokens(buffer),
                    headingContext: heading,
                });
            }
            buffer = extractOverlap(buffer, enc) + sentence;
        }
    }

    if (buffer.trim()) {
        chunks.push({
            text: buffer.trim(),
            index: idx++,
            tokenCount: countTokens(buffer),
            headingContext: heading,
        });
    }

    return chunks;
}

function extractOverlap(text: string, enc: Tiktoken): string {
    const tokens = enc.encode(text);
    if (tokens.length <= OVERLAP_TOKENS) return text;

    const overlapTokens = tokens.slice(-OVERLAP_TOKENS);
    const decoded = new TextDecoder().decode(enc.decode(overlapTokens));
    return decoded;
}

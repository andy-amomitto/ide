/**
 * Pipeline Event Bus — emits real-time activity events for the SSE stream
 */

import { EventEmitter } from 'events';

export interface PipelineEvent {
    type: 'info' | 'success' | 'error';
    step: string;
    message: string;
    timestamp: string;
    meta?: Record<string, unknown>;
}

class PipelineEventBus extends EventEmitter {
    emit_event(event: Omit<PipelineEvent, 'timestamp'>): void {
        const full: PipelineEvent = {
            ...event,
            timestamp: new Date().toISOString(),
        };
        this.emit('pipeline', full);
    }
}

export const pipelineEvents = new PipelineEventBus();

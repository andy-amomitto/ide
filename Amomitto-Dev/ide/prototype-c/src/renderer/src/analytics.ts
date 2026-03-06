/**
 * Analytics — PostHog UI interaction tracking
 * 
 * Privacy rules (non-negotiable):
 * - No message content ever
 * - No file paths or filenames
 * - No client names — use hashEngagementId() only
 * - No Vanta or Jira data
 * 
 * Fail-silent: if PostHog is unreachable, log a warning and continue.
 * The app must never break because telemetry is down.
 * 
 * POSTHOG_HOST from import.meta.env.VITE_POSTHOG_HOST (default: http://localhost:8000)
 */

import posthog from 'posthog-js';

// ── Configuration ────────────────────────────────────────────────────────────

const POSTHOG_HOST = import.meta.env.VITE_POSTHOG_HOST || 'http://localhost:8000';
const POSTHOG_API_KEY = import.meta.env.VITE_POSTHOG_API_KEY || 'phc_amomitto_self_hosted';

let analyticsEnabled = false;

// ── Privacy boundary ─────────────────────────────────────────────────────────

/**
 * SHA-256 hash of engagement path, truncated to 12 hex chars.
 * Deterministic but irreversible — the ONLY way engagement identity
 * should appear in PostHog events.
 */
export async function hashEngagementId(engagementPath: string): Promise<string> {
    const encoder = new TextEncoder();
    const data = encoder.encode(engagementPath);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 12);
}

// ── Initialization ───────────────────────────────────────────────────────────

/**
 * Initialize PostHog analytics. Fails silently if PostHog is unreachable.
 * Call once on app mount.
 */
export function initAnalytics(): void {
    try {
        // Generate a static distinct_id per installation (not per user/client)
        let distinctId = localStorage.getItem('amomitto_analytics_id');
        if (!distinctId) {
            distinctId = `ide-${crypto.randomUUID()}`;
            localStorage.setItem('amomitto_analytics_id', distinctId);
        }

        posthog.init(POSTHOG_API_KEY, {
            api_host: POSTHOG_HOST,
            autocapture: false,          // Only capture explicit events
            capture_pageview: false,     // SPA — no page views
            capture_pageleave: false,
            disable_session_recording: true,  // No session recording
            persistence: 'localStorage',
            loaded: (ph) => {
                ph.identify(distinctId!);
                analyticsEnabled = true;
                console.log('[Analytics] PostHog initialized', { host: POSTHOG_HOST });
            },
        });

        // Test connection with a timeout — if PostHog is down, disable silently
        setTimeout(() => {
            if (!analyticsEnabled) {
                console.warn('[Analytics] PostHog did not respond — analytics disabled');
                try { posthog.opt_out_capturing(); } catch { /* ignore */ }
            }
        }, 5000);

    } catch (err) {
        console.warn('[Analytics] PostHog initialization failed — analytics disabled:', err);
        analyticsEnabled = false;
    }
}

// ── Event Helpers ────────────────────────────────────────────────────────────
// Each function captures one specific event. Properties are pre-sanitized.

function track(event: string, properties?: Record<string, unknown>): void {
    if (!analyticsEnabled) return;
    try {
        posthog.capture(event, properties);
    } catch {
        // Never let analytics break the app
    }
}

/** App launch */
export function trackAppOpened(version: string): void {
    track('app_opened', {
        version,
        platform: navigator.platform,
    });
}

/** Workspace/engagement switched */
export async function trackEngagementSwitched(engagementPath: string): Promise<void> {
    track('engagement_switched', {
        engagement_id: await hashEngagementId(engagementPath),
    });
}

/** User sends a chat message */
export async function trackChatMessageSent(
    messageLength: number,
    hasSessionId: boolean,
    engagementPath: string,
): Promise<void> {
    track('chat_message_sent', {
        message_length: messageLength,
        has_session_id: hasSessionId,
        engagement_id: await hashEngagementId(engagementPath),
    });
}

/** Stop button clicked */
export async function trackChatInterrupted(
    iterationCount: number,
    engagementPath: string,
): Promise<void> {
    track('chat_interrupted', {
        iteration_count_at_interrupt: iterationCount,
        engagement_id: await hashEngagementId(engagementPath),
    });
}

/** Skill manually loaded via SkillsPanel */
export async function trackSkillManuallyLoaded(
    skillId: string,
    engagementPath: string,
): Promise<void> {
    track('skill_manually_loaded', {
        skill_id: skillId,
        engagement_id: await hashEngagementId(engagementPath),
    });
}

/** Skill manually unloaded via SkillsPanel */
export function trackSkillManuallyUnloaded(skillId: string): void {
    track('skill_manually_unloaded', {
        skill_id: skillId,
    });
}

/** Sync All button clicked */
export async function trackIntegrationSyncTriggered(
    providersConfigured: number,
    engagementPath: string,
): Promise<void> {
    track('integration_sync_triggered', {
        providers_configured: providersConfigured,
        engagement_id: await hashEngagementId(engagementPath),
    });
}

/** Sync completed */
export function trackIntegrationSyncCompleted(
    providersSynced: number,
    durationMs: number,
    anyErrors: boolean,
): void {
    track('integration_sync_completed', {
        providers_synced: providersSynced,
        duration_ms: durationMs,
        any_errors: anyErrors,
    });
}

/** DocumentViewer opens a file */
export async function trackDocumentViewed(
    fileExtension: string,
    engagementPath: string,
): Promise<void> {
    track('document_viewed', {
        file_extension: fileExtension,
        engagement_id: await hashEngagementId(engagementPath),
    });
}

/** Any panel/tab opened */
export function trackPanelOpened(panelName: string): void {
    track('panel_opened', {
        panel_name: panelName,
    });
}

/** /continue command sent */
export async function trackContinueTriggered(engagementPath: string): Promise<void> {
    track('continue_triggered', {
        engagement_id: await hashEngagementId(engagementPath),
    });
}

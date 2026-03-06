/**
 * Integration Panel — Slide-out Container
 *
 * Renders from cached snapshots. Three/four collapsible sections:
 * DELIVERY, REMEDIATION, ISMS OPERATIONS, CONTROLS.
 */

import { useState, useEffect } from 'react'
import { trackIntegrationSyncTriggered, trackIntegrationSyncCompleted } from '../analytics'
import DeliverySection from './IntegrationPanel/DeliverySection'
import RemediationSection from './IntegrationPanel/RemediationSection'
import ISMSOperationsSection from './IntegrationPanel/ISMSOperationsSection'
import ControlsSection from './IntegrationPanel/ControlsSection'

interface Props {
    open: boolean
    onClose: () => void
    engagementPath: string
    clientName: string
    integrationConfigs: IntegrationConfig[]
}

function timeAgo(iso: string | null): string {
    if (!iso) return 'never'
    const diff = Date.now() - new Date(iso).getTime()
    const mins = Math.floor(diff / 60000)
    if (mins < 1) return 'just now'
    if (mins < 60) return `${mins}m ago`
    const hours = Math.floor(mins / 60)
    if (hours < 24) return `${hours}h ago`
    const days = Math.floor(hours / 24)
    return `${days}d ago`
}

export default function IntegrationPanel({ open, onClose, engagementPath, clientName, integrationConfigs }: Props) {
    const [manifest, setManifest] = useState<SyncManifest | null>(null)
    const [deliveryData, setDeliveryData] = useState<any>(null)
    const [remediationData, setRemediationData] = useState<any>(null)
    const [ismsData, setIsmsData] = useState<any>(null)
    const [controlsData, setControlsData] = useState<any>(null)
    const [syncing, setSyncing] = useState(false)

    const loadData = async () => {
        if (!engagementPath) return

        // ── VANTA-DEBUG ──
        console.log('[VANTA-DEBUG] IntegrationPanel.loadData() integrationConfigs:', integrationConfigs.map(c => `${c.id}:${c.configured}`).join(', '))
        const vantaConf = integrationConfigs.find(c => c.id === 'vanta')
        console.log('[VANTA-DEBUG] IntegrationPanel.loadData() vanta in configs:', !!vantaConf, '| configured:', vantaConf?.configured)
        // ── END VANTA-DEBUG ──

        const m = await window.electronAPI?.integrationsReadManifest(engagementPath)
        if (m) setManifest(m)

        // Load each configured integration's cache
        for (const config of integrationConfigs) {
            if (!config.configured) continue
            const snapshot = await window.electronAPI?.integrationsReadCache(engagementPath, config.id)

            // ── VANTA-DEBUG ──
            if (config.id === 'vanta') {
                console.log('[VANTA-DEBUG] IntegrationPanel.loadData() vanta snapshot:', snapshot ? `sections: ${Object.keys(snapshot.sections || {})}` : 'NULL')
                console.log('[VANTA-DEBUG] IntegrationPanel.loadData() vanta controls:', snapshot?.sections?.controls ? 'PRESENT' : 'MISSING')
            }
            // ── END VANTA-DEBUG ──

            if (!snapshot?.sections) continue

            switch (config.id) {
                case 'amomitto_jira':
                    setDeliveryData(snapshot.sections.delivery)
                    break
                case 'client_jira':
                case 'client_linear':
                    if (snapshot.sections.remediation) setRemediationData(snapshot.sections.remediation)
                    if (snapshot.sections.isms_ops) setIsmsData(snapshot.sections.isms_ops)
                    break
                case 'vanta':
                    console.log('[VANTA-DEBUG] IntegrationPanel.loadData() SETTING controlsData:', !!snapshot.sections.controls)
                    setControlsData(snapshot.sections.controls)
                    break
            }
        }
    }

    useEffect(() => {
        if (open) loadData()
    }, [open, engagementPath])

    const handleSyncAll = async () => {
        if (syncing || !engagementPath) return
        setSyncing(true)
        const syncStart = Date.now()
        trackIntegrationSyncTriggered(integrationConfigs.filter(c => c.configured).length, engagementPath)
        let hadError = false
        try {
            await window.electronAPI?.integrationsSyncAll(engagementPath)
            await loadData()
        } catch {
            hadError = true
        }
        trackIntegrationSyncCompleted(
            integrationConfigs.filter(c => c.configured).length,
            Date.now() - syncStart,
            hadError,
        )
        setSyncing(false)
    }

    const handleSyncDelivery = async () => {
        if (!engagementPath) return
        await window.electronAPI?.integrationsSyncOne(engagementPath, 'amomitto_jira')
        await loadData()
    }

    // Determine PM source label
    const pmSource = integrationConfigs.find(c => c.id === 'client_jira' && c.configured)
        ? 'Client Jira'
        : integrationConfigs.find(c => c.id === 'client_linear' && c.configured)
            ? 'Client Linear'
            : ''

    // Find latest sync time
    const latestSync = manifest ? Object.values(manifest.last_sync).filter(Boolean).sort().pop() : null

    if (!open) return null

    return (
        <div className="integration-panel-overlay" onClick={onClose}>
            <div className="integration-panel" onClick={e => e.stopPropagation()}>
                {/* Header */}
                <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.06]">
                    <div>
                        <div className="text-[13px] font-semibold text-text-primary">{clientName} Integrations</div>
                        <div className="text-[10px] text-text-tertiary">
                            Last synced: {timeAgo(latestSync ?? null)}
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            className="text-[10px] px-2.5 py-1 rounded bg-white/[0.04] text-text-secondary hover:bg-white/[0.08] border border-white/[0.06] transition-colors"
                            onClick={handleSyncAll}
                            disabled={syncing}
                        >
                            {syncing ? 'Syncing…' : 'Sync All'}
                        </button>
                        <button
                            className="text-text-tertiary hover:text-text-secondary text-[16px] leading-none"
                            onClick={onClose}
                        >×</button>
                    </div>
                </div>

                {/* Sections */}
                <div className="flex-1 overflow-y-auto px-4 py-3 space-y-1 integration-panel-scroll">
                    {deliveryData && (
                        <DeliverySection
                            data={deliveryData}
                            engagementPath={engagementPath}
                            onSync={handleSyncDelivery}
                        />
                    )}

                    {remediationData && (
                        <RemediationSection data={remediationData} source={pmSource} />
                    )}

                    {ismsData && (
                        <ISMSOperationsSection data={ismsData} source={pmSource} />
                    )}

                    {controlsData && (
                        <ControlsSection data={controlsData} />
                    )}

                    {!deliveryData && !remediationData && !ismsData && !controlsData && (
                        <div className="flex flex-col items-center justify-center py-16 text-center">
                            <div className="text-[32px] mb-3 opacity-30">⚡</div>
                            <div className="text-[13px] text-text-secondary mb-1">No integration data yet</div>
                            <div className="text-[11px] text-text-tertiary mb-4">
                                Configure credentials in your engagement's .env file,<br />
                                then click Sync All to pull data.
                            </div>
                            <button
                                className="text-[11px] bg-accent/20 text-accent px-4 py-1.5 rounded hover:bg-accent/30 transition-colors"
                                onClick={handleSyncAll}
                                disabled={syncing}
                            >
                                {syncing ? 'Syncing…' : 'Sync All'}
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    )
}

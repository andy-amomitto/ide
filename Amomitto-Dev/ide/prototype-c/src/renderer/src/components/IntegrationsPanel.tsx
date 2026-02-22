const integrations = [
    { name: 'Vanta', abbr: 'V', connected: true, color: '#6366f1' },
    { name: 'AWS', abbr: 'AWS', connected: true, color: '#f59e0b' },
    { name: 'Google Admin', abbr: 'G', connected: false, color: '#4285f4' },
    { name: 'GitHub', abbr: 'gh', connected: true, color: '#e5e7eb' },
    { name: 'GCP', abbr: 'GCP', connected: false, color: '#34a853' },
    { name: 'Okta', abbr: 'Ok', connected: false, color: '#00297a' },
];

export default function IntegrationsPanel() {
    return (
        <div className="glass-panel-flat shrink-0">
            <div className="flex items-center justify-between px-3 py-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-text-tertiary">
                    Integrations
                </span>
            </div>
            <div className="flex items-center gap-1.5 px-3 pb-2">
                {integrations.map(i => (
                    <div
                        key={i.name}
                        className="relative w-7 h-7 rounded-md flex items-center justify-center cursor-pointer hover:bg-white/[0.08] transition-colors"
                        style={{ background: 'rgba(255,255,255,0.04)' }}
                        title={`${i.name} — ${i.connected ? 'Connected' : 'Disconnected'}`}
                    >
                        <span
                            className="text-[9px] font-bold"
                            style={{ color: i.color }}
                        >
                            {i.abbr}
                        </span>
                        <span
                            className="absolute bottom-0.5 right-0.5 w-1.5 h-1.5 rounded-full"
                            style={{
                                background: i.connected ? '#22c55e' : 'rgba(255,255,255,0.2)',
                            }}
                        />
                    </div>
                ))}
            </div>
        </div>
    );
}

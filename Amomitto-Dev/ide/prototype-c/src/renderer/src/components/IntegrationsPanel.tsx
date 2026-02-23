const integrations = [
    { name: 'Vanta', icon: '🛡️', connected: true },
    { name: 'AWS', icon: '☁️', connected: true },
    { name: 'Google', icon: '🔍', connected: false },
    { name: 'GitHub', icon: '🐙', connected: true },
    { name: 'GCP', icon: '🌐', connected: false },
    { name: 'Okta', icon: '🔑', connected: false },
    { name: 'Jira', icon: '📋', connected: true },
    { name: 'Slack', icon: '💬', connected: false },
];

export default function IntegrationsPanel() {
    return (
        <div className="shrink-0 border-t border-white/[0.06] px-3 py-2">
            <div className="flex items-center gap-2">
                {integrations.map(i => (
                    <span
                        key={i.name}
                        className="text-[14px] cursor-pointer transition-opacity"
                        style={{ opacity: i.connected ? 1 : 0.2 }}
                        title={`${i.name} — ${i.connected ? 'Connected' : 'Inactive'}`}
                    >
                        {i.icon}
                    </span>
                ))}
            </div>
        </div>
    );
}

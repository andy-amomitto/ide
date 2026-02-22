

interface Props {
    open: boolean;
    onClose: () => void;
    onSelect: (policyType: string) => void;
}

const POLICY_TYPES = [
    { id: 'access-control', label: 'Access Control Policy', icon: '🔐', desc: 'Logical & physical access, authentication, authorization' },
    { id: 'information-security', label: 'Information Security Policy', icon: '🛡️', desc: 'Data classification, handling, protection requirements' },
    { id: 'acceptable-use', label: 'Acceptable Use Policy', icon: '📋', desc: 'Permitted use of systems, devices, and company resources' },
    { id: 'vendor-management', label: 'Vendor Management Policy', icon: '🤝', desc: 'Third-party risk assessment, due diligence, monitoring' },
];

export default function PolicyPicker({ open, onClose, onSelect }: Props) {
    if (!open) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center" onClick={onClose}>
            <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
            <div
                className="relative glass-panel w-[420px] overflow-hidden flex flex-col"
                onClick={e => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.06]">
                    <div className="flex items-center gap-2">
                        <span className="text-[14px]">📝</span>
                        <span className="text-[13px] font-semibold text-white">Select Policy Type</span>
                    </div>
                    <button
                        onClick={onClose}
                        className="text-text-tertiary hover:text-white transition-colors text-[14px]"
                    >
                        ✕
                    </button>
                </div>

                {/* Policy type grid */}
                <div className="p-4 space-y-2">
                    {POLICY_TYPES.map(policy => (
                        <button
                            key={policy.id}
                            onClick={() => {
                                onSelect(policy.id);
                                onClose();
                            }}
                            className="w-full text-left glass-card px-4 py-3.5 hover:bg-white/[0.08] transition-all cursor-pointer group"
                        >
                            <div className="flex items-center gap-2 mb-1">
                                <span className="text-[14px]">{policy.icon}</span>
                                <span className="text-[12px] font-medium text-white group-hover:text-accent transition-colors">
                                    {policy.label}
                                </span>
                            </div>
                            <p className="text-[11px] text-text-tertiary leading-relaxed pl-6">
                                {policy.desc}
                            </p>
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
}

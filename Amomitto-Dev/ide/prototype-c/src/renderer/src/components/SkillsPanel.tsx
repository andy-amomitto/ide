import { useState, useEffect } from 'react';
import { api, type Manifest, type Skill } from '../api';

interface Props {
    manifest: Manifest | null;
    onRefresh: () => void;
}

export default function SkillsPanel({ manifest, onRefresh }: Props) {
    const [skills, setSkills] = useState<Skill[]>([]);
    const [showPicker, setShowPicker] = useState(false);
    const [search, setSearch] = useState('');
    const [loading, setLoading] = useState<string | null>(null);

    useEffect(() => {
        api.getSkills().then(r => setSkills(r.skills)).catch(() => { });
    }, []);

    const loadedSkills = manifest?.skills_loaded || [];

    const loadSkill = async (id: string) => {
        setLoading(id);
        try {
            await api.loadSkill(id);
            onRefresh();
        } finally {
            setLoading(null);
        }
    };

    const filteredSkills = skills.filter(s =>
        s.id.toLowerCase().includes(search.toLowerCase()) ||
        s.name.toLowerCase().includes(search.toLowerCase()) ||
        s.description.toLowerCase().includes(search.toLowerCase())
    );

    return (
        <div className="glass-panel w-60 shrink-0 flex flex-col overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.06]">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary">
                    Skills ({loadedSkills.length})
                </span>
            </div>

            {/* Loaded Skills */}
            <div className="flex-1 overflow-y-auto px-3 py-2 space-y-2">
                {loadedSkills.length === 0 && (
                    <p className="text-[12px] text-text-tertiary italic py-4 text-center">
                        No skills loaded
                    </p>
                )}
                {loadedSkills.map(id => {
                    const skill = skills.find(s => s.id === id);
                    return (
                        <div key={id} className="glass-card px-3 py-2.5">
                            <div className="flex items-center justify-between">
                                <span className="text-[13px] font-medium text-white truncate">
                                    {skill?.name || id}
                                </span>
                                <span className="text-[10px] text-text-tertiary font-mono ml-2 shrink-0">
                                    {skill ? `${(skill.token_count / 1000).toFixed(1)}k` : ''}
                                </span>
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* Load Skill Button */}
            <div className="px-3 pb-3">
                <button
                    onClick={() => setShowPicker(true)}
                    className="glass-button w-full py-2 text-[12px] font-medium"
                >
                    + Load Skill
                </button>
            </div>

            {/* Skill Picker Modal */}
            {showPicker && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
                    <div className="glass-panel w-[520px] max-h-[70vh] flex flex-col overflow-hidden">
                        {/* Modal Header */}
                        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.06]">
                            <span className="text-[14px] font-semibold text-white">Load Skill</span>
                            <button
                                onClick={() => { setShowPicker(false); setSearch(''); }}
                                className="text-text-tertiary hover:text-white transition-colors text-lg"
                            >
                                ✕
                            </button>
                        </div>

                        {/* Search */}
                        <div className="px-5 py-3">
                            <input
                                type="text"
                                value={search}
                                onChange={e => setSearch(e.target.value)}
                                placeholder="Search skills..."
                                className="glass-input w-full px-4 py-2.5 text-[13px]"
                                autoFocus
                            />
                        </div>

                        {/* Skill List */}
                        <div className="flex-1 overflow-y-auto px-5 pb-4 space-y-1.5">
                            {filteredSkills.map(skill => {
                                const isLoaded = loadedSkills.includes(skill.id);
                                return (
                                    <button
                                        key={skill.id}
                                        onClick={() => {
                                            if (!isLoaded) {
                                                loadSkill(skill.id);
                                                setShowPicker(false);
                                                setSearch('');
                                            }
                                        }}
                                        disabled={isLoaded || loading === skill.id}
                                        className={`w-full text-left glass-card px-4 py-3 ${isLoaded ? 'opacity-40' : 'cursor-pointer'
                                            }`}
                                    >
                                        <div className="flex items-center justify-between">
                                            <span className="text-[13px] font-medium text-white">
                                                {skill.name}
                                            </span>
                                            <span className="text-[10px] text-text-tertiary font-mono">
                                                {(skill.token_count / 1000).toFixed(1)}k tokens
                                            </span>
                                        </div>
                                        <p className="text-[11px] text-text-secondary mt-1 line-clamp-2">
                                            {skill.description}
                                        </p>
                                        {isLoaded && (
                                            <span className="text-[10px] text-accent mt-1 inline-block">✓ Loaded</span>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

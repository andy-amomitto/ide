import { useState, useEffect, useRef } from 'react';

interface EngagementInfo {
    client_name: string;
    framework: string;
    phase: string;
    tenant_id: string;
    engagement_path: string;
    priorities?: string[];
}

interface Props {
    engagements: EngagementInfo[];
    activePath: string;
    onSwitch: (path: string) => void;
    onOpenPicker: () => void;
}

/** Deterministic hue from string — gives each client a unique color. */
function nameToHue(name: string): number {
    let hash = 0;
    for (let i = 0; i < name.length; i++) {
        hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }
    return Math.abs(hash) % 360;
}

/** Extract 2-letter initials from client name. */
function getInitials(name: string): string {
    const words = name.replace(/[^a-zA-Z\s]/g, '').trim().split(/\s+/);
    if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
    return name.slice(0, 2).toUpperCase();
}

function phaseLabel(phase: string): string {
    return phase.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

export default function EngagementRail({ engagements, activePath, onSwitch, onOpenPicker }: Props) {
    const [tooltip, setTooltip] = useState<{ info: EngagementInfo; y: number } | null>(null);
    const tooltipTimer = useRef<ReturnType<typeof setTimeout>>(null);
    const railRef = useRef<HTMLDivElement>(null);

    // Dismiss tooltip on scroll
    useEffect(() => {
        const el = railRef.current;
        if (!el) return;
        const dismiss = () => setTooltip(null);
        el.addEventListener('scroll', dismiss);
        return () => el.removeEventListener('scroll', dismiss);
    }, []);

    const handleMouseEnter = (info: EngagementInfo, e: React.MouseEvent) => {
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
        if (tooltipTimer.current) clearTimeout(tooltipTimer.current);
        tooltipTimer.current = setTimeout(() => {
            setTooltip({ info, y: rect.top + rect.height / 2 });
        }, 400);
    };

    const handleMouseLeave = () => {
        if (tooltipTimer.current) clearTimeout(tooltipTimer.current);
        setTooltip(null);
    };

    return (
        <div className="engagement-rail" ref={railRef}>
            {/* macOS traffic light spacer */}
            <div className="h-8 shrink-0" />

            {/* Client avatars */}
            <div className="flex flex-col items-center gap-2 flex-1 overflow-y-auto py-2 scrollbar-hide">
                {engagements.map(eng => {
                    const isActive = eng.engagement_path === activePath;
                    const hue = nameToHue(eng.client_name);

                    return (
                        <button
                            key={eng.engagement_path}
                            className={`engagement-avatar group ${isActive ? 'engagement-avatar-active' : ''}`}
                            onClick={() => onSwitch(eng.engagement_path)}
                            onMouseEnter={e => handleMouseEnter(eng, e)}
                            onMouseLeave={handleMouseLeave}
                            style={{
                                backgroundColor: isActive
                                    ? `hsla(${hue}, 50%, 45%, 0.35)`
                                    : `hsla(${hue}, 30%, 35%, 0.2)`,
                            }}
                            title=""
                        >
                            {/* Active indicator bar */}
                            {isActive && <div className="engagement-active-bar" />}

                            <span
                                className="text-[13px] font-semibold select-none"
                                style={{
                                    color: isActive
                                        ? `hsl(${hue}, 60%, 75%)`
                                        : `hsl(${hue}, 25%, 60%)`,
                                }}
                            >
                                {getInitials(eng.client_name)}
                            </span>
                        </button>
                    );
                })}
            </div>

            {/* Add workspace button */}
            <div className="flex flex-col items-center pb-3 pt-2 shrink-0">
                <button
                    className="engagement-avatar-add"
                    onClick={onOpenPicker}
                    title="Open engagement folder"
                >
                    <span className="text-[16px] leading-none">+</span>
                </button>
            </div>

            {/* Tooltip */}
            {tooltip && (
                <div
                    className="engagement-tooltip"
                    style={{ top: tooltip.y }}
                >
                    <div className="text-[12px] font-semibold text-white">
                        {tooltip.info.client_name}
                    </div>
                    <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="pill-badge pill-badge-blue text-[9px] py-0 px-1.5 uppercase tracking-wider">
                            {tooltip.info.framework}
                        </span>
                        <span className="text-[10px] text-text-tertiary">
                            {phaseLabel(tooltip.info.phase)}
                        </span>
                    </div>
                    {tooltip.info.priorities && tooltip.info.priorities.length > 0 && (
                        <div className="mt-1.5 pt-1.5 border-t border-white/[0.08]">
                            {tooltip.info.priorities.slice(0, 2).map((p, i) => (
                                <div key={i} className="text-[10px] text-text-secondary leading-tight">
                                    → {p}
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

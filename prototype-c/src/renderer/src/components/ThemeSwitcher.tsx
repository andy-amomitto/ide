import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

const THEMES = [
    { id: 'midnight', name: 'Midnight' },
    { id: 'slate', name: 'Slate' },
    { id: 'ember', name: 'Ember' },
];

function getStoredTheme(): string {
    try { return localStorage.getItem('amomitto-theme') || 'midnight'; }
    catch { return 'midnight'; }
}

function applyTheme(themeId: string) {
    document.documentElement.setAttribute('data-theme', themeId);
    try { localStorage.setItem('amomitto-theme', themeId); } catch { }
}

export default function ThemeSwitcher() {
    const [current, setCurrent] = useState(getStoredTheme);
    const [open, setOpen] = useState(false);
    const btnRef = useRef<HTMLButtonElement>(null);
    const [pos, setPos] = useState({ top: 0, left: 0 });

    useEffect(() => { applyTheme(current); }, [current]);

    // Position dropdown when opening
    useEffect(() => {
        if (open && btnRef.current) {
            const rect = btnRef.current.getBoundingClientRect();
            setPos({ top: rect.bottom + 4, left: rect.left });
        }
    }, [open]);

    // Close on any click outside
    useEffect(() => {
        if (!open) return;
        const close = () => setOpen(false);
        // Delay so the opening click doesn't immediately close
        const timer = setTimeout(() => document.addEventListener('click', close), 50);
        return () => { clearTimeout(timer); document.removeEventListener('click', close); };
    }, [open]);

    const activeName = THEMES.find(t => t.id === current)?.name || 'Midnight';

    return (
        <>
            <button
                ref={btnRef}
                onClick={() => setOpen(v => !v)}
                className="text-[11px] text-text-secondary hover:text-text-primary transition-colors px-1.5 py-0.5"
                title="Switch theme"
            >
                {activeName} ▾
            </button>

            {open && createPortal(
                <div
                    style={{
                        position: 'fixed',
                        top: pos.top,
                        left: pos.left,
                        zIndex: 99999,
                        background: 'rgb(28, 28, 36)',
                        border: '1px solid rgba(255,255,255,0.1)',
                        borderRadius: 8,
                        padding: '4px 0',
                        minWidth: 120,
                        boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
                    }}
                >
                    {THEMES.map(theme => (
                        <div
                            key={theme.id}
                            onClick={(e) => {
                                e.stopPropagation();
                                setCurrent(theme.id);
                                setOpen(false);
                            }}
                            style={{
                                padding: '6px 14px',
                                fontSize: 11,
                                cursor: 'pointer',
                                color: current === theme.id ? '#fff' : 'rgba(255,255,255,0.55)',
                                background: current === theme.id ? 'rgba(255,255,255,0.08)' : 'transparent',
                            }}
                            onMouseEnter={e => {
                                if (current !== theme.id) {
                                    e.currentTarget.style.background = 'rgba(255,255,255,0.05)';
                                    e.currentTarget.style.color = '#fff';
                                }
                            }}
                            onMouseLeave={e => {
                                if (current !== theme.id) {
                                    e.currentTarget.style.background = 'transparent';
                                    e.currentTarget.style.color = 'rgba(255,255,255,0.55)';
                                }
                            }}
                        >
                            {theme.name}
                        </div>
                    ))}
                </div>,
                document.body
            )}
        </>
    );
}

import { useRef, useEffect, useCallback } from 'react';

interface Props {
    tenantId: string;
}

export default function NotebookLMTab({ tenantId }: Props) {
    const containerRef = useRef<HTMLDivElement>(null);
    const api = window.electronAPI;

    const updateViewBounds = useCallback(() => {
        if (!containerRef.current || !api) return;
        const rect = containerRef.current.getBoundingClientRect();
        api.notebookLMShow(tenantId, {
            x: Math.round(rect.x),
            y: Math.round(rect.y),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
        });
    }, [tenantId, api]);

    useEffect(() => {
        updateViewBounds();
        window.addEventListener('resize', updateViewBounds);
        return () => {
            window.removeEventListener('resize', updateViewBounds);
            api?.notebookLMHide(tenantId);
        };
    }, [updateViewBounds, tenantId, api]);

    if (!api) {
        return (
            <div className="flex-1 flex flex-col overflow-hidden">
                <div className="glass-panel flex-1 flex items-center justify-center">
                    <div className="text-center opacity-40">
                        <p className="text-[14px] text-text-secondary">NotebookLM</p>
                        <p className="text-[12px] text-text-tertiary mt-1">
                            Available in Electron desktop app
                        </p>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="flex-1 flex flex-col overflow-hidden">
            <div
                ref={containerRef}
                className="flex-1 relative"
                style={{ minHeight: 0 }}
            >
                <div className="absolute inset-0 flex items-center justify-center bg-black/20 rounded-xl">
                    <span className="text-[12px] text-text-tertiary">Loading NotebookLM...</span>
                </div>
            </div>
        </div>
    );
}

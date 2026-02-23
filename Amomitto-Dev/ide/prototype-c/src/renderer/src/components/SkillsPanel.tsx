import { useState, useEffect } from 'react';
import { api, type Manifest, type Skill } from '../api';

interface FileTreeNode {
    name: string;
    path: string;
    type: 'file' | 'directory';
    children?: FileTreeNode[];
}

interface Props {
    manifest: Manifest | null;
    onRefresh: () => void;
    onSelectDoc: (doc: string) => void;
    folderTree?: FileTreeNode[];
    engagementPath?: string;
}

// ─── File Tree Node ──────────────────────────────────────────────────────────

function getFileColor(name: string): string {
    const ext = name.split('.').pop()?.toLowerCase() || '';
    if (ext === 'pdf') return '#f87171';
    if (ext === 'md') return '#60a5fa';
    if (ext === 'docx') return '#3b82f6';
    if (ext === 'xlsx' || ext === 'csv') return '#4ade80';
    if (ext === 'txt') return '#9ca3af';
    if (['tf', 'ts', 'js', 'py', 'sh'].includes(ext)) return '#a78bfa';
    if (['yaml', 'yml', 'json'].includes(ext)) return '#fbbf24';
    return '#6b7280';
}

function FolderTreeView({ nodes, depth, selectedFile, onSelect, renamingPath, renameValue, onRenameStart, onRenameChange, onRenameCommit, onRenameCancel, newFileDir, newFileName, onNewFileChange, onNewFileCommit, onNewFileCancel }: {
    nodes: FileTreeNode[];
    depth: number;
    selectedFile: string | null;
    onSelect: (path: string) => void;
    renamingPath: string | null;
    renameValue: string;
    onRenameStart: (path: string, name: string) => void;
    onRenameChange: (val: string) => void;
    onRenameCommit: () => void;
    onRenameCancel: () => void;
    newFileDir: string | null;
    newFileName: string;
    onNewFileChange: (val: string) => void;
    onNewFileCommit: () => void;
    onNewFileCancel: () => void;
}) {
    const [expanded, setExpanded] = useState<Record<string, boolean>>({});

    return (
        <>
            {nodes.map(node => {
                if (node.type === 'directory') {
                    const isOpen = expanded[node.path] ?? (depth === 0);
                    return (
                        <div key={node.path}>
                            <div
                                className="flex items-center h-[22px] cursor-pointer hover:bg-white/[0.06] transition-colors"
                                style={{ paddingLeft: `${8 + depth * 14}px` }}
                                onClick={() => setExpanded(prev => ({ ...prev, [node.path]: !isOpen }))}
                            >
                                <span className="text-[10px] text-text-tertiary mr-1.5 w-3 text-center">
                                    {isOpen ? '▾' : '▸'}
                                </span>
                                <span className="text-[10px] opacity-50 mr-1.5">📁</span>
                                <span className="text-[11px] text-text-secondary truncate" style={{ fontFamily: '-apple-system, BlinkMacSystemFont, monospace' }}>
                                    {node.name}
                                </span>
                            </div>
                            {isOpen && node.children && (
                                <FolderTreeView
                                    nodes={node.children}
                                    depth={depth + 1}
                                    selectedFile={selectedFile}
                                    onSelect={onSelect}
                                    renamingPath={renamingPath}
                                    renameValue={renameValue}
                                    onRenameStart={onRenameStart}
                                    onRenameChange={onRenameChange}
                                    onRenameCommit={onRenameCommit}
                                    onRenameCancel={onRenameCancel}
                                    newFileDir={newFileDir}
                                    newFileName={newFileName}
                                    onNewFileChange={onNewFileChange}
                                    onNewFileCommit={onNewFileCommit}
                                    onNewFileCancel={onNewFileCancel}
                                />
                            )}
                        </div>
                    );
                }

                // File node — inline rename mode
                if (renamingPath === node.path) {
                    return (
                        <div key={node.path} className="flex items-center h-[22px]" style={{ paddingLeft: `${8 + depth * 14 + 16}px` }}>
                            <span className="w-2 h-2 rounded-full shrink-0 mr-2" style={{ background: getFileColor(node.name) }} />
                            <input
                                autoFocus
                                value={renameValue}
                                onChange={e => onRenameChange(e.target.value)}
                                onKeyDown={e => { if (e.key === 'Enter') onRenameCommit(); if (e.key === 'Escape') onRenameCancel(); }}
                                onBlur={onRenameCommit}
                                className="bg-transparent text-[11px] text-white outline-none border-b border-accent w-full"
                                style={{ fontFamily: '-apple-system, BlinkMacSystemFont, monospace' }}
                            />
                        </div>
                    );
                }

                const isSelected = selectedFile === node.path;
                return (
                    <div
                        key={node.path}
                        className="flex items-center h-[22px] cursor-pointer transition-colors"
                        style={{
                            paddingLeft: `${8 + depth * 14 + 16}px`,
                            background: isSelected ? 'rgba(74, 158, 255, 0.15)' : undefined,
                            borderLeft: isSelected ? '2px solid #4a9eff' : '2px solid transparent',
                        }}
                        onMouseEnter={e => (e.currentTarget.style.background = isSelected ? 'rgba(74,158,255,0.15)' : 'rgba(255,255,255,0.06)')}
                        onMouseLeave={e => (e.currentTarget.style.background = isSelected ? 'rgba(74,158,255,0.15)' : '')}
                        onClick={() => onSelect(node.path)}
                        onDoubleClick={() => onRenameStart(node.path, node.name)}
                        title={node.path}
                    >
                        <span
                            className="w-2 h-2 rounded-full shrink-0 mr-2"
                            style={{ background: getFileColor(node.name) }}
                        />
                        <span className="text-[11px] text-text-primary truncate" style={{ fontFamily: '-apple-system, BlinkMacSystemFont, monospace' }}>
                            {node.name}
                        </span>
                    </div>
                );
            })}
            {/* Inline new file input — appears at this depth when newFileDir matches parent */}
            {newFileDir && depth === 0 && (
                <div className="flex items-center h-[22px]" style={{ paddingLeft: `${8 + depth * 14 + 16}px` }}>
                    <span className="w-2 h-2 rounded-full shrink-0 mr-2" style={{ background: '#4a9eff' }} />
                    <input
                        autoFocus
                        value={newFileName}
                        onChange={e => onNewFileChange(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') onNewFileCommit(); if (e.key === 'Escape') onNewFileCancel(); }}
                        onBlur={() => { if (newFileName.trim()) onNewFileCommit(); else onNewFileCancel(); }}
                        placeholder="filename.md"
                        className="bg-transparent text-[11px] text-white outline-none border-b border-accent w-full placeholder:text-text-tertiary"
                        style={{ fontFamily: '-apple-system, BlinkMacSystemFont, monospace' }}
                    />
                </div>
            )}
        </>
    );
}

// ─── Skills Panel ────────────────────────────────────────────────────────────

export default function SkillsPanel({ manifest, onRefresh, onSelectDoc, folderTree, engagementPath }: Props) {
    const [skills, setSkills] = useState<Skill[]>([]);
    const [showPicker, setShowPicker] = useState(false);
    const [search, setSearch] = useState('');
    const [loading, setLoading] = useState<string | null>(null);
    const [dragOver, setDragOver] = useState(false);
    const [selectedFile, setSelectedFile] = useState<string | null>(null);
    const [contextMenu, setContextMenu] = useState<{ x: number; y: number; doc: string } | null>(null);

    useEffect(() => {
        api.getSkills().then(r => setSkills(r.skills)).catch(() => { });
    }, []);

    const [renamingPath, setRenamingPath] = useState<string | null>(null);
    const [renameValue, setRenameValue] = useState('');
    const [newFileDir, setNewFileDir] = useState<string | null>(null);
    const [newFileName, setNewFileName] = useState('');

    const handleRenameCommit = async () => {
        if (!renamingPath || !renameValue.trim()) { setRenamingPath(null); return; }
        const dir = renamingPath.replace(/\/[^/]+$/, '');
        const newPath = `${dir}/${renameValue.trim()}`;
        if (newPath !== renamingPath) {
            await window.electronAPI?.renameFile(renamingPath, newPath);
            onRefresh();
        }
        setRenamingPath(null);
    };

    const handleNewFileCommit = async () => {
        if (!newFileDir || !newFileName.trim()) { setNewFileDir(null); setNewFileName(''); return; }
        const fullPath = `${newFileDir}/${newFileName.trim()}`;
        await window.electronAPI?.writeTextFile(fullPath, '');
        setNewFileDir(null);
        setNewFileName('');
        onRefresh();
        setTimeout(() => onSelectDoc(fullPath), 300);
    };

    // ... (rest of component continues below)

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

    // Drag-drop handler for documents
    const handleDrop = async (e: React.DragEvent) => {
        e.preventDefault();
        setDragOver(false);
        const files = Array.from(e.dataTransfer.files);
        for (const file of files) {
            await api.addDoc(file.path);
        }
        if (files.length > 0) onRefresh();
    };

    return (
        <div className="glass-panel flex-1 flex flex-col overflow-hidden">
            {/* Skills Section */}
            <div className="flex items-center justify-between px-3 py-2 border-b border-white/[0.06]">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-text-tertiary">
                    Skills ({loadedSkills.length})
                </span>
                <button
                    onClick={() => setShowPicker(true)}
                    className="text-[10px] text-accent hover:text-white transition-colors"
                    title="Load skill"
                >
                    +
                </button>
            </div>

            {/* Compact skill rows — 28px each */}
            <div className="overflow-y-auto">
                {loadedSkills.length === 0 && (
                    <p className="text-[11px] text-text-tertiary italic py-3 text-center">
                        No skills loaded
                    </p>
                )}
                {loadedSkills.map(id => {
                    const skill = skills.find(s => s.id === id);
                    return (
                        <div
                            key={id}
                            className="group flex items-center justify-between px-3 h-7 hover:bg-white/[0.04] transition-colors cursor-default"
                        >
                            <span className="text-[12px] text-text-primary truncate">
                                {skill?.name || id}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                                <span className="text-[10px] text-text-tertiary font-mono">
                                    {skill ? `${(skill.token_count / 1000).toFixed(1)}k` : ''}
                                </span>
                                <button
                                    onClick={async () => {
                                        await api.unloadSkill(id);
                                        onRefresh();
                                    }}
                                    className="text-text-tertiary hover:text-red-400 transition-colors text-[10px] opacity-0 group-hover:opacity-100 w-4 text-center"
                                    title="Remove skill"
                                >
                                    ✕
                                </button>
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* Documents — VS Code-style file tree */}
            <div className="border-t border-white/[0.06] flex flex-col flex-1 min-h-0 overflow-hidden">
                {/* Toolbar row */}
                <div className="flex items-center justify-between px-3 h-6">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-text-tertiary">
                        Documents ({manifest?.docs_in_scope?.length || 0})
                    </span>
                    <div className="flex items-center gap-1">
                        <button
                            onClick={() => {
                                const root = engagementPath || '';
                                if (!root) return;
                                setNewFileDir(root);
                                setNewFileName('');
                            }}
                            className="w-4 h-4 flex items-center justify-center text-text-tertiary hover:text-text-primary transition-colors text-[11px] leading-none"
                            title="New file"
                        >
                            📄
                        </button>
                        <button
                            onClick={onRefresh}
                            className="w-4 h-4 flex items-center justify-center text-text-tertiary hover:text-text-primary transition-colors text-[11px] leading-none"
                            title="Refresh"
                        >
                            ⟳
                        </button>
                    </div>
                </div>

                {/* File tree */}
                <div
                    className={`overflow-y-auto flex-1 ${dragOver ? 'bg-accent/[0.08] ring-1 ring-inset ring-accent/20' : ''}`}
                    onDragOver={e => { e.preventDefault(); setDragOver(true); }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={handleDrop}
                    onClick={() => setContextMenu(null)}
                >
                    {/* Folder tree from engagement scan */}
                    {folderTree && folderTree.length > 0 ? (
                        <FolderTreeView
                            nodes={folderTree}
                            depth={0}
                            selectedFile={selectedFile}
                            onSelect={(path) => {
                                setSelectedFile(path);
                                onSelectDoc(path);
                            }}
                            renamingPath={renamingPath}
                            renameValue={renameValue}
                            onRenameStart={(path, name) => { setRenamingPath(path); setRenameValue(name); }}
                            onRenameChange={setRenameValue}
                            onRenameCommit={handleRenameCommit}
                            onRenameCancel={() => setRenamingPath(null)}
                            newFileDir={newFileDir}
                            newFileName={newFileName}
                            onNewFileChange={setNewFileName}
                            onNewFileCommit={handleNewFileCommit}
                            onNewFileCancel={() => { setNewFileDir(null); setNewFileName(''); }}
                        />
                    ) : (
                        <>
                            {(!manifest?.docs_in_scope || manifest.docs_in_scope.length === 0) && (
                                <p className="text-[10px] text-text-tertiary italic py-3 text-center font-mono">
                                    {dragOver ? 'Drop to add' : 'Drop files or click +'}
                                </p>
                            )}
                            {manifest?.docs_in_scope?.map(doc => {
                                const filename = doc.split('/').pop() || doc;
                                const isSelected = selectedFile === doc;
                                return (
                                    <div
                                        key={doc}
                                        className="flex items-center h-[22px] px-3 cursor-pointer transition-colors"
                                        style={{
                                            background: isSelected ? 'rgba(74, 158, 255, 0.15)' : undefined,
                                            borderLeft: isSelected ? '2px solid #4a9eff' : '2px solid transparent',
                                        }}
                                        onMouseEnter={e => (e.currentTarget.style.background = isSelected ? 'rgba(74,158,255,0.15)' : 'rgba(255,255,255,0.06)')}
                                        onMouseLeave={e => (e.currentTarget.style.background = isSelected ? 'rgba(74,158,255,0.15)' : '')}
                                        onClick={() => {
                                            setSelectedFile(doc);
                                            onSelectDoc(doc);
                                        }}
                                        title={doc}
                                    >
                                        <span className="w-2 h-2 rounded-full shrink-0 mr-2" style={{ background: getFileColor(filename) }} />
                                        <span className="text-[11px] text-text-primary truncate" style={{ fontFamily: '-apple-system, BlinkMacSystemFont, monospace' }}>
                                            {filename}
                                        </span>
                                    </div>
                                );
                            })}
                        </>
                    )}
                </div>
            </div>

            {/* Context menu */}
            {contextMenu && (
                <div
                    className="fixed z-50 py-1 min-w-[160px] rounded-lg shadow-xl"
                    style={{
                        left: contextMenu.x,
                        top: contextMenu.y,
                        background: 'rgba(30, 30, 30, 0.98)',
                        border: '1px solid rgba(255,255,255,0.12)',
                        backdropFilter: 'blur(20px)',
                    }}
                    onClick={() => setContextMenu(null)}
                >
                    {[
                        { label: 'Open in canvas', action: () => onSelectDoc(contextMenu.doc) },
                        { label: 'Remove from context', action: async () => { await api.removeDoc(contextMenu.doc); onRefresh(); } },
                        { label: 'Copy path', action: () => navigator.clipboard.writeText(contextMenu.doc) },
                        { label: 'Reveal in Finder', action: () => window.electronAPI?.browserNavigate?.('', `file://${contextMenu.doc}`) },
                    ].map((item, i) => (
                        <button
                            key={i}
                            onClick={item.action}
                            className="w-full text-left px-3 h-[26px] flex items-center text-[11px] text-text-primary hover:bg-white/[0.08] transition-colors"
                            style={{ fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif' }}
                        >
                            {item.label}
                        </button>
                    ))}
                </div>
            )}

            {/* Skill Picker Modal */}
            {showPicker && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
                    <div className="glass-panel w-[520px] max-h-[70vh] flex flex-col overflow-hidden">
                        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.06]">
                            <span className="text-[14px] font-semibold text-white">Load Skill</span>
                            <button
                                onClick={() => { setShowPicker(false); setSearch(''); }}
                                className="text-text-tertiary hover:text-white transition-colors text-lg"
                            >
                                ✕
                            </button>
                        </div>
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
                                        className={`w-full text-left glass-card px-4 py-3 ${isLoaded ? 'opacity-40' : 'cursor-pointer'}`}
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

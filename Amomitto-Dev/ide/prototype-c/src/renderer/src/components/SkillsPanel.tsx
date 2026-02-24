import { useState } from 'react';
import { api, type Manifest } from '../api';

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

function getFileIcon(name: string): React.ReactNode {
    const ext = name.split('.').pop()?.toLowerCase() || '';
    const size = 14;

    // PDF — red document
    if (ext === 'pdf') return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className="shrink-0 mr-1.5">
            <path d="M4 1h5l4 4v9a1 1 0 01-1 1H4a1 1 0 01-1-1V2a1 1 0 011-1z" fill="#f87171" opacity="0.2" stroke="#f87171" strokeWidth="1" />
            <text x="8" y="12" textAnchor="middle" fill="#f87171" fontSize="5" fontWeight="bold" fontFamily="system-ui">PDF</text>
        </svg>
    );

    // Markdown — blue document
    if (ext === 'md') return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className="shrink-0 mr-1.5">
            <path d="M4 1h5l4 4v9a1 1 0 01-1 1H4a1 1 0 01-1-1V2a1 1 0 011-1z" fill="#60a5fa" opacity="0.2" stroke="#60a5fa" strokeWidth="1" />
            <text x="8" y="12" textAnchor="middle" fill="#60a5fa" fontSize="5.5" fontWeight="bold" fontFamily="system-ui">M↓</text>
        </svg>
    );

    // Word docs
    if (ext === 'docx' || ext === 'doc') return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className="shrink-0 mr-1.5">
            <path d="M4 1h5l4 4v9a1 1 0 01-1 1H4a1 1 0 01-1-1V2a1 1 0 011-1z" fill="#3b82f6" opacity="0.2" stroke="#3b82f6" strokeWidth="1" />
            <text x="8" y="12" textAnchor="middle" fill="#3b82f6" fontSize="5.5" fontWeight="bold" fontFamily="system-ui">W</text>
        </svg>
    );

    // Spreadsheets
    if (['xlsx', 'xls', 'csv'].includes(ext)) return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className="shrink-0 mr-1.5">
            <path d="M4 1h5l4 4v9a1 1 0 01-1 1H4a1 1 0 01-1-1V2a1 1 0 011-1z" fill="#4ade80" opacity="0.2" stroke="#4ade80" strokeWidth="1" />
            <text x="8" y="12" textAnchor="middle" fill="#4ade80" fontSize="5.5" fontWeight="bold" fontFamily="system-ui">XL</text>
        </svg>
    );

    // Config / data files
    if (['yaml', 'yml', 'json', 'toml', 'ini', 'env'].includes(ext)) return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className="shrink-0 mr-1.5">
            <path d="M4 1h5l4 4v9a1 1 0 01-1 1H4a1 1 0 01-1-1V2a1 1 0 011-1z" fill="#fbbf24" opacity="0.15" stroke="#fbbf24" strokeWidth="1" />
            <path d="M5 7h6M5 9.5h4" stroke="#fbbf24" strokeWidth="0.8" opacity="0.7" />
        </svg>
    );

    // Code files
    if (['ts', 'tsx', 'js', 'jsx', 'py', 'sh', 'bash', 'tf', 'hcl', 'css', 'html'].includes(ext)) return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className="shrink-0 mr-1.5">
            <path d="M4 1h5l4 4v9a1 1 0 01-1 1H4a1 1 0 01-1-1V2a1 1 0 011-1z" fill="#a78bfa" opacity="0.15" stroke="#a78bfa" strokeWidth="1" />
            <path d="M6 7l-2 2 2 2M10 7l2 2-2 2" stroke="#a78bfa" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" opacity="0.7" />
        </svg>
    );

    // Images
    if (['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'ico'].includes(ext)) return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className="shrink-0 mr-1.5">
            <rect x="2" y="2" width="12" height="12" rx="1.5" fill="#38bdf8" opacity="0.15" stroke="#38bdf8" strokeWidth="1" />
            <circle cx="6" cy="6" r="1.5" fill="#38bdf8" opacity="0.5" />
            <path d="M3 12l3-4 2 2 2-3 3 5" fill="#38bdf8" opacity="0.3" />
        </svg>
    );

    // Plain text
    if (ext === 'txt' || ext === 'log') return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className="shrink-0 mr-1.5">
            <path d="M4 1h5l4 4v9a1 1 0 01-1 1H4a1 1 0 01-1-1V2a1 1 0 011-1z" fill="#9ca3af" opacity="0.15" stroke="#9ca3af" strokeWidth="1" />
            <path d="M5 7h6M5 9.5h6M5 12h3" stroke="#9ca3af" strokeWidth="0.7" opacity="0.5" />
        </svg>
    );

    // Default generic file
    return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className="shrink-0 mr-1.5">
            <path d="M4 1h5l4 4v9a1 1 0 01-1 1H4a1 1 0 01-1-1V2a1 1 0 011-1z" fill="#6b7280" opacity="0.15" stroke="#6b7280" strokeWidth="1" />
            <path d="M9 1v4h4" stroke="#6b7280" strokeWidth="0.8" opacity="0.4" />
        </svg>
    );
}

// Keep color function for inline rename and new-file inputs 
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
                                <span className="text-[10px] text-text-tertiary mr-1 w-3 text-center">
                                    {isOpen ? '▾' : '▸'}
                                </span>
                                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" className="shrink-0 mr-1.5">
                                    {isOpen ? (
                                        <path d="M1 4h3l1.5-2H9l1 2h5v9a1 1 0 01-1 1H2a1 1 0 01-1-1V4z" fill="#fbbf24" opacity="0.25" stroke="#fbbf24" strokeWidth="0.8" />
                                    ) : (
                                        <path d="M2 3h3l1.5-1.5H9l1 1.5h4a1 1 0 011 1v8a1 1 0 01-1 1H2a1 1 0 01-1-1V4a1 1 0 011-1z" fill="#fbbf24" opacity="0.2" stroke="#fbbf24" strokeWidth="0.8" />
                                    )}
                                </svg>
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
                        {getFileIcon(node.name)}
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
    const [dragOver, setDragOver] = useState(false);
    const [selectedFile, setSelectedFile] = useState<string | null>(null);
    const [contextMenu, setContextMenu] = useState<{ x: number; y: number; doc: string } | null>(null);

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
            {/* Documents — VS Code-style file tree */}
            <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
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
                                        {getFileIcon(filename)}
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

        </div>
    );
}

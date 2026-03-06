import { useState, useRef } from 'react';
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

function FolderTreeView({ nodes, depth, selectedFile, onSelect, renamingPath, renameValue, onRenameStart, onRenameChange, onRenameCommit, onRenameCancel, newFileDir, newFileName, onNewFileChange, onNewFileCommit, onNewFileCancel, onMoveFile, onCopyExternalFiles, onShowInFinder, onDeleteFile, contextMenu, onContextMenu, onCloseContextMenu, engagementPath }: {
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
    onMoveFile: (sourcePath: string, destDir: string) => void;
    onCopyExternalFiles: (filePaths: string[], destDir: string) => void;
    onShowInFinder: (path: string) => void;
    onDeleteFile: (path: string) => void;
    contextMenu: { x: number; y: number; path: string; name: string } | null;
    onContextMenu: (e: React.MouseEvent, path: string, name: string) => void;
    onCloseContextMenu: () => void;
    engagementPath?: string;
}) {
    const [expanded, setExpanded] = useState<Record<string, boolean>>({});
    const [dragOverDir, setDragOverDir] = useState<string | null>(null);
    const dragCounterRef = useRef<Record<string, number>>({});
    const expandTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    return (
        <>
            {nodes.map(node => {
                if (node.type === 'directory') {
                    const isOpen = expanded[node.path] ?? (depth === 0);
                    return (
                        <div key={node.path}>
                            <div
                                className={`flex items-center h-[28px] cursor-pointer transition-colors ${dragOverDir === node.path ? 'bg-accent/20 outline outline-1 outline-accent/40' : 'hover:bg-white/[0.06]'
                                    }`}
                                style={{ paddingLeft: `${8 + depth * 14}px` }}
                                onClick={() => setExpanded(prev => ({ ...prev, [node.path]: !isOpen }))}
                                onContextMenu={(e) => onContextMenu(e, node.path, node.name)}
                                onDragEnter={(e) => {
                                    e.preventDefault(); e.stopPropagation();
                                    dragCounterRef.current[node.path] = (dragCounterRef.current[node.path] || 0) + 1;
                                    e.dataTransfer.dropEffect = e.dataTransfer.types.includes('text/file-path') ? 'move' : 'copy';
                                    setDragOverDir(node.path);
                                    // Auto-expand folder after 600ms hover
                                    if (!isOpen) {
                                        if (expandTimerRef.current) clearTimeout(expandTimerRef.current);
                                        expandTimerRef.current = setTimeout(() => {
                                            setExpanded(prev => ({ ...prev, [node.path]: true }));
                                        }, 600);
                                    }
                                }}
                                onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = e.dataTransfer.types.includes('text/file-path') ? 'move' : 'copy'; }}
                                onDragLeave={(e) => {
                                    e.stopPropagation();
                                    dragCounterRef.current[node.path] = (dragCounterRef.current[node.path] || 1) - 1;
                                    if (dragCounterRef.current[node.path] <= 0) {
                                        dragCounterRef.current[node.path] = 0;
                                        setDragOverDir(null);
                                        if (expandTimerRef.current) { clearTimeout(expandTimerRef.current); expandTimerRef.current = null; }
                                    }
                                }}
                                onDrop={(e) => {
                                    e.preventDefault(); e.stopPropagation();
                                    dragCounterRef.current[node.path] = 0;
                                    setDragOverDir(null);
                                    if (expandTimerRef.current) { clearTimeout(expandTimerRef.current); expandTimerRef.current = null; }
                                    // Internal file move
                                    const src = e.dataTransfer.getData('text/file-path');
                                    if (src && src !== node.path) {
                                        onMoveFile(src, node.path);
                                        setExpanded(prev => ({ ...prev, [node.path]: true }));
                                        return;
                                    }
                                    // External files from Finder (use webUtils.getPathForFile)
                                    const files = Array.from(e.dataTransfer.files);
                                    if (files.length > 0) {
                                        const paths = files.map(f => window.electronAPI?.getPathForFile(f) || '').filter(Boolean);
                                        if (paths.length > 0) {
                                            onCopyExternalFiles(paths, node.path);
                                            setExpanded(prev => ({ ...prev, [node.path]: true }));
                                        }
                                    }
                                }}
                            >
                                <span className="text-[13px] text-text-tertiary mr-1 w-4 text-center leading-none" style={{ fontFamily: 'system-ui' }}>
                                    {isOpen ? '▾' : '▸'}
                                </span>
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
                                    onMoveFile={onMoveFile}
                                    onCopyExternalFiles={onCopyExternalFiles}
                                    onShowInFinder={onShowInFinder}
                                    onDeleteFile={onDeleteFile}
                                    contextMenu={contextMenu}
                                    onContextMenu={onContextMenu}
                                    onCloseContextMenu={onCloseContextMenu}
                                    engagementPath={engagementPath}
                                />
                            )
                            }
                        </div >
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
                        draggable
                        onDragStart={(e) => {
                            e.dataTransfer.setData('text/file-path', node.path);
                            e.dataTransfer.effectAllowed = 'move';
                        }}
                        onContextMenu={(e) => onContextMenu(e, node.path, node.name)}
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
            {/* Inline new file input — appears inside the matching directory */}
            {
                nodes.map(node => {
                    if (node.type === 'directory' && newFileDir === node.path) {
                        return (
                            <div key={`new-${node.path}`} className="flex items-center h-[22px]" style={{ paddingLeft: `${8 + (depth + 1) * 14 + 16}px` }}>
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
                        );
                    }
                    return null;
                })
            }
            {/* New file at root level */}
            {
                newFileDir && engagementPath && newFileDir === engagementPath && depth === 0 && (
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
                )
            }
        </>
    );
}

// ─── Skills Panel ────────────────────────────────────────────────────────────

export default function SkillsPanel({ manifest, onRefresh, onSelectDoc, folderTree, engagementPath }: Props) {
    const [dragOver, setDragOver] = useState(false);
    const [selectedFile, setSelectedFile] = useState<string | null>(null);
    const [contextMenu, setContextMenu] = useState<{ x: number; y: number; path: string; name: string } | null>(null);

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

    // Drag-drop handler for documents (external — from OS Finder)
    const handleDrop = async (e: React.DragEvent) => {
        e.preventDefault();
        setDragOver(false);
        const files = Array.from(e.dataTransfer.files);
        if (files.length === 0) return;
        const paths = files.map(f => window.electronAPI?.getPathForFile(f) || '').filter(Boolean);
        if (paths.length > 0 && engagementPath) {
            // Copy to engagement root
            const result = await window.electronAPI?.copyFilesToDir(paths, engagementPath);
            if (result?.success) onRefresh();
        } else {
            // Fallback: add to context
            for (const file of files) {
                await api.addDoc((file as any).path);
            }
            if (files.length > 0) onRefresh();
        }
    };

    // Internal move: file → directory
    const handleMoveFile = async (sourcePath: string, destDir: string) => {
        const ok = await window.electronAPI?.moveFile(sourcePath, destDir);
        if (ok) onRefresh();
    };

    // External copy: Finder files → directory
    const handleCopyExternalFiles = async (filePaths: string[], destDir: string) => {
        const result = await window.electronAPI?.copyFilesToDir(filePaths, destDir);
        if (result?.success) onRefresh();
    };

    // Delete file or folder (moves to Trash)
    const handleDeleteFile = async (path: string) => {
        const name = path.split('/').pop() || path;
        if (!window.confirm(`Move "${name}" to Trash?`)) return;
        const ok = await window.electronAPI?.trashItem(path);
        if (ok) {
            if (selectedFile === path) setSelectedFile(null);
            onRefresh();
        }
        setContextMenu(null);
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
                            onMoveFile={handleMoveFile}
                            onCopyExternalFiles={handleCopyExternalFiles}
                            onShowInFinder={(path) => window.electronAPI?.showInFinder(path)}
                            onDeleteFile={handleDeleteFile}
                            contextMenu={contextMenu}
                            onContextMenu={(e, path, name) => {
                                e.preventDefault();
                                setContextMenu({ x: e.clientX, y: e.clientY, path, name });
                            }}
                            onCloseContextMenu={() => setContextMenu(null)}
                            engagementPath={engagementPath}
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
                        { label: 'Open in canvas', action: () => onSelectDoc(contextMenu.path) },
                        { label: 'Reveal in Finder', action: () => window.electronAPI?.showInFinder(contextMenu.path) },
                        // Show "New File" when right-clicking a directory
                        ...(contextMenu.path && folderTree?.some(function findDir(n: any): boolean {
                            if (n.path === contextMenu!.path && n.type === 'directory') return true;
                            return n.children?.some(findDir) ?? false;
                        }) ? [{
                            label: 'New file here', action: () => {
                                setNewFileDir(contextMenu.path);
                                setNewFileName('');
                                setContextMenu(null);
                            }
                        }] : []),
                        {
                            label: 'Rename', action: () => {
                                setRenamingPath(contextMenu.path);
                                setRenameValue(contextMenu.name);
                                setContextMenu(null);
                            }
                        },
                        { label: 'Copy path', action: () => navigator.clipboard.writeText(contextMenu.path) },
                        { label: '---' },
                        { label: 'Delete', action: () => handleDeleteFile(contextMenu.path), danger: true },
                    ].map((item, i) => (
                        item.label === '---' ? (
                            <div key={i} className="my-1 border-t border-white/[0.08]" />
                        ) : (
                            <button
                                key={i}
                                onClick={(item as any).action}
                                className={`w-full text-left px-3 h-[26px] flex items-center text-[11px] hover:bg-white/[0.08] transition-colors ${(item as any).danger ? 'text-red-400' : 'text-text-primary'}`}
                                style={{ fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif' }}
                            >
                                {item.label}
                            </button>
                        )
                    ))}
                </div>
            )}

        </div>
    );
}

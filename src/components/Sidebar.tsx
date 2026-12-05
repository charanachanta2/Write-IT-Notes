import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Folder as FolderIcon,
  FolderPlus,
  GitBranch,
  MoreHorizontal,
  Moon,
  PanelLeftClose,
  Plus,
  Search,
  Sun,
  X,
} from 'lucide-react';
import type { Folder, ThemeMode, WriteItDocument } from '../types/document';
import { formatRelativeTime } from '../lib/fonts';
import { Avatar } from './Avatar';

interface SidebarProps {
  documents: WriteItDocument[];
  folders: Folder[];
  activeDocId: string | null;
  folderFilter: string | null;
  theme: ThemeMode;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSelectDoc: (id: string) => void;
  onCreateDoc: (isDraft?: boolean) => void;
  onRenameDoc: (id: string, title: string) => void;
  onDuplicateDoc: (id: string) => void;
  onDeleteDoc: (id: string) => void;
  onToggleDraft: (id: string, isDraft: boolean) => void;
  onMoveDoc: (id: string, folderId: string | null) => void;
  onCreateFolder: (name: string) => void;
  onFolderFilter: (id: string | null) => void;
  onSetTheme: (theme: ThemeMode) => void;
  onCollapse: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  documents,
  folders,
  activeDocId,
  folderFilter,
  theme,
  searchQuery,
  onSearchChange,
  onSelectDoc,
  onCreateDoc,
  onRenameDoc,
  onDuplicateDoc,
  onDeleteDoc,
  onToggleDraft,
  onMoveDoc,
  onCreateFolder,
  onFolderFilter,
  onSetTheme,
  onCollapse,
}) => {
  const [draftsOpen, setDraftsOpen] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [newFolder, setNewFolder] = useState<string | null>(null);

  // Close the "..." menu on any outside click or Escape.
  useEffect(() => {
    if (!menuOpenId) return;
    const close = () => {
      setMenuOpenId(null);
      setMoveOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpenId]);

  const q = searchQuery.trim().toLowerCase();
  const matches = q
    ? documents.filter((d) => d.title.toLowerCase().includes(q) || d.plainText.toLowerCase().includes(q))
    : documents;
  const visible = folderFilter ? matches.filter((d) => d.folderId === folderFilter) : matches;
  const regularDocs = visible.filter((d) => !d.isDraft);
  const draftDocs = visible.filter((d) => d.isDraft);

  const commitRename = (id: string) => {
    if (renameText.trim()) onRenameDoc(id, renameText.trim());
    setRenamingId(null);
  };

  const menuItem =
    'block w-full px-3 py-1.5 text-left text-[12.5px] text-ink hover:bg-card-hover';

  const renderCard = (doc: WriteItDocument) => {
    const isActive = doc.id === activeDocId;
    return (
      <div
        key={doc.id}
        role="button"
        tabIndex={0}
        onClick={() => onSelectDoc(doc.id)}
        onKeyDown={(e) => e.key === 'Enter' && renamingId !== doc.id && onSelectDoc(doc.id)}
        className={`group relative cursor-pointer rounded-xl border px-3.5 py-3 transition-colors ${
          isActive
            ? 'border-line-strong bg-card'
            : 'border-line bg-card hover:border-line-strong/60 hover:bg-card-hover'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          {renamingId === doc.id ? (
            <input
              autoFocus
              value={renameText}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setRenameText(e.target.value)}
              onBlur={() => commitRename(doc.id)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') commitRename(doc.id);
                if (e.key === 'Escape') setRenamingId(null);
              }}
              className="w-full rounded-md bg-card-hover px-1.5 py-0.5 text-[14px] text-ink outline-none"
            />
          ) : (
            <span className="truncate font-serif text-[15px] font-medium leading-snug text-ink">
              {doc.title || 'Untitled'}
            </span>
          )}

          <button
            aria-label="Document actions"
            onClick={(e) => {
              e.stopPropagation();
              setMoveOpen(false);
              setMenuOpenId(menuOpenId === doc.id ? null : doc.id);
            }}
            className="-mr-1 rounded-md p-0.5 text-mute hover:bg-card-hover hover:text-ink"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 flex items-center justify-between">
          <span className="text-[11.5px] text-mute">Last edited: {formatRelativeTime(doc.updatedAt)}</span>
          <Avatar seed={doc.id} src={doc.collaboratorAvatar} size={22} />
        </div>

        {menuOpenId === doc.id && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-2 top-9 z-30 w-44 overflow-hidden rounded-xl border border-line bg-side py-1 shadow-pop"
          >
            <button
              className={menuItem}
              onClick={() => {
                setRenamingId(doc.id);
                setRenameText(doc.title);
                setMenuOpenId(null);
              }}
            >
              Rename
            </button>
            <button
              className={menuItem}
              onClick={() => {
                onDuplicateDoc(doc.id);
                setMenuOpenId(null);
              }}
            >
              Duplicate
            </button>
            <button
              className={menuItem}
              onClick={() => {
                onToggleDraft(doc.id, !doc.isDraft);
                setMenuOpenId(null);
              }}
            >
              {doc.isDraft ? 'Move to Documents' : 'Mark as draft'}
            </button>
            {folders.length > 0 && (
              <>
                <button className={`${menuItem} flex items-center justify-between`} onClick={() => setMoveOpen((v) => !v)}>
                  Move to folder
                  <ChevronRight className="h-3.5 w-3.5 text-mute" />
                </button>
                {moveOpen && (
                  <div className="border-y border-line bg-card py-1">
                    <button
                      className={`${menuItem} pl-5`}
                      onClick={() => {
                        onMoveDoc(doc.id, null);
                        setMenuOpenId(null);
                      }}
                    >
                      No folder
                    </button>
                    {folders.map((f) => (
                      <button
                        key={f.id}
                        className={`${menuItem} truncate pl-5`}
                        onClick={() => {
                          onMoveDoc(doc.id, f.id);
                          setMenuOpenId(null);
                        }}
                      >
                        {f.name}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
            <button
              className={`${menuItem} !text-danger`}
              onClick={() => {
                setMenuOpenId(null);
                if (window.confirm(`Delete "${doc.title}"? This cannot be undone.`)) onDeleteDoc(doc.id);
              }}
            >
              Delete
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <aside className="no-print flex h-full w-[272px] shrink-0 flex-col bg-side">
      {/* Header */}
      <div className="flex items-center justify-between px-5 pb-3 pt-5">
        <div className="flex items-center gap-2.5 text-[15px] font-semibold text-ink">
          <FolderIcon className="h-[18px] w-[18px]" strokeWidth={1.8} />
          <span>Documents</span>
        </div>
        <div className="flex items-center gap-0.5 text-mute">
          <button
            title="Search"
            onClick={() => {
              setSearchOpen((v) => !v);
              if (searchOpen) onSearchChange('');
            }}
            className="rounded-md p-1.5 hover:bg-card-hover hover:text-ink"
          >
            <Search className="h-4 w-4" />
          </button>
          <button
            title="Collapse sidebar"
            onClick={onCollapse}
            className="rounded-md p-1.5 hover:bg-card-hover hover:text-ink"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        </div>
      </div>

      {searchOpen && (
        <div className="px-4 pb-3">
          <div className="flex items-center gap-2 rounded-lg border border-line bg-card px-2.5 py-1.5">
            <Search className="h-3.5 w-3.5 text-mute" />
            <input
              autoFocus
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search documents…"
              className="w-full bg-transparent text-[13px] text-ink outline-none placeholder:text-faint"
            />
            {searchQuery && (
              <button onClick={() => onSearchChange('')} className="text-mute hover:text-ink">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* List */}
      <div className="flex-1 space-y-5 overflow-y-auto px-4 pb-4 pt-1">
        <div className="space-y-2.5">
          {regularDocs.map(renderCard)}
          {regularDocs.length === 0 && (
            <button
              onClick={() => onCreateDoc(false)}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-line px-3 py-5 text-[13px] text-mute hover:border-line-strong hover:text-ink"
            >
              <Plus className="h-4 w-4" /> {searchQuery ? 'No matches — new document' : 'New document'}
            </button>
          )}
        </div>

        <div>
          <div className="mb-2.5 flex items-center justify-between pr-1">
            <button
              onClick={() => setDraftsOpen(!draftsOpen)}
              className="flex items-center gap-2 px-0.5 text-[13.5px] font-medium text-ink"
            >
              <GitBranch className="h-4 w-4 text-mute" strokeWidth={1.8} />
              <span>Drafts ({draftDocs.length})</span>
              {draftsOpen ? (
                <ChevronDown className="h-4 w-4 text-mute" />
              ) : (
                <ChevronRight className="h-4 w-4 text-mute" />
              )}
            </button>
            <button
              title="New draft"
              onClick={() => onCreateDoc(true)}
              className="rounded-md p-1 text-mute hover:bg-card-hover hover:text-ink"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
          {draftsOpen && <div className="space-y-2.5">{draftDocs.map(renderCard)}</div>}
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between px-0.5 pr-1 text-[12px] font-medium text-mute">
            <span>Folders</span>
            <button
              title="New folder"
              onClick={() => setNewFolder('')}
              className="rounded-md p-1 hover:bg-card-hover hover:text-ink"
            >
              <FolderPlus className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="space-y-0.5">
            {folders.map((f) => (
              <button
                key={f.id}
                onClick={() => onFolderFilter(folderFilter === f.id ? null : f.id)}
                className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] ${
                  folderFilter === f.id ? 'bg-card-hover text-ink' : 'text-mute hover:bg-card-hover hover:text-ink'
                }`}
              >
                <FolderIcon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{f.name}</span>
              </button>
            ))}
            {newFolder !== null && (
              <input
                autoFocus
                value={newFolder}
                placeholder="Folder name"
                onChange={(e) => setNewFolder(e.target.value)}
                onBlur={() => {
                  if (newFolder.trim()) onCreateFolder(newFolder.trim());
                  setNewFolder(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                  if (e.key === 'Escape') setNewFolder(null);
                }}
                className="w-full rounded-lg border border-line bg-card px-2 py-1.5 text-[13px] text-ink outline-none placeholder:text-faint"
              />
            )}
            {folders.length === 0 && newFolder === null && (
              <p className="px-2 py-1 text-[12px] text-faint">No folders yet</p>
            )}
          </div>
        </div>
      </div>

      {/* Theme pill */}
      <div className="px-5 py-4">
        <div className="inline-flex items-center rounded-full border border-line bg-card p-1">
          {(['light', 'dark'] as const).map((mode) => {
            const active = theme === mode;
            const Icon = mode === 'light' ? Sun : Moon;
            return (
              <button
                key={mode}
                title={mode === 'light' ? 'Light mode' : 'Dark mode'}
                aria-pressed={active}
                onClick={() => !active && onSetTheme(mode)}
                className={`rounded-full p-1.5 transition-colors ${
                  active ? 'bg-inverse text-inverse-ink' : 'text-mute hover:text-ink'
                }`}
              >
                <Icon className="h-4 w-4" strokeWidth={1.8} />
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
};

import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Folder as FolderIcon,
  FolderPlus,
  MoreHorizontal,
  Moon,
  PanelLeftClose,
  PenLine,
  Plus,
  Search,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { Folder, ThemeMode, WriteItDocument } from '../types/document';
import { formatRelativeTime } from '../lib/fonts';
import { BrandMark } from './Brand';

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
  onDeleteFolder: (folder: Folder) => void;
  onFolderFilter: (id: string | null) => void;
  onSetTheme: (theme: ThemeMode) => void;
  onCollapse: () => void;
}

const menuItem = 'block w-full px-3 py-1.5 text-left text-[12.5px] text-ink hover:bg-card-hover';

export const Sidebar: React.FC<SidebarProps> = (p) => {
  const [draftsOpen, setDraftsOpen] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [newFolder, setNewFolder] = useState<string | null>(null);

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

  const q = p.searchQuery.trim().toLowerCase();
  const matches = q
    ? p.documents.filter((d) => d.title.toLowerCase().includes(q) || d.plainText.toLowerCase().includes(q))
    : p.documents;
  const visible = p.folderFilter ? matches.filter((d) => d.folderId === p.folderFilter) : matches;
  const regularDocs = visible.filter((d) => !d.isDraft);
  const draftDocs = visible.filter((d) => d.isDraft);
  const activeFolder = p.folders.find((f) => f.id === p.folderFilter);

  const commitRename = (id: string) => {
    if (renameText.trim()) p.onRenameDoc(id, renameText.trim());
    setRenamingId(null);
  };

  const renderRow = (doc: WriteItDocument) => {
    const isActive = doc.id === p.activeDocId;
    return (
      <div
        key={doc.id}
        role="button"
        tabIndex={0}
        onClick={() => p.onSelectDoc(doc.id)}
        onKeyDown={(e) => e.key === 'Enter' && renamingId !== doc.id && p.onSelectDoc(doc.id)}
        className={`group relative cursor-pointer rounded-lg py-2 pl-3.5 pr-2 transition-colors ${
          isActive ? 'bg-card-hover' : 'hover:bg-card-hover/70'
        }`}
      >
        {isActive && <span className="absolute bottom-2 left-0 top-2 w-[3px] rounded-full bg-accent" />}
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
              className="w-full rounded-md bg-card px-1.5 py-0.5 text-[14px] text-ink outline-none"
            />
          ) : (
            <span className="truncate font-serif text-[14.5px] font-medium leading-snug text-ink">{doc.title || 'Untitled'}</span>
          )}
          <button
            aria-label="Document actions"
            onClick={(e) => {
              e.stopPropagation();
              setMoveOpen(false);
              setMenuOpenId(menuOpenId === doc.id ? null : doc.id);
            }}
            className="rounded-md p-0.5 text-mute opacity-0 hover:bg-card hover:text-ink focus-visible:opacity-100 group-hover:opacity-100"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-0.5 text-[11.5px] text-mute">{formatRelativeTime(doc.updatedAt)}</div>

        {menuOpenId === doc.id && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-2 top-8 z-30 w-44 overflow-hidden rounded-xl border border-line bg-side py-1 shadow-pop"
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
                p.onDuplicateDoc(doc.id);
                setMenuOpenId(null);
              }}
            >
              Duplicate
            </button>
            <button
              className={menuItem}
              onClick={() => {
                p.onToggleDraft(doc.id, !doc.isDraft);
                setMenuOpenId(null);
              }}
            >
              {doc.isDraft ? 'Move to Documents' : 'Mark as draft'}
            </button>
            {p.folders.length > 0 && (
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
                        p.onMoveDoc(doc.id, null);
                        setMenuOpenId(null);
                      }}
                    >
                      No folder
                    </button>
                    {p.folders.map((f) => (
                      <button
                        key={f.id}
                        className={`${menuItem} truncate pl-5`}
                        onClick={() => {
                          p.onMoveDoc(doc.id, f.id);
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
                p.onDeleteDoc(doc.id);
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
    <aside className="no-print flex h-full w-[264px] shrink-0 flex-col bg-side">
      <div className="flex items-center justify-between px-4 pb-2 pt-4">
        <div className="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight text-ink">
          <BrandMark />
          <span>Write It</span>
        </div>
        <div className="flex items-center text-mute">
          <button
            title="Search"
            aria-label="Search documents"
            onClick={() => {
              setSearchOpen((v) => !v);
              if (searchOpen) p.onSearchChange('');
            }}
            className="rounded-md p-1.5 hover:bg-card-hover hover:text-ink"
          >
            <Search className="h-4 w-4" />
          </button>
          <button title="Hide sidebar" aria-label="Hide sidebar" onClick={p.onCollapse} className="rounded-md p-1.5 hover:bg-card-hover hover:text-ink">
            <PanelLeftClose className="h-4 w-4" />
          </button>
        </div>
      </div>

      {searchOpen && (
        <div className="px-3 pb-2">
          <div className="flex items-center gap-2 rounded-lg border border-line bg-card px-2.5 py-1.5">
            <Search className="h-3.5 w-3.5 text-mute" />
            <input
              autoFocus
              value={p.searchQuery}
              onChange={(e) => p.onSearchChange(e.target.value)}
              placeholder="Search documents…"
              className="w-full bg-transparent text-[13px] text-ink outline-none placeholder:text-faint"
            />
            {p.searchQuery && (
              <button aria-label="Clear search" onClick={() => p.onSearchChange('')} className="text-mute hover:text-ink">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      <div className="flex-1 space-y-4 overflow-y-auto px-2.5 pb-3 pt-1">
        <div>
          <div className="mb-1 flex items-center justify-between px-1.5 text-[12px] font-medium uppercase tracking-wider text-faint">
            <span>{activeFolder ? activeFolder.name : 'Documents'}</span>
            <button title="New document" aria-label="New document" onClick={() => p.onCreateDoc(false)} className="rounded-md p-1 text-mute hover:bg-card-hover hover:text-ink">
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="space-y-0.5">
            {regularDocs.map(renderRow)}
            {regularDocs.length === 0 && (
              <button
                onClick={() => p.onCreateDoc(false)}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-line px-3 py-4 text-[13px] text-mute hover:border-line-strong hover:text-ink"
              >
                <Plus className="h-4 w-4" /> {p.searchQuery ? 'No matches — new document' : 'New document'}
              </button>
            )}
          </div>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between px-1.5 pr-1">
            <button onClick={() => setDraftsOpen(!draftsOpen)} className="flex items-center gap-2 text-[13px] font-medium text-ink">
              <PenLine className="h-4 w-4 text-mute" strokeWidth={1.8} />
              <span>Drafts ({draftDocs.length})</span>
              {draftsOpen ? <ChevronDown className="h-3.5 w-3.5 text-mute" /> : <ChevronRight className="h-3.5 w-3.5 text-mute" />}
            </button>
            <button title="New draft" aria-label="New draft" onClick={() => p.onCreateDoc(true)} className="rounded-md p-1 text-mute hover:bg-card-hover hover:text-ink">
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
          {draftsOpen && <div className="space-y-0.5">{draftDocs.map(renderRow)}</div>}
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between px-1.5 pr-1 text-[12px] font-medium uppercase tracking-wider text-faint">
            <span>Folders</span>
            <button title="New folder" aria-label="New folder" onClick={() => setNewFolder('')} className="rounded-md p-1 text-mute hover:bg-card-hover hover:text-ink">
              <FolderPlus className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="space-y-0.5">
            {p.folders.map((f) => {
              const count = p.documents.filter((d) => d.folderId === f.id).length;
              const on = p.folderFilter === f.id;
              return (
                <div
                  key={f.id}
                  className={`group flex items-center rounded-lg pr-1 ${on ? 'bg-card-hover text-ink' : 'text-mute hover:bg-card-hover/70 hover:text-ink'}`}
                >
                  <button
                    onClick={() => p.onFolderFilter(on ? null : f.id)}
                    aria-pressed={on}
                    className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left text-[13px]"
                  >
                    <FolderIcon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{f.name}</span>
                    <span className="ml-auto text-[11px] text-faint">{count}</span>
                  </button>
                  <button
                    title={`Delete folder "${f.name}"`}
                    aria-label={`Delete folder ${f.name}`}
                    onClick={() => p.onDeleteFolder(f)}
                    className="rounded-md p-1 text-mute opacity-0 hover:bg-card hover:text-danger focus-visible:opacity-100 group-hover:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
            {newFolder !== null && (
              <input
                autoFocus
                value={newFolder}
                placeholder="Folder name"
                onChange={(e) => setNewFolder(e.target.value)}
                onBlur={() => {
                  if (newFolder.trim()) p.onCreateFolder(newFolder.trim());
                  setNewFolder(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                  if (e.key === 'Escape') setNewFolder(null);
                }}
                className="w-full rounded-lg border border-line bg-card px-2 py-1.5 text-[13px] text-ink outline-none placeholder:text-faint"
              />
            )}
            {p.folders.length === 0 && newFolder === null && <p className="px-2 py-1 text-[12px] text-faint">No folders yet</p>}
          </div>
        </div>
      </div>

      <div className="px-4 py-3">
        <div className="inline-flex items-center rounded-full border border-line bg-card p-1">
          {(['light', 'dark'] as const).map((mode) => {
            const active = p.theme === mode;
            const Icon = mode === 'light' ? Sun : Moon;
            return (
              <button
                key={mode}
                title={mode === 'light' ? 'Light mode' : 'Dark mode'}
                aria-pressed={active}
                onClick={() => !active && p.onSetTheme(mode)}
                className={`rounded-full p-1.5 transition-colors ${active ? 'bg-inverse text-inverse-ink' : 'text-mute hover:text-ink'}`}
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

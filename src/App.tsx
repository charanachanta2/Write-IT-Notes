import { useCallback, useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { Sidebar } from './components/Sidebar';
import { EditorCanvas, type SaveStatus } from './components/EditorCanvas';
import { TopBar, type ToolPanel } from './components/TopBar';
import { FormatBar } from './components/FormatBar';
import { ToolDrawer } from './components/ToolDrawer';
import { SettingsModal } from './components/SettingsModal';
import { SignInModal } from './components/SignInModal';
import { SetupScreen } from './components/SetupScreen';
import { LegalGate } from './components/LegalDialog';
import { LEGAL_VERSION } from './legal';
import { useDialogs } from './lib/dialogs';
import type { AccountStatus } from './types/account';
import { api, isDesktop } from './lib/api';
import { DEFAULT_SETTINGS } from './lib/webApi';
import type { ExportFormat } from './types/api';
import type {
  AiAction,
  AiPreviewState,
  AppSettings,
  DocumentRevision,
  EcosystemStatus,
  Folder,
  LibraryStatus,
  ThemeMode,
  WriteItDocument,
} from './types/document';

interface PendingSave {
  docId: string;
  content: Record<string, unknown>;
  plainText: string;
}

const LEGAL_KEY = 'writeit.legal.accepted';
const legalAccepted = () => {
  try {
    return localStorage.getItem(LEGAL_KEY) === LEGAL_VERSION;
  } catch {
    return false;
  }
};

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const textToHtml = (text: string) =>
  text
    .split(/\n{2,}/)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br/>')}</p>`)
    .join('');

export default function App() {
  const [documents, setDocuments] = useState<WriteItDocument[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [folderFilter, setFolderFilter] = useState<string | null>(null);
  const [revisions, setRevisions] = useState<DocumentRevision[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [ecosystemStatus, setEcosystemStatus] = useState<EcosystemStatus | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [focusMode, setFocusMode] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [activePanel, setActivePanel] = useState<ToolPanel | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [aiPreview, setAiPreview] = useState<AiPreviewState | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [importedHtml, setImportedHtml] = useState<{ docId: string; html: string } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [account, setAccount] = useState<AccountStatus | null>(null);
  const [library, setLibrary] = useState<LibraryStatus | null>(null);
  const [signInOpen, setSignInOpen] = useState(false);
  const [legalOk, setLegalOk] = useState(legalAccepted);
  const dialogs = useDialogs();

  // Refs let long-lived callbacks (timers, window listeners) always see current values.
  const editorRef = useRef<Editor | null>(null);
  const activeDocIdRef = useRef<string | null>(null);
  const settingsRef = useRef(settings);
  const pendingRef = useRef<PendingSave | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  activeDocIdRef.current = activeDocId;
  settingsRef.current = settings;

  const activeDoc = documents.find((d) => d.id === activeDocId) ?? null;

  const replaceDoc = useCallback((updated: WriteItDocument) => {
    setDocuments((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
  }, []);

  /* ───────────── Saving ───────────── */

  const flushSave = useCallback(
    async (source: 'autosave' | 'manual' = 'autosave') => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      const pending = pendingRef.current;
      if (!pending) return;
      pendingRef.current = null;
      setSaveStatus('saving');
      try {
        const updated = await api.docs.update(pending.docId, {
          content: pending.content,
          plainText: pending.plainText,
          revisionSource: source,
        });
        if (updated) replaceDoc(updated);
        // If the user kept typing while we were saving, stay in "saving".
        setSaveStatus(pendingRef.current ? 'saving' : 'saved');
      } catch (err) {
        console.error('Save failed', err);
        pendingRef.current ??= pending; // keep the text so the next attempt retries it
        setSaveStatus('error');
      }
    },
    [replaceDoc]
  );

  const handleContentChange = useCallback(
    (docId: string, content: Record<string, unknown>, plainText: string) => {
      pendingRef.current = { docId, content, plainText };
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = null;
      if (!settingsRef.current.autosaveEnabled) {
        // Autosave is off: wait for Save / Ctrl+S, switching document, or closing.
        setSaveStatus('unsaved');
        return;
      }
      setSaveStatus('saving');
      timerRef.current = setTimeout(() => void flushSave(), settingsRef.current.autosaveIntervalMs || 800);
    },
    [flushSave]
  );

  const loadRevisions = useCallback(async (docId: string | null) => {
    setRevisions(docId ? await api.docs.revisions(docId) : []);
  }, []);

  const saveNow = useCallback(async () => {
    const ed = editorRef.current;
    const docId = activeDocIdRef.current;
    if (!ed || !docId) return;
    pendingRef.current = { docId, content: ed.getJSON() as Record<string, unknown>, plainText: ed.getText() };
    await flushSave('manual');
    await loadRevisions(docId);
  }, [flushSave, loadRevisions]);

  /* ───────────── Initial load ───────────── */

  const loadAll = useCallback(async () => {
    const [docs, flds, cfg] = await Promise.all([api.docs.list(), api.folders.list(), api.settings.get()]);
    setDocuments(docs);
    setFolders(flds);
    setSettings(cfg);
    setFolderFilter(null);
    setActiveDocId(docs[0]?.id ?? null);
    setLoaded(true);
  }, []);

  useEffect(() => {
    // Writing never waits for sign-in. Only the save folder is asked for, once, on the desktop.
    void (async () => {
      try {
        void api.account.status().then(setAccount);
        const lib = await api.library.status();
        setLibrary(lib);
        if (!lib.needsSetup) await loadAll();
      } catch (err) {
        console.error('Failed to start', err);
      }
    })();
    return api.account.onChange(setAccount);
  }, [loadAll]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings.theme === 'dark');
  }, [settings.theme]);

  // Turning autosave back on saves whatever was waiting.
  useEffect(() => {
    if (settings.autosaveEnabled && pendingRef.current) void flushSave();
  }, [settings.autosaveEnabled, flushSave]);

  // The LocalGPT panel only exists while signed in.
  useEffect(() => {
    if (activePanel === 'ai' && isDesktop && account && !account.signedIn) setActivePanel(null);
  }, [account, activePanel]);

  useEffect(() => {
    void loadRevisions(activeDocId);
  }, [activeDocId, activePanel === 'revisions', loadRevisions]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (activePanel === 'ai' || activePanel === 'connect' || !ecosystemStatus) {
      api.ecosystem.status().then(setEcosystemStatus).catch(() => undefined);
    }
  }, [activePanel]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Save on exit / blur, shortcuts */
  useEffect(() => {
    const flush = () => void flushSave();
    const flushOnBlur = () => settingsRef.current.autosaveEnabled && void flushSave();
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveNow();
      }
      if (e.key === 'Escape') setFocusMode(false);
    };
    window.addEventListener('beforeunload', flush);
    window.addEventListener('blur', flushOnBlur);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('beforeunload', flush);
      window.removeEventListener('blur', flushOnBlur);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [flushSave, saveNow]);

  /* Edits made from outside the UI (LocalGPT, RYN IDE): keep the sidebar and editor in step */
  useEffect(() => {
    return api.ecosystem.onMcpEvent(async (ev) => {
      const activeId = activeDocIdRef.current;
      const touchesText = ev.type === 'insert_content' || ev.type === 'replace_content';

      if (touchesText && pendingRef.current?.docId === ev.documentId) {
        // The outside edit is already saved. Saving the older editor text now would erase it.
        pendingRef.current = null;
        if (timerRef.current) {
          clearTimeout(timerRef.current);
          timerRef.current = null;
        }
      } else if (ev.type === 'delete_document' && pendingRef.current?.docId === ev.documentId) {
        pendingRef.current = null;
      } else {
        await flushSave();
      }

      const docs = await api.docs.list();
      setDocuments(docs);
      if (ev.type === 'folders_changed' || ev.type === 'create_document') {
        setFolders(await api.folders.list());
        if (ev.type === 'folders_changed') setFolderFilter((f) => (f && !docs.length ? null : f));
      }

      if (ev.type === 'open_document') {
        setActiveDocId(ev.documentId);
      } else if (ev.type === 'delete_document') {
        if (activeId === ev.documentId) setActiveDocId(docs[0]?.id ?? null);
      } else if (touchesText && ev.documentId === activeId) {
        setReloadToken((t) => t + 1);
      }
    });
  }, [flushSave]);

  /* Tell the main process what is open, so LocalGPT can answer "what is open?" */
  useEffect(() => {
    const report = () => {
      const ed = editorRef.current;
      let selection = '';
      if (ed) {
        const { from, to } = ed.state.selection;
        if (from !== to) selection = ed.state.doc.textBetween(from, to, '\n');
      }
      api.context.update({
        documentId: activeDocIdRef.current,
        selection,
        unsaved: pendingRef.current !== null,
      });
    };
    report();
    if (!editor) return;
    editor.on('selectionUpdate', report);
    editor.on('update', report);
    return () => {
      editor.off('selectionUpdate', report);
      editor.off('update', report);
    };
  }, [editor, activeDocId, saveStatus]);

  /* ───────────── Document actions ───────────── */

  const selectDoc = async (id: string) => {
    if (id === activeDocId) return;
    await flushSave();
    setAiPreview(null);
    setActiveDocId(id);
  };

  const createDoc = async (isDraft = false) => {
    await flushSave();
    const created = await api.docs.create({
      title: isDraft ? 'Untitled Draft' : 'Untitled Document',
      isDraft,
      folderId: folderFilter,
    });
    setDocuments((prev) => [created, ...prev]);
    setAiPreview(null);
    setActiveDocId(created.id);
  };

  const patchDoc = async (id: string, patch: Parameters<typeof api.docs.update>[1]) => {
    const updated = await api.docs.update(id, patch);
    if (updated) replaceDoc(updated);
  };

  const deleteDoc = async (id: string) => {
    const doc = documents.find((d) => d.id === id);
    const ok = await dialogs.confirm({
      title: `Delete "${doc?.title || 'Untitled'}"?`,
      message: 'This cannot be undone.',
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    if (pendingRef.current?.docId === id) pendingRef.current = null;
    await api.docs.delete(id);
    const remaining = documents.filter((d) => d.id !== id);
    setDocuments(remaining);
    if (activeDocId === id) setActiveDocId(remaining[0]?.id ?? null);
  };

  const deleteFolder = async (folder: Folder) => {
    const inside = documents.filter((d) => d.folderId === folder.id);
    const choice = await dialogs.choose({
      title: `Delete the folder "${folder.name}"?`,
      message: inside.length
        ? `It holds ${inside.length} document${inside.length === 1 ? '' : 's'}. You can keep them (they move out of the folder) or delete them too.`
        : 'The folder is empty.',
      choices: inside.length
        ? [
            { id: 'keep', label: 'Delete folder, keep documents' },
            { id: 'all', label: `Delete folder and ${inside.length === 1 ? 'its document' : `its ${inside.length} documents`}`, danger: true },
          ]
        : [{ id: 'keep', label: 'Delete folder', danger: true }],
    });
    if (!choice) return;
    await flushSave();
    const removing = choice === 'all';
    if (removing && pendingRef.current && inside.some((d) => d.id === pendingRef.current?.docId)) pendingRef.current = null;
    try {
      await api.folders.delete(folder.id, { deleteDocuments: removing });
    } catch (err) {
      await dialogs.alert('Could not delete the folder', (err as Error).message);
      return;
    }
    const [docs, flds] = await Promise.all([api.docs.list(), api.folders.list()]);
    setDocuments(docs);
    setFolders(flds);
    setFolderFilter((f) => (f === folder.id ? null : f));
    if (activeDocIdRef.current && !docs.some((d) => d.id === activeDocIdRef.current)) setActiveDocId(docs[0]?.id ?? null);
  };

  /* ───────────── AI ───────────── */

  const handleRunAi = async (action: AiAction, prompt?: string, tone?: string) => {
    const ed = editorRef.current;
    if (!activeDoc || !ed) return;
    if (isDesktop && !account?.signedIn) {
      setSignInOpen(true);
      return;
    }
    const { from, to } = ed.state.selection;
    const hasSelection = from !== to;
    const text = hasSelection ? ed.state.doc.textBetween(from, to, '\n') : ed.getText();

    setAiLoading(true);
    try {
      const res = await api.ai.run({ documentId: activeDoc.id, action, text, prompt, tone });
      setAiPreview({
        action,
        originalText: text,
        generatedText: res.text,
        selectionRange: hasSelection ? { from, to } : null,
        model: res.model,
      });
    } catch (err) {
      void dialogs.alert('LocalGPT could not finish', (err as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
    } finally {
      setAiLoading(false);
    }
  };

  const applyAiPreview = () => {
    const ed = editorRef.current;
    if (!aiPreview || !ed) return;
    const html = textToHtml(aiPreview.generatedText);
    if (aiPreview.selectionRange) ed.chain().focus().insertContentAt(aiPreview.selectionRange, html).run();
    else ed.chain().focus('end').insertContent(html).run();
    setAiPreview(null);
  };

  /* ───────────── Render ───────────── */

  const onEditorChange = useCallback((ed: Editor | null) => {
    editorRef.current = ed;
    setEditor(ed);
  }, []);

  const showSidebar = !focusMode && !sidebarCollapsed;

  if (!legalOk) {
    return (
      <LegalGate
        onAccept={() => {
          try {
            localStorage.setItem(LEGAL_KEY, LEGAL_VERSION);
          } catch {
            /* still let them in for this session */
          }
          setLegalOk(true);
        }}
      />
    );
  }
  if (!library) return <div className="h-screen w-screen bg-side" />;
  if (library.needsSetup && isDesktop) {
    return (
      <SetupScreen
        status={library}
        onDone={async () => {
          setLibrary(await api.library.status());
          await loadAll();
        }}
      />
    );
  }
  if (!loaded) return <div className="h-screen w-screen bg-side" />;

  return (
    <div className="app-root flex h-screen w-screen overflow-hidden bg-side text-ink">
      {!isDesktop && (
        <div
          role="status"
          className="fixed bottom-4 left-1/2 z-50 max-w-[560px] -translate-x-1/2 rounded-xl bg-inverse px-4 py-3 text-[13px] leading-snug text-inverse-ink shadow-lg"
        >
          Browser preview: your documents stay in this browser, and Claude and LocalGPT can't reach them. Run{' '}
          <b>npm run electron:dev</b> for the desktop app.
        </div>
      )}
      {showSidebar && (
        <Sidebar
          documents={documents}
          folders={folders}
          activeDocId={activeDocId}
          folderFilter={folderFilter}
          theme={settings.theme}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onSelectDoc={selectDoc}
          onCreateDoc={createDoc}
          onRenameDoc={(id, title) => patchDoc(id, { title })}
          onDuplicateDoc={async (id) => {
            await flushSave();
            const copy = await api.docs.duplicate(id);
            if (copy) setDocuments((prev) => [copy, ...prev]);
          }}
          onDeleteDoc={deleteDoc}
          onToggleDraft={(id, isDraft) => patchDoc(id, { isDraft })}
          onMoveDoc={(id, folderId) => patchDoc(id, { folderId })}
          onCreateFolder={async (name) => {
            const f = await api.folders.create(name);
            setFolders((prev) => [...prev, f].sort((a, b) => a.name.localeCompare(b.name)));
          }}
          onDeleteFolder={deleteFolder}
          onFolderFilter={setFolderFilter}
          onSetTheme={async (theme: ThemeMode) => {
            setSettings((s) => ({ ...s, theme })); // instant
            setSettings(await api.settings.save({ theme }));
          }}
          onCollapse={() => setSidebarCollapsed(true)}
        />
      )}

      <div className="flex min-w-0 flex-1 flex-col bg-main">
        <TopBar
          doc={activeDoc}
          saveStatus={saveStatus}
          manualSave={!settings.autosaveEnabled}
          onSave={() => void saveNow()}
          localGptAvailable={isDesktop && Boolean(account?.signedIn)}
          focusMode={focusMode}
          sidebarCollapsed={sidebarCollapsed}
          activePanel={activePanel}
          onPanelChange={setActivePanel}
          onExpandSidebar={() => setSidebarCollapsed(false)}
          onToggleFocusMode={() => setFocusMode((f) => !f)}
          onTitleChange={(title) => activeDocId && patchDoc(activeDocId, { title })}
          onOpenSettings={() => setSettingsOpen(true)}
          onNewDoc={() => createDoc(false)}
        />
        {!focusMode && editor && activeDoc && <FormatBar editor={editor} />}

        <div className="flex min-h-0 flex-1">
          <EditorCanvas
            document={activeDoc}
            reloadToken={reloadToken}
            initialHtml={importedHtml && importedHtml.docId === activeDocId ? importedHtml.html : undefined}
            settings={settings}
            focusMode={focusMode}
            aiPreview={aiPreview}
            onContentChange={handleContentChange}
            onApplyAiPreview={applyAiPreview}
            onDiscardAiPreview={() => setAiPreview(null)}
            onCreateDoc={() => createDoc(false)}
            onEditorChange={onEditorChange}
          />
          {!focusMode && activePanel && (
            <ToolDrawer
              panel={activePanel}
              editor={editor}
              document={activeDoc}
              revisions={revisions}
              ecosystemStatus={ecosystemStatus}
              account={account}
              aiLoading={aiLoading}
              settings={settings}
              onSaveSettings={async (patch) => setSettings(await api.settings.save(patch))}
              onClose={() => setActivePanel(null)}
              onRunAi={handleRunAi}
              onSignIn={() => setSignInOpen(true)}
              onSignOut={async () => setAccount(await api.account.signOut())}
              onExport={async (format: ExportFormat) => {
                const ed = editorRef.current;
                if (!activeDoc || !ed) return;
                await flushSave();
                try {
                  await api.file.export({
                    format,
                    title: activeDoc.title,
                    plainText: ed.getText(),
                    html: ed.getHTML(),
                    json: ed.getJSON() as Record<string, unknown>,
                  });
                } catch (err) {
                  await dialogs.alert('Could not export', (err as Error).message);
                }
              }}
              onImport={async () => {
                const imported = await api.file.import();
                if (!imported) return;
                await flushSave();
                const created = await api.docs.create({ title: imported.title, plainText: imported.plainText });
                setDocuments((prev) => [created, ...prev]);
                setImportedHtml({ docId: created.id, html: imported.html });
                setActiveDocId(created.id);
              }}
              onRestoreRevision={async (revId) => {
                if (!activeDoc) return;
                pendingRef.current = null;
                if (timerRef.current) clearTimeout(timerRef.current);
                const restored = await api.docs.restore(activeDoc.id, revId);
                if (restored) {
                  replaceDoc(restored);
                  setImportedHtml(null);
                  setReloadToken((t) => t + 1);
                  setSaveStatus('saved');
                  void loadRevisions(activeDoc.id);
                }
              }}
            />
          )}
        </div>
      </div>

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          account={account}
          library={library}
          onSignIn={() => {
            setSettingsOpen(false);
            setSignInOpen(true);
          }}
          onSignOut={async () => {
            setAccount(await api.account.signOut());
          }}
          onLibraryChanged={async () => {
            setSettingsOpen(false);
            pendingRef.current = null;
            setLibrary(await api.library.status());
            await loadAll();
          }}
          onSave={async (patch) => setSettings(await api.settings.save(patch))}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {signInOpen && account && (
        <SignInModal endpoint={account.endpoint} onClose={() => setSignInOpen(false)} onStatus={setAccount} />
      )}
    </div>
  );
}

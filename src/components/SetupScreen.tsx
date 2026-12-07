import React, { useState } from 'react';
import { FolderOpen } from 'lucide-react';
import { api } from '../lib/api';
import type { LibraryStatus } from '../types/document';
import { BrandMark } from './Brand';

/** First run (and whenever the saved folder disappears): the user picks where documents are kept. */
export const SetupScreen: React.FC<{ status: LibraryStatus; onDone: () => void }> = ({ status, onDone }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const choose = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await api.library.choose();
      if ('canceled' in res) return;
      if (res.ok) onDone();
      else setError(res.error);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-screen w-screen items-center justify-center bg-side p-6 text-ink">
      <div className="w-full max-w-md rounded-2xl border border-line bg-main p-8 shadow-pop">
        <BrandMark size={34} />
        <h1 className="mt-5 text-xl font-semibold tracking-tight">Where should Write It keep your documents?</h1>
        <p className="mt-2 text-[13px] leading-relaxed text-mute">
          Pick a folder on your computer. Your documents, drafts and folders are saved there, and exports start there too.
          Choose a folder you back up, such as one inside Documents or a synced folder.
        </p>
        {status.missingPath && (
          <p role="alert" className="mt-4 rounded-lg border border-line bg-card p-3 text-xs text-danger">
            The folder you chose before can't be found: {status.missingPath}. Pick it again, or pick a new one.
          </p>
        )}
        {!status.missingPath && status.path === null && (
          <p className="mt-3 text-xs text-mute">If you already have documents in Write It, they come along to the new folder.</p>
        )}
        {error && (
          <p role="alert" className="mt-4 text-xs text-danger">
            {error}
          </p>
        )}
        <button
          onClick={choose}
          disabled={busy}
          className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-inverse px-4 py-3 text-[13px] font-medium text-inverse-ink hover:opacity-90 disabled:opacity-60"
        >
          <FolderOpen className="h-4 w-4" /> {busy ? 'Setting up…' : 'Choose a folder…'}
        </button>
        <p className="mt-3 text-center text-[11.5px] text-faint">You can change this later in Settings.</p>
      </div>
    </div>
  );
};

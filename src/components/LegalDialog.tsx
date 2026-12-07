import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { LEGAL_CONTACT, LEGAL_VERSION, PRIVACY_POLICY, TERMS, type LegalSection } from '../legal';
import { BrandMark } from './Brand';

export type LegalTab = 'privacy' | 'terms';

const Sections: React.FC<{ sections: LegalSection[] }> = ({ sections }) => (
  <div className="space-y-5 text-[13px] leading-relaxed text-mute">
    {sections.map((s, i) => (
      <section key={s.heading}>
        <h3 className="mb-1.5 text-[13.5px] font-semibold text-ink">
          {i + 1}. {s.heading}
        </h3>
        {s.body.map((p, j) => (
          <p key={j} className="mb-2 last:mb-0">
            {p}
          </p>
        ))}
      </section>
    ))}
    {LEGAL_CONTACT && (
      <p>
        Questions: <span className="text-ink">{LEGAL_CONTACT}</span>
      </p>
    )}
  </div>
);

const Tabs: React.FC<{ tab: LegalTab; onTab: (t: LegalTab) => void }> = ({ tab, onTab }) => (
  <div className="flex gap-1 rounded-lg bg-card p-1 text-xs">
    {(
      [
        ['privacy', 'Privacy Policy'],
        ['terms', 'Terms & Conditions'],
      ] as const
    ).map(([id, label]) => (
      <button
        key={id}
        onClick={() => onTab(id)}
        aria-pressed={tab === id}
        className={`flex-1 rounded-md px-3 py-1.5 font-medium ${tab === id ? 'bg-main text-ink shadow-sm' : 'text-mute hover:text-ink'}`}
      >
        {label}
      </button>
    ))}
  </div>
);

/** Shown once before the app is used, and again whenever the texts change. */
export const LegalGate: React.FC<{ onAccept: () => void }> = ({ onAccept }) => {
  const [tab, setTab] = useState<LegalTab>('privacy');
  const [agreed, setAgreed] = useState(false);
  return (
    <div className="flex h-screen w-screen items-center justify-center bg-side p-6 text-ink">
      <div className="flex max-h-full w-full max-w-xl flex-col rounded-2xl border border-line bg-main p-7 shadow-pop">
        <BrandMark size={34} />
        <h1 className="mt-4 text-xl font-semibold tracking-tight">Before you start</h1>
        <p className="mt-1 text-[13px] text-mute">Please read how Write It treats your documents, and the terms of use.</p>
        <div className="mt-4">
          <Tabs tab={tab} onTab={setTab} />
        </div>
        <div className="mt-3 min-h-[8rem] flex-1 overflow-y-auto rounded-xl border border-line bg-card p-4" tabIndex={0}>
          <Sections sections={tab === 'privacy' ? PRIVACY_POLICY : TERMS} />
        </div>
        <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-[13px] text-ink">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[var(--accent)]" />
          <span>I have read and agree to the Privacy Policy and the Terms & Conditions.</span>
        </label>
        <button
          disabled={!agreed}
          onClick={onAccept}
          className="mt-4 w-full rounded-xl bg-inverse px-4 py-3 text-[13px] font-medium text-inverse-ink transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Continue
        </button>
        <p className="mt-2 text-center text-[11px] text-faint">Version {LEGAL_VERSION}. You can read these again in Settings.</p>
      </div>
    </div>
  );
};

/** Read-only viewer, opened from Settings. */
export const LegalViewer: React.FC<{ initial: LegalTab; onClose: () => void }> = ({ initial, onClose }) => {
  const [tab, setTab] = useState<LegalTab>(initial);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[62] flex items-center justify-center bg-black/55 p-4" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Privacy Policy and Terms"
        onMouseDown={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-xl flex-col rounded-2xl border border-line bg-side p-6 text-ink shadow-pop"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold">Legal</h2>
          <button aria-label="Close" onClick={onClose} className="text-mute hover:text-ink">
            <X className="h-4 w-4" />
          </button>
        </div>
        <Tabs tab={tab} onTab={setTab} />
        <div className="mt-3 flex-1 overflow-y-auto pr-1">
          <Sections sections={tab === 'privacy' ? PRIVACY_POLICY : TERMS} />
        </div>
      </div>
    </div>
  );
};

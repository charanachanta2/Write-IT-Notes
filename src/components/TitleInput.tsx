import React, { useEffect, useRef, useState } from 'react';

export const TitleInput: React.FC<{ value: string; onCommit: (t: string) => void }> = ({ value, onCommit }) => {
  const [text, setText] = useState(value);
  const ref = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Follow renames made elsewhere (sidebar), but never fight the user while they type.
  useEffect(() => {
    if (document.activeElement !== ref.current) setText(value);
  }, [value]);

  const latest = useRef({ text, value, onCommit });
  latest.current = { text, value, onCommit };

  const commit = (t: string) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (t !== value) onCommit(t.trim() || 'Untitled');
  };

  // Switching documents within the debounce window must not lose the rename.
  useEffect(
    () => () => {
      if (!timer.current) return;
      clearTimeout(timer.current);
      const { text: t, value: v, onCommit: c } = latest.current;
      if (t !== v) c(t.trim() || 'Untitled');
    },
    []
  );

  return (
    <span className="doc-title">
      <input
        ref={ref}
        value={text}
        spellCheck={false}
        aria-label="Document title"
        onChange={(e) => {
          setText(e.target.value);
          if (timer.current) clearTimeout(timer.current);
          const t = e.target.value;
          timer.current = setTimeout(() => commit(t), 500);
        }}
        onBlur={() => commit(text)}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        className="bg-transparent text-[14px] font-medium text-ink outline-none"
      />
    </span>
  );
};

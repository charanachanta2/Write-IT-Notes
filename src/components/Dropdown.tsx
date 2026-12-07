import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface DropdownOption {
  value: string;
  label: string;
  /** Optional heading the option sits under. */
  group?: string;
  /** Custom look for the row (e.g. the label drawn in its own font). */
  preview?: React.ReactNode;
}

interface DropdownProps {
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  /** What the closed button shows; defaults to the selected option's label. */
  buttonLabel?: React.ReactNode;
  className?: string;
  menuClassName?: string;
  align?: 'left' | 'right';
  /** Put keyboard focus back on the button after choosing. Off for the editor toolbar, which hands focus to the page. */
  returnFocus?: boolean;
}

/** A calm, keyboard-friendly replacement for the browser's <select>. */
export const Dropdown: React.FC<DropdownProps> = ({
  value,
  options,
  onChange,
  ariaLabel,
  buttonLabel,
  className = '',
  menuClassName = '',
  align = 'left',
  returnFocus = true,
}) => {
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const selected = options.find((o) => o.value === value);

  const rows = useMemo(() => {
    const out: Array<{ header?: string; option?: DropdownOption; index?: number }> = [];
    let last: string | undefined;
    options.forEach((option, index) => {
      if (option.group && option.group !== last) out.push({ header: option.group });
      last = option.group;
      out.push({ option, index });
    });
    return out;
  }, [options]);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('mousedown', away);
    return () => window.removeEventListener('mousedown', away);
  }, [open]);

  useEffect(() => {
    if (open) list.current?.querySelector<HTMLElement>('[data-cursor="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [open, cursor]);

  const openMenu = () => {
    setCursor(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  };
  const pick = (v: string) => {
    onChange(v);
    setOpen(false);
    if (returnFocus) root.current?.querySelector('button')?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault();
        openMenu();
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCursor((c) => Math.min(options.length - 1, c + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCursor((c) => Math.max(0, c - 1));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      pick(options[cursor].value);
    }
  };

  return (
    <div ref={root} className="relative" onKeyDown={onKeyDown}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={id}
        // keep the editor selection while choosing a text style
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => (open ? setOpen(false) : openMenu())}
        className={`flex items-center justify-between gap-2 rounded-lg border border-line bg-card text-left text-ink outline-none transition-colors hover:border-line-strong focus-visible:border-line-strong ${className}`}
      >
        <span className="truncate">{buttonLabel ?? selected?.label}</span>
        <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-mute transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div
          ref={list}
          id={id}
          role="listbox"
          aria-label={ariaLabel}
          onMouseDown={(e) => e.preventDefault()}
          className={`absolute z-50 mt-1.5 max-h-72 min-w-full overflow-y-auto rounded-xl border border-line bg-side p-1 shadow-pop ${
            align === 'right' ? 'right-0' : 'left-0'
          } ${menuClassName}`}
        >
          {rows.map((row, i) =>
            row.header ? (
              <div key={`h${i}`} className="px-2.5 pb-1 pt-2 text-[10.5px] font-medium uppercase tracking-wider text-faint first:pt-1">
                {row.header}
              </div>
            ) : (
              <div
                key={row.option!.value}
                role="option"
                aria-selected={row.option!.value === value}
                data-cursor={row.index === cursor}
                onMouseEnter={() => setCursor(row.index!)}
                onClick={() => pick(row.option!.value)}
                className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-[13px] text-ink ${
                  row.index === cursor ? 'bg-card-hover' : ''
                }`}
              >
                <span className="min-w-0 flex-1 truncate">{row.option!.preview ?? row.option!.label}</span>
                {row.option!.value === value && <Check className="h-3.5 w-3.5 shrink-0 text-accent" />}
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
};

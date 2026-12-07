import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Trash2, X } from 'lucide-react';
import type { ChartData, ChartKind } from '../types/document';
import { ChartGraphic } from './ChartGraphic';

export const DEFAULT_CHART: ChartData = {
  chartType: 'bar',
  title: 'Sales by quarter',
  labels: ['Q1', 'Q2', 'Q3', 'Q4'],
  series: [{ name: 'This year', values: [12, 19, 14, 25] }],
};

const KINDS: Array<{ id: ChartKind; label: string }> = [
  { id: 'bar', label: 'Bars' },
  { id: 'line', label: 'Line' },
  { id: 'pie', label: 'Pie' },
];

const cellInput =
  'w-full min-w-[4.5rem] rounded-md border border-line bg-card px-2 py-1.5 text-[12.5px] text-ink outline-none focus:border-line-strong';

/** Edit a chart's type, title and numbers in a small table. Used to insert and to edit. */
export const ChartDialog: React.FC<{
  initial?: ChartData;
  onSubmit: (data: ChartData) => void;
  onClose: () => void;
}> = ({ initial, onSubmit, onClose }) => {
  const start = initial && initial.labels?.length ? initial : DEFAULT_CHART;
  const [kind, setKind] = useState<ChartKind>(start.chartType);
  const [title, setTitle] = useState(start.title);
  const [labels, setLabels] = useState<string[]>(start.labels);
  const [names, setNames] = useState<string[]>(start.series.map((s) => s.name));
  const [cells, setCells] = useState<string[][]>(
    start.labels.map((_, r) => start.series.map((s) => String(s.values[r] ?? 0)))
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const data: ChartData = {
    chartType: kind,
    title: title.trim(),
    labels: labels.map((l, i) => l.trim() || `Item ${i + 1}`),
    series: names.map((name, c) => ({
      name: name.trim(),
      values: cells.map((row) => {
        const n = Number(String(row[c] ?? '').replace(/,/g, ''));
        return Number.isFinite(n) ? n : 0;
      }),
    })),
  };

  const setCell = (r: number, c: number, v: string) =>
    setCells((prev) => prev.map((row, ri) => (ri === r ? row.map((x, ci) => (ci === c ? v : x)) : row)));

  const addRow = () => {
    setLabels((l) => [...l, `Item ${l.length + 1}`]);
    setCells((c) => [...c, names.map(() => '0')]);
  };
  const addSeries = () => {
    if (names.length >= 6) return;
    setNames((n) => [...n, `Series ${n.length + 1}`]);
    setCells((c) => c.map((row) => [...row, '0']));
  };
  const removeRow = (r: number) => {
    if (labels.length <= 1) return;
    setLabels((l) => l.filter((_, i) => i !== r));
    setCells((c) => c.filter((_, i) => i !== r));
  };
  const removeSeries = (s: number) => {
    if (names.length <= 1) return;
    setNames((n) => n.filter((_, i) => i !== s));
    setCells((c) => c.map((row) => row.filter((_, i) => i !== s)));
  };

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Chart"
        onMouseDown={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-3xl flex-col rounded-2xl border border-line bg-side text-ink shadow-pop"
      >
        <div className="flex items-center justify-between px-5 pb-2 pt-4">
          <h2 className="text-[15px] font-semibold">{initial ? 'Edit chart' : 'Insert chart'}</h2>
          <button aria-label="Close" onClick={onClose} className="rounded-md p-1 text-mute hover:bg-card-hover hover:text-ink">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid flex-1 gap-5 overflow-y-auto px-5 pb-4 md:grid-cols-[1fr_1fr]">
          <div className="min-w-0 space-y-3 text-xs">
            <div className="flex gap-1 rounded-lg bg-card p-1">
              {KINDS.map((k) => (
                <button
                  key={k.id}
                  onClick={() => setKind(k.id)}
                  aria-pressed={kind === k.id}
                  className={`flex-1 rounded-md px-3 py-1.5 font-medium ${
                    kind === k.id ? 'bg-main text-ink shadow-sm' : 'text-mute hover:text-ink'
                  }`}
                >
                  {k.label}
                </button>
              ))}
            </div>
            <label className="block">
              <span className="mb-1 block text-mute">Title</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} className={cellInput} placeholder="Chart title (optional)" />
            </label>

            <div className="overflow-x-auto">
              <table className="w-full border-separate border-spacing-1">
                <thead>
                  <tr>
                    <th className="text-left font-medium text-mute">Label</th>
                    {names.map((n, c) => (
                      <th key={c} className="font-medium">
                        <div className="flex items-center gap-1">
                          <input
                            value={n}
                            aria-label={`Series ${c + 1} name`}
                            onChange={(e) => setNames((ns) => ns.map((x, i) => (i === c ? e.target.value : x)))}
                            className={cellInput}
                          />
                          {names.length > 1 && kind !== 'pie' && (
                            <button aria-label="Remove series" onClick={() => removeSeries(c)} className="text-mute hover:text-danger">
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </th>
                    ))}
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {labels.map((l, r) => (
                    <tr key={r}>
                      <td>
                        <input
                          value={l}
                          aria-label={`Row ${r + 1} label`}
                          onChange={(e) => setLabels((ls) => ls.map((x, i) => (i === r ? e.target.value : x)))}
                          className={cellInput}
                        />
                      </td>
                      {names.map((_, c) => (
                        <td key={c}>
                          <input
                            value={cells[r]?.[c] ?? ''}
                            inputMode="decimal"
                            aria-label={`Row ${r + 1} series ${c + 1} value`}
                            onChange={(e) => setCell(r, c, e.target.value)}
                            className={cellInput}
                          />
                        </td>
                      ))}
                      <td>
                        {labels.length > 1 && (
                          <button aria-label="Remove row" onClick={() => removeRow(r)} className="p-1 text-mute hover:text-danger">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex gap-2">
              <button onClick={addRow} className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-ink hover:bg-card-hover">
                <Plus className="h-3.5 w-3.5" /> Row
              </button>
              {kind !== 'pie' && (
                <button
                  onClick={addSeries}
                  disabled={names.length >= 6}
                  className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-ink hover:bg-card-hover disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" /> Series
                </button>
              )}
            </div>
            {kind === 'pie' && <p className="text-mute">A pie chart uses the first column of numbers.</p>}
          </div>

          <div className="min-w-0 rounded-xl border border-line bg-main p-3">
            <ChartGraphic data={data} />
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
          <button onClick={onClose} className="rounded-lg border border-line px-4 py-2 text-xs text-ink hover:bg-card-hover">
            Cancel
          </button>
          <button
            onClick={() => onSubmit(data)}
            className="rounded-lg bg-inverse px-4 py-2 text-xs font-medium text-inverse-ink hover:opacity-90"
          >
            {initial ? 'Save chart' : 'Insert chart'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

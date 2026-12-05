export const FONT_OPTIONS: Array<{ label: string; stack: string }> = [
  { label: 'Source Serif 4', stack: '"Source Serif 4 Variable", "Source Serif 4", Georgia, serif' },
  { label: 'Georgia', stack: 'Georgia, Cambria, "Times New Roman", serif' },
  { label: 'Times New Roman', stack: '"Times New Roman", Times, serif' },
  { label: 'Inter', stack: '"Inter Variable", Inter, system-ui, sans-serif' },
  { label: 'System Sans', stack: 'system-ui, -apple-system, "Segoe UI", sans-serif' },
  { label: 'Monospace', stack: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace' },
];

export function resolveFontStack(label: string): string {
  return FONT_OPTIONS.find((f) => f.label === label)?.stack ?? `${label}, Georgia, serif`;
}

export function countWords(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

export function formatRelativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  if (days < 14) return 'last week';
  if (days < 30) return `${Math.floor(days / 7)} weeks ago`;
  if (days < 60) return 'last month';
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export interface FontOption {
  label: string;
  stack: string;
  group: 'Serif' | 'Sans-serif' | 'Monospace' | 'Handwriting';
}

/** Every font here is bundled with the app, so it looks the same offline and on every computer. */
export const FONT_OPTIONS: FontOption[] = [
  { label: 'Source Serif 4', group: 'Serif', stack: '"Source Serif 4 Variable", "Source Serif 4", Georgia, serif' },
  { label: 'Lora', group: 'Serif', stack: '"Lora Variable", Lora, Georgia, serif' },
  { label: 'Merriweather', group: 'Serif', stack: '"Merriweather Variable", Merriweather, Georgia, serif' },
  { label: 'Literata', group: 'Serif', stack: '"Literata Variable", Literata, Georgia, serif' },
  { label: 'Crimson Pro', group: 'Serif', stack: '"Crimson Pro Variable", "Crimson Pro", Georgia, serif' },
  { label: 'EB Garamond', group: 'Serif', stack: '"EB Garamond Variable", "EB Garamond", Georgia, serif' },
  { label: 'Playfair Display', group: 'Serif', stack: '"Playfair Display Variable", "Playfair Display", Georgia, serif' },
  { label: 'Georgia', group: 'Serif', stack: 'Georgia, Cambria, "Times New Roman", serif' },
  { label: 'Times New Roman', group: 'Serif', stack: '"Times New Roman", Times, serif' },
  { label: 'Inter', group: 'Sans-serif', stack: '"Inter Variable", Inter, system-ui, sans-serif' },
  { label: 'DM Sans', group: 'Sans-serif', stack: '"DM Sans Variable", "DM Sans", system-ui, sans-serif' },
  { label: 'Work Sans', group: 'Sans-serif', stack: '"Work Sans Variable", "Work Sans", system-ui, sans-serif' },
  { label: 'Nunito', group: 'Sans-serif', stack: '"Nunito Variable", Nunito, system-ui, sans-serif' },
  { label: 'System Sans', group: 'Sans-serif', stack: 'system-ui, -apple-system, "Segoe UI", sans-serif' },
  { label: 'JetBrains Mono', group: 'Monospace', stack: '"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, Consolas, monospace' },
  { label: 'Monospace', group: 'Monospace', stack: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace' },
  { label: 'Caveat', group: 'Handwriting', stack: '"Caveat Variable", Caveat, "Segoe Script", cursive' },
];

export const FONT_GROUPS: FontOption['group'][] = ['Serif', 'Sans-serif', 'Monospace', 'Handwriting'];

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

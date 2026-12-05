import React from 'react';
import { User } from 'lucide-react';

interface AvatarProps {
  seed: string;
  src?: string | null;
  size?: number;
  className?: string;
}

const PALETTE: Array<[string, string]> = [
  ['#f9a8d4', '#fb7185'],
  ['#fcd34d', '#f97316'],
  ['#86efac', '#14b8a6'],
  ['#93c5fd', '#6366f1'],
  ['#d8b4fe', '#8b5cf6'],
  ['#fdba74', '#ef4444'],
];

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

/** Round avatar: uses the collaborator photo when present, otherwise a soft gradient with a glyph. */
export const Avatar: React.FC<AvatarProps> = ({ seed, src, size = 24, className = '' }) => {
  const base = `shrink-0 rounded-full ring-1 ring-black/10 dark:ring-white/10 ${className}`;
  if (src) {
    return <img src={src} alt="" width={size} height={size} className={`${base} object-cover`} style={{ width: size, height: size }} />;
  }
  const [a, b] = PALETTE[hash(seed) % PALETTE.length];
  return (
    <span
      className={`${base} inline-flex items-center justify-center text-white/90`}
      style={{ width: size, height: size, background: `linear-gradient(135deg, ${a}, ${b})` }}
    >
      <User style={{ width: size * 0.56, height: size * 0.56 }} strokeWidth={2.2} />
    </span>
  );
};

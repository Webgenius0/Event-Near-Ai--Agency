import { cn } from '@/lib/utils';

/** "Jordan Rivera" → "JR", "Hudson Care Companions" → "HC" (first letters of the first two words). */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.slice(0, 2).map((w) => Array.from(w)[0] ?? '');
  return letters.join('').toUpperCase();
}

const tones = {
  /** User avatar in the top bar (G-06 "JR"). */
  brand: 'bg-brand-subtle text-brand',
  /** Agency chip badge in the sidebar (G-06 "HC"). */
  info: 'bg-status-info-bg text-status-info-fg',
} as const;

const sizes = {
  sm: 'h-5 w-5 rounded-xs text-label-s-12',
  md: 'h-8 w-8 rounded-full text-xs',
  lg: 'h-10 w-10 rounded-full text-sm',
} as const;

/** Initials in a tinted circle / square — decorative: the name is always shown next to it. */
export function InitialsAvatar({ name, tone = 'brand', size = 'md', className }: { name: string; tone?: keyof typeof tones; size?: keyof typeof sizes; className?: string }) {
  return (
    <span aria-hidden className={cn('inline-flex shrink-0 select-none items-center justify-center font-semibold', tones[tone], sizes[size], className)}>
      {initialsOf(name)}
    </span>
  );
}

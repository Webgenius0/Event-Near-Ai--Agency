import { cn } from '@/lib/utils';

/** Loading placeholder; decorative (the surrounding region carries aria-busy + a label). */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn('max-w-full animate-pulse rounded-sm bg-neutral-200 motion-reduce:animate-none', className)} />;
}

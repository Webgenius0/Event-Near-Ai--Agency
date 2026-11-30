import { type ClassValue, clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';
import { extend } from '@/theme/tokens.generated';

// Teach tailwind-merge the EverNear spacing / radius keys (p-base, gap-md, rounded-lg …) so overrides win.
const spacing = Object.keys(extend.spacing);
const twMerge = extendTailwindMerge({
  extend: {
    theme: { spacing, borderRadius: Object.keys(extend.borderRadius) },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

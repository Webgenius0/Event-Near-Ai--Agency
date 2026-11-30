'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';
import { InitialsAvatar } from './initials-avatar';

/** Photo, or initials when there is none or it can't load (e.g. demo media URLs without a host). G-08 / G-21. */
export function PersonAvatar({ name, url, className = 'h-9 w-9' }: { name: string; url: string | null; className?: string }) {
  const [failed, setFailed] = React.useState(false);
  if (!url || failed) return <InitialsAvatar name={name} size="lg" className={className} />;
  // eslint-disable-next-line @next/next/no-img-element -- signed media URLs, sized by CSS.
  return <img src={url} alt="" onError={() => setFailed(true)} className={cn('shrink-0 rounded-full object-cover', className)} />;
}

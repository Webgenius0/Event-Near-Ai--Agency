'use client';

import * as React from 'react';
import { useLocale } from 'next-intl';

/** BCP 47 tag → language name in the UI language (简中 → 英语 · 粤语); the pseudo-locale uses English (TASK-023). */
export function useLanguageName(): (tag: string) => string {
  const locale = useLocale();
  return React.useMemo(() => {
    let names: Intl.DisplayNames | null = null;
    try {
      names = new Intl.DisplayNames([locale === 'zh-Hans' ? 'zh-Hans' : 'en'], { type: 'language' });
    } catch {
      names = null;
    }
    return (tag: string) => {
      try {
        return names?.of(tag) ?? tag;
      } catch {
        return tag;
      }
    };
  }, [locale]);
}

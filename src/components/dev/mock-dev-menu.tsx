'use client';

import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Settings2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Select } from '@/components/ui/input';
import { resetDb } from '@/mocks/db';
import { getMockSettings, setMockSettings, subscribeMockSettings } from '@/mocks/runtime';
import type { MockSettings } from '@/mocks/runtime';

const ERROR_RATES = [0, 0.1, 0.25, 0.5] as const;

/** Dev-only mock controls (spine §4): latency, error rate, large table set, reset. Never in production. */
export function MockDevMenu() {
  const t = useTranslations('dev');
  const queryClient = useQueryClient();
  const [open, setOpen] = React.useState(false);
  const [settings, setSettings] = React.useState<MockSettings>(getMockSettings);
  const [resetDone, setResetDone] = React.useState(false);
  React.useEffect(() => subscribeMockSettings(setSettings), []);

  const update = (patch: Partial<MockSettings>) => {
    setMockSettings(patch);
    void queryClient.invalidateQueries();
  };

  return (
    <>
      <Button variant="secondary" size="icon" aria-label={t('open')} onClick={() => setOpen(true)} data-dev-tool className="fixed bottom-base right-base z-30 rounded-full">
        <Settings2 aria-hidden className="h-5 w-5" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen} title={t('title')} description={t('note')}>
        <div className="flex flex-col gap-base">
          <label className="flex min-h-11 items-center gap-md text-primary">
            <input type="checkbox" className="h-5 w-5 accent-action-primary" checked={settings.latency} onChange={(e) => update({ latency: e.target.checked })} />
            {t('latency')}
          </label>
          <label className="flex min-h-11 items-center gap-md text-primary">
            <input type="checkbox" className="h-5 w-5 accent-action-primary" checked={settings.largeDataset} onChange={(e) => update({ largeDataset: e.target.checked })} />
            {t('largeDataset')}
          </label>
          <label className="flex flex-col gap-xs text-sm font-medium text-primary">
            {t('errorRate')}
            <Select value={String(settings.errorRate)} onChange={(e) => update({ errorRate: Number(e.target.value) })}>
              {ERROR_RATES.map((r) => (
                <option key={r} value={String(r)}>
                  {r === 0 ? t('errorRateOff') : `${Math.round(r * 100)}%`}
                </option>
              ))}
            </Select>
          </label>
          <div className="flex flex-wrap items-center gap-md">
            <Button
              variant="secondary"
              onClick={() => {
                resetDb();
                setResetDone(true);
                void queryClient.invalidateQueries();
              }}
            >
              {t('reset')}
            </Button>
            {resetDone && <p role="status" className="text-sm text-secondary">{t('resetDone')}</p>}
          </div>
        </div>
      </Dialog>
    </>
  );
}

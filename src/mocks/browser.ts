import { setupWorker } from 'msw/browser';
import { env } from '@/config/env';
import { configureMockClock } from './db';
import { handlers } from './handlers';

/** Starts MSW in the browser (DATA_SOURCE=mock). Unhandled non-API requests pass through. */
export async function startMockWorker(): Promise<void> {
  configureMockClock({ shift: env.mockTimeShift });
  const worker = setupWorker(...handlers);
  await worker.start({ onUnhandledRequest: 'bypass', quiet: env.appEnv !== 'development' });
}

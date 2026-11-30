import { setupServer } from 'msw/node';
import { handlers } from './handlers';

/** MSW for Vitest (spine §6: tests run against the same mock layer as the browser). */
export const server = setupServer(...handlers);

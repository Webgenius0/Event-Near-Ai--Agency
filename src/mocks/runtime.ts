/**
 * Mock runtime settings (dev menu). Per browser tab, persisted in localStorage when available.
 * Spine §4: latency 300–1500 ms and an optional error rate.
 */
export interface MockSettings {
  /** Simulate 300–1500 ms latency. Off in unit tests. */
  latency: boolean;
  /** 0–1: share of requests that fail with 500 SERVER_ERROR (auth and config calls excluded). */
  errorRate: number;
  /** Hudson (agency 11) and Super Admin also see the 1,200-booking table set. */
  largeDataset: boolean;
}

const STORAGE_KEY = 'evernear.mock.settings';
export const DEFAULT_MOCK_SETTINGS: MockSettings = { latency: true, errorRate: 0, largeDataset: true };

let settings: MockSettings = load();
const listeners = new Set<(s: MockSettings) => void>();

function load(): MockSettings {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_MOCK_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<MockSettings>;
    return {
      latency: typeof parsed.latency === 'boolean' ? parsed.latency : DEFAULT_MOCK_SETTINGS.latency,
      errorRate: typeof parsed.errorRate === 'number' ? Math.min(Math.max(parsed.errorRate, 0), 1) : 0,
      largeDataset: typeof parsed.largeDataset === 'boolean' ? parsed.largeDataset : DEFAULT_MOCK_SETTINGS.largeDataset,
    };
  } catch {
    return { ...DEFAULT_MOCK_SETTINGS };
  }
}

export function getMockSettings(): MockSettings {
  return settings;
}

export function setMockSettings(patch: Partial<MockSettings>): MockSettings {
  settings = { ...settings, ...patch };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Private mode / blocked storage: settings stay in memory.
  }
  for (const l of listeners) l(settings);
  return settings;
}

export function subscribeMockSettings(listener: (s: MockSettings) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Tests: deterministic settings without touching storage. */
export function overrideMockSettingsForTests(patch: Partial<MockSettings>): void {
  settings = { ...DEFAULT_MOCK_SETTINGS, latency: false, ...patch };
}

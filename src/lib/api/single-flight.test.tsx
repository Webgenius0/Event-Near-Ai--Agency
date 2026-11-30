import * as React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useSingleFlightMutation } from './single-flight';

function setup(mutationFn: (n: number) => Promise<number>) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return renderHook(() => useSingleFlightMutation({ mutationFn }), { wrapper });
}

describe('useSingleFlightMutation (NFR-12, BUG-004)', () => {
  it('two calls in the same tick send one request', async () => {
    let release!: (n: number) => void;
    const fn = vi.fn((n: number) => new Promise<number>((resolve) => (release = (value) => resolve(value + n))));
    const { result } = setup(fn);
    act(() => {
      result.current.mutate(1);
      result.current.mutate(2);
    });
    await waitFor(() => expect(fn).toHaveBeenCalled());
    await act(async () => release(7));
    await waitFor(() => expect(result.current.data).toBe(8));
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn.mock.calls[0]?.[0]).toBe(1);
  });

  it('mutateAsync during a running call returns that call', async () => {
    const fn = vi.fn(async (n: number) => n * 10);
    const { result } = setup(fn);
    let pair: number[] = [];
    await act(async () => {
      pair = await Promise.all([result.current.mutateAsync(1), result.current.mutateAsync(2)]);
    });
    expect(pair).toEqual([10, 10]);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('stays locked until the settled state renders, then allows the next attempt (retry after an error)', async () => {
    const fn = vi.fn(async (n: number) => {
      if (n === 1) throw new Error('offline');
      return n;
    });
    const { result } = setup(fn);
    act(() => result.current.mutate(1));
    await waitFor(() => expect(result.current.isError).toBe(true));
    act(() => result.current.mutate(2));
    await waitFor(() => expect(result.current.data).toBe(2));
    expect(fn).toHaveBeenCalledTimes(2);
  });
});

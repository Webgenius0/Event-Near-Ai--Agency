'use client';

import * as React from 'react';
import { useMutation } from '@tanstack/react-query';
import type { DefaultError, UseMutationOptions, UseMutationResult } from '@tanstack/react-query';

/**
 * `useMutation` with a synchronous single-flight guard (NFR-12, BUG-004).
 *
 * `isPending` locks a button only after React re-renders, and TanStack Query notifies observers in a later
 * tick, so both clicks of a fast double click can reach `mutate`. The guard is a ref, set on the first
 * call. While it is set, `mutate` does nothing and `mutateAsync` returns the call already running. It is
 * cleared once React has rendered the settled state (not in `onSettled`). A whole mock round trip can
 * finish before that render, and the button must stay locked until the screen shows the result. As a
 * result the Idempotency-Key of the running call is never rotated by a second click.
 */
export function useSingleFlightMutation<TData = unknown, TError = DefaultError, TVariables = void, TContext = unknown>(
  options: UseMutationOptions<TData, TError, TVariables, TContext>,
): UseMutationResult<TData, TError, TVariables, TContext> {
  const mutation = useMutation(options);
  const inFlight = React.useRef<Promise<TData> | null>(null);
  const { mutateAsync, isPending, submittedAt } = mutation;

  // Runs after a commit that shows a new attempt settled (or a reset); the screen now reflects the result.
  React.useEffect(() => {
    if (!isPending) inFlight.current = null;
  }, [isPending, submittedAt]);

  const guardedMutateAsync = React.useCallback<typeof mutateAsync>(
    (...args) => {
      if (inFlight.current) return inFlight.current;
      const promise = mutateAsync(...args);
      inFlight.current = promise;
      return promise;
    },
    [mutateAsync],
  );

  const guardedMutate = React.useCallback<typeof mutation.mutate>(
    (...args) => {
      // Errors reach the caller through `onError` / the mutation state, as with `useMutation().mutate`.
      guardedMutateAsync(...args).catch(() => undefined);
    },
    [guardedMutateAsync],
  );

  return { ...mutation, mutate: guardedMutate, mutateAsync: guardedMutateAsync } as UseMutationResult<TData, TError, TVariables, TContext>;
}

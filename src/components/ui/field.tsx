import * as React from 'react';
import { cn } from '@/lib/utils';

export interface FieldProps {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  className?: string;
  /** Receives the ids to wire into the control (aria-describedby / aria-invalid). */
  children: (control: { id: string; 'aria-describedby'?: string; invalid: boolean }) => React.ReactNode;
}

/** Label + control + hint + inline error (422 field errors land here). */
export function Field({ id, label, hint, error, className, children }: FieldProps) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  return (
    <div className={cn('flex flex-col gap-xs', className)}>
      <label htmlFor={id} className="text-sm font-medium text-primary">
        {label}
      </label>
      {children({ id, 'aria-describedby': describedBy, invalid: Boolean(error) })}
      {hint && !error && (
        <p id={hintId} className="text-sm text-secondary">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

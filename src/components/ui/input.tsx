import * as React from 'react';
import { cn } from '@/lib/utils';
import { focusRing } from './focus';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}

// Border colour: border-strong per Figma. Q-012 (PROPOSED) may change form-control borders for 3:1 contrast.
export const Input = React.forwardRef<HTMLInputElement, InputProps>(function Input({ className, invalid, ...props }, ref) {
  return (
    <input
      ref={ref}
      aria-invalid={invalid || undefined}
      className={cn(
        'min-h-11 w-full rounded-md border border-strong bg-canvas px-md text-base text-primary placeholder:text-secondary disabled:cursor-not-allowed disabled:bg-subtle',
        focusRing,
        invalid && 'border-danger',
        className,
      )}
      {...props}
    />
  );
});

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className, ...props },
  ref,
) {
  return (
    <select
      ref={ref}
      className={cn('min-h-11 max-w-full rounded-md border border-strong bg-canvas px-md text-base text-primary', focusRing, className)}
      {...props}
    />
  );
});

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea({ className, invalid, ...props }, ref) {
  return (
    <textarea
      ref={ref}
      aria-invalid={invalid || undefined}
      className={cn(
        'min-h-24 w-full rounded-md border border-strong bg-canvas px-md py-sm text-base text-primary placeholder:text-secondary',
        focusRing,
        invalid && 'border-danger',
        className,
      )}
      {...props}
    />
  );
});

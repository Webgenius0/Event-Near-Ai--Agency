import * as React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { focusRing } from './focus';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive' | 'link';
export type ButtonSize = 'md' | 'sm' | 'icon';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Shows a spinner, sets aria-busy and blocks repeat clicks while an action is running. */
  isLoading?: boolean;
}

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-action-primary text-on-brand hover:bg-action-primary-pressed active:bg-action-primary-pressed disabled:bg-action-primary-disabled',
  secondary: 'border border-strong bg-card text-primary hover:bg-subtle active:bg-brand-subtle',
  ghost: 'text-primary hover:bg-subtle active:bg-brand-subtle',
  destructive: 'bg-action-destructive text-on-brand hover:opacity-90',
  link: 'text-brand underline-offset-4 hover:underline',
};

// Every size keeps the 44 px minimum touch target (spine §5.3).
const sizes: Record<ButtonSize, string> = {
  md: 'min-h-11 px-base text-base',
  sm: 'min-h-11 px-md text-sm',
  icon: 'h-11 w-11 shrink-0',
};

const base =
  'inline-flex select-none items-center justify-center gap-sm rounded-md font-medium transition-[background-color,transform] active:scale-[0.98] disabled:cursor-not-allowed disabled:active:scale-100';

/** Button look for links that navigate (`<Link className={buttonClasses()}>`), so a link never pretends to be a button. */
export function buttonClasses({ variant = 'primary', size = 'md', className }: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}): string {
  return cn(base, focusRing, variants[variant], sizes[size], className);
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = 'primary', size = 'md', isLoading = false, disabled, children, type = 'button', ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
      className={buttonClasses({ variant, size, className })}
      {...props}
    >
      {isLoading && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
});

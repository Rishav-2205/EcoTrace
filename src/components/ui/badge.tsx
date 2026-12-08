import * as React from 'react';
import { cn } from '@/lib/utils';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'default' | 'secondary' | 'outline' | 'success' | 'warning' | 'destructive';
}

export function Badge({ className, variant = 'default', ...props }: BadgeProps) {
  const variantClasses: Record<NonNullable<BadgeProps['variant']>, string> = {
    default: 'bg-accent text-accent-foreground border-transparent',
    secondary: 'bg-muted text-muted-foreground border-border',
    outline: 'bg-transparent text-foreground border-border',
    success:
      'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0] dark:bg-[#14532D] dark:text-[#4ADE80] dark:border-[#166534]',
    warning:
      'bg-[#FEF3C7] text-[#D97706] border-[#FDE68A] dark:bg-[#422006] dark:text-[#FBBF24] dark:border-[#78350F]',
    destructive:
      'bg-[#FEE2E2] text-[#DC2626] border-[#FECACA] dark:bg-[#450A0A] dark:text-[#F87171] dark:border-[#7F1D1D]',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium leading-tight',
        variantClasses[variant],
        className
      )}
      {...props}
    />
  );
}

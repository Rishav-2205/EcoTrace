import { cn } from '@/lib/utils';

export function EcoLogo({
  collapsed = false,
  className,
}: {
  collapsed?: boolean;
  className?: string;
}) {
  return (
    <div className={cn('flex items-center gap-2.5 select-none', className)}>
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent text-primary border border-primary/20">
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M19.5 4.5C12.5 4.5 6.5 8.5 5 16.5C11.5 16.5 17 12.8 19.5 4.5Z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M4.5 19.5C7 15.2 10.8 11.8 15.5 9"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <circle cx="15.5" cy="9" r="1.5" fill="currentColor" />
        </svg>
      </div>
      {!collapsed && (
        <span className="text-base font-semibold tracking-tight text-foreground">EcoTrace</span>
      )}
    </div>
  );
}

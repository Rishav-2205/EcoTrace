import { AlertCircle, RefreshCw } from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';
import { Button } from './button';

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export function ErrorState({
  title = 'Unable to load data',
  message,
  onRetry,
}: ErrorStateProps) {
  const { apiMode, switchApiMode } = useWorkspace();

  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center rounded-lg border border-destructive/40 bg-surface px-6 py-10 text-center"
    >
      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <AlertCircle className="h-5 w-5" />
      </div>
      <h3 className="mt-3 text-sm font-semibold text-foreground">{title}</h3>
      <p className="mt-1 max-w-lg text-xs text-muted-foreground leading-relaxed">{message}</p>
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        {onRetry && (
          <Button variant="outline" size="sm" onClick={onRetry}>
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </Button>
        )}
        {apiMode === 'live' && (
          <Button
            variant="soft"
            size="sm"
            onClick={() => switchApiMode('mock')}
          >
            Enable Standalone Mock Mode
          </Button>
        )}
      </div>
    </div>
  );
}

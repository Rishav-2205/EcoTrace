import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  ChevronDown,
  ChevronRight,
  RefreshCw,
  CheckCircle2,
  ExternalLink,
  RotateCcw,
} from 'lucide-react';
import { getApiUrl } from '@/api/client';
import { validationService } from '@/api/services';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useToast } from '@/context/ToastContext';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { ValidationResultStatusBadge } from '@/components/ui/status-badge';
import { PageLoadingSkeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/error-state';
import { cn, formatDateTime } from '@/lib/utils';
import type { ValidationResultItem } from '@/types/domain';

function IssueRow({
  item,
  onResolve,
  isPending,
}: {
  item: ValidationResultItem;
  onResolve: (payload: {
    findingId: string;
    status: 'OPEN' | 'RESOLVED';
    selectedValue?: string;
    selectedFieldId?: string;
    justification?: string;
  }) => void;
  isPending: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [selectedFieldId, setSelectedFieldId] = useState<string>('');
  const [correctedValue, setCorrectedValue] = useState<string>(item.resolvedValue || '');
  const [justification, setJustification] = useState<string>(item.resolutionNote || '');

  const isConflict = item.validationStatus === 'CONFLICT';
  const isOpen = item.resolutionStatus === 'OPEN' && item.validationStatus !== 'VALID';

  return (
    <div
      className={cn(
        'rounded-lg border border-border bg-surface transition-colors',
        expanded && 'border-primary'
      )}
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {expanded ? (
            <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
          ) : (
            <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
          )}
          <span className="text-xs font-medium text-foreground truncate">{item.title}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {item.resolutionStatus === 'RESOLVED' && item.validationStatus !== 'VALID' && (
            <span className="rounded border border-border bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              Resolved
            </span>
          )}
          <ValidationResultStatusBadge status={item.validationStatus} />
        </div>
      </button>

      {expanded && (
        <div className="border-t border-border bg-background px-4 py-4 space-y-4 text-xs">
          {/* 1. Explanation */}
          <p className="text-foreground leading-relaxed">{item.explanation}</p>

          {/* 2. Relevant / Competing Values */}
          {item.competingValues.length > 0 ? (
            <div className="space-y-2">
              <p className="text-[11px] font-medium text-muted-foreground">
                Competing values across sources
              </p>
              <div className="space-y-1.5">
                {item.competingValues.map((cv, idx) => {
                  const isPicked =
                    (cv.fieldId && selectedFieldId === cv.fieldId) ||
                    (!selectedFieldId && correctedValue === cv.value);
                  return (
                    <div
                      key={`${cv.documentId}-${cv.fieldId || idx}`}
                      className={cn(
                        'flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2',
                        isPicked ? 'border-primary bg-accent' : 'border-border bg-surface'
                      )}
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="font-mono font-semibold text-foreground">{cv.value}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {cv.documentName} • {cv.sourceReference}
                        </div>
                        {cv.sourceSnippet && (
                          <div className="text-[11px] text-muted-foreground truncate max-w-xl">
                            {cv.sourceSnippet}
                          </div>
                        )}
                      </div>
                      {isOpen && (
                        <Button
                          type="button"
                          size="sm"
                          variant={isPicked ? 'secondary' : 'outline'}
                          className="h-7 text-[11px]"
                          onClick={() => {
                            setSelectedFieldId(cv.fieldId || '');
                            setCorrectedValue(cv.value);
                          }}
                        >
                          {isPicked ? 'Selected' : 'Use value'}
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            item.currentValue && (
              <div className="text-[11px] text-muted-foreground">
                Current value:{' '}
                <span className="font-mono font-medium text-foreground">{item.currentValue}</span>
              </div>
            )
          )}

          {/* 3. Source Evidence */}
          {item.evidenceRefs.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-muted-foreground">Source evidence</p>
              <div className="space-y-1.5">
                {item.evidenceRefs.map((ev, idx) => (
                  <div
                    key={`${ev.documentId}-${ev.fieldId || idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface px-3 py-2 text-[11px]"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-medium text-foreground">
                        {ev.documentName} — {ev.sourceReference || `Page ${ev.pageNumber}`}
                      </div>
                      {ev.sourceSnippet && (
                        <div className="text-muted-foreground truncate max-w-lg">
                          {ev.sourceSnippet}
                        </div>
                      )}
                    </div>
                    {!ev.documentId.startsWith('product:') && (
                      <a
                        href={getApiUrl(`/api/v1/documents/${ev.documentId}/file?disposition=inline`)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-primary hover:underline shrink-0"
                      >
                        Open source
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 4. Resolution Action */}
          {isOpen ? (
            <div className="rounded-md border border-border bg-surface p-3 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(isConflict ||
                  item.validationStatus === 'INVALID' ||
                  item.validationStatus === 'MISSING') && (
                  <div className="space-y-1">
                    <Label htmlFor={`val-${item.id}`} className="text-[11px]">
                      {isConflict ? 'Selected or corrected value' : 'Corrected value (optional)'}
                    </Label>
                    <Input
                      id={`val-${item.id}`}
                      placeholder={isConflict ? 'Select above or enter value' : 'Enter corrected value'}
                      value={correctedValue}
                      onChange={(e) => {
                        setCorrectedValue(e.target.value);
                        setSelectedFieldId('');
                      }}
                      className="h-8 text-xs"
                    />
                  </div>
                )}

                <div
                  className={cn(
                    'space-y-1',
                    !(
                      isConflict ||
                      item.validationStatus === 'INVALID' ||
                      item.validationStatus === 'MISSING'
                    ) && 'sm:col-span-2'
                  )}
                >
                  <Label htmlFor={`just-${item.id}`} className="text-[11px]">
                    Decision justification {isConflict ? '(required)' : '(optional)'}
                  </Label>
                  <Input
                    id={`just-${item.id}`}
                    placeholder="Record why this value or evidence status is resolved"
                    value={justification}
                    onChange={(e) => setJustification(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                {item.validationStatus === 'MISSING' || item.validationStatus === 'NEEDS_REVIEW' ? (
                  <Link
                    to="/workspace/documents"
                    className="text-[11px] font-medium text-primary hover:underline"
                  >
                    Go to Documents to upload or verify
                  </Link>
                ) : (
                  <span />
                )}
                <Button
                  type="button"
                  size="sm"
                  disabled={isPending}
                  onClick={() =>
                    onResolve({
                      findingId: item.id,
                      status: 'RESOLVED',
                      selectedValue: correctedValue.trim() || undefined,
                      selectedFieldId: selectedFieldId || undefined,
                      justification: justification.trim() || undefined,
                    })
                  }
                >
                  Resolve Issue
                </Button>
              </div>
            </div>
          ) : (
            item.validationStatus !== 'VALID' && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface px-3 py-2.5 text-[11px]">
                <div className="space-y-0.5">
                  <div className="font-medium text-foreground">
                    Resolved{item.resolvedValue ? `: ${item.resolvedValue}` : ''}
                  </div>
                  {item.resolutionNote && (
                    <div className="text-muted-foreground">Note: {item.resolutionNote}</div>
                  )}
                  {item.resolvedAt && (
                    <div className="text-muted-foreground">
                      {formatDateTime(item.resolvedAt)} by {item.resolvedBy || 'Workspace Reviewer'}
                    </div>
                  )}
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-[11px]"
                  disabled={isPending}
                  onClick={() =>
                    onResolve({
                      findingId: item.id,
                      status: 'OPEN',
                      justification: 'Reopened for further review',
                    })
                  }
                >
                  <RotateCcw className="h-3 w-3" />
                  Reopen
                </Button>
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
}

export function ValidationPage() {
  const queryClient = useQueryClient();
  const { selectedProductId } = useWorkspace();
  const { toast } = useToast();
  const [showResolved, setShowResolved] = useState(false);

  const productId = selectedProductId || 'prod-aquapure-500';

  const {
    data: report,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['validation', productId],
    queryFn: () => validationService.run(productId),
  });

  const revalidateMutation = useMutation({
    mutationFn: () => validationService.run(productId),
    onSuccess: (next) => {
      queryClient.setQueryData(['validation', productId], next);
      toast({
        title: 'Validation updated',
        description: `${next.summary.openIssuesCount} issue${next.summary.openIssuesCount === 1 ? '' : 's'} need attention.`,
        variant: 'info',
      });
    },
    onError: (err) => {
      toast({
        title: 'Validation failed',
        description: err instanceof Error ? err.message : 'Unable to validate.',
        variant: 'error',
      });
    },
  });

  const resolveMutation = useMutation({
    mutationFn: (payload: {
      findingId: string;
      status: 'OPEN' | 'RESOLVED';
      selectedValue?: string;
      selectedFieldId?: string;
      justification?: string;
    }) =>
      validationService.resolveResult(payload.findingId, {
        status: payload.status,
        selectedValue: payload.selectedValue,
        selectedFieldId: payload.selectedFieldId,
        justification: payload.justification,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['validation', productId] });
      toast({ title: 'Validation finding updated', variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'Unable to resolve',
        description: err instanceof Error ? err.message : 'Check required inputs.',
        variant: 'error',
      });
    },
  });

  if (isLoading) return <PageLoadingSkeleton />;
  if (isError) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : 'Unable to load validation results.'}
        onRetry={() => refetch()}
      />
    );
  }
  if (!report) return null;

  const { summary, findings } = report;
  const openFindings = findings.filter(
    (f) => f.resolutionStatus === 'OPEN' && f.validationStatus !== 'VALID'
  );
  const resolvedOrValid = findings.filter(
    (f) => f.resolutionStatus === 'RESOLVED' || f.validationStatus === 'VALID'
  );
  const visibleFindings = showResolved ? findings : openFindings;

  return (
    <div className="space-y-5 max-w-4xl">
      {/* Simple Attention Summary */}
      <Card>
        <CardContent className="p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-foreground">
              {summary.openIssuesCount === 0
                ? 'No issues need attention.'
                : `${summary.openIssuesCount} ${summary.openIssuesCount === 1 ? 'issue needs' : 'issues need'} attention.`}
            </h2>
            <p className="text-xs text-muted-foreground">
              {summary.productName} • Checked {formatDateTime(summary.lastValidatedAt)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {resolvedOrValid.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setShowResolved((v) => !v)}
              >
                {showResolved ? 'Hide resolved' : `Show resolved (${resolvedOrValid.length})`}
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => revalidateMutation.mutate()}
              disabled={revalidateMutation.isPending}
            >
              <RefreshCw
                className={cn('h-3.5 w-3.5', revalidateMutation.isPending && 'animate-spin')}
              />
              Revalidate
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Expandable Issue List */}
      {visibleFindings.length === 0 ? (
        <Card>
          <CardContent className="p-6 flex items-center gap-3 text-xs text-muted-foreground">
            <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />
            <span>All checked packaging fields and supporting evidence are currently valid.</span>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {visibleFindings.map((item) => (
            <IssueRow
              key={item.id}
              item={item}
              onResolve={(p) => resolveMutation.mutate(p)}
              isPending={resolveMutation.isPending}
            />
          ))}
        </div>
      )}
    </div>
  );
}

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CheckCheck, X, Lightbulb, ChevronDown, ChevronRight, FileText } from 'lucide-react';
import { recommendationsService } from '@/api/services';
import { useToast } from '@/context/ToastContext';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { RecommendationStatusBadge } from '@/components/ui/status-badge';
import { PageLoadingSkeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/error-state';
import { EmptyState } from '@/components/ui/empty-state';
import type { RecommendationStatus } from '@/types/domain';

export function RecommendationsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const { data: recommendations = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ['recommendations'],
    queryFn: recommendationsService.list,
  });

  const updateMutation = useMutation({
    mutationFn: (payload: { id: string; status: RecommendationStatus }) =>
      recommendationsService.update(payload.id, { status: payload.status }),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['recommendations'] });
      toast({
        title: `Recommendation marked ${updated.status}`,
        variant: 'success',
      });
    },
  });

  if (isLoading) return <PageLoadingSkeleton />;
  if (isError) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : 'Unable to load recommendations.'}
        onRetry={() => refetch()}
      />
    );
  }

  if (recommendations.length === 0) {
    return (
      <div className="max-w-4xl">
        <EmptyState
          icon={<Lightbulb className="h-4 w-4" />}
          title="No recommendations available."
          description="Recommendations are generated only from actual assessment findings."
          actionLabel="Go to Assessment"
          onAction={() => navigate('/workspace/assessment')}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4 max-w-4xl">
      {recommendations.map((rec) => {
        const isExpanded = Boolean(expandedIds[rec.id]);
        return (
          <Card key={rec.id}>
            <CardContent className="p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                    <span className="font-medium text-primary">{rec.priority} Priority</span>
                    <span>•</span>
                    <span>{rec.componentName}</span>
                  </div>
                  <h2 className="text-sm font-semibold text-foreground">{rec.title}</h2>
                </div>
                <RecommendationStatusBadge status={rec.status} />
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                <div>
                  <span className="text-[11px] font-medium text-muted-foreground">Issue</span>
                  <p className="text-foreground mt-0.5">{rec.relatedFindingTitle}</p>
                </div>
                <div>
                  <span className="text-[11px] font-medium text-muted-foreground">
                    Why it matters
                  </span>
                  <p className="text-muted-foreground mt-0.5">{rec.reasoning}</p>
                </div>
              </div>

              {/* Action Bar & Progressive Disclosure Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedIds((prev) => ({ ...prev, [rec.id]: !prev[rec.id] }))
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  {isExpanded ? (
                    <>
                      <ChevronDown className="h-3.5 w-3.5" />
                      Hide context
                    </>
                  ) : (
                    <>
                      <ChevronRight className="h-3.5 w-3.5" />
                      Supporting evidence &amp; context
                    </>
                  )}
                </button>

                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => updateMutation.mutate({ id: rec.id, status: 'ACCEPTED' })}
                    disabled={updateMutation.isPending}
                  >
                    <Check className="h-3.5 w-3.5" />
                    Accept
                  </Button>
                  <Button
                    size="sm"
                    variant="soft"
                    onClick={() => updateMutation.mutate({ id: rec.id, status: 'COMPLETED' })}
                    disabled={updateMutation.isPending}
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    Done
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:text-destructive"
                    onClick={() => updateMutation.mutate({ id: rec.id, status: 'REJECTED' })}
                    disabled={updateMutation.isPending}
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              {isExpanded && (
                <div className="rounded-md border border-border bg-background p-3 space-y-2 text-xs">
                  <div>
                    <span className="text-[11px] font-medium text-muted-foreground">
                      Expected Outcome
                    </span>
                    <p className="text-foreground mt-0.5">{rec.expectedImprovement}</p>
                  </div>
                  <div>
                    <span className="text-[11px] font-medium text-muted-foreground">
                      Supporting Evidence
                    </span>
                    {rec.supportingEvidence.length === 0 ? (
                      <p className="text-muted-foreground mt-0.5">
                        No supporting documents linked yet.
                      </p>
                    ) : (
                      <div className="mt-1 space-y-1">
                        {rec.supportingEvidence.map((ev) => (
                          <div
                            key={`${ev.documentId}-${ev.pageNumber}`}
                            className="flex items-center gap-1.5 text-foreground"
                          >
                            <FileText className="h-3 w-3 text-primary" />
                            <span>{ev.documentName}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

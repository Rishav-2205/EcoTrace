import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Play,
  ChevronDown,
  ChevronRight,
  FileText,
  ArrowRight,
  ClipboardCheck,
  AlertTriangle,
  HelpCircle,
  CheckCircle2,
} from 'lucide-react';
import {
  assessmentsService,
  productsService,
  requirementsService,
} from '@/api/services';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useToast } from '@/context/ToastContext';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/input';
import {
  AssessmentStatusBadge,
  BindingNatureBadge,
  VerificationLevelBadge,
} from '@/components/ui/status-badge';
import { PageLoadingSkeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/error-state';
import { EmptyState } from '@/components/ui/empty-state';
import { formatDate, formatDateTime } from '@/lib/utils';
import type { AssessmentResultItem } from '@/types/domain';

function ExpandableAssessmentItem({
  item,
  description,
}: {
  item: AssessmentResultItem;
  description?: string;
}) {
  const [openExplanation, setOpenExplanation] = useState(false);
  const [openEvidence, setOpenEvidence] = useState(false);

  return (
    <div className="rounded-lg border border-border bg-surface">
      {/* Level 1: Answer First */}
      <button
        type="button"
        onClick={() => setOpenExplanation((v) => !v)}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/30 transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {openExplanation ? (
            <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
          ) : (
            <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
          )}
          <div className="min-w-0">
            <div className="text-xs font-medium text-foreground truncate">
              {item.requirementName}
            </div>
            <div className="text-[11px] text-muted-foreground truncate">
              {item.applicableComponent}
            </div>
          </div>
        </div>
        <AssessmentStatusBadge status={item.result} />
      </button>

      {/* Level 2: Concise Explanation */}
      {openExplanation && (
        <div className="border-t border-border/70 bg-background/60 px-4 py-3 space-y-2.5 text-xs">
          <p className="text-foreground leading-relaxed">{item.explanation}</p>

          <button
            type="button"
            onClick={() => setOpenEvidence((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
          >
            {openEvidence ? 'Hide source evidence & rule context' : 'Show source evidence & rule context'}
          </button>

          {/* Level 3: Full Traceability & Regulatory Context */}
          {openEvidence && (
            <div className="rounded-md border border-border bg-surface p-3 space-y-2.5 text-[11px]">
              <div className="flex flex-wrap gap-1.5">
                <VerificationLevelBadge level={item.verificationLevel} />
                <BindingNatureBadge nature={item.bindingNature} />
              </div>

              {description && (
                <p className="text-muted-foreground">{description}</p>
              )}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <span className="text-muted-foreground">Observed value</span>
                  <p className="font-medium text-foreground">{item.observedValue}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Expected value</span>
                  <p className="font-medium text-foreground">{item.expectedValue}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Rule reference</span>
                  <p className="font-medium text-foreground">{item.legalSourceReference}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Effective date</span>
                  <p className="font-medium text-foreground">{formatDate(item.effectiveDate)}</p>
                </div>
              </div>

              <div>
                <span className="text-muted-foreground">Supporting documents</span>
                {item.supportingEvidence.length === 0 ? (
                  <p className="text-muted-foreground mt-0.5">No supporting documents linked.</p>
                ) : (
                  <div className="mt-1 space-y-1">
                    {item.supportingEvidence.map((ev) => (
                      <div
                        key={`${ev.documentId}-${ev.pageNumber}`}
                        className="flex items-center gap-1.5 text-foreground"
                      >
                        <FileText className="h-3 w-3 text-primary" />
                        <span>{ev.documentName}</span>
                        {ev.pageNumber && (
                          <span className="text-muted-foreground">(Page {ev.pageNumber})</span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function ComplianceAssessmentPage() {
  const queryClient = useQueryClient();
  const { selectedProductId } = useWorkspace();
  const { toast } = useToast();

  const [activeAssessmentId, setActiveAssessmentId] = useState<string>('');
  const [showPassed, setShowPassed] = useState(false);
  const [showRules, setShowRules] = useState(false);

  const { data: products = [] } = useQuery({
    queryKey: ['products'],
    queryFn: productsService.list,
  });

  const {
    data: assessments = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['assessments', selectedProductId],
    queryFn: () => assessmentsService.list(selectedProductId),
  });

  const { data: euRequirements = [] } = useQuery({
    queryKey: ['requirements', 'EU'],
    queryFn: () => requirementsService.list('EU'),
  });

  useEffect(() => {
    if (assessments.length > 0 && !assessments.some((a) => a.id === activeAssessmentId)) {
      setActiveAssessmentId(assessments[0].id);
    }
  }, [assessments, activeAssessmentId]);

  const runMutation = useMutation({
    mutationFn: () =>
      assessmentsService.run({
        productId: selectedProductId,
        regions: ['EU'],
      }),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['assessments'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
      queryClient.invalidateQueries({ queryKey: ['risk-findings'] });
      queryClient.invalidateQueries({ queryKey: ['recommendations'] });
      setActiveAssessmentId(created.id);
      toast({
        title: 'EU assessment completed',
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'Assessment failed',
        description: err instanceof Error ? err.message : 'Unable to execute assessment',
        variant: 'error',
      });
    },
  });

  if (isLoading) return <PageLoadingSkeleton />;
  if (isError) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : 'Unable to load EU assessments.'}
        onRetry={() => refetch()}
      />
    );
  }

  const activeProduct = products.find((p) => p.id === selectedProductId) || products[0];
  const activeAssessment =
    assessments.find((a) => a.id === activeAssessmentId) || assessments[0];
  const euResults = activeAssessment
    ? activeAssessment.results.filter((r) => r.jurisdiction === 'EU')
    : [];

  const issues = euResults.filter((r) => r.result === 'FAIL' || r.result === 'CONFLICT');
  const missing = euResults.filter((r) => r.result === 'UNKNOWN');
  const passedOrNa = euResults.filter(
    (r) => r.result === 'PASS' || r.result === 'NOT_APPLICABLE'
  );
  const requirementLookup = new Map(euRequirements.map((r) => [r.id, r]));

  return (
    <div className="space-y-6 max-w-4xl">
      {/* 1. Overall Assessment Status Bar */}
      <Card>
        <CardContent className="p-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-sm font-semibold text-foreground">
                {activeProduct?.name || 'AquaPure PET Water Bottle'}
              </span>
              <AssessmentStatusBadge
                status={activeProduct?.assessmentStatus || 'NOT_ASSESSED'}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              {activeAssessment
                ? `Last assessed ${formatDateTime(activeAssessment.createdAt)} • POC evaluation (not formal legal certification)`
                : 'Not yet evaluated against EU packaging requirements.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {assessments.length > 1 && (
              <NativeSelect
                aria-label="Assessment history"
                value={activeAssessment?.id || ''}
                onChange={(e) => setActiveAssessmentId(e.target.value)}
                className="h-8 w-44 text-xs"
              >
                {assessments.map((a) => (
                  <option key={a.id} value={a.id}>
                    {formatDateTime(a.createdAt)}
                  </option>
                ))}
              </NativeSelect>
            )}
            <Button size="sm" onClick={() => runMutation.mutate()} disabled={runMutation.isPending}>
              <Play className="h-3.5 w-3.5" />
              {runMutation.isPending ? 'Evaluating...' : 'Run Assessment'}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Assessment Conclusion Sections */}
      {!activeAssessment ? (
        <EmptyState
          icon={<ClipboardCheck className="h-4 w-4" />}
          title="No assessments yet."
          description="Upload packaging documents and run your first EU assessment to identify issues and missing information."
          actionLabel={runMutation.isPending ? 'Evaluating...' : 'Run Assessment'}
          onAction={() => runMutation.mutate()}
        />
      ) : (
        <div className="space-y-5">
          {/* 2. Issues Requiring Attention (FAIL / CONFLICT) */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-destructive" />
              <h2 className="text-sm font-semibold text-foreground">
                Issues Requiring Attention ({issues.length})
              </h2>
            </div>
            {issues.length === 0 ? (
              <p className="rounded-lg border border-border bg-surface px-4 py-3 text-xs text-muted-foreground">
                No FAIL or CONFLICT issues detected.
              </p>
            ) : (
              <div className="space-y-2">
                {issues.map((item) => (
                  <ExpandableAssessmentItem
                    key={item.id}
                    item={item}
                    description={requirementLookup.get(item.requirementId)?.description}
                  />
                ))}
              </div>
            )}
          </div>

          {/* 3. Missing Information (UNKNOWN — never converted into FAIL) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <HelpCircle className="h-4 w-4 text-warning" />
                <h2 className="text-sm font-semibold text-foreground">
                  Missing Information ({missing.length})
                </h2>
              </div>
              <span className="text-[11px] text-muted-foreground">
                Insufficient evidence (not treated as FAIL)
              </span>
            </div>
            {missing.length === 0 ? (
              <p className="rounded-lg border border-border bg-surface px-4 py-3 text-xs text-muted-foreground">
                No missing information items.
              </p>
            ) : (
              <div className="space-y-2">
                {missing.map((item) => (
                  <ExpandableAssessmentItem
                    key={item.id}
                    item={item}
                    description={requirementLookup.get(item.requirementId)?.description}
                  />
                ))}
              </div>
            )}
          </div>

          {/* 4. Suggested Next Action */}
          {(issues.length > 0 || missing.length > 0) && (
            <Card className="border-primary/30 bg-accent/25">
              <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-foreground">Suggested Next Action</p>
                  <p className="text-xs text-muted-foreground">
                    {missing.length > 0
                      ? 'Upload missing supplier specifications or certificates, or review generated recommendations.'
                      : 'Review corrective recommendations for flagged compliance issues.'}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button asChild size="sm" variant="outline">
                    <Link to="/workspace/documents">Import Documents</Link>
                  </Button>
                  <Button asChild size="sm">
                    <Link to="/workspace/recommendations">
                      View Recommendations
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* 5. Passed & Not Applicable Checks (Collapsed by Default) */}
          {passedOrNa.length > 0 && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setShowPassed((v) => !v)}
                className="flex items-center gap-2 text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                {showPassed ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
                <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
                <span>Passed &amp; Not Applicable ({passedOrNa.length})</span>
              </button>
              {showPassed && (
                <div className="space-y-2">
                  {passedOrNa.map((item) => (
                    <ExpandableAssessmentItem
                      key={item.id}
                      item={item}
                      description={requirementLookup.get(item.requirementId)?.description}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Expandable Configured EU Requirements Reference */}
      <Card>
        <CardHeader className="py-3 px-4">
          <button
            type="button"
            onClick={() => setShowRules((v) => !v)}
            className="flex items-center justify-between w-full text-left"
          >
            <span className="flex items-center gap-2 text-xs font-medium text-foreground">
              {showRules ? (
                <ChevronDown className="h-4 w-4 text-muted-foreground" />
              ) : (
                <ChevronRight className="h-4 w-4 text-muted-foreground" />
              )}
              Configured EU Requirements ({euRequirements.length})
            </span>
            <span className="text-[11px] text-muted-foreground">
              Distinguishes demonstration rules from verified legal rules
            </span>
          </button>
        </CardHeader>
        {showRules && (
          <CardContent className="border-t border-border p-4 space-y-3 text-xs">
            {euRequirements.map((req) => (
              <div
                key={req.id}
                className="rounded-md border border-border bg-background p-3 space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-foreground">
                    <span className="font-mono text-primary mr-1.5">{req.code}</span>
                    {req.name}
                  </span>
                  <div className="flex flex-wrap gap-1">
                    <VerificationLevelBadge level={req.verificationLevel} />
                    <BindingNatureBadge nature={req.bindingNature} />
                  </div>
                </div>
                <p className="text-muted-foreground">{req.description}</p>
                <p className="text-[11px] text-muted-foreground">Source: {req.legalSource}</p>
              </div>
            ))}
          </CardContent>
        )}
      </Card>
    </div>
  );
}

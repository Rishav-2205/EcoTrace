import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { UploadCloud, ArrowRight, Package, ClipboardCheck } from 'lucide-react';
import { assessmentsService, dashboardService, productsService } from '@/api/services';
import { useWorkspace } from '@/context/WorkspaceContext';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PageLoadingSkeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/error-state';
import { EmptyState } from '@/components/ui/empty-state';
import { AssessmentStatusBadge } from '@/components/ui/status-badge';
import { formatDate } from '@/lib/utils';

export function OverviewPage() {
  const navigate = useNavigate();
  const { selectedProductId } = useWorkspace();

  const { data: overview, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['dashboard-overview', selectedProductId, 'EU'],
    queryFn: () => dashboardService.getOverview(selectedProductId, 'EU'),
  });

  const { data: products = [] } = useQuery({
    queryKey: ['products'],
    queryFn: productsService.list,
  });

  const { data: assessments = [] } = useQuery({
    queryKey: ['assessments', selectedProductId],
    queryFn: () => assessmentsService.list(selectedProductId),
  });

  if (isLoading) return <PageLoadingSkeleton />;
  if (isError) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : 'Unable to load workspace overview.'}
        onRetry={() => refetch()}
      />
    );
  }
  if (!overview) return null;

  const activeProduct = products.find((p) => p.id === selectedProductId) || products[0];
  const latestAssessment = assessments[0] || null;
  const hasDocuments = overview.kpis.totalDocuments > 0;

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Product Summary + Assessment Status + Primary Import Action */}
      <Card>
        <CardContent className="p-6 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-accent text-primary">
                <Package className="h-4 w-4" />
              </div>
              <h2 className="text-base font-semibold text-foreground">
                {activeProduct?.name || 'AquaPure PET Water Bottle'}
              </h2>
              <AssessmentStatusBadge status={overview.kpis.complianceStatus} />
            </div>
            {activeProduct && (
              <p className="text-xs text-muted-foreground">
                {activeProduct.components
                  .map((c) => `${c.name} — ${c.material}`)
                  .join('  •  ')}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Button asChild>
              <Link to="/workspace/documents">
                <UploadCloud className="h-4 w-4" />
                Import Documents
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Main State: Empty Document Prompt OR Latest Assessment Summary */}
      {!hasDocuments && !latestAssessment ? (
        <EmptyState
          icon={<UploadCloud className="h-4 w-4" />}
          title="Start with your documents"
          description="Upload packaging documents. EcoTrace will extract the information and identify what needs attention."
          actionLabel="Import Documents"
          onAction={() => navigate('/workspace/documents')}
        />
      ) : !latestAssessment ? (
        <Card>
          <CardContent className="p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4 text-primary" />
                <h3 className="text-sm font-semibold text-foreground">
                  Ready for EU Assessment
                </h3>
              </div>
              <p className="text-xs text-muted-foreground">
                Documents are uploaded. Run an assessment to identify missing data, conflicts, and
                next actions.
              </p>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link to="/workspace/assessment">
                Run Assessment
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-foreground">
                  Latest Assessment Summary
                </h3>
                <p className="text-xs text-muted-foreground">
                  Evaluated {formatDate(latestAssessment.createdAt)}
                </p>
              </div>
              <Button asChild size="sm" variant="outline">
                <Link to="/workspace/assessment">
                  View Assessment
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
              <div className="rounded-md border border-border bg-background p-3">
                <span className="text-muted-foreground">Passed</span>
                <p className="mt-1 text-lg font-semibold text-primary">
                  {latestAssessment.summaryCounts.PASS}
                </p>
              </div>
              <div className="rounded-md border border-border bg-background p-3">
                <span className="text-muted-foreground">Issues (Fail / Conflict)</span>
                <p className="mt-1 text-lg font-semibold text-destructive">
                  {latestAssessment.summaryCounts.FAIL + latestAssessment.summaryCounts.CONFLICT}
                </p>
              </div>
              <div className="rounded-md border border-border bg-background p-3">
                <span className="text-muted-foreground">Missing Info (Unknown)</span>
                <p className="mt-1 text-lg font-semibold text-warning">
                  {latestAssessment.summaryCounts.UNKNOWN}
                </p>
              </div>
              <div className="rounded-md border border-border bg-background p-3">
                <span className="text-muted-foreground">Pending Reviews</span>
                <p className="mt-1 text-lg font-semibold text-foreground">
                  {overview.kpis.pendingReviews}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

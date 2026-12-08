import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Edit3, Plus, Trash2, ChevronDown, ChevronRight, FileText } from 'lucide-react';
import { documentsService, productsService } from '@/api/services';
import { useToast } from '@/context/ToastContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Label, NativeSelect, Textarea } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { AssessmentStatusBadge } from '@/components/ui/status-badge';
import { PageLoadingSkeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/error-state';
import { BottleIntelligenceVisual } from '@/components/landing/BottleIntelligenceVisual';
import { formatDate } from '@/lib/utils';
import type { PackagingComponent } from '@/types/domain';

export function ProductDetailPage() {
  const { productId = 'prod-aquapure-500' } = useParams();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [expandedComponentIds, setExpandedComponentIds] = useState<Record<string, boolean>>({});
  const [docsExpanded, setDocsExpanded] = useState(false);
  const [editProductOpen, setEditProductOpen] = useState(false);
  const [componentModal, setComponentModal] = useState<{
    open: boolean;
    editing?: PackagingComponent;
  }>({ open: false });
  const [deleteTarget, setDeleteTarget] = useState<PackagingComponent | null>(null);

  const [prodForm, setProdForm] = useState({
    name: '',
    category: '',
    volumeLabel: '',
    description: '',
  });
  const [compForm, setCompForm] = useState<{
    name: string;
    componentType: PackagingComponent['componentType'];
    material: string;
    weightGrams: string;
    recycledContentPct: string;
    recyclabilityClaim: PackagingComponent['recyclabilityClaim'];
    supplierName: string;
    notes: string;
  }>({
    name: '',
    componentType: 'Body',
    material: 'PET',
    weightGrams: '',
    recycledContentPct: '',
    recyclabilityClaim: 'Not Declared',
    supplierName: '',
    notes: '',
  });

  const { data: product, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['product', productId],
    queryFn: () => productsService.getById(productId),
  });

  const { data: allDocuments = [] } = useQuery({
    queryKey: ['documents'],
    queryFn: documentsService.list,
  });

  const updateProductMutation = useMutation({
    mutationFn: () => productsService.update(productId, prodForm),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['product', productId] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      toast({ title: 'Product updated', variant: 'success' });
      setEditProductOpen(false);
    },
    onError: (err) => {
      toast({
        title: 'Update failed',
        description: err instanceof Error ? err.message : 'Unable to update product',
        variant: 'error',
      });
    },
  });

  const upsertComponentMutation = useMutation({
    mutationFn: () =>
      productsService.upsertComponent(productId, {
        id: componentModal.editing?.id,
        name: compForm.name,
        componentType: compForm.componentType,
        material: compForm.material,
        weightGrams:
          compForm.weightGrams.trim() === '' ? null : Number(compForm.weightGrams),
        recycledContentPct:
          compForm.recycledContentPct.trim() === '' ? null : Number(compForm.recycledContentPct),
        recyclabilityClaim: compForm.recyclabilityClaim,
        recyclabilityClaimVerified: componentModal.editing?.recyclabilityClaimVerified ?? false,
        supplierName: compForm.supplierName.trim(),
        evidenceDocumentIds: componentModal.editing?.evidenceDocumentIds ?? [],
        notes: compForm.notes,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['product', productId] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      toast({
        title: componentModal.editing ? 'Component updated' : 'Component added',
        variant: 'success',
      });
      setComponentModal({ open: false });
    },
  });

  const deleteComponentMutation = useMutation({
    mutationFn: (componentId: string) => productsService.deleteComponent(productId, componentId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['product', productId] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      toast({ title: 'Component removed', variant: 'info' });
      setDeleteTarget(null);
    },
  });

  const linkedDocuments = useMemo(
    () => allDocuments.filter((d) => d.productId === productId),
    [allDocuments, productId]
  );

  if (isLoading) return <PageLoadingSkeleton />;
  if (isError || !product) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : 'Unable to load product detail.'}
        onRetry={() => refetch()}
      />
    );
  }

  const toggleExpand = (id: string) => {
    setExpandedComponentIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const openEditProduct = () => {
    setProdForm({
      name: product.name,
      category: product.category,
      volumeLabel: product.volumeLabel,
      description: product.description,
    });
    setEditProductOpen(true);
  };

  const openComponentModal = (comp?: PackagingComponent) => {
    if (comp) {
      setCompForm({
        name: comp.name,
        componentType: comp.componentType,
        material: comp.material,
        weightGrams: comp.weightGrams !== null ? String(comp.weightGrams) : '',
        recycledContentPct: comp.recycledContentPct !== null ? String(comp.recycledContentPct) : '',
        recyclabilityClaim: comp.recyclabilityClaim,
        supplierName: comp.supplierName,
        notes: comp.notes || '',
      });
      setComponentModal({ open: true, editing: comp });
    } else {
      setCompForm({
        name: '',
        componentType: 'Other',
        material: 'PET',
        weightGrams: '',
        recycledContentPct: '',
        recyclabilityClaim: 'Not Declared',
        supplierName: '',
        notes: '',
      });
      setComponentModal({ open: true });
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button asChild variant="outline" size="sm">
            <Link to="/workspace/products">
              <ArrowLeft className="h-3.5 w-3.5" />
              Products
            </Link>
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold text-foreground">{product.name}</h2>
              <AssessmentStatusBadge status={product.assessmentStatus} />
            </div>
            <p className="text-xs text-muted-foreground">
              {product.category} • {product.volumeLabel}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={openEditProduct}>
            <Edit3 className="h-3.5 w-3.5" />
            Edit Product
          </Button>
          <Button size="sm" onClick={() => openComponentModal()}>
            <Plus className="h-3.5 w-3.5" />
            Add Component
          </Button>
        </div>
      </div>

      {/* Bottle Visual Summary */}
      <BottleIntelligenceVisual />

      {/* Progressive Disclosure Component List */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Components</CardTitle>
          <CardDescription className="text-xs">
            Expand any component to inspect or edit extracted attributes.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0 divide-y divide-border border-t border-border">
          {product.components.map((comp) => {
            const isExpanded = Boolean(expandedComponentIds[comp.id]);
            const hasDetails =
              comp.weightGrams !== null ||
              comp.recycledContentPct !== null ||
              Boolean(comp.supplierName);

            return (
              <div key={comp.id}>
                <div className="flex items-center justify-between gap-3 px-5 py-3.5">
                  <button
                    type="button"
                    onClick={() => toggleExpand(comp.id)}
                    className="flex flex-1 items-center gap-2.5 text-left focus-visible:outline-none"
                  >
                    {isExpanded ? (
                      <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                    )}
                    <span className="text-sm font-medium text-foreground">{comp.name}</span>
                    <span className="text-muted-foreground">—</span>
                    <span className="font-mono text-xs font-semibold text-primary">
                      {comp.material}
                    </span>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <Button variant="ghost" size="sm" onClick={() => openComponentModal(comp)}>
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setDeleteTarget(comp)}
                      aria-label={`Remove ${comp.name}`}
                      className="text-destructive hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-border/60 bg-background/60 px-11 py-3 text-xs">
                    {!hasDetails ? (
                      <p className="text-muted-foreground">
                        No weight, recycled content, or supplier information recorded yet. Upload
                        documents or click Edit to provide values.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div>
                          <span className="text-muted-foreground">Weight</span>
                          <p className="font-medium text-foreground mt-0.5">
                            {comp.weightGrams !== null ? `${comp.weightGrams} g` : 'Not recorded'}
                          </p>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Recycled Content</span>
                          <p className="font-medium text-foreground mt-0.5">
                            {comp.recycledContentPct !== null
                              ? `${comp.recycledContentPct}%`
                              : 'Not recorded'}
                          </p>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Supplier</span>
                          <p className="font-medium text-foreground mt-0.5">
                            {comp.supplierName || 'Not recorded'}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* Expandable Linked Documents */}
      <Card>
        <CardHeader className="py-3.5 px-5 flex flex-row items-center justify-between">
          <button
            type="button"
            onClick={() => setDocsExpanded((v) => !v)}
            className="flex items-center gap-2 text-left"
          >
            {docsExpanded ? (
              <ChevronDown className="h-4 w-4 text-muted-foreground" />
            ) : (
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            )}
            <span className="text-sm font-semibold text-foreground">
              Supporting Documents ({linkedDocuments.length})
            </span>
          </button>
          <Button asChild variant="outline" size="sm">
            <Link to="/workspace/documents">Import Documents</Link>
          </Button>
        </CardHeader>
        {docsExpanded && (
          <CardContent className="border-t border-border p-0">
            {linkedDocuments.length === 0 ? (
              <p className="px-5 py-4 text-xs text-muted-foreground">
                No documents linked to {product.name} yet.
              </p>
            ) : (
              <div className="divide-y divide-border">
                {linkedDocuments.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between gap-3 px-5 py-3 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileText className="h-4 w-4 text-primary shrink-0" />
                      <div className="min-w-0">
                        <p className="truncate font-medium text-foreground">{doc.name}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {formatDate(doc.uploadDate)}
                        </p>
                      </div>
                    </div>
                    <span className="rounded bg-muted px-2 py-0.5 text-[11px] font-medium">
                      {doc.processingStatus}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        )}
      </Card>

      {/* Edit Product Dialog */}
      <Dialog open={editProductOpen} onOpenChange={setEditProductOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Product</DialogTitle>
            <DialogDescription>Update packaging SKU information.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="edit-prod-name">Product Name</Label>
              <Input
                id="edit-prod-name"
                value={prodForm.name}
                onChange={(e) => setProdForm((p) => ({ ...p, name: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="edit-prod-cat">Category</Label>
                <Input
                  id="edit-prod-cat"
                  value={prodForm.category}
                  onChange={(e) => setProdForm((p) => ({ ...p, category: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-prod-vol">Volume</Label>
                <Input
                  id="edit-prod-vol"
                  value={prodForm.volumeLabel}
                  onChange={(e) => setProdForm((p) => ({ ...p, volumeLabel: e.target.value }))}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-prod-desc">Description</Label>
              <Textarea
                id="edit-prod-desc"
                value={prodForm.description}
                onChange={(e) => setProdForm((p) => ({ ...p, description: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditProductOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => updateProductMutation.mutate()}
              disabled={updateProductMutation.isPending}
            >
              {updateProductMutation.isPending ? 'Saving...' : 'Save'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add/Edit Component Dialog */}
      <Dialog
        open={componentModal.open}
        onOpenChange={(o) => setComponentModal((prev) => ({ ...prev, open: o }))}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {componentModal.editing ? 'Edit Component' : 'Add Component'}
            </DialogTitle>
            <DialogDescription>
              Update component material, weight, recycled content, and supplier.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="comp-name">Component Name</Label>
                <Input
                  id="comp-name"
                  placeholder="e.g. Bottle Body"
                  value={compForm.name}
                  onChange={(e) => setCompForm((c) => ({ ...c, name: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="comp-type">Type</Label>
                <NativeSelect
                  id="comp-type"
                  value={compForm.componentType}
                  onChange={(e) =>
                    setCompForm((c) => ({
                      ...c,
                      componentType: e.target.value as PackagingComponent['componentType'],
                    }))
                  }
                >
                  <option value="Body">Body</option>
                  <option value="Closure">Closure</option>
                  <option value="Label">Label</option>
                  <option value="Secondary">Secondary</option>
                  <option value="Other">Other</option>
                </NativeSelect>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label htmlFor="comp-mat">Material</Label>
                <Input
                  id="comp-mat"
                  placeholder="PET, HDPE, PP"
                  value={compForm.material}
                  onChange={(e) => setCompForm((c) => ({ ...c, material: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="comp-weight">Weight (g)</Label>
                <Input
                  id="comp-weight"
                  type="number"
                  min="0"
                  step="0.1"
                  placeholder="Optional"
                  value={compForm.weightGrams}
                  onChange={(e) => setCompForm((c) => ({ ...c, weightGrams: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="comp-rc">Recycled %</Label>
                <Input
                  id="comp-rc"
                  type="number"
                  min="0"
                  max="100"
                  placeholder="Optional"
                  value={compForm.recycledContentPct}
                  onChange={(e) =>
                    setCompForm((c) => ({ ...c, recycledContentPct: e.target.value }))
                  }
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="comp-supplier">Supplier Name</Label>
              <Input
                id="comp-supplier"
                placeholder="Optional"
                value={compForm.supplierName}
                onChange={(e) => setCompForm((c) => ({ ...c, supplierName: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="comp-notes">Notes</Label>
              <Textarea
                id="comp-notes"
                value={compForm.notes}
                onChange={(e) => setCompForm((c) => ({ ...c, notes: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setComponentModal({ open: false })}>
              Cancel
            </Button>
            <Button
              onClick={() => upsertComponentMutation.mutate()}
              disabled={upsertComponentMutation.isPending || !compForm.name.trim()}
            >
              {upsertComponentMutation.isPending ? 'Saving...' : 'Save'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="Remove packaging component?"
        description={`Remove "${deleteTarget?.name}" from ${product.name}?`}
        confirmLabel="Remove"
        loading={deleteComponentMutation.isPending}
        onConfirm={() => deleteTarget && deleteComponentMutation.mutate(deleteTarget.id)}
      />
    </div>
  );
}

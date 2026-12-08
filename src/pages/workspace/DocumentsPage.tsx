import { useCallback, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  UploadCloud,
  FileText,
  Check,
  Edit3,
  X,
  ChevronRight,
  ChevronDown,
  ChevronLeft,
  Trash2,
  ScanText,
  AlertCircle,
  Download,
  Eye,
  Clock,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import { ApiError } from '@/api/client';
import {
  documentsService,
  extractionsService,
  productsService,
} from '@/api/services';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useToast } from '@/context/ToastContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Label, NativeSelect } from '@/components/ui/input';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ExtractionStatusBadge } from '@/components/ui/status-badge';
import { PageLoadingSkeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/error-state';
import { EmptyState } from '@/components/ui/empty-state';
import {
  cn,
  DOCUMENT_CATEGORY_LABELS,
  formatDate,
  formatDateTime,
} from '@/lib/utils';
import type {
  DocumentCategory,
  EvidenceDocument,
  ExtractedField,
  ExtractionRecord,
} from '@/types/domain';

const ACCEPTED_EXTENSIONS = ['pdf', 'csv', 'xlsx', 'png', 'jpg', 'jpeg'];
const MAX_SIZE_BYTES = 25 * 1024 * 1024;

interface UploadQueueItem {
  id: string;
  file: File;
  progress: number;
  status: 'uploading' | 'error' | 'duplicate';
  error?: string;
}

function getReviewCount(ext?: ExtractionRecord): number {
  if (!ext) return 0;
  if (ext.summary) return ext.summary.reviewRequiredCount;
  return ext.fields.filter(
    (f) => f.verificationStatus === 'PENDING_REVIEW' || f.verificationStatus === 'FLAGGED'
  ).length;
}

export function DocumentsPage() {
  const queryClient = useQueryClient();
  const { selectedProductId } = useWorkspace();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [dragActive, setDragActive] = useState(false);
  const [category, setCategory] = useState<DocumentCategory>('TECHNICAL_SPECIFICATION');
  const [supplier, setSupplier] = useState('');
  const [metadataOpen, setMetadataOpen] = useState(false);
  const [uploadProductId, setUploadProductId] = useState(selectedProductId);
  const [uploadQueue, setUploadQueue] = useState<UploadQueueItem[]>([]);

  const [expandedDocId, setExpandedDocId] = useState<string | null>(null);
  const [expandedFieldId, setExpandedFieldId] = useState<string | null>(null);
  const [sourceViewMode, setSourceViewMode] = useState<'file' | 'text'>('file');
  const [pageNumber, setPageNumber] = useState(1);
  const [editingFieldId, setEditingFieldId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [editComponentDraft, setEditComponentDraft] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<EvidenceDocument | null>(null);

  const { data: products = [] } = useQuery({
    queryKey: ['products'],
    queryFn: productsService.list,
  });

  const { data: documents = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ['documents'],
    queryFn: documentsService.list,
    refetchInterval: (query) => {
      const list = query.state.data;
      if (
        Array.isArray(list) &&
        list.some((d) => d.processingStatus === 'QUEUED' || d.processingStatus === 'EXTRACTING')
      ) {
        return 1200;
      }
      return false;
    },
  });

  const hasActiveJobs = documents.some(
    (d) => d.processingStatus === 'QUEUED' || d.processingStatus === 'EXTRACTING'
  );

  const { data: extractions = [] } = useQuery({
    queryKey: ['extractions'],
    queryFn: extractionsService.list,
    refetchInterval: hasActiveJobs ? 1200 : false,
  });

  const {
    data: activePreview,
    isLoading: isPreviewLoading,
    isError: isPreviewError,
  } = useQuery({
    queryKey: ['document-preview', expandedDocId],
    queryFn: () => documentsService.getPreview(expandedDocId!),
    enabled: Boolean(expandedDocId),
  });

  const startSingleUpload = useCallback(
    async (file: File, allowDuplicate = false, existingQueueId?: string) => {
      const itemId =
        existingQueueId || `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      setUploadQueue((prev) => {
        const nextItem: UploadQueueItem = {
          id: itemId,
          file,
          progress: 0,
          status: 'uploading',
        };
        if (existingQueueId) {
          return prev.map((item) => (item.id === existingQueueId ? nextItem : item));
        }
        return [...prev, nextItem];
      });

      try {
        const uploaded = await documentsService.upload({
          file,
          category,
          supplier: supplier.trim(),
          productId: uploadProductId || selectedProductId,
          allowDuplicate,
          onProgress: (percent) => {
            setUploadQueue((prev) =>
              prev.map((item) =>
                item.id === itemId ? { ...item, progress: percent } : item
              )
            );
          },
        });

        setUploadQueue((prev) => prev.filter((item) => item.id !== itemId));
        queryClient.invalidateQueries({ queryKey: ['documents'] });
        queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
        toast({
          title: `Uploaded ${uploaded.name}`,
          variant: 'success',
        });
      } catch (err) {
        const isDuplicate = err instanceof ApiError && err.status === 409;
        const message = err instanceof Error ? err.message : 'Unable to upload document';
        setUploadQueue((prev) =>
          prev.map((item) =>
            item.id === itemId
              ? {
                  ...item,
                  progress: 0,
                  status: isDuplicate ? 'duplicate' : 'error',
                  error: message,
                }
              : item
          )
        );
        toast({
          title: isDuplicate ? 'Duplicate document detected' : 'Upload failed',
          description: message,
          variant: isDuplicate ? 'info' : 'error',
        });
      }
    },
    [category, queryClient, selectedProductId, supplier, toast, uploadProductId]
  );

  const handleFiles = useCallback(
    (fileList: FileList | File[]) => {
      for (const f of Array.from(fileList)) {
        const ext = f.name.split('.').pop()?.toLowerCase() || '';
        const itemId = `${f.name}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

        if (!ACCEPTED_EXTENSIONS.includes(ext)) {
          setUploadQueue((prev) => [
            ...prev,
            {
              id: itemId,
              file: f,
              progress: 0,
              status: 'error',
              error: `Unsupported format ".${ext || 'unknown'}". Allowed: PDF, XLSX, CSV, PNG, JPG, JPEG.`,
            },
          ]);
          continue;
        }

        if (f.size <= 0) {
          setUploadQueue((prev) => [
            ...prev,
            {
              id: itemId,
              file: f,
              progress: 0,
              status: 'error',
              error: `"${f.name}" is empty (0 bytes).`,
            },
          ]);
          continue;
        }

        if (f.size > MAX_SIZE_BYTES) {
          setUploadQueue((prev) => [
            ...prev,
            {
              id: itemId,
              file: f,
              progress: 0,
              status: 'error',
              error: `"${f.name}" exceeds the 25 MB size limit.`,
            },
          ]);
          continue;
        }

        void startSingleUpload(f, false);
      }
    },
    [startSingleUpload]
  );

  const extractMutation = useMutation({
    mutationFn: ({ docId, force = false }: { docId: string; force?: boolean }) =>
      documentsService.extract(docId, force),
    onSuccess: (ext) => {
      queryClient.invalidateQueries({ queryKey: ['documents'] });
      queryClient.invalidateQueries({ queryKey: ['extractions'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
      queryClient.invalidateQueries({ queryKey: ['validation'] });
      setExpandedDocId(ext.documentId);
      setPageNumber(1);
      toast({
        title: 'Extraction started',
        description: 'Reading document and structuring extracted facts.',
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'Unable to start extraction',
        description: err instanceof Error ? err.message : 'Request failed.',
        variant: 'error',
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (docId: string) => documentsService.delete(docId),
    onSuccess: (_res, docId) => {
      queryClient.invalidateQueries({ queryKey: ['documents'] });
      queryClient.invalidateQueries({ queryKey: ['extractions'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
      queryClient.invalidateQueries({ queryKey: ['validation'] });
      if (expandedDocId === docId) setExpandedDocId(null);
      setDeleteTarget(null);
      toast({ title: 'Document deleted', variant: 'info' });
    },
    onError: (err) => {
      toast({
        title: 'Delete failed',
        description: err instanceof Error ? err.message : 'Unable to delete document.',
        variant: 'error',
      });
    },
  });

  const verifyMutation = useMutation({
    mutationFn: ({ extractionId, fieldId }: { extractionId: string; fieldId: string }) =>
      extractionsService.verifyField(extractionId, fieldId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['extractions'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
      queryClient.invalidateQueries({ queryKey: ['validation'] });
      toast({ title: 'Fact approved', variant: 'success' });
    },
  });

  const editMutation = useMutation({
    mutationFn: (payload: {
      extractionId: string;
      fieldId: string;
      editedValue: string;
      componentName?: string;
    }) =>
      extractionsService.editField(payload.extractionId, payload.fieldId, {
        editedValue: payload.editedValue,
        componentName: payload.componentName,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['extractions'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
      queryClient.invalidateQueries({ queryKey: ['validation'] });
      setEditingFieldId(null);
      toast({ title: 'Fact updated', variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'Edit failed',
        description: err instanceof Error ? err.message : 'Invalid value.',
        variant: 'error',
      });
    },
  });

  const rejectMutation = useMutation({
    mutationFn: ({ extractionId, fieldId }: { extractionId: string; fieldId: string }) =>
      extractionsService.rejectField(extractionId, fieldId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['extractions'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
      queryClient.invalidateQueries({ queryKey: ['validation'] });
      toast({ title: 'Fact rejected', variant: 'info' });
    },
  });

  const extractionByDocId = useMemo(() => {
    const map = new Map<string, ExtractionRecord>();
    for (const ext of extractions) {
      map.set(ext.documentId, ext);
    }
    return map;
  }, [extractions]);

  if (isLoading) return <PageLoadingSkeleton />;
  if (isError) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : 'Unable to load documents.'}
        onRetry={() => refetch()}
      />
    );
  }

  const activeDoc = documents.find((d) => d.id === expandedDocId) || null;
  const activeExtraction = activeDoc
    ? extractionByDocId.get(activeDoc.id) ||
      extractions.find((e) => e.id === activeDoc.extractionId)
    : undefined;
  const activeProduct = products.find((p) => p.id === (activeDoc?.productId || selectedProductId));
  const componentOptions = [
    ...(activeProduct?.components.map((c) => c.name) || []),
    'Document / Product Level',
  ];

  const totalPages = Math.max(1, activeExtraction?.pages.length || activeDoc?.pageCount || 1);
  const currentPage = activeExtraction?.pages.find((p) => p.pageNumber === pageNumber);
  const totalFacts = activeExtraction?.fields.length || 0;
  const reviewRequiredCount = getReviewCount(activeExtraction);

  const handleToggleField = (field: ExtractedField) => {
    setExpandedFieldId((prev) => (prev === field.id ? null : field.id));
    setPageNumber(field.pageNumber || 1);
    if (activeExtraction?.pages.length) {
      setSourceViewMode('text');
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Upload Dropzone */}
      <Card>
        <CardContent className="p-5 space-y-4">
          <div
            onDragEnter={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              if (e.dataTransfer.files) handleFiles(e.dataTransfer.files);
            }}
            className={cn(
              'flex flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-8 text-center transition-colors',
              dragActive ? 'border-primary bg-accent' : 'border-border bg-background'
            )}
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-accent text-primary">
              <UploadCloud className="h-5 w-5" />
            </div>
            <p className="mt-3 text-sm font-medium text-foreground">
              Drop packaging documents here to upload
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              PDF, XLSX, CSV, PNG, JPG, JPEG (up to 25 MB)
            </p>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.xlsx,.csv,.png,.jpg,.jpeg"
              onChange={(e) => {
                if (e.target.files) handleFiles(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadQueue.some((i) => i.status === 'uploading')}
              >
                {uploadQueue.some((i) => i.status === 'uploading')
                  ? 'Uploading...'
                  : 'Select Files'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setMetadataOpen((v) => !v)}
              >
                {metadataOpen ? 'Hide options' : 'Document options'}
              </Button>
            </div>
          </div>

          {metadataOpen && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 pt-1">
              <div className="space-y-1">
                <Label htmlFor="doc-cat">Document Type</Label>
                <NativeSelect
                  id="doc-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as DocumentCategory)}
                >
                  {(Object.keys(DOCUMENT_CATEGORY_LABELS) as DocumentCategory[]).map((k) => (
                    <option key={k} value={k}>
                      {DOCUMENT_CATEGORY_LABELS[k]}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1">
                <Label htmlFor="doc-prod">Product</Label>
                <NativeSelect
                  id="doc-prod"
                  value={uploadProductId}
                  onChange={(e) => setUploadProductId(e.target.value)}
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1">
                <Label htmlFor="doc-sup">Supplier (Optional)</Label>
                <Input
                  id="doc-sup"
                  placeholder="Enter supplier name"
                  value={supplier}
                  onChange={(e) => setSupplier(e.target.value)}
                />
              </div>
            </div>
          )}

          {uploadQueue.length > 0 && (
            <div className="space-y-2">
              {uploadQueue.map((item) => (
                <div
                  key={item.id}
                  className={cn(
                    'rounded-md border px-3.5 py-2.5 text-xs',
                    item.status === 'error'
                      ? 'border-[var(--status-error)] bg-[var(--status-error-soft)]'
                      : item.status === 'duplicate'
                        ? 'border-[var(--status-warning)] bg-[var(--status-warning-soft)]'
                        : 'border-border bg-muted'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-foreground truncate">{item.file.name}</span>
                    {item.status === 'uploading' && (
                      <span className="text-[11px] font-mono text-muted-foreground">
                        {item.progress}%
                      </span>
                    )}
                    {item.status !== 'uploading' && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        {item.status === 'duplicate' && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px]"
                            onClick={() => void startSingleUpload(item.file, true, item.id)}
                          >
                            Upload anyway
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-[11px]"
                          onClick={() =>
                            setUploadQueue((prev) => prev.filter((q) => q.id !== item.id))
                          }
                        >
                          Dismiss
                        </Button>
                      </div>
                    )}
                  </div>

                  {item.status === 'uploading' && (
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-background">
                      <div
                        className="h-full bg-primary transition-all duration-150"
                        style={{ width: `${Math.max(4, item.progress)}%` }}
                      />
                    </div>
                  )}

                  {item.error && (
                    <p
                      className={cn(
                        'mt-1 text-[11px]',
                        item.status === 'duplicate' ? 'text-warning' : 'text-destructive'
                      )}
                    >
                      {item.error}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Minimal Uploaded Documents Table */}
      {documents.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-4 w-4" />}
          title="No documents uploaded yet."
          description="Upload supplier PDFs, spreadsheets, or images above. EcoTrace reads and extracts packaging facts for your review."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-muted text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">Document</th>
                    <th className="px-4 py-3 font-medium">File Type</th>
                    <th className="px-4 py-3 font-medium">Upload Date</th>
                    <th className="px-4 py-3 font-medium">Processing</th>
                    <th className="px-4 py-3 font-medium">Extraction Status</th>
                    <th className="px-4 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {documents.map((doc) => {
                    const ext = extractionByDocId.get(doc.id);
                    const factCount = ext?.fields.length || 0;
                    const needsReviewCount = getReviewCount(ext);
                    const isExpanded = expandedDocId === doc.id;
                    const isProcessing =
                      doc.processingStatus === 'QUEUED' || doc.processingStatus === 'EXTRACTING';

                    return (
                      <tr key={doc.id} className="hover:bg-muted">
                        <td className="px-4 py-3 font-medium text-foreground max-w-[220px] truncate">
                          {doc.name}
                        </td>
                        <td className="px-4 py-3">
                          <span className="rounded bg-muted px-2 py-0.5 text-[11px] font-mono font-medium">
                            {doc.fileExtension}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                          {formatDate(doc.uploadDate)}
                        </td>
                        <td className="px-4 py-3">
                          <span className="rounded bg-muted px-2 py-0.5 text-[11px] font-medium">
                            {doc.processingStatus}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {doc.processingStatus === 'UPLOADED' ? (
                            <span className="text-muted-foreground">Not extracted</span>
                          ) : isProcessing ? (
                            <span className="inline-flex items-center gap-1 text-muted-foreground">
                              <Clock className="h-3 w-3 animate-pulse text-primary" />
                              Processing
                            </span>
                          ) : doc.processingStatus === 'FAILED' ? (
                            <span className="text-destructive font-medium">Extraction failed</span>
                          ) : (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-foreground font-medium">
                                {factCount} {factCount === 1 ? 'fact' : 'facts'}
                              </span>
                              {needsReviewCount > 0 ? (
                                <span className="inline-flex items-center gap-1 rounded border border-[var(--status-warning)] bg-[var(--status-warning-soft)] px-2 py-0.5 text-[10px] font-medium text-warning">
                                  <AlertCircle className="h-3 w-3" />
                                  {needsReviewCount} to review
                                </span>
                              ) : factCount > 0 ? (
                                <span className="inline-flex items-center gap-1 rounded border border-border bg-accent px-2 py-0.5 text-[10px] font-medium text-primary">
                                  All reviewed
                                </span>
                              ) : null}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              size="sm"
                              variant={isExpanded ? 'secondary' : 'outline'}
                              onClick={() => {
                                setExpandedDocId(isExpanded ? null : doc.id);
                                setExpandedFieldId(null);
                                setEditingFieldId(null);
                                setPageNumber(1);
                                setSourceViewMode('file');
                              }}
                            >
                              <Eye className="h-3.5 w-3.5" />
                              {isExpanded ? 'Hide' : ext && factCount > 0 ? 'Review' : 'Preview'}
                            </Button>
                            <a
                              href={documentsService.getFileUrl(doc, 'attachment')}
                              download={doc.name}
                              aria-label={`Download ${doc.name}`}
                              className="inline-flex h-8 items-center justify-center rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground hover:bg-muted transition-colors"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </a>
                            {doc.processingStatus === 'UPLOADED' && (
                              <Button
                                size="sm"
                                variant="soft"
                                onClick={() => extractMutation.mutate({ docId: doc.id })}
                                disabled={extractMutation.isPending}
                              >
                                <ScanText className="h-3.5 w-3.5" />
                                Start Extraction
                              </Button>
                            )}
                            {doc.processingStatus === 'FAILED' && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  extractMutation.mutate({ docId: doc.id, force: true })
                                }
                                disabled={extractMutation.isPending}
                              >
                                <RefreshCw className="h-3.5 w-3.5" />
                                Retry
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label={`Delete ${doc.name}`}
                              onClick={() => setDeleteTarget(doc)}
                              className="text-destructive hover:text-destructive"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Minimal Extraction Review & Source Evidence Panel */}
      {activeDoc && (
        <div className="space-y-4">
          {/* Concise Summary Bar: Document name, Processing status, Extracted count, Review count */}
          <Card>
            <CardContent className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="text-sm font-semibold text-foreground">{activeDoc.name}</span>
                <span className="rounded bg-muted px-2 py-0.5 font-medium text-foreground">
                  {activeDoc.processingStatus}
                </span>
                <span className="text-muted-foreground">
                  Extracted facts:{' '}
                  <strong className="text-foreground">{totalFacts}</strong>
                </span>
                <span className="text-muted-foreground">
                  Requiring review:{' '}
                  <strong className="text-foreground">{reviewRequiredCount}</strong>
                </span>
              </div>

              <div className="flex items-center gap-2">
                <a
                  href={documentsService.getFileUrl(activeDoc, 'inline')}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted transition-colors"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open Source
                </a>
                <a
                  href={documentsService.getFileUrl(activeDoc, 'attachment')}
                  download={activeDoc.name}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted transition-colors"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </a>
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* LEFT: Source File Preview & Page / OCR Text Inspector */}
            <Card className="lg:col-span-5">
              <CardHeader className="border-b border-border pb-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-sm">Source Document</CardTitle>
                    <CardDescription className="text-xs">
                      {sourceViewMode === 'text' && currentPage
                        ? currentPage.title
                        : `${activeDoc.fileExtension} • ${formatDate(activeDoc.uploadDate)}`}
                    </CardDescription>
                  </div>
                  {activeExtraction && activeExtraction.pages.length > 0 && (
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant={sourceViewMode === 'file' ? 'secondary' : 'ghost'}
                        className="h-7 px-2.5 text-[11px]"
                        onClick={() => setSourceViewMode('file')}
                      >
                        File
                      </Button>
                      <Button
                        size="sm"
                        variant={sourceViewMode === 'text' ? 'secondary' : 'ghost'}
                        className="h-7 px-2.5 text-[11px]"
                        onClick={() => setSourceViewMode('text')}
                      >
                        Pages
                      </Button>
                    </div>
                  )}
                </div>
              </CardHeader>
              <CardContent className="p-4">
                {sourceViewMode === 'text' && activeExtraction && activeExtraction.pages.length > 0 ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>
                        Page {pageNumber} of {totalPages}
                      </span>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-7 w-7"
                          disabled={pageNumber <= 1}
                          onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
                          aria-label="Previous page"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-7 w-7"
                          disabled={pageNumber >= totalPages}
                          onClick={() => setPageNumber((p) => Math.min(totalPages, p + 1))}
                          aria-label="Next page"
                        >
                          <ChevronRight className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>

                    <div className="max-h-[340px] overflow-auto rounded-md border border-border bg-background p-3 font-mono text-xs space-y-1">
                      {currentPage && currentPage.lines.length > 0 ? (
                        currentPage.lines.map((line) => {
                          const isHighlighted =
                            line.highlightedFieldId && line.highlightedFieldId === expandedFieldId;
                          return (
                            <div
                              key={line.id}
                              className={cn(
                                'rounded px-2 py-1 transition-colors',
                                isHighlighted
                                  ? 'bg-accent text-foreground ring-1 ring-primary font-medium'
                                  : 'text-muted-foreground'
                              )}
                            >
                              {line.text}
                            </div>
                          );
                        })
                      ) : (
                        <p className="text-muted-foreground">No extracted text on this page.</p>
                      )}
                    </div>
                  </div>
                ) : isPreviewLoading ? (
                  <div className="flex h-[280px] items-center justify-center rounded-md border border-border bg-muted text-xs text-muted-foreground">
                    Loading preview...
                  </div>
                ) : isPreviewError || !activePreview ? (
                  <div className="flex h-[240px] flex-col items-center justify-center gap-2 rounded-md border border-border bg-muted p-4 text-center text-xs text-muted-foreground">
                    <p>Preview unavailable for this document.</p>
                  </div>
                ) : activePreview.previewType === 'pdf' ? (
                  <iframe
                    title={activeDoc.name}
                    src={documentsService.getFileUrl(activeDoc, 'inline')}
                    className="h-[360px] w-full rounded-md border border-border bg-background"
                  />
                ) : activePreview.previewType === 'image' ? (
                  <div className="flex items-center justify-center rounded-md border border-border bg-background p-2">
                    <img
                      src={documentsService.getFileUrl(activeDoc, 'inline')}
                      alt={activeDoc.name}
                      className="max-h-[360px] w-auto rounded object-contain"
                    />
                  </div>
                ) : activePreview.previewType === 'text' ? (
                  <div className="max-h-[360px] overflow-auto rounded-md border border-border bg-background p-3 font-mono text-xs space-y-1">
                    {activePreview.lines.length > 0 ? (
                      activePreview.lines.map((line, idx) => (
                        <div key={idx} className="whitespace-pre-wrap text-muted-foreground">
                          {line}
                        </div>
                      ))
                    ) : (
                      <p className="text-muted-foreground">File contains no previewable text lines.</p>
                    )}
                  </div>
                ) : (
                  <div className="flex h-[240px] flex-col items-center justify-center gap-3 rounded-md border border-border bg-muted p-5 text-center">
                    <FileText className="h-6 w-6 text-muted-foreground" />
                    <p className="text-xs text-muted-foreground max-w-xs">
                      Inline file preview is not supported for .{activeDoc.fileExtension}. Use{' '}
                      <strong>Pages</strong> above after extraction to inspect parsed cells, or
                      download the original file.
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* RIGHT: Compact Extraction Review List */}
            <Card className="lg:col-span-7">
              <CardHeader className="border-b border-border pb-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-sm">Extraction Results</CardTitle>
                    <CardDescription className="text-xs">
                      Inspect a fact to view source evidence and approve, edit, or reject.
                    </CardDescription>
                  </div>
                  {activeDoc.processingStatus === 'UPLOADED' && (
                    <Button
                      size="sm"
                      variant="soft"
                      onClick={() => extractMutation.mutate({ docId: activeDoc.id })}
                      disabled={extractMutation.isPending}
                    >
                      <ScanText className="h-3.5 w-3.5" />
                      Start Extraction
                    </Button>
                  )}
                </div>
              </CardHeader>

              <CardContent className="p-4 space-y-2.5">
                {activeDoc.processingStatus === 'UPLOADED' ? (
                  <div className="rounded-md border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                    Extraction has not started. Click{' '}
                    <span className="font-medium text-foreground">Start Extraction</span> to read
                    this document.
                  </div>
                ) : activeDoc.processingStatus === 'QUEUED' ||
                  activeDoc.processingStatus === 'EXTRACTING' ? (
                  <div className="flex items-start gap-2.5 rounded-md border border-border bg-muted p-4 text-xs text-muted-foreground">
                    <Clock className="h-4 w-4 text-primary shrink-0 mt-0.5 animate-pulse" />
                    <div>
                      <p className="font-medium text-foreground">Processing document</p>
                      <p className="mt-1">
                        Reading document contents and extracting structured attributes. Results will
                        appear shortly.
                      </p>
                    </div>
                  </div>
                ) : activeDoc.processingStatus === 'FAILED' ? (
                  <div className="flex items-start justify-between gap-3 rounded-md border border-[var(--status-error)] bg-[var(--status-error-soft)] p-4 text-xs">
                    <div>
                      <p className="font-medium text-destructive">Extraction failed</p>
                      <p className="mt-1 text-foreground">
                        {activeExtraction?.errorMessage ||
                          'An error occurred while reading this document.'}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        extractMutation.mutate({ docId: activeDoc.id, force: true })
                      }
                      disabled={extractMutation.isPending}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Retry
                    </Button>
                  </div>
                ) : !activeExtraction || activeExtraction.fields.length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted-foreground">
                    No matching packaging, sustainability, supplier, or certificate attributes were
                    found in this document.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {activeExtraction.fields.map((field) => {
                      const isFieldOpen = expandedFieldId === field.id;
                      const isEditing = editingFieldId === field.id;
                      const confidencePct =
                        field.confidenceScore !== null && field.confidenceScore !== undefined
                          ? Math.round(field.confidenceScore * 100)
                          : null;
                      const issues = field.validationIssues || [];

                      return (
                        <div
                          key={field.id}
                          className={cn(
                            'rounded-lg border border-border bg-background transition-colors',
                            isFieldOpen && 'border-primary'
                          )}
                        >
                          {/* Compact Scannable Row */}
                          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                            <button
                              type="button"
                              onClick={() => handleToggleField(field)}
                              className="flex flex-1 items-center gap-2 text-left text-xs min-w-0"
                            >
                              {isFieldOpen ? (
                                <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                              )}
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-medium text-foreground">
                                    {field.fieldLabel}:
                                  </span>
                                  <span className="font-mono font-semibold text-foreground">
                                    {field.currentValue}
                                    {field.unit ? ` ${field.unit}` : ''}
                                  </span>
                                  {issues.length > 0 && (
                                    <span className="inline-flex items-center gap-1 rounded border border-[var(--status-warning)] bg-[var(--status-warning-soft)] px-1.5 py-0.5 text-[10px] font-medium text-warning">
                                      <AlertCircle className="h-3 w-3" />
                                      Check
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-muted-foreground truncate">
                                  {field.componentName} •{' '}
                                  {field.sourceReference || `Page ${field.pageNumber}`}
                                  {confidencePct !== null ? ` • ${confidencePct}%` : ''}
                                </div>
                              </div>
                            </button>
                            <ExtractionStatusBadge status={field.verificationStatus} />
                          </div>

                          {/* Expandable Details */}
                          {isFieldOpen && (
                            <div className="border-t border-border px-4 py-3 space-y-3 text-xs">
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-[11px] text-muted-foreground">
                                <div>
                                  Component:{' '}
                                  <span className="text-foreground font-medium">
                                    {field.componentName}
                                  </span>
                                </div>
                                <div>
                                  Reference:{' '}
                                  <span className="text-foreground">
                                    {field.sourceReference || `Page ${field.pageNumber}`}
                                  </span>
                                  {confidencePct !== null && (
                                    <>
                                      {' '}
                                      • Confidence:{' '}
                                      <span className="text-foreground">{confidencePct}%</span>
                                    </>
                                  )}
                                </div>
                                <div>
                                  Original extracted text:{' '}
                                  <span className="font-mono text-foreground">
                                    {field.originalExtractedValue}
                                  </span>
                                </div>
                                {field.normalizedValue && (
                                  <div>
                                    Normalized value:{' '}
                                    <span className="font-mono text-foreground">
                                      {field.normalizedValue}
                                      {field.unit ? ` ${field.unit}` : ''}
                                    </span>
                                  </div>
                                )}
                              </div>

                              <p className="rounded bg-muted px-2.5 py-2 text-[11px] text-muted-foreground">
                                {field.sourceSnippet}
                              </p>

                              {issues.length > 0 && (
                                <div className="space-y-1">
                                  {issues.map((issue, idx) => (
                                    <div
                                      key={`${issue.code}-${idx}`}
                                      className="rounded border border-[var(--status-warning)] bg-[var(--status-warning-soft)] px-2.5 py-1.5 text-[11px] text-foreground"
                                    >
                                      {issue.message}
                                    </div>
                                  ))}
                                </div>
                              )}

                              {isEditing ? (
                                <div className="flex flex-wrap items-center gap-2">
                                  <Input
                                    value={editDraft}
                                    onChange={(e) => setEditDraft(e.target.value)}
                                    aria-label="Edited value"
                                    className="h-8 w-44 text-xs"
                                  />
                                  <NativeSelect
                                    value={editComponentDraft}
                                    onChange={(e) => setEditComponentDraft(e.target.value)}
                                    aria-label="Mapped component"
                                    className="h-8 w-44 text-xs"
                                  >
                                    {field.componentName &&
                                      !componentOptions.includes(field.componentName) && (
                                        <option value={field.componentName}>
                                          {field.componentName}
                                        </option>
                                      )}
                                    {componentOptions.map((c) => (
                                      <option key={c} value={c}>
                                        {c}
                                      </option>
                                    ))}
                                  </NativeSelect>
                                  <Button
                                    size="sm"
                                    disabled={editMutation.isPending}
                                    onClick={() =>
                                      editMutation.mutate({
                                        extractionId: activeExtraction.id,
                                        fieldId: field.id,
                                        editedValue: editDraft,
                                        componentName: editComponentDraft,
                                      })
                                    }
                                  >
                                    Save
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => setEditingFieldId(null)}
                                  >
                                    Cancel
                                  </Button>
                                </div>
                              ) : (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <Button
                                    size="sm"
                                    variant="soft"
                                    disabled={verifyMutation.isPending}
                                    onClick={() =>
                                      verifyMutation.mutate({
                                        extractionId: activeExtraction.id,
                                        fieldId: field.id,
                                      })
                                    }
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                    Approve
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                      setEditingFieldId(field.id);
                                      setEditDraft(field.currentValue);
                                      setEditComponentDraft(field.componentName);
                                    }}
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                    Edit
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="text-destructive hover:text-destructive"
                                    disabled={rejectMutation.isPending}
                                    onClick={() =>
                                      rejectMutation.mutate({
                                        extractionId: activeExtraction.id,
                                        fieldId: field.id,
                                      })
                                    }
                                  >
                                    <X className="h-3.5 w-3.5" />
                                    Reject
                                  </Button>
                                </div>
                              )}

                              {field.reviewedAt && (
                                <p className="text-[11px] text-muted-foreground">
                                  Last reviewed {formatDateTime(field.reviewedAt)} by{' '}
                                  {field.reviewedBy || 'Workspace Reviewer'}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="Delete document?"
        description={`Remove "${deleteTarget?.name}" from the workspace and delete its stored file?`}
        loading={deleteMutation.isPending}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
      />
    </div>
  );
}

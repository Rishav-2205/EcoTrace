import { getActiveApiMode } from '@/config/env';
import { apiClient, getApiUrl } from './client';
import { mockProvider } from './mockProvider';
import type {
  ComplianceAssessment,
  DashboardOverviewData,
  DocumentCategory,
  DocumentPreview,
  EvidenceDocument,
  ExtractionFieldStatus,
  ExtractionRecord,
  ExtractionStatusSnapshot,
  Jurisdiction,
  PackagingComponent,
  Product,
  Recommendation,
  RecommendationStatus,
  RegionFilter,
  RegulatoryRequirement,
  ReportSummary,
  ReportType,
  RiskFinding,
  ValidationFinding,
  ValidationReport,
  ValidationResultItem,
  WorkspaceSettings,
} from '@/types/domain';

const isMock = () => getActiveApiMode() === 'mock';

export const dashboardService = {
  getOverview: (productId?: string, region: RegionFilter = 'ALL') => {
    if (isMock()) return mockProvider.getDashboardOverview(productId, region);
    const params = new URLSearchParams();
    if (productId) params.set('product_id', productId);
    if (region) params.set('region', region);
    return apiClient.get<DashboardOverviewData>(`/api/v1/dashboard/overview?${params.toString()}`);
  },
};

export const productsService = {
  list: () => (isMock() ? mockProvider.getProducts() : apiClient.get<Product[]>('/api/v1/products')),
  getById: (id: string) =>
    isMock() ? mockProvider.getProductById(id) : apiClient.get<Product>(`/api/v1/products/${id}`),
  create: (payload: {
    name: string;
    sku: string;
    category: string;
    volumeLabel: string;
    description: string;
    targetMarkets: Jurisdiction[];
  }) =>
    isMock() ? mockProvider.createProduct(payload) : apiClient.post<Product>('/api/v1/products', payload),
  update: (
    id: string,
    updates: Partial<Pick<Product, 'name' | 'sku' | 'category' | 'volumeLabel' | 'description' | 'targetMarkets'>>
  ) =>
    isMock()
      ? mockProvider.updateProduct(id, updates)
      : apiClient.patch<Product>(`/api/v1/products/${id}`, updates),
  upsertComponent: (
    productId: string,
    component: Omit<PackagingComponent, 'id' | 'productId'> & { id?: string }
  ) =>
    isMock()
      ? mockProvider.upsertComponent(productId, component)
      : component.id
      ? apiClient.put<PackagingComponent>(
          `/api/v1/products/${productId}/components/${component.id}`,
          component
        )
      : apiClient.post<PackagingComponent>(`/api/v1/products/${productId}/components`, component),
  deleteComponent: (productId: string, componentId: string) =>
    isMock()
      ? mockProvider.deleteComponent(productId, componentId)
      : apiClient.delete<void>(`/api/v1/products/${productId}/components/${componentId}`),
};

export const documentsService = {
  list: () =>
    isMock() ? mockProvider.getDocuments() : apiClient.get<EvidenceDocument[]>('/api/v1/documents'),
  upload: (payload: {
    file: File;
    category: DocumentCategory;
    supplier: string;
    productId: string;
    expiresAt?: string | null;
    allowDuplicate?: boolean;
    onProgress?: (percent: number) => void;
  }) => {
    if (isMock()) return mockProvider.uploadDocument(payload);
    const form = new FormData();
    form.append('file', payload.file);
    form.append('category', payload.category);
    form.append('supplier', payload.supplier);
    form.append('product_id', payload.productId);
    if (payload.expiresAt) form.append('expires_at', payload.expiresAt);
    if (payload.allowDuplicate) form.append('allow_duplicate', 'true');
    return apiClient.upload<EvidenceDocument>('/api/v1/documents/upload', form, payload.onProgress);
  },
  getPreview: (documentId: string) =>
    isMock()
      ? mockProvider.getDocumentPreview(documentId)
      : apiClient.get<DocumentPreview>(`/api/v1/documents/${documentId}/preview`),
  getFileUrl: (doc: EvidenceDocument, disposition: 'inline' | 'attachment') => {
    if (isMock()) return mockProvider.getDocumentFileUrl(doc.id);
    const path =
      disposition === 'inline'
        ? doc.previewUrl || `/api/v1/documents/${doc.id}/file?disposition=inline`
        : doc.downloadUrl || `/api/v1/documents/${doc.id}/file?disposition=attachment`;
    return path.startsWith('http') ? path : getApiUrl(path);
  },
  extract: (documentId: string, force = false) =>
    isMock()
      ? mockProvider.triggerDocumentExtraction(documentId)
      : apiClient.post<ExtractionRecord>(
          `/api/v1/documents/${documentId}/extract${force ? '?force=true' : ''}`
        ),
  delete: (documentId: string) =>
    isMock()
      ? mockProvider.deleteDocument(documentId)
      : apiClient.delete<void>(`/api/v1/documents/${documentId}`),
};

export const extractionsService = {
  list: () =>
    isMock() ? mockProvider.getExtractions() : apiClient.get<ExtractionRecord[]>('/api/v1/extractions'),
  getById: (id: string) =>
    isMock()
      ? mockProvider.getExtractions().then((all) => {
          const hit = all.find((e) => e.id === id);
          if (!hit) throw new Error(`Extraction ${id} not found`);
          return hit;
        })
      : apiClient.get<ExtractionRecord>(`/api/v1/extractions/${id}`),
  getStatus: (id: string) =>
    apiClient.get<ExtractionStatusSnapshot>(`/api/v1/extractions/${id}/status`),
  retry: (id: string) => apiClient.post<ExtractionRecord>(`/api/v1/extractions/${id}/retry`),
  reviewField: (
    extractionId: string,
    fieldId: string,
    payload: {
      status: ExtractionFieldStatus;
      editedValue?: string;
      componentName?: string;
      reviewNote?: string;
    }
  ) =>
    isMock()
      ? mockProvider.reviewExtractionField(extractionId, fieldId, payload)
      : apiClient.post<ExtractionRecord>(`/api/v1/extractions/${extractionId}/review`, {
          fieldId,
          ...payload,
        }),
  verifyField: (extractionId: string, fieldId: string, reviewNote?: string) =>
    isMock()
      ? mockProvider.reviewExtractionField(extractionId, fieldId, {
          status: 'VERIFIED',
          reviewNote,
        })
      : apiClient.post<ExtractionRecord>(
          `/api/v1/extractions/${extractionId}/fields/${fieldId}/verify`,
          { reviewNote }
        ),
  editField: (
    extractionId: string,
    fieldId: string,
    payload: { editedValue: string; componentName?: string; reviewNote?: string }
  ) =>
    isMock()
      ? mockProvider.reviewExtractionField(extractionId, fieldId, {
          status: 'EDITED',
          editedValue: payload.editedValue,
          reviewNote: payload.reviewNote,
        })
      : apiClient.post<ExtractionRecord>(
          `/api/v1/extractions/${extractionId}/fields/${fieldId}/edit`,
          payload
        ),
  rejectField: (extractionId: string, fieldId: string, reviewNote?: string) =>
    isMock()
      ? mockProvider.reviewExtractionField(extractionId, fieldId, {
          status: 'REJECTED',
          reviewNote,
        })
      : apiClient.post<ExtractionRecord>(
          `/api/v1/extractions/${extractionId}/fields/${fieldId}/reject`,
          { reviewNote }
        ),
};

export const validationService = {
  getReport: (productId = 'prod-aquapure-500') =>
    apiClient.get<ValidationReport>(
      `/api/v1/validation?product_id=${encodeURIComponent(productId)}`
    ),
  run: (productId = 'prod-aquapure-500') =>
    apiClient.post<ValidationReport>(
      `/api/v1/validation/run?product_id=${encodeURIComponent(productId)}`
    ),
  resolveResult: (
    findingId: string,
    payload: {
      status?: 'OPEN' | 'RESOLVED';
      selectedValue?: string;
      selectedFieldId?: string;
      justification?: string;
    }
  ) => apiClient.post<ValidationResultItem>(`/api/v1/validation/${findingId}/resolve`, payload),
  list: (productId?: string) => {
    if (isMock()) return mockProvider.getValidationFindings(productId);
    const query = productId ? `?product_id=${encodeURIComponent(productId)}` : '';
    return apiClient.get<ValidationFinding[]>(`/api/v1/validation${query}`);
  },
  resolve: (id: string, payload: { resolvedNote: string; status: 'OPEN' | 'RESOLVED' }) =>
    isMock()
      ? mockProvider.resolveValidationFinding(id, payload)
      : apiClient.patch<ValidationFinding>(`/api/v1/validation/${id}`, payload),
};

export const requirementsService = {
  list: (jurisdiction?: Jurisdiction) => {
    if (isMock()) return mockProvider.getRequirements(jurisdiction);
    const query = jurisdiction ? `?jurisdiction=${jurisdiction}` : '';
    return apiClient.get<RegulatoryRequirement[]>(`/api/v1/requirements${query}`);
  },
};

export const assessmentsService = {
  list: (productId?: string) => {
    if (isMock()) return mockProvider.getAssessments(productId);
    const query = productId ? `?product_id=${encodeURIComponent(productId)}` : '';
    return apiClient.get<ComplianceAssessment[]>(`/api/v1/assessments${query}`);
  },
  getById: (id: string) =>
    isMock()
      ? mockProvider.getAssessments().then((list) => {
          const hit = list.find((a) => a.id === id);
          if (!hit) throw new Error(`Assessment ${id} not found`);
          return hit;
        })
      : apiClient.get<ComplianceAssessment>(`/api/v1/assessments/${id}`),
  run: (payload: { productId: string; regions: Jurisdiction[] }) =>
    isMock()
      ? mockProvider.runAssessment(payload)
      : apiClient.post<ComplianceAssessment>('/api/v1/assessments', payload),
};

export const findingsService = {
  list: () =>
    isMock() ? mockProvider.getFindings() : apiClient.get<RiskFinding[]>('/api/v1/findings'),
  updateStatus: (id: string, payload: { status: RiskFinding['status']; note?: string }) =>
    isMock()
      ? mockProvider.updateFindingStatus(id, payload)
      : apiClient.patch<RiskFinding>(`/api/v1/findings/${id}`, payload),
};

export const recommendationsService = {
  list: () =>
    isMock()
      ? mockProvider.getRecommendations()
      : apiClient.get<Recommendation[]>('/api/v1/recommendations'),
  update: (id: string, payload: { status: RecommendationStatus; correctiveActionNote?: string }) =>
    isMock()
      ? mockProvider.updateRecommendation(id, payload)
      : apiClient.patch<Recommendation>(`/api/v1/recommendations/${id}`, payload),
};

export const reportsService = {
  list: () =>
    isMock() ? mockProvider.getReports() : apiClient.get<ReportSummary[]>('/api/v1/reports'),
  create: (payload: { productId: string; type: ReportType }) =>
    isMock()
      ? mockProvider.createReport(payload)
      : apiClient.post<ReportSummary>('/api/v1/reports', payload),
};

export const settingsService = {
  get: () =>
    isMock() ? mockProvider.getSettings() : apiClient.get<WorkspaceSettings>('/api/v1/settings'),
  update: (next: WorkspaceSettings) =>
    isMock() ? mockProvider.updateSettings(next) : apiClient.put<WorkspaceSettings>('/api/v1/settings', next),
};

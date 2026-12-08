import {
  INITIAL_ACTIVITIES,
  INITIAL_ASSESSMENTS,
  INITIAL_DOCUMENTS,
  INITIAL_EXTRACTIONS,
  INITIAL_PRODUCTS,
  INITIAL_RECOMMENDATIONS,
  INITIAL_REPORTS,
  INITIAL_REQUIREMENTS,
  INITIAL_RISK_FINDINGS,
  INITIAL_SETTINGS,
  INITIAL_VALIDATION_FINDINGS,
} from './mockData';
import type {
  ActivityItem,
  AssessmentResultItem,
  AssessmentStatus,
  ComplianceAssessment,
  DashboardOverviewData,
  DocumentCategory,
  DocumentPreview,
  EvidenceDocument,
  ExtractionFieldStatus,
  ExtractionRecord,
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
  WorkspaceSettings,
} from '@/types/domain';
import { ApiError } from './client';

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

const delay = (ms = 140) => new Promise((resolve) => setTimeout(resolve, ms));

class MockBackendStore {
  products: Product[] = clone(INITIAL_PRODUCTS);
  documents: EvidenceDocument[] = clone(INITIAL_DOCUMENTS);
  extractions: ExtractionRecord[] = clone(INITIAL_EXTRACTIONS);
  validationFindings: ValidationFinding[] = clone(INITIAL_VALIDATION_FINDINGS);
  requirements: RegulatoryRequirement[] = clone(INITIAL_REQUIREMENTS);
  assessments: ComplianceAssessment[] = clone(INITIAL_ASSESSMENTS);
  riskFindings: RiskFinding[] = clone(INITIAL_RISK_FINDINGS);
  recommendations: Recommendation[] = clone(INITIAL_RECOMMENDATIONS);
  activities: ActivityItem[] = clone(INITIAL_ACTIVITIES);
  reports: ReportSummary[] = clone(INITIAL_REPORTS);
  settings: WorkspaceSettings = clone(INITIAL_SETTINGS);
  uploadedFileTexts: Map<string, string> = new Map();
  uploadedBlobUrls: Map<string, string> = new Map();

  addActivity(activity: Omit<ActivityItem, 'id' | 'timestamp'>): void {
    this.activities.unshift({
      ...activity,
      id: `act-${Date.now()}`,
      timestamp: new Date().toISOString(),
    });
  }
}

const store = new MockBackendStore();

export const mockProvider = {
  async getDashboardOverview(
    productId?: string,
    region: RegionFilter = 'EU'
  ): Promise<DashboardOverviewData> {
    await delay(100);
    const activeProductId = productId || store.products[0]?.id;
    const activeProduct = store.products.find((p) => p.id === activeProductId);
    const latestAssessment =
      store.assessments.find((a) => a.productId === activeProductId) || null;

    const filteredResults = latestAssessment
      ? latestAssessment.results.filter((r) => region === 'ALL' || r.jurisdiction === region)
      : [];

    const counts: Record<AssessmentStatus, number> = {
      PASS: 0,
      FAIL: 0,
      UNKNOWN: 0,
      CONFLICT: 0,
      NOT_APPLICABLE: 0,
    };
    for (const item of filteredResults) {
      counts[item.result] += 1;
    }

    const totalEvaluated = filteredResults.filter((r) => r.result !== 'NOT_APPLICABLE').length;
    const passRate = totalEvaluated > 0 ? Math.round((counts.PASS / totalEvaluated) * 100) : null;

    const openFindings = store.riskFindings.filter(
      (f) =>
        f.status !== 'RESOLVED' &&
        (!activeProductId || f.productId === activeProductId) &&
        (region === 'ALL' || f.jurisdiction === region || f.jurisdiction === 'CROSS_REGION')
    );

    const pendingFieldReviews = store.extractions.reduce((acc, ext) => {
      if (activeProductId && ext.productId !== activeProductId) return acc;
      return (
        acc +
        ext.fields.filter(
          (f) => f.verificationStatus === 'PENDING_REVIEW' || f.verificationStatus === 'FLAGGED'
        ).length
      );
    }, 0);

    let totalAttributes = 0;
    let filledAttributes = 0;
    if (activeProduct) {
      for (const comp of activeProduct.components) {
        totalAttributes += 4;
        if (comp.material) filledAttributes += 1;
        if (comp.weightGrams !== null && comp.weightGrams > 0) filledAttributes += 1;
        if (comp.recycledContentPct !== null) filledAttributes += 1;
        if (comp.supplierName) filledAttributes += 1;
      }
    }
    const dataCompletenessPct =
      totalAttributes > 0 ? Math.round((filledAttributes / totalAttributes) * 100) : 0;

    return {
      kpis: {
        totalProducts: store.products.length,
        totalDocuments: store.documents.length,
        complianceStatus: activeProduct?.assessmentStatus || 'NOT_ASSESSED',
        productsAssessed: store.products.filter((p) => p.lastAssessmentDate !== null).length,
        compliancePassRate: passRate,
        potentialComplianceGaps: openFindings.length,
        dataCompletenessPct,
        documentsProcessed: store.documents.filter((d) => d.processingStatus === 'EXTRACTED').length,
        pendingReviews: pendingFieldReviews,
        hasHistoricalBaseline: false,
        previousCompliancePassRate: null,
      },
      hasAssessment: Boolean(latestAssessment),
      assessmentBreakdown: latestAssessment
        ? (Object.keys(counts) as AssessmentStatus[]).map((status) => ({
            status,
            count: counts[status],
          }))
        : [],
      regionalSummaries: [],
      recentDocuments: clone(store.documents.slice(0, 5)),
      recentActivities: clone(store.activities.slice(0, 5)),
      recentFindings: clone(
        store.riskFindings
          .filter((f) => !activeProductId || f.productId === activeProductId)
          .slice(0, 5)
      ),
    };
  },

  async getProducts(): Promise<Product[]> {
    await delay(100);
    return clone(store.products);
  },

  async getProductById(id: string): Promise<Product> {
    await delay(100);
    const found = store.products.find((p) => p.id === id);
    if (!found) throw new Error(`Product ${id} not found`);
    return clone(found);
  },

  async createProduct(payload: {
    name: string;
    sku: string;
    category: string;
    volumeLabel: string;
    description: string;
    targetMarkets: Jurisdiction[];
  }): Promise<Product> {
    await delay(150);
    const now = new Date().toISOString();
    const newProduct: Product = {
      id: `prod-${Date.now()}`,
      name: payload.name,
      sku: payload.sku,
      category: payload.category,
      volumeLabel: payload.volumeLabel,
      description: payload.description,
      targetMarkets: payload.targetMarkets,
      assessmentStatus: 'NOT_ASSESSED',
      lastAssessmentDate: null,
      components: [],
      createdAt: now,
      updatedAt: now,
    };
    store.products.unshift(newProduct);
    return clone(newProduct);
  },

  async updateProduct(
    id: string,
    updates: Partial<
      Pick<Product, 'name' | 'sku' | 'category' | 'volumeLabel' | 'description' | 'targetMarkets'>
    >
  ): Promise<Product> {
    await delay(140);
    const idx = store.products.findIndex((p) => p.id === id);
    if (idx === -1) throw new Error(`Product ${id} not found`);
    store.products[idx] = {
      ...store.products[idx],
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    return clone(store.products[idx]);
  },

  async upsertComponent(
    productId: string,
    component: Omit<PackagingComponent, 'id' | 'productId'> & { id?: string }
  ): Promise<PackagingComponent> {
    await delay(140);
    const product = store.products.find((p) => p.id === productId);
    if (!product) throw new Error(`Product ${productId} not found`);
    if (component.id) {
      const cIdx = product.components.findIndex((c) => c.id === component.id);
      if (cIdx !== -1) {
        product.components[cIdx] = {
          ...product.components[cIdx],
          ...component,
          id: component.id,
          productId,
        };
        product.updatedAt = new Date().toISOString();
        return clone(product.components[cIdx]);
      }
    }
    const created: PackagingComponent = {
      ...component,
      id: `comp-${Date.now()}`,
      productId,
    };
    product.components.push(created);
    product.updatedAt = new Date().toISOString();
    return clone(created);
  },

  async deleteComponent(productId: string, componentId: string): Promise<void> {
    await delay(120);
    const product = store.products.find((p) => p.id === productId);
    if (!product) throw new Error(`Product ${productId} not found`);
    product.components = product.components.filter((c) => c.id !== componentId);
    product.updatedAt = new Date().toISOString();
  },

  async getDocuments(): Promise<EvidenceDocument[]> {
    await delay(100);
    return clone(store.documents);
  },

  async uploadDocument(payload: {
    file: File;
    category: DocumentCategory;
    supplier: string;
    productId: string;
    expiresAt?: string | null;
    allowDuplicate?: boolean;
    onProgress?: (percent: number) => void;
  }): Promise<EvidenceDocument> {
    payload.onProgress?.(25);
    await delay(120);

    const ext = payload.file.name.split('.').pop()?.toUpperCase() || 'FILE';
    if (!payload.allowDuplicate) {
      const dup = store.documents.find(
        (d) =>
          d.productId === payload.productId &&
          d.name === payload.file.name &&
          d.fileSizeBytes === payload.file.size
      );
      if (dup) {
        throw new ApiError(
          `Duplicate document detected: '${dup.name}' was already uploaded.`,
          409
        );
      }
    }

    payload.onProgress?.(65);
    const docId = `doc-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;

    if (payload.file.type.startsWith('text/') || ext === 'CSV') {
      try {
        const text = await payload.file.text();
        store.uploadedFileTexts.set(docId, text.slice(0, 8000));
      } catch {
        // Ignore read failure
      }
    }

    const blobUrl = URL.createObjectURL(payload.file);
    store.uploadedBlobUrls.set(docId, blobUrl);

    const newDoc: EvidenceDocument = {
      id: docId,
      name: payload.file.name,
      category: payload.category,
      supplier: payload.supplier.trim(),
      uploadDate: new Date().toISOString(),
      fileSizeBytes: payload.file.size,
      mimeType: payload.file.type || 'application/octet-stream',
      fileExtension: ext,
      productId: payload.productId,
      processingStatus: 'UPLOADED',
      pageCount: 1,
      extractionId: null,
      expiresAt: payload.expiresAt || null,
      previewUrl: blobUrl,
      downloadUrl: blobUrl,
    };
    store.documents.unshift(newDoc);
    payload.onProgress?.(100);
    return clone(newDoc);
  },

  async getDocumentPreview(documentId: string): Promise<DocumentPreview> {
    await delay(80);
    const doc = store.documents.find((d) => d.id === documentId);
    if (!doc) throw new Error(`Document ${documentId} not found`);
    const fileUrl = store.uploadedBlobUrls.get(doc.id) || '';
    const ext = doc.fileExtension.toLowerCase();

    if (ext === 'pdf') {
      return {
        documentId: doc.id,
        name: doc.name,
        fileExtension: doc.fileExtension,
        mimeType: doc.mimeType,
        previewType: 'pdf',
        fileUrl,
        lines: [],
      };
    }
    if (ext === 'png' || ext === 'jpg' || ext === 'jpeg') {
      return {
        documentId: doc.id,
        name: doc.name,
        fileExtension: doc.fileExtension,
        mimeType: doc.mimeType,
        previewType: 'image',
        fileUrl,
        lines: [],
      };
    }
    if (ext === 'csv') {
      const raw = store.uploadedFileTexts.get(doc.id) || '';
      return {
        documentId: doc.id,
        name: doc.name,
        fileExtension: doc.fileExtension,
        mimeType: doc.mimeType,
        previewType: 'text',
        fileUrl,
        lines: raw.split(/\r?\n/).slice(0, 200),
      };
    }
    return {
      documentId: doc.id,
      name: doc.name,
      fileExtension: doc.fileExtension,
      mimeType: doc.mimeType,
      previewType: 'unsupported',
      fileUrl,
      lines: [],
    };
  },

  getDocumentFileUrl(documentId: string): string {
    return store.uploadedBlobUrls.get(documentId) || '';
  },

  async triggerDocumentExtraction(documentId: string): Promise<ExtractionRecord> {
    await delay(200);
    const doc = store.documents.find((d) => d.id === documentId);
    if (!doc) throw new Error(`Document ${documentId} not found`);
    if (doc.extractionId) {
      const existing = store.extractions.find((e) => e.id === doc.extractionId);
      if (existing) return clone(existing);
    }

    const extId = `ext-${Date.now()}`;
    const newExtraction: ExtractionRecord = {
      id: extId,
      documentId: doc.id,
      documentName: doc.name,
      productId: doc.productId,
      provider: 'Google Cloud Document AI',
      status: 'QUEUED',
      extractedAt: new Date().toISOString(),
      pageCount: doc.pageCount || 1,
      fields: [],
      pages: [],
    };

    doc.processingStatus = 'QUEUED';
    doc.extractionId = extId;
    store.extractions.unshift(newExtraction);
    return clone(newExtraction);
  },

  async deleteDocument(documentId: string): Promise<void> {
    await delay(120);
    const blobUrl = store.uploadedBlobUrls.get(documentId);
    if (blobUrl) {
      URL.revokeObjectURL(blobUrl);
      store.uploadedBlobUrls.delete(documentId);
    }
    store.uploadedFileTexts.delete(documentId);
    store.documents = store.documents.filter((d) => d.id !== documentId);
    store.extractions = store.extractions.filter((e) => e.documentId !== documentId);
  },

  async getExtractions(): Promise<ExtractionRecord[]> {
    await delay(100);
    return clone(store.extractions);
  },

  async reviewExtractionField(
    extractionId: string,
    fieldId: string,
    payload: {
      status: ExtractionFieldStatus;
      editedValue?: string;
      reviewNote?: string;
    }
  ): Promise<ExtractionRecord> {
    await delay(140);
    const extraction = store.extractions.find((e) => e.id === extractionId);
    if (!extraction) throw new Error(`Extraction ${extractionId} not found`);
    const field = extraction.fields.find((f) => f.id === fieldId);
    if (!field) throw new Error(`Field ${fieldId} not found`);

    if (payload.editedValue !== undefined) {
      field.currentValue = payload.editedValue;
    }
    field.verificationStatus = payload.status;
    field.reviewedBy = store.settings.userProfile.fullName || 'Workspace Reviewer';
    field.reviewedAt = new Date().toISOString();
    if (payload.reviewNote !== undefined) {
      field.reviewNote = payload.reviewNote;
    }

    const hasPending = extraction.fields.some(
      (f) => f.verificationStatus === 'PENDING_REVIEW' || f.verificationStatus === 'EDITED'
    );
    const hasIssues = extraction.fields.some(
      (f) => f.verificationStatus === 'FLAGGED' || f.verificationStatus === 'REJECTED'
    );
    extraction.status = hasIssues
      ? 'NEEDS_CORRECTION'
      : hasPending
      ? 'IN_REVIEW'
      : 'VERIFIED';

    return clone(extraction);
  },

  async getValidationFindings(productId?: string): Promise<ValidationFinding[]> {
    await delay(100);
    const list = productId
      ? store.validationFindings.filter((v) => v.productId === productId)
      : store.validationFindings;
    return clone(list);
  },

  async resolveValidationFinding(
    id: string,
    payload: { resolvedNote: string; status: 'OPEN' | 'RESOLVED' }
  ): Promise<ValidationFinding> {
    await delay(120);
    const item = store.validationFindings.find((v) => v.id === id);
    if (!item) throw new Error(`Validation finding ${id} not found`);
    item.status = payload.status;
    item.resolvedNote = payload.resolvedNote;
    item.resolvedAt = payload.status === 'RESOLVED' ? new Date().toISOString() : undefined;
    return clone(item);
  },

  async getRequirements(jurisdiction?: Jurisdiction): Promise<RegulatoryRequirement[]> {
    await delay(100);
    const list = jurisdiction
      ? store.requirements.filter((r) => r.jurisdiction === jurisdiction)
      : store.requirements;
    return clone(list);
  },

  async getAssessments(productId?: string): Promise<ComplianceAssessment[]> {
    await delay(100);
    const list = productId
      ? store.assessments.filter((a) => a.productId === productId)
      : store.assessments;
    return clone(list);
  },

  async runAssessment(payload: {
    productId: string;
    regions: Jurisdiction[];
  }): Promise<ComplianceAssessment> {
    await delay(250);
    const product = store.products.find((p) => p.id === payload.productId);
    if (!product) throw new Error(`Product ${payload.productId} not found`);

    const assessmentId = `asm-${Date.now()}`;
    const applicableReqs = store.requirements.filter((r) =>
      payload.regions.includes(r.jurisdiction)
    );
    const productDocs = store.documents.filter((d) => d.productId === product.id);
    const newFindings: RiskFinding[] = [];
    const newRecommendations: Recommendation[] = [];

    const results: AssessmentResultItem[] = applicableReqs.map((req, index) => {
      let result: AssessmentStatus = 'UNKNOWN';
      let observedValue = 'Not provided';
      let explanation = 'Insufficient packaging data or supporting evidence to evaluate.';

      if (req.code === 'EU-PPWR-INV-01') {
        const missingWeights = product.components.filter(
          (c) => c.weightGrams === null || c.weightGrams <= 0
        );
        if (product.components.length === 0) {
          result = 'UNKNOWN';
          observedValue = 'No packaging components registered';
        } else if (missingWeights.length > 0 || productDocs.length === 0) {
          result = 'UNKNOWN';
          observedValue = `${product.components.length - missingWeights.length}/${
            product.components.length
          } components with weights; ${productDocs.length} document(s)`;
          explanation =
            'Component weights and/or supporting supplier documentation are incomplete.';

          const fId = `FND-${Date.now().toString().slice(-4)}-${index}`;
          newFindings.push({
            id: fId,
            productId: product.id,
            productName: product.name,
            componentName: missingWeights.map((m) => m.name).join(', ') || 'All Components',
            jurisdiction: 'EU',
            findingType: 'MISSING_INFORMATION',
            severity: 'MEDIUM',
            title: 'Missing component weights or supporting specification documents',
            description: explanation,
            status: 'OPEN',
            createdAt: new Date().toISOString(),
            evidenceRefs: [],
            resolutionHistory: [],
          });
          newRecommendations.push({
            id: `rec-${Date.now()}-${index}`,
            title: 'Provide component weights and upload packaging technical specification',
            productId: product.id,
            componentName: missingWeights.map((m) => m.name).join(', ') || 'All Components',
            relatedFindingId: fId,
            relatedFindingTitle: 'Missing component weights or supporting specification documents',
            reasoning: explanation,
            priority: 'HIGH',
            expectedImprovement: 'Enables full component inventory evaluation under EU-PPWR-INV-01.',
            supportingEvidence: [],
            status: 'OPEN',
            updatedAt: new Date().toISOString(),
          });
        } else {
          result = 'PASS';
          observedValue = product.components
            .map((c) => `${c.name}: ${c.material} (${c.weightGrams} g)`)
            .join(', ');
          explanation =
            'All packaging components have declared polymers, positive weights, and linked documentation.';
        }
      } else if (req.code === 'EU-SUPD-CAP-02') {
        const cap = product.components.find((c) => c.componentType === 'Closure');
        const capDocs = productDocs.filter(
          (d) =>
            d.category === 'TECHNICAL_SPECIFICATION' || d.category === 'MATERIAL_DECLARATION'
        );
        if (!cap || capDocs.length === 0) {
          result = 'UNKNOWN';
          observedValue = 'No closure technical evidence uploaded';
          explanation =
            'Upload closure specification or material declaration to evaluate tethered cap status.';
          const fId = `FND-${Date.now().toString().slice(-4)}-${index}`;
          newFindings.push({
            id: fId,
            productId: product.id,
            productName: product.name,
            componentName: cap?.name || 'Bottle Cap',
            jurisdiction: 'EU',
            findingType: 'MISSING_INFORMATION',
            severity: 'HIGH',
            title: 'Missing closure specification for tethered cap check',
            description: explanation,
            status: 'OPEN',
            createdAt: new Date().toISOString(),
            evidenceRefs: [],
            resolutionHistory: [],
          });
          newRecommendations.push({
            id: `rec-${Date.now()}-${index}`,
            title: 'Upload closure specification confirming tethered attachment',
            productId: product.id,
            componentName: cap?.name || 'Bottle Cap',
            relatedFindingId: fId,
            relatedFindingTitle: 'Missing closure specification for tethered cap check',
            reasoning: explanation,
            priority: 'HIGH',
            expectedImprovement: 'Provides evidence required to evaluate EU-SUPD-CAP-02.',
            supportingEvidence: [],
            status: 'OPEN',
            updatedAt: new Date().toISOString(),
          });
        } else {
          result = 'UNKNOWN';
          observedValue = `${capDocs.length} document(s) attached — pending legal rule verification`;
          explanation =
            'Supporting closure documents exist, pending manual/rule verification of tethered geometry.';
        }
      } else if (req.code === 'EU-SUPD-RPET-03') {
        const body = product.components.find((c) => c.componentType === 'Body');
        const rpetCerts = productDocs.filter(
          (d) => d.category === 'RECYCLED_CONTENT_CERTIFICATE'
        );
        if (!body || body.recycledContentPct === null || rpetCerts.length === 0) {
          result = 'UNKNOWN';
          observedValue =
            body?.recycledContentPct !== null && body?.recycledContentPct !== undefined
              ? `${body.recycledContentPct}% declared (no certificate uploaded)`
              : 'Recycled content % and certificate not provided';
          explanation =
            'Recycled content declaration and an active certificate are required to evaluate EU-SUPD-RPET-03.';
          const fId = `FND-${Date.now().toString().slice(-4)}-${index}`;
          newFindings.push({
            id: fId,
            productId: product.id,
            productName: product.name,
            componentName: body?.name || 'Bottle Body',
            jurisdiction: 'EU',
            findingType: 'MISSING_INFORMATION',
            severity: 'MEDIUM',
            title: 'Missing recycled content percentage or rPET certificate',
            description: explanation,
            status: 'OPEN',
            createdAt: new Date().toISOString(),
            evidenceRefs: [],
            resolutionHistory: [],
          });
          newRecommendations.push({
            id: `rec-${Date.now()}-${index}`,
            title: 'Enter declared rPET % and upload supplier recycled content certificate',
            productId: product.id,
            componentName: body?.name || 'Bottle Body',
            relatedFindingId: fId,
            relatedFindingTitle: 'Missing recycled content percentage or rPET certificate',
            reasoning: explanation,
            priority: 'MEDIUM',
            expectedImprovement: 'Establishes evidence traceability for Bottle Body recycled content.',
            supportingEvidence: [],
            status: 'OPEN',
            updatedAt: new Date().toISOString(),
          });
        } else {
          result = 'PASS';
          observedValue = `${body.recycledContentPct}% rPET supported by ${rpetCerts[0].name}`;
          explanation =
            'Recycled content declaration is backed by an uploaded certificate (demonstration rule check).';
        }
      }

      return {
        id: `ar-${Date.now()}-${index}`,
        assessmentId,
        requirementId: req.id,
        requirementCode: req.code,
        requirementName: req.name,
        jurisdiction: req.jurisdiction,
        applicableComponent: req.materialScope,
        observedValue,
        expectedValue: 'Verified attribute & supporting evidence',
        result,
        explanation,
        legalSourceReference: req.legalSource,
        effectiveDate: req.effectiveDate,
        verificationLevel: req.verificationLevel,
        bindingNature: req.bindingNature,
        supportingEvidence: productDocs
          .slice(0, 2)
          .map((d) => ({ documentId: d.id, documentName: d.name, pageNumber: 1 })),
      };
    });

    const summaryCounts: Record<AssessmentStatus, number> = {
      PASS: 0,
      FAIL: 0,
      UNKNOWN: 0,
      CONFLICT: 0,
      NOT_APPLICABLE: 0,
    };
    for (const r of results) {
      summaryCounts[r.result] += 1;
    }

    const newAssessment: ComplianceAssessment = {
      id: assessmentId,
      productId: product.id,
      productName: product.name,
      regions: payload.regions,
      createdAt: new Date().toISOString(),
      status: 'COMPLETED',
      isDemonstrationRun: true,
      summaryCounts,
      results,
    };

    store.assessments.unshift(newAssessment);
    store.riskFindings = [
      ...newFindings,
      ...store.riskFindings.filter((f) => f.productId !== product.id),
    ];
    store.recommendations = [
      ...newRecommendations,
      ...store.recommendations.filter((r) => r.productId !== product.id),
    ];

    product.lastAssessmentDate = newAssessment.createdAt;
    product.assessmentStatus =
      summaryCounts.FAIL > 0
        ? 'FAIL'
        : summaryCounts.CONFLICT > 0
        ? 'CONFLICT'
        : summaryCounts.UNKNOWN > 0
        ? 'UNKNOWN'
        : 'PASS';

    return clone(newAssessment);
  },

  async getFindings(): Promise<RiskFinding[]> {
    await delay(100);
    return clone(store.riskFindings);
  },

  async updateFindingStatus(
    id: string,
    payload: { status: RiskFinding['status']; note?: string }
  ): Promise<RiskFinding> {
    await delay(120);
    const finding = store.riskFindings.find((f) => f.id === id);
    if (!finding) throw new Error(`Finding ${id} not found`);
    finding.status = payload.status;
    finding.resolutionHistory.push({
      id: `rh-${Date.now()}`,
      timestamp: new Date().toISOString(),
      actor: store.settings.userProfile.fullName || 'Workspace User',
      action: `Status updated to ${payload.status}`,
      note: payload.note,
    });
    return clone(finding);
  },

  async getRecommendations(): Promise<Recommendation[]> {
    await delay(100);
    return clone(store.recommendations);
  },

  async updateRecommendation(
    id: string,
    payload: { status: RecommendationStatus; correctiveActionNote?: string }
  ): Promise<Recommendation> {
    await delay(120);
    const rec = store.recommendations.find((r) => r.id === id);
    if (!rec) throw new Error(`Recommendation ${id} not found`);
    rec.status = payload.status;
    if (payload.correctiveActionNote !== undefined) {
      rec.correctiveActionNote = payload.correctiveActionNote;
    }
    rec.updatedAt = new Date().toISOString();
    return clone(rec);
  },

  async getReports(): Promise<ReportSummary[]> {
    await delay(100);
    return clone(store.reports);
  },

  async createReport(payload: { productId: string; type: ReportType }): Promise<ReportSummary> {
    await delay(150);
    const product = store.products.find((p) => p.id === payload.productId);
    const newReport: ReportSummary = {
      id: `rep-${Date.now()}`,
      title: `${product?.name || 'Product'} — ${payload.type}`,
      type: payload.type,
      productId: payload.productId,
      productName: product?.name || 'Product',
      generatedAt: new Date().toISOString(),
      isPocDisclaimerRequired: true,
      description: 'POC assessment report — not a formal regulatory certification.',
    };
    store.reports.unshift(newReport);
    return clone(newReport);
  },

  async getSettings(): Promise<WorkspaceSettings> {
    await delay(100);
    return clone(store.settings);
  },

  async updateSettings(next: WorkspaceSettings): Promise<WorkspaceSettings> {
    await delay(140);
    store.settings = clone(next);
    return clone(store.settings);
  },
};

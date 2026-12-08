export type Jurisdiction = 'INDIA' | 'EU';
export type RegionFilter = 'ALL' | Jurisdiction;

/**
 * Exact compliance statuses specified for EcoTrace assessments.
 * Computed exclusively by the backend / assessment service, never in React components.
 */
export type AssessmentStatus = 'PASS' | 'FAIL' | 'UNKNOWN' | 'CONFLICT' | 'NOT_APPLICABLE';
export type ProductComplianceStatus = AssessmentStatus | 'NOT_ASSESSED';

export type RequirementVerificationLevel =
  | 'VERIFIED_REQUIREMENT'
  | 'DEMONSTRATION_RULE'
  | 'PENDING_VERIFICATION';

export type RequirementBindingNature = 'BINDING_LEGAL' | 'INFORMATIONAL_GUIDANCE';

export interface PackagingComponent {
  id: string;
  productId: string;
  name: string;
  componentType: 'Body' | 'Closure' | 'Label' | 'Secondary' | 'Other';
  material: string;
  weightGrams: number | null;
  recycledContentPct: number | null;
  recyclabilityClaim: 'Claimed Recyclable' | 'Not Declared' | 'Non-Recyclable';
  recyclabilityClaimVerified: boolean;
  supplierName: string;
  evidenceDocumentIds: string[];
  notes?: string;
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  category: string;
  volumeLabel: string;
  description: string;
  targetMarkets: Jurisdiction[];
  assessmentStatus: ProductComplianceStatus;
  lastAssessmentDate: string | null;
  components: PackagingComponent[];
  createdAt: string;
  updatedAt: string;
}

export type DocumentCategory =
  | 'TECHNICAL_SPECIFICATION'
  | 'MATERIAL_DECLARATION'
  | 'SUPPLIER_DECLARATION'
  | 'RECYCLED_CONTENT_CERTIFICATE'
  | 'RECYCLABILITY_CERTIFICATE'
  | 'LABORATORY_REPORT'
  | 'OTHER';

export type DocumentProcessingStatus =
  | 'UPLOADED'
  | 'QUEUED'
  | 'EXTRACTING'
  | 'EXTRACTED'
  | 'FAILED';

export interface EvidenceDocument {
  id: string;
  name: string;
  category: DocumentCategory;
  supplier: string;
  uploadDate: string;
  fileSizeBytes: number;
  mimeType: string;
  fileExtension: string;
  productId: string;
  processingStatus: DocumentProcessingStatus;
  pageCount: number;
  extractionId: string | null;
  expiresAt: string | null;
  fileHash?: string | null;
  previewUrl?: string;
  downloadUrl?: string;
}

export interface DocumentPreview {
  documentId: string;
  name: string;
  fileExtension: string;
  mimeType: string;
  previewType: 'pdf' | 'image' | 'text' | 'unsupported';
  fileUrl: string;
  lines: string[];
}

export type ExtractionFieldStatus =
  | 'PENDING_REVIEW'
  | 'VERIFIED'
  | 'EDITED'
  | 'REJECTED'
  | 'FLAGGED';

export interface ValidationIssue {
  code: string;
  severity: string;
  message: string;
}

export interface AuditEntry {
  action: string;
  status: string;
  previousValue?: string | null;
  newValue?: string | null;
  actor: string;
  note?: string | null;
  timestamp: string;
}

export interface ExtractedField {
  id: string;
  extractionId: string;
  documentId?: string;
  componentName: string;
  fieldName: string;
  fieldLabel: string;
  dataType?: 'string' | 'number' | 'percentage' | 'date' | string;
  /** Immutable original value produced by extraction provider */
  originalExtractedValue: string;
  /** Normalized value kept separate from originalExtractedValue */
  normalizedValue?: string | null;
  /** Current value after optional human review/edit */
  currentValue: string;
  unit?: string | null;
  confidenceScore: number | null;
  pageNumber: number;
  sourceReference?: string;
  sourceSnippet: string;
  provider?: string;
  providerVersion?: string;
  extractedAt?: string;
  componentMappingStatus?: 'MAPPED' | 'AMBIGUOUS' | 'PRODUCT_LEVEL' | 'UNMAPPED' | string;
  validationIssues?: ValidationIssue[];
  auditHistory?: AuditEntry[];
  verificationStatus: ExtractionFieldStatus;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  reviewNote?: string | null;
}

export interface MockDocumentPageLine {
  id: string;
  text: string;
  sourceReference?: string;
  highlightedFieldId?: string | null;
}

export interface MockDocumentPage {
  pageNumber: number;
  title: string;
  lines: MockDocumentPageLine[];
}

export interface ExtractionSummary {
  totalFacts: number;
  reviewRequiredCount: number;
  verifiedCount: number;
  editedCount?: number;
  rejectedCount?: number;
  conflictCount: number;
  validationIssueCount: number;
  missingFields: Array<{ fieldName: string; fieldLabel: string }>;
  ocrUsed: boolean;
}

export interface ExtractionRecord {
  id: string;
  documentId: string;
  documentName: string;
  productId: string;
  provider: string;
  providerVersion?: string;
  status:
    | 'QUEUED'
    | 'PENDING_REVIEW'
    | 'IN_REVIEW'
    | 'VERIFIED'
    | 'NEEDS_CORRECTION'
    | 'FAILED';
  extractedAt: string;
  pageCount: number;
  errorMessage?: string | null;
  summary?: ExtractionSummary | null;
  fields: ExtractedField[];
  pages: MockDocumentPage[];
}

export interface ExtractionStatusSnapshot {
  extractionId: string;
  documentId: string;
  processingStatus: DocumentProcessingStatus;
  extractionStatus: string;
  provider: string;
  providerVersion: string;
  pageCount: number;
  totalFacts: number;
  reviewRequiredCount: number;
  errorMessage?: string | null;
}

export type ValidationSeverity = 'ERROR' | 'WARNING' | 'INFO' | 'PASSED';

export type ValidationResultStatus =
  | 'VALID'
  | 'MISSING'
  | 'INVALID'
  | 'CONFLICT'
  | 'EXPIRED'
  | 'NEEDS_REVIEW';

export interface ValidationCompetingValue {
  value: string;
  normalizedValue?: string | null;
  unit?: string | null;
  documentId: string;
  documentName: string;
  pageNumber: number;
  sourceReference: string;
  sourceSnippet: string;
  fieldId?: string | null;
  verificationStatus: string;
}

export interface ValidationEvidenceRef {
  documentId: string;
  documentName: string;
  pageNumber: number;
  sourceReference: string;
  sourceSnippet: string;
  fieldId?: string | null;
  originalExtractedValue?: string | null;
  verificationStatus?: string | null;
}

export interface ValidationAuditEntry {
  action: string;
  status: string;
  resolvedValue?: string | null;
  previousValue?: string | null;
  note?: string | null;
  actor: string;
  timestamp: string;
}

export interface ValidationResultItem {
  id: string;
  ruleKey: string;
  productId: string;
  componentName: string;
  category:
    | 'MISSING_INFORMATION'
    | 'INVALID_INFORMATION'
    | 'CONFLICTING_INFORMATION'
    | 'EVIDENCE_QUALITY';
  findingType: string;
  fieldName: string;
  validationStatus: ValidationResultStatus;
  severity: 'ERROR' | 'WARNING' | 'INFO';
  title: string;
  explanation: string;
  currentValue?: string | null;
  competingValues: ValidationCompetingValue[];
  evidenceRefs: ValidationEvidenceRef[];
  resolutionStatus: 'OPEN' | 'RESOLVED';
  resolvedValue?: string | null;
  resolvedBy?: string | null;
  resolvedAt?: string | null;
  resolutionNote?: string | null;
  auditHistory: ValidationAuditEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface ValidationSummary {
  productId: string;
  productName: string;
  totalFindings: number;
  openIssuesCount: number;
  resolvedCount: number;
  statusCounts: Record<ValidationResultStatus, number>;
  lastValidatedAt: string;
}

export interface ValidationReport {
  summary: ValidationSummary;
  findings: ValidationResultItem[];
}

export interface ValidationFinding {
  id: string;
  productId: string;
  componentName: string;
  fieldName: string;
  severity: ValidationSeverity;
  issueCategory:
    | 'Missing Attribute'
    | 'Invalid Type'
    | 'Invalid Percentage'
    | 'Invalid Weight'
    | 'Unsupported Material'
    | 'Conflicting Supplier Record'
    | 'Expired Document'
    | 'Missing Evidence'
    | 'Schema Check';
  originalValue: string;
  expectedFormat: string;
  recommendedCorrection: string;
  message: string;
  status: 'OPEN' | 'RESOLVED';
  resolvedAt?: string;
  resolvedNote?: string;
}

export interface RegulatoryRequirement {
  id: string;
  code: string;
  name: string;
  jurisdiction: Jurisdiction;
  legalSource: string;
  effectiveDate: string;
  applicableCategory: string;
  materialScope: string;
  description: string;
  assessmentRuleSummary: string;
  ruleVersion: string;
  verificationLevel: RequirementVerificationLevel;
  bindingNature: RequirementBindingNature;
  lastVerificationDate: string;
  currentStatus?: AssessmentStatus;
}

export interface EvidenceReference {
  documentId: string;
  documentName: string;
  pageNumber?: number;
}

export interface AssessmentResultItem {
  id: string;
  assessmentId: string;
  requirementId: string;
  requirementCode: string;
  requirementName: string;
  jurisdiction: Jurisdiction;
  applicableComponent: string;
  observedValue: string;
  expectedValue: string;
  result: AssessmentStatus;
  explanation: string;
  legalSourceReference: string;
  effectiveDate: string;
  verificationLevel: RequirementVerificationLevel;
  bindingNature: RequirementBindingNature;
  supportingEvidence: EvidenceReference[];
}

export interface ComplianceAssessment {
  id: string;
  productId: string;
  productName: string;
  regions: Jurisdiction[];
  createdAt: string;
  status: 'COMPLETED' | 'RUNNING';
  isDemonstrationRun: boolean;
  summaryCounts: Record<AssessmentStatus, number>;
  results: AssessmentResultItem[];
}

export type FindingSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export type FindingType =
  | 'COMPLIANCE_GAP'
  | 'MISSING_INFORMATION'
  | 'CONFLICTING_INFORMATION'
  | 'EXPIRED_DOCUMENT'
  | 'UNVERIFIED_CLAIM'
  | 'DATA_QUALITY_ISSUE';

export interface ResolutionHistoryEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  note?: string;
}

export interface RiskFinding {
  id: string;
  productId: string;
  productName: string;
  componentName: string;
  jurisdiction: Jurisdiction | 'CROSS_REGION';
  findingType: FindingType;
  severity: FindingSeverity;
  title: string;
  description: string;
  status: 'OPEN' | 'IN_REVIEW' | 'RESOLVED';
  createdAt: string;
  evidenceRefs: EvidenceReference[];
  resolutionHistory: ResolutionHistoryEntry[];
}

export type RecommendationStatus = 'OPEN' | 'ACCEPTED' | 'REJECTED' | 'COMPLETED';

export interface Recommendation {
  id: string;
  title: string;
  productId: string;
  componentName: string;
  relatedFindingId: string;
  relatedFindingTitle: string;
  reasoning: string;
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
  expectedImprovement: string;
  supportingEvidence: EvidenceReference[];
  status: RecommendationStatus;
  correctiveActionNote?: string;
  updatedAt: string;
}

export type ReportType =
  | 'PRODUCT_ASSESSMENT'
  | 'INDIA_COMPLIANCE'
  | 'EU_COMPLIANCE'
  | 'DATA_QUALITY'
  | 'SUSTAINABILITY_SUMMARY'
  | 'EVIDENCE_TRACEABILITY';

export interface ReportSummary {
  id: string;
  title: string;
  type: ReportType;
  productId: string;
  productName: string;
  generatedAt: string;
  isPocDisclaimerRequired: boolean;
  description: string;
}

export interface ActivityItem {
  id: string;
  type: 'UPLOAD' | 'EXTRACTION' | 'VALIDATION' | 'ASSESSMENT' | 'REVIEW';
  title: string;
  description: string;
  actor: string;
  timestamp: string;
  productId: string;
}

export interface RegionalAssessmentSummary {
  jurisdiction: Jurisdiction;
  applicableRequirements: number;
  passed: number;
  failed: number;
  unknown: number;
  conflict: number;
  notApplicable: number;
  lastAssessmentDate: string | null;
  isDemonstrationOnly: boolean;
}

export interface DashboardOverviewData {
  kpis: {
    totalProducts: number;
    totalDocuments: number;
    complianceStatus: ProductComplianceStatus;
    productsAssessed: number;
    compliancePassRate: number | null;
    potentialComplianceGaps: number;
    dataCompletenessPct: number;
    documentsProcessed: number;
    pendingReviews: number;
    hasHistoricalBaseline: boolean;
    previousCompliancePassRate: number | null;
  };
  hasAssessment: boolean;
  assessmentBreakdown: { status: AssessmentStatus; count: number }[];
  regionalSummaries: RegionalAssessmentSummary[];
  recentDocuments: EvidenceDocument[];
  recentActivities: ActivityItem[];
  recentFindings: RiskFinding[];
}

export interface WorkspaceSettings {
  userProfile: {
    fullName: string;
    email: string;
    role: string;
  };
  organization: {
    name: string;
    primaryRegion: Jurisdiction;
    industry: string;
  };
  notifications: {
    extractionCompleted: boolean;
    validationErrors: boolean;
    documentExpiryAlerts: boolean;
    weeklySummaryDigest: boolean;
  };
  documentProcessing: {
    extractionProvider: 'Google Cloud Document AI';
    autoQueueExtraction: boolean;
    confidenceThresholdPct: number;
    maxFileSizeMb: number;
  };
  system: {
    apiBaseUrl: string;
    retentionDays: number;
  };
}

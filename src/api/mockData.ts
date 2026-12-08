import type {
  ActivityItem,
  ComplianceAssessment,
  EvidenceDocument,
  ExtractionRecord,
  Product,
  Recommendation,
  RegulatoryRequirement,
  ReportSummary,
  RiskFinding,
  ValidationFinding,
  WorkspaceSettings,
} from '@/types/domain';

export const INITIAL_PRODUCTS: Product[] = [
  {
    id: 'prod-aquapure-500',
    name: 'AquaPure PET Water Bottle',
    sku: 'AQ-WB-500',
    category: 'Beverage Packaging',
    volumeLabel: '500 ml',
    description: 'Initial product configuration with three packaging component definitions.',
    targetMarkets: ['EU'],
    assessmentStatus: 'NOT_ASSESSED',
    lastAssessmentDate: null,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    components: [
      {
        id: 'comp-body-500',
        productId: 'prod-aquapure-500',
        name: 'Bottle Body',
        componentType: 'Body',
        material: 'PET',
        weightGrams: null,
        recycledContentPct: null,
        recyclabilityClaim: 'Not Declared',
        recyclabilityClaimVerified: false,
        supplierName: '',
        evidenceDocumentIds: [],
      },
      {
        id: 'comp-cap-500',
        productId: 'prod-aquapure-500',
        name: 'Bottle Cap',
        componentType: 'Closure',
        material: 'HDPE',
        weightGrams: null,
        recycledContentPct: null,
        recyclabilityClaim: 'Not Declared',
        recyclabilityClaimVerified: false,
        supplierName: '',
        evidenceDocumentIds: [],
      },
      {
        id: 'comp-label-500',
        productId: 'prod-aquapure-500',
        name: 'Bottle Label',
        componentType: 'Label',
        material: 'PP',
        weightGrams: null,
        recycledContentPct: null,
        recyclabilityClaim: 'Not Declared',
        recyclabilityClaimVerified: false,
        supplierName: '',
        evidenceDocumentIds: [],
      },
    ],
  },
];

export const INITIAL_DOCUMENTS: EvidenceDocument[] = [];
export const INITIAL_EXTRACTIONS: ExtractionRecord[] = [];
export const INITIAL_VALIDATION_FINDINGS: ValidationFinding[] = [];
export const INITIAL_ASSESSMENTS: ComplianceAssessment[] = [];
export const INITIAL_RISK_FINDINGS: RiskFinding[] = [];
export const INITIAL_RECOMMENDATIONS: Recommendation[] = [];
export const INITIAL_ACTIVITIES: ActivityItem[] = [];
export const INITIAL_REPORTS: ReportSummary[] = [];

/**
 * Configured EU rule definitions (demonstration / pending verification).
 * No pre-evaluated compliance outcomes are attached until an assessment is executed.
 */
export const INITIAL_REQUIREMENTS: RegulatoryRequirement[] = [
  {
    id: 'req-eu-01',
    code: 'EU-PPWR-INV-01',
    name: 'Packaging Component Mass & Material Inventory',
    jurisdiction: 'EU',
    legalSource: 'EU Packaging & Packaging Waste Framework (Reference — Verify Statutory Citation)',
    effectiveDate: '2026-08-12',
    applicableCategory: 'Consumer Beverage Packaging',
    materialScope: 'PET, HDPE, PP',
    description:
      'Packaging components require documented polymer classification, component weights, and supplier traceability.',
    assessmentRuleSummary:
      'Demonstration Rule: Evaluates whether all components have recorded polymer material, positive weight, and linked evidence.',
    ruleVersion: 'demo-v1.0',
    verificationLevel: 'DEMONSTRATION_RULE',
    bindingNature: 'BINDING_LEGAL',
    lastVerificationDate: '2026-12-01',
  },
  {
    id: 'req-eu-02',
    code: 'EU-SUPD-CAP-02',
    name: 'Attached / Tethered Closure Documentation',
    jurisdiction: 'EU',
    legalSource: 'EU Single-Use Plastics Framework (Reference — Verify Statutory Citation)',
    effectiveDate: '2024-07-03',
    applicableCategory: 'Plastic Beverage Containers up to 3L',
    materialScope: 'HDPE (Bottle Cap)',
    description:
      'Plastic closures on beverage containers require technical evidence confirming tethered attachment.',
    assessmentRuleSummary:
      'Demonstration Rule: Evaluates whether closure specification documents are uploaded and verified.',
    ruleVersion: 'demo-v1.0',
    verificationLevel: 'PENDING_VERIFICATION',
    bindingNature: 'BINDING_LEGAL',
    lastVerificationDate: '2026-12-01',
  },
  {
    id: 'req-eu-03',
    code: 'EU-SUPD-RPET-03',
    name: 'PET Bottle Recycled Content Traceability',
    jurisdiction: 'EU',
    legalSource: 'EU Beverage Bottle Recycled Content Provisions (Thresholds Pending Legal Verification)',
    effectiveDate: '2025-01-01',
    applicableCategory: 'PET Beverage Bottles',
    materialScope: 'PET (Bottle Body)',
    description:
      'Post-consumer recycled PET declarations require active supporting certification.',
    assessmentRuleSummary:
      'Demonstration Rule: Evaluates whether recycled content is declared and backed by a valid uploaded certificate.',
    ruleVersion: 'demo-v1.0',
    verificationLevel: 'PENDING_VERIFICATION',
    bindingNature: 'BINDING_LEGAL',
    lastVerificationDate: '2026-12-01',
  },
];

export const INITIAL_SETTINGS: WorkspaceSettings = {
  userProfile: {
    fullName: '',
    email: '',
    role: '',
  },
  organization: {
    name: '',
    primaryRegion: 'EU',
    industry: '',
  },
  notifications: {
    extractionCompleted: true,
    validationErrors: true,
    documentExpiryAlerts: true,
    weeklySummaryDigest: false,
  },
  documentProcessing: {
    extractionProvider: 'Google Cloud Document AI',
    autoQueueExtraction: false,
    confidenceThresholdPct: 85,
    maxFileSizeMb: 25,
  },
  system: {
    apiBaseUrl: 'http://localhost:8000',
    retentionDays: 365,
  },
};

from typing import Any, Literal
from pydantic import BaseModel, ConfigDict


class CamelSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)


class PackagingComponentSchema(CamelSchema):
    id: str
    productId: str
    name: str
    componentType: str
    material: str
    weightGrams: float | None = None
    recycledContentPct: float | None = None
    recyclabilityClaim: str = "Not Declared"
    recyclabilityClaimVerified: bool = False
    supplierName: str = ""
    evidenceDocumentIds: list[str] = []
    notes: str | None = None


class ComponentUpsertPayload(CamelSchema):
    id: str | None = None
    name: str
    componentType: str = "Other"
    material: str
    weightGrams: float | None = None
    recycledContentPct: float | None = None
    recyclabilityClaim: str = "Not Declared"
    recyclabilityClaimVerified: bool = False
    supplierName: str = ""
    evidenceDocumentIds: list[str] = []
    notes: str | None = None


class ProductSchema(CamelSchema):
    id: str
    name: str
    sku: str
    category: str
    volumeLabel: str
    description: str
    targetMarkets: list[str]
    assessmentStatus: str
    lastAssessmentDate: str | None = None
    components: list[PackagingComponentSchema] = []
    createdAt: str
    updatedAt: str


class ProductCreatePayload(CamelSchema):
    name: str
    sku: str
    category: str
    volumeLabel: str
    description: str = ""
    targetMarkets: list[str] = ["EU"]


class ProductUpdatePayload(CamelSchema):
    name: str | None = None
    sku: str | None = None
    category: str | None = None
    volumeLabel: str | None = None
    description: str | None = None
    targetMarkets: list[str] | None = None


class EvidenceDocumentSchema(CamelSchema):
    id: str
    name: str
    category: str
    supplier: str
    uploadDate: str
    fileSizeBytes: int
    mimeType: str
    fileExtension: str
    productId: str
    processingStatus: str
    pageCount: int
    extractionId: str | None = None
    expiresAt: str | None = None
    fileHash: str | None = None
    previewUrl: str | None = None
    downloadUrl: str | None = None


class DocumentPreviewSchema(CamelSchema):
    documentId: str
    name: str
    fileExtension: str
    mimeType: str
    previewType: Literal["pdf", "image", "text", "unsupported"]
    fileUrl: str
    lines: list[str] = []


class ValidationIssueSchema(CamelSchema):
    code: str
    severity: str
    message: str


class AuditEntrySchema(CamelSchema):
    action: str
    status: str
    previousValue: str | None = None
    newValue: str | None = None
    actor: str
    note: str | None = None
    timestamp: str


class ExtractedFieldSchema(CamelSchema):
    id: str
    extractionId: str
    documentId: str
    componentName: str
    fieldName: str
    fieldLabel: str
    dataType: str = "string"
    originalExtractedValue: str
    normalizedValue: str | None = None
    currentValue: str
    unit: str | None = None
    confidenceScore: float | None = None
    pageNumber: int
    sourceReference: str = "Page 1"
    sourceSnippet: str
    provider: str = "Google Cloud Document AI"
    providerVersion: str = "1.0.0"
    extractedAt: str = ""
    componentMappingStatus: str = "MAPPED"
    validationIssues: list[ValidationIssueSchema] = []
    auditHistory: list[AuditEntrySchema] = []
    verificationStatus: str
    reviewedBy: str | None = None
    reviewedAt: str | None = None
    reviewNote: str | None = None


class ExtractionSummarySchema(CamelSchema):
    totalFacts: int = 0
    reviewRequiredCount: int = 0
    verifiedCount: int = 0
    editedCount: int = 0
    rejectedCount: int = 0
    conflictCount: int = 0
    validationIssueCount: int = 0
    missingFields: list[dict[str, str]] = []
    ocrUsed: bool = False


class ExtractionRecordSchema(CamelSchema):
    id: str
    documentId: str
    documentName: str
    productId: str
    provider: str
    providerVersion: str = "1.0.0"
    status: str
    extractedAt: str
    pageCount: int
    errorMessage: str | None = None
    summary: ExtractionSummarySchema | None = None
    fields: list[ExtractedFieldSchema] = []
    pages: list[dict[str, Any]] = []


class ExtractionStatusSchema(CamelSchema):
    extractionId: str
    documentId: str
    processingStatus: str
    extractionStatus: str
    provider: str
    providerVersion: str
    pageCount: int
    totalFacts: int
    reviewRequiredCount: int
    errorMessage: str | None = None


class ExtractionReviewPayload(CamelSchema):
    fieldId: str
    status: str
    editedValue: str | None = None
    componentName: str | None = None
    reviewNote: str | None = None


class FactVerifyPayload(CamelSchema):
    reviewNote: str | None = None
    reviewedBy: str = "Workspace Reviewer"


class FactEditPayload(CamelSchema):
    editedValue: str
    componentName: str | None = None
    reviewNote: str | None = None
    reviewedBy: str = "Workspace Reviewer"


class FactRejectPayload(CamelSchema):
    reviewNote: str | None = None
    reviewedBy: str = "Workspace Reviewer"


class RegulatoryRequirementSchema(CamelSchema):
    id: str
    code: str
    name: str
    jurisdiction: str
    legalSource: str
    effectiveDate: str
    applicableCategory: str
    materialScope: str
    description: str
    assessmentRuleSummary: str
    ruleVersion: str
    verificationLevel: str
    bindingNature: str
    lastVerificationDate: str


class AssessmentRunPayload(CamelSchema):
    productId: str
    regions: list[str] = ["EU"]


class ComplianceAssessmentSchema(CamelSchema):
    id: str
    productId: str
    productName: str
    regions: list[str]
    createdAt: str
    status: str
    isDemonstrationRun: bool
    summaryCounts: dict[str, int]
    results: list[dict[str, Any]]


class RiskFindingSchema(CamelSchema):
    id: str
    productId: str
    productName: str
    componentName: str
    jurisdiction: str
    findingType: str
    severity: str
    title: str
    description: str
    status: str
    createdAt: str
    evidenceRefs: list[dict[str, Any]]
    resolutionHistory: list[dict[str, Any]]


class FindingUpdatePayload(CamelSchema):
    status: str
    note: str | None = None


class RecommendationSchema(CamelSchema):
    id: str
    title: str
    productId: str
    componentName: str
    relatedFindingId: str
    relatedFindingTitle: str
    reasoning: str
    priority: str
    expectedImprovement: str
    supportingEvidence: list[dict[str, Any]]
    status: str
    correctiveActionNote: str | None = None
    updatedAt: str


class RecommendationUpdatePayload(CamelSchema):
    status: str
    correctiveActionNote: str | None = None


class ValidationCompetingValueSchema(CamelSchema):
    value: str
    normalizedValue: str | None = None
    unit: str | None = None
    documentId: str
    documentName: str
    pageNumber: int = 1
    sourceReference: str = "Page 1"
    sourceSnippet: str = ""
    fieldId: str | None = None
    verificationStatus: str = "PENDING_REVIEW"


class ValidationEvidenceRefSchema(CamelSchema):
    documentId: str
    documentName: str
    pageNumber: int = 1
    sourceReference: str = "Page 1"
    sourceSnippet: str = ""
    fieldId: str | None = None
    originalExtractedValue: str | None = None
    verificationStatus: str | None = None


class ValidationAuditEntrySchema(CamelSchema):
    action: str
    status: str
    resolvedValue: str | None = None
    previousValue: str | None = None
    note: str | None = None
    actor: str
    timestamp: str


class ValidationResultSchema(CamelSchema):
    id: str
    ruleKey: str
    productId: str
    componentName: str
    category: str
    findingType: str
    fieldName: str
    validationStatus: str
    severity: str
    title: str
    explanation: str
    currentValue: str | None = None
    competingValues: list[ValidationCompetingValueSchema] = []
    evidenceRefs: list[ValidationEvidenceRefSchema] = []
    resolutionStatus: str
    resolvedValue: str | None = None
    resolvedBy: str | None = None
    resolvedAt: str | None = None
    resolutionNote: str | None = None
    auditHistory: list[ValidationAuditEntrySchema] = []
    createdAt: str
    updatedAt: str


class ValidationSummarySchema(CamelSchema):
    productId: str
    productName: str
    totalFindings: int
    openIssuesCount: int
    resolvedCount: int
    statusCounts: dict[str, int]
    lastValidatedAt: str


class ValidationReportSchema(CamelSchema):
    summary: ValidationSummarySchema
    findings: list[ValidationResultSchema]


class ValidationResolvePayload(CamelSchema):
    status: str = "RESOLVED"
    selectedValue: str | None = None
    selectedFieldId: str | None = None
    justification: str | None = None
    resolvedBy: str = "Workspace Reviewer"

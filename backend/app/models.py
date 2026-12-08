from datetime import datetime, timezone
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.database import Base


def utcnow_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class ProductModel(Base):
    __tablename__ = "products"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    sku: Mapped[str] = mapped_column(String(80), nullable=False, unique=True)
    category: Mapped[str] = mapped_column(String(120), nullable=False)
    volume_label: Mapped[str] = mapped_column(String(60), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    target_markets_json: Mapped[str] = mapped_column(String(120), default='["EU"]', nullable=False)
    assessment_status: Mapped[str] = mapped_column(String(32), default="NOT_ASSESSED", nullable=False)
    last_assessment_date: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[str] = mapped_column(String(64), default=utcnow_iso, nullable=False)
    updated_at: Mapped[str] = mapped_column(String(64), default=utcnow_iso, nullable=False)

    components: Mapped[list["PackagingComponentModel"]] = relationship(
        back_populates="product", cascade="all, delete-orphan"
    )
    documents: Mapped[list["EvidenceDocumentModel"]] = relationship(
        back_populates="product", cascade="all, delete-orphan"
    )


class PackagingComponentModel(Base):
    __tablename__ = "packaging_components"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    product_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("products.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    component_type: Mapped[str] = mapped_column(String(40), nullable=False)
    material: Mapped[str] = mapped_column(String(60), nullable=False)
    weight_grams: Mapped[float | None] = mapped_column(Float, nullable=True)
    recycled_content_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    recyclability_claim: Mapped[str] = mapped_column(String(60), default="Not Declared", nullable=False)
    recyclability_claim_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    supplier_name: Mapped[str] = mapped_column(String(200), default="", nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    product: Mapped["ProductModel"] = relationship(back_populates="components")


class EvidenceDocumentModel(Base):
    __tablename__ = "evidence_documents"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    category: Mapped[str] = mapped_column(String(80), default="TECHNICAL_SPECIFICATION", nullable=False)
    supplier: Mapped[str] = mapped_column(String(200), default="", nullable=False)
    upload_date: Mapped[str] = mapped_column(String(64), default=utcnow_iso, nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    mime_type: Mapped[str] = mapped_column(String(160), nullable=False)
    file_extension: Mapped[str] = mapped_column(String(20), nullable=False)
    product_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("products.id", ondelete="CASCADE"), nullable=False
    )
    processing_status: Mapped[str] = mapped_column(String(40), default="UPLOADED", nullable=False)
    page_count: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    extraction_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    expires_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    storage_key: Mapped[str] = mapped_column(String(255), nullable=False, unique=True)
    file_hash_sha256: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    created_at_dt: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )

    product: Mapped["ProductModel"] = relationship(back_populates="documents")
    extraction: Mapped["ExtractionRecordModel | None"] = relationship(
        back_populates="document", cascade="all, delete-orphan", uselist=False
    )


class ExtractionRecordModel(Base):
    __tablename__ = "extraction_records"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    document_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("evidence_documents.id", ondelete="CASCADE"), nullable=False, unique=True
    )
    document_name: Mapped[str] = mapped_column(String(255), nullable=False)
    product_id: Mapped[str] = mapped_column(String(64), nullable=False)
    provider: Mapped[str] = mapped_column(
        String(120), default="Google Cloud Document AI", nullable=False
    )
    provider_version: Mapped[str] = mapped_column(String(120), default="1.0.0", nullable=False)
    status: Mapped[str] = mapped_column(String(40), default="QUEUED", nullable=False)
    extracted_at: Mapped[str] = mapped_column(String(64), default=utcnow_iso, nullable=False)
    page_count: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    file_hash_sha256: Mapped[str | None] = mapped_column(String(64), nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    pages_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    summary_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)

    document: Mapped["EvidenceDocumentModel"] = relationship(back_populates="extraction")
    fields: Mapped[list["ExtractedFieldModel"]] = relationship(
        back_populates="extraction", cascade="all, delete-orphan"
    )


class ExtractedFieldModel(Base):
    __tablename__ = "extracted_fields"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    extraction_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("extraction_records.id", ondelete="CASCADE"), nullable=False
    )
    component_name: Mapped[str] = mapped_column(String(120), nullable=False)
    field_name: Mapped[str] = mapped_column(String(120), nullable=False)
    field_label: Mapped[str] = mapped_column(String(200), nullable=False)
    data_type: Mapped[str] = mapped_column(String(32), default="string", nullable=False)
    original_extracted_value: Mapped[str] = mapped_column(Text, nullable=False)
    normalized_value: Mapped[str | None] = mapped_column(Text, nullable=True)
    current_value: Mapped[str] = mapped_column(Text, nullable=False)
    unit: Mapped[str | None] = mapped_column(String(20), nullable=True)
    confidence_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    page_number: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    source_reference: Mapped[str] = mapped_column(String(120), default="Page 1", nullable=False)
    source_snippet: Mapped[str] = mapped_column(Text, default="", nullable=False)
    provider: Mapped[str] = mapped_column(
        String(120), default="Google Cloud Document AI", nullable=False
    )
    provider_version: Mapped[str] = mapped_column(String(120), default="1.0.0", nullable=False)
    extracted_at: Mapped[str] = mapped_column(String(64), default=utcnow_iso, nullable=False)
    component_mapping_status: Mapped[str] = mapped_column(
        String(32), default="MAPPED", nullable=False
    )
    validation_issues_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    audit_history_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    verification_status: Mapped[str] = mapped_column(
        String(40), default="PENDING_REVIEW", nullable=False
    )
    reviewed_by: Mapped[str | None] = mapped_column(String(120), nullable=True)
    reviewed_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    review_note: Mapped[str | None] = mapped_column(Text, nullable=True)

    extraction: Mapped["ExtractionRecordModel"] = relationship(back_populates="fields")


class RegulatoryRequirementModel(Base):
    __tablename__ = "regulatory_requirements"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    code: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    jurisdiction: Mapped[str] = mapped_column(String(20), default="EU", nullable=False)
    legal_source: Mapped[str] = mapped_column(String(255), nullable=False)
    effective_date: Mapped[str] = mapped_column(String(64), nullable=False)
    applicable_category: Mapped[str] = mapped_column(String(160), nullable=False)
    material_scope: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    assessment_rule_summary: Mapped[str] = mapped_column(Text, nullable=False)
    rule_version: Mapped[str] = mapped_column(String(40), nullable=False)
    verification_level: Mapped[str] = mapped_column(String(40), nullable=False)
    binding_nature: Mapped[str] = mapped_column(String(40), nullable=False)
    last_verification_date: Mapped[str] = mapped_column(String(64), nullable=False)


class ComplianceAssessmentModel(Base):
    __tablename__ = "compliance_assessments"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    product_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("products.id", ondelete="CASCADE"), nullable=False
    )
    product_name: Mapped[str] = mapped_column(String(200), nullable=False)
    regions_json: Mapped[str] = mapped_column(String(64), default='["EU"]', nullable=False)
    created_at: Mapped[str] = mapped_column(String(64), default=utcnow_iso, nullable=False)
    status: Mapped[str] = mapped_column(String(40), default="COMPLETED", nullable=False)
    is_demonstration_run: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    summary_counts_json: Mapped[str] = mapped_column(Text, nullable=False)
    results_json: Mapped[str] = mapped_column(Text, nullable=False)


class RiskFindingModel(Base):
    __tablename__ = "risk_findings"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    product_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("products.id", ondelete="CASCADE"), nullable=False
    )
    product_name: Mapped[str] = mapped_column(String(200), nullable=False)
    component_name: Mapped[str] = mapped_column(String(120), nullable=False)
    jurisdiction: Mapped[str] = mapped_column(String(32), default="EU", nullable=False)
    finding_type: Mapped[str] = mapped_column(String(64), nullable=False)
    severity: Mapped[str] = mapped_column(String(32), nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="OPEN", nullable=False)
    created_at: Mapped[str] = mapped_column(String(64), default=utcnow_iso, nullable=False)
    evidence_refs_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    resolution_history_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)


class RecommendationModel(Base):
    __tablename__ = "recommendations"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    product_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("products.id", ondelete="CASCADE"), nullable=False
    )
    component_name: Mapped[str] = mapped_column(String(120), nullable=False)
    related_finding_id: Mapped[str] = mapped_column(String(64), nullable=False)
    related_finding_title: Mapped[str] = mapped_column(String(255), nullable=False)
    reasoning: Mapped[str] = mapped_column(Text, nullable=False)
    priority: Mapped[str] = mapped_column(String(20), nullable=False)
    expected_improvement: Mapped[str] = mapped_column(Text, nullable=False)
    supporting_evidence_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="OPEN", nullable=False)
    corrective_action_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[str] = mapped_column(String(64), default=utcnow_iso, nullable=False)


class ValidationResultModel(Base):
    __tablename__ = "validation_results"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    rule_key: Mapped[str] = mapped_column(String(255), nullable=False, unique=True, index=True)
    product_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True
    )
    component_name: Mapped[str] = mapped_column(String(120), nullable=False)
    category: Mapped[str] = mapped_column(String(64), nullable=False)
    finding_type: Mapped[str] = mapped_column(String(120), nullable=False)
    field_name: Mapped[str] = mapped_column(String(120), nullable=False)
    validation_status: Mapped[str] = mapped_column(String(32), nullable=False)
    severity: Mapped[str] = mapped_column(String(24), default="WARNING", nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    explanation: Mapped[str] = mapped_column(Text, nullable=False)
    current_value: Mapped[str | None] = mapped_column(Text, nullable=True)
    competing_values_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    evidence_refs_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    resolution_status: Mapped[str] = mapped_column(String(24), default="OPEN", nullable=False)
    resolved_value: Mapped[str | None] = mapped_column(Text, nullable=True)
    resolved_by: Mapped[str | None] = mapped_column(String(120), nullable=True)
    resolved_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    resolution_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    fingerprint: Mapped[str] = mapped_column(String(128), default="", nullable=False)
    audit_history_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    created_at: Mapped[str] = mapped_column(String(64), default=utcnow_iso, nullable=False)
    updated_at: Mapped[str] = mapped_column(String(64), default=utcnow_iso, nullable=False)


class WorkspaceSettingsModel(Base):
    __tablename__ = "workspace_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    payload_json: Mapped[str] = mapped_column(Text, nullable=False)

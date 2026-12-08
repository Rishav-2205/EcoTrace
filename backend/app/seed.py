import json
from sqlalchemy.orm import Session
from app.models import (
    PackagingComponentModel,
    ProductModel,
    RegulatoryRequirementModel,
    WorkspaceSettingsModel,
)


def seed_initial_data(db: Session) -> None:
    """
    Controlled, idempotent seed preserving clean initial state:
    - 1 product: AquaPure PET Water Bottle
    - 3 component definitions: Bottle Body (PET), Bottle Cap (HDPE), Bottle Label (PP)
    - Zero uploaded documents, zero extractions, zero assessments, zero findings, zero recommendations
    """
    existing_product = db.get(ProductModel, "prod-aquapure-500")
    if existing_product is None:
        product = ProductModel(
            id="prod-aquapure-500",
            name="AquaPure PET Water Bottle",
            sku="AQ-WB-500",
            category="Beverage Packaging",
            volume_label="500 ml",
            description="Initial product configuration with three packaging component definitions.",
            target_markets_json='["EU"]',
            assessment_status="NOT_ASSESSED",
            last_assessment_date=None,
            created_at="2026-12-01T00:00:00Z",
            updated_at="2026-12-01T00:00:00Z",
        )
        db.add(product)
        db.flush()

        components = [
            PackagingComponentModel(
                id="comp-body-500",
                product_id="prod-aquapure-500",
                name="Bottle Body",
                component_type="Body",
                material="PET",
                weight_grams=None,
                recycled_content_pct=None,
                recyclability_claim="Not Declared",
                recyclability_claim_verified=False,
                supplier_name="",
            ),
            PackagingComponentModel(
                id="comp-cap-500",
                product_id="prod-aquapure-500",
                name="Bottle Cap",
                component_type="Closure",
                material="HDPE",
                weight_grams=None,
                recycled_content_pct=None,
                recyclability_claim="Not Declared",
                recyclability_claim_verified=False,
                supplier_name="",
            ),
            PackagingComponentModel(
                id="comp-label-500",
                product_id="prod-aquapure-500",
                name="Bottle Label",
                component_type="Label",
                material="PP",
                weight_grams=None,
                recycled_content_pct=None,
                recyclability_claim="Not Declared",
                recyclability_claim_verified=False,
                supplier_name="",
            ),
        ]
        db.add_all(components)

    # Configured EU rule definitions (without pre-evaluated results)
    eu_rules = [
        RegulatoryRequirementModel(
            id="req-eu-01",
            code="EU-PPWR-INV-01",
            name="Packaging Component Mass & Material Inventory",
            jurisdiction="EU",
            legal_source="EU Packaging & Packaging Waste Framework (Reference — Verify Statutory Citation)",
            effective_date="2026-08-12",
            applicable_category="Consumer Beverage Packaging",
            material_scope="PET, HDPE, PP",
            description="Packaging components require documented polymer classification, component weights, and supplier traceability.",
            assessment_rule_summary="Demonstration Rule: Evaluates whether all components have recorded polymer material, positive weight, and linked evidence.",
            rule_version="demo-v1.0",
            verification_level="DEMONSTRATION_RULE",
            binding_nature="BINDING_LEGAL",
            last_verification_date="2026-12-01",
        ),
        RegulatoryRequirementModel(
            id="req-eu-02",
            code="EU-SUPD-CAP-02",
            name="Attached / Tethered Closure Documentation",
            jurisdiction="EU",
            legal_source="EU Single-Use Plastics Framework (Reference — Verify Statutory Citation)",
            effective_date="2024-07-03",
            applicable_category="Plastic Beverage Containers up to 3L",
            material_scope="HDPE (Bottle Cap)",
            description="Plastic closures on beverage containers require technical evidence confirming tethered attachment.",
            assessment_rule_summary="Demonstration Rule: Evaluates whether closure specification documents are uploaded and verified.",
            rule_version="demo-v1.0",
            verification_level="PENDING_VERIFICATION",
            binding_nature="BINDING_LEGAL",
            last_verification_date="2026-12-01",
        ),
        RegulatoryRequirementModel(
            id="req-eu-03",
            code="EU-SUPD-RPET-03",
            name="PET Bottle Recycled Content Traceability",
            jurisdiction="EU",
            legal_source="EU Beverage Bottle Recycled Content Provisions (Thresholds Pending Legal Verification)",
            effective_date="2025-01-01",
            applicable_category="PET Beverage Bottles",
            material_scope="PET (Bottle Body)",
            description="Post-consumer recycled PET declarations require active supporting certification.",
            assessment_rule_summary="Demonstration Rule: Evaluates whether recycled content is declared and backed by a valid uploaded certificate.",
            rule_version="demo-v1.0",
            verification_level="PENDING_VERIFICATION",
            binding_nature="BINDING_LEGAL",
            last_verification_date="2026-12-01",
        ),
    ]
    for rule in eu_rules:
        if db.get(RegulatoryRequirementModel, rule.id) is None:
            db.add(rule)

    if db.get(WorkspaceSettingsModel, 1) is None:
        default_settings = {
            "userProfile": {"fullName": "", "email": "", "role": ""},
            "organization": {"name": "", "primaryRegion": "EU", "industry": ""},
            "notifications": {
                "extractionCompleted": True,
                "validationErrors": True,
                "documentExpiryAlerts": True,
                "weeklySummaryDigest": False,
            },
            "documentProcessing": {
                "extractionProvider": "Google Cloud Document AI",
                "autoQueueExtraction": False,
                "confidenceThresholdPct": 85,
                "maxFileSizeMb": 25,
            },
            "system": {"apiBaseUrl": "http://localhost:8000", "retentionDays": 365},
        }
        db.add(WorkspaceSettingsModel(id=1, payload_json=json.dumps(default_settings)))

    db.commit()

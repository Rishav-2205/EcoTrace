from __future__ import annotations

import io
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.database import Base, get_db
from app.models import ExtractedFieldModel, ValidationResultModel
from app.routers import documents as documents_router
from app.seed import seed_initial_data
from app.storage import LocalFileStorage
from main import app


@pytest.fixture()
def client(tmp_path: Path):
    db_path = tmp_path / "test_validation.db"
    engine = create_engine(
        f"sqlite:///{db_path}", connect_args={"check_same_thread": False}, future=True
    )
    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)
    Base.metadata.create_all(bind=engine)

    with TestingSession() as db:
        seed_initial_data(db)

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    test_storage = LocalFileStorage(tmp_path / "storage")
    orig_storage = documents_router.storage
    documents_router.storage = test_storage
    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app) as tc:
        yield tc, TestingSession

    app.dependency_overrides.clear()
    documents_router.storage = orig_storage


def _upload_and_extract_csv(tc: TestClient, filename: str, rows: list[str], category: str = "TECHNICAL_SPECIFICATION", expires_at: str | None = None) -> tuple[dict, dict]:
    content = "\n".join(rows).encode("utf-8")
    data = {"product_id": "prod-aquapure-500", "category": category}
    if expires_at:
        data["expires_at"] = expires_at
    up = tc.post(
        "/api/v1/documents/upload",
        files={"file": (filename, io.BytesIO(content), "text/csv")},
        data=data,
    )
    assert up.status_code == 201, up.text
    doc = up.json()
    ext_res = tc.post(f"/api/v1/documents/{doc['id']}/extract")
    assert ext_res.status_code == 200, ext_res.text
    ext = tc.get(f"/api/v1/extractions/{ext_res.json()['id']}").json()
    return doc, ext


def test_missing_fields_on_initial_clean_product(client):
    tc, _ = client
    res = tc.get("/api/v1/validation?product_id=prod-aquapure-500")
    assert res.status_code == 200
    report = res.json()

    assert report["summary"]["openIssuesCount"] > 0
    titles = {f["title"] for f in report["findings"]}
    statuses = {f["fieldName"]: f["validationStatus"] for f in report["findings"]}

    assert "Bottle Body — Component weight missing." in titles
    assert "Bottle Cap — Component weight missing." in titles
    assert "Bottle Label — Recycled content missing." in titles
    assert statuses["supporting_evidence"] == "MISSING"
    assert statuses["supplier_name"] == "MISSING"

    # Revalidation is idempotent and creates zero duplicate rows
    first_count = len(report["findings"])
    rerun = tc.post("/api/v1/validation/run?product_id=prod-aquapure-500").json()
    assert len(rerun["findings"]) == first_count


def test_invalid_percentages_negative_weights_and_expired_certificate(client):
    tc, _ = client
    _upload_and_extract_csv(
        tc,
        "bad_supplier_spec.csv",
        [
            "Attribute,Value",
            "Supplier Name,Acme Plastics",
            "Component Name,Bottle Body",
            "Component Weight,-3.5 g",
            "Recycled Content Percentage,125%",
            "Certificate Name,rPET Audit",
            "Certificate Reference,CERT-OLD-1",
            "Expiration Date,2021-05-01",
        ],
        category="RECYCLED_CONTENT_CERTIFICATE",
    )

    report = tc.post("/api/v1/validation/run?product_id=prod-aquapure-500").json()
    by_field = {(f["componentName"], f["fieldName"]): f for f in report["findings"]}

    assert by_field[("Bottle Body", "weight_grams")]["validationStatus"] == "INVALID"
    assert by_field[("Bottle Body", "recycled_content_pct")]["validationStatus"] == "INVALID"
    assert by_field[("Product Level", "expiration_date")]["validationStatus"] == "EXPIRED"


def test_cross_document_conflict_resolution_and_revalidation(client):
    tc, TestingSession = client

    _, ext_a = _upload_and_extract_csv(
        tc,
        "spec_supplier_a.csv",
        [
            "Attribute,Value",
            "Supplier Name,EcoResin GmbH",
            "Component Name,Bottle Body",
            "Component Weight,18.5 g",
            "Recycled Content Percentage,30%",
        ],
    )
    _, ext_b = _upload_and_extract_csv(
        tc,
        "spec_supplier_b.csv",
        [
            "Attribute,Value",
            "Supplier Name,EcoResin GmbH",
            "Component Name,Bottle Body",
            "Component Weight,21.0 g",
            "Recycled Content Percentage,45%",
        ],
    )

    report = tc.post("/api/v1/validation/run?product_id=prod-aquapure-500").json()
    weight_conflict = next(
        f
        for f in report["findings"]
        if f["componentName"] == "Bottle Body"
        and f["fieldName"] == "weight_grams"
        and f["validationStatus"] == "CONFLICT"
    )
    assert len(weight_conflict["competingValues"]) == 2
    competing_docs = {cv["documentName"] for cv in weight_conflict["competingValues"]}
    assert competing_docs == {"spec_supplier_a.csv", "spec_supplier_b.csv"}

    # Resolving a conflict requires selected value & justification
    bad_resolve = tc.post(
        f"/api/v1/validation/{weight_conflict['id']}/resolve",
        json={"status": "RESOLVED"},
    )
    assert bad_resolve.status_code == 400

    # Resolve choosing competing value from spec_supplier_a.csv
    pick_a = next(
        cv for cv in weight_conflict["competingValues"] if cv["documentName"] == "spec_supplier_a.csv"
    )
    resolved = tc.post(
        f"/api/v1/validation/{weight_conflict['id']}/resolve",
        json={
            "status": "RESOLVED",
            "selectedFieldId": pick_a["fieldId"],
            "justification": "Confirmed 18.5 g preform batch drawing with supplier QA.",
        },
    )
    assert resolved.status_code == 200
    res_body = resolved.json()
    assert res_body["resolutionStatus"] == "RESOLVED"
    assert res_body["resolvedValue"] == "18.5 g"
    assert "preform batch drawing" in res_body["resolutionNote"]
    assert len(res_body["auditHistory"]) == 2

    # Source extraction records must NEVER be overwritten
    with TestingSession() as db:
        orig_fields = db.scalars(
            select(ExtractedFieldModel).where(
                ExtractedFieldModel.extraction_id.in_([ext_a["id"], ext_b["id"]]),
                ExtractedFieldModel.field_name == "weight_grams",
            )
        ).all()
        assert {f.original_extracted_value for f in orig_fields} == {"18.5 g", "21.0 g"}

    # Revalidation with unchanged documents preserves RESOLVED status & adds zero duplicates
    rerun1 = tc.post("/api/v1/validation/run?product_id=prod-aquapure-500").json()
    wc_after = next(f for f in rerun1["findings"] if f["id"] == weight_conflict["id"])
    assert wc_after["resolutionStatus"] == "RESOLVED"
    assert wc_after["resolvedValue"] == "18.5 g"

    # Uploading a NEW conflicting 3rd document changes evidence fingerprint -> reopens conflict!
    _upload_and_extract_csv(
        tc,
        "spec_supplier_c.csv",
        [
            "Attribute,Value",
            "Component Name,Bottle Body",
            "Component Weight,24.0 g",
        ],
    )
    rerun2 = tc.post("/api/v1/validation/run?product_id=prod-aquapure-500").json()
    wc_reopened = next(f for f in rerun2["findings"] if f["id"] == weight_conflict["id"])
    assert wc_reopened["resolutionStatus"] == "OPEN"
    assert len(wc_reopened["competingValues"]) == 3
    assert any(h["action"] == "REOPENED_ON_REVALIDATION" for h in wc_reopened["auditHistory"])

    with TestingSession() as db:
        keys = db.scalars(
            select(ValidationResultModel.rule_key).where(
                ValidationResultModel.product_id == "prod-aquapure-500"
            )
        ).all()
        assert len(keys) == len(set(keys))


def test_correctly_supported_declarations_yield_zero_open_issues(client):
    tc, _ = client

    _, ext = _upload_and_extract_csv(
        tc,
        "complete_verified_spec.csv",
        [
            "Component,Packaging Material,Component Weight,Recycled Content %,Supplier Name,Certificate Name,Certificate Reference,Expiration Date",
            "Bottle Body,PET,18.5 g,30%,EcoPack EU,EuCertPlast,ECP-2027-99,2027-12-31",
            "Bottle Cap,HDPE,2.1 g,0%,EcoPack EU,EuCertPlast,ECP-2027-99,2027-12-31",
            "Bottle Label,PP,1.0 g,0%,EcoPack EU,EuCertPlast,ECP-2027-99,2027-12-31",
        ],
        category="RECYCLED_CONTENT_CERTIFICATE",
    )

    # Human verifies all extracted facts
    for field in ext["fields"]:
        vr = tc.post(f"/api/v1/extractions/{ext['id']}/fields/{field['id']}/verify")
        assert vr.status_code == 200

    report = tc.post("/api/v1/validation/run?product_id=prod-aquapure-500").json()
    assert report["summary"]["openIssuesCount"] == 0
    assert report["summary"]["statusCounts"]["VALID"] >= 6
    assert report["summary"]["statusCounts"]["MISSING"] == 0
    assert report["summary"]["statusCounts"]["INVALID"] == 0
    assert report["summary"]["statusCounts"]["CONFLICT"] == 0
    assert report["summary"]["statusCounts"]["EXPIRED"] == 0

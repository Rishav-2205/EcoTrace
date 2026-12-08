from __future__ import annotations

import io
from pathlib import Path

import openpyxl
import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFont
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base, get_db
from app.extraction.provider import (
    GoogleCloudDocumentAIProvider,
    ProviderProcessingError,
)
from app.models import EvidenceDocumentModel, ExtractionRecordModel
from app.routers import documents as documents_router
from app.seed import seed_initial_data
from app.storage import LocalFileStorage
from main import app


@pytest.fixture()
def client(tmp_path: Path):
    db_path = tmp_path / "test_extraction.db"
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
        yield tc, test_storage, TestingSession

    app.dependency_overrides.clear()
    documents_router.storage = orig_storage


def _build_text_pdf(lines: list[str]) -> bytes:
    """Builds a minimal valid PDF-1.4 document with searchable Helvetica text lines."""
    escaped = [line.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)") for line in lines]
    content_ops = ["BT", "/F1 11 Tf", "50 750 Td", "15 TL"]
    for idx, line in enumerate(escaped):
        if idx == 0:
            content_ops.append(f"({line}) Tj")
        else:
            content_ops.append(f"T* ({line}) Tj")
    content_ops.append("ET")
    stream_bytes = "\n".join(content_ops).encode("latin-1", errors="replace")

    objs: list[bytes] = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        (
            b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            b"/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n"
        ),
        b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
        (
            f"5 0 obj\n<< /Length {len(stream_bytes)} >>\nstream\n".encode("ascii")
            + stream_bytes
            + b"\nendstream\nendobj\n"
        ),
    ]

    buf = io.BytesIO()
    buf.write(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objs:
        offsets.append(buf.tell())
        buf.write(obj)
    xref_pos = buf.tell()
    buf.write(f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode("ascii"))
    for off in offsets[1:]:
        buf.write(f"{off:010d} 00000 n \n".encode("ascii"))
    buf.write(
        f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode(
            "ascii"
        )
    )
    return buf.getvalue()


def _load_ocr_font(size: int = 24):
    for candidate in (
        "C:\\Windows\\Fonts\\arial.ttf",
        "C:\\Windows\\Fonts\\calibri.ttf",
        "DejaVuSans.ttf",
    ):
        try:
            return ImageFont.truetype(candidate, size=size)
        except OSError:
            continue
    return ImageFont.load_default()


def _render_lines_to_image(lines: list[str]) -> Image.Image:
    font = _load_ocr_font(26)
    img = Image.new("RGB", (1100, 120 + len(lines) * 48), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)
    y = 40
    for line in lines:
        draw.text((40, y), line, fill=(10, 10, 10), font=font)
        y += 46
    return img


def _upload_and_extract(
    tc: TestClient, filename: str, raw_bytes: bytes, mime_type: str
) -> tuple[dict, dict]:
    up = tc.post(
        "/api/v1/documents/upload",
        files={"file": (filename, io.BytesIO(raw_bytes), mime_type)},
        data={"product_id": "prod-aquapure-500"},
    )
    assert up.status_code == 201, up.text
    doc = up.json()

    ext_res = tc.post(f"/api/v1/documents/{doc['id']}/extract")
    assert ext_res.status_code == 200, ext_res.text
    ext_id = ext_res.json()["id"]

    # TestClient executes FastAPI BackgroundTasks synchronously on response exit; fetch final record
    final_ext = tc.get(f"/api/v1/extractions/{ext_id}").json()
    final_doc = tc.get(f"/api/v1/documents/{doc['id']}").json()
    return final_doc, final_ext


def test_text_pdf_extraction_and_human_review_workflow(client):
    tc, _, _ = client
    pdf_bytes = _build_text_pdf(
        [
            "Supplier Name: EcoPoly Resin GmbH",
            "Declaration Date: March 15, 2026",
            "Bottle Body",
            "Packaging Material: PET",
            "Component Weight: 18.5 g",
            "Recycled Content Percentage: 30%",
            "Recyclability Declaration: 100% Recyclable PET",
            "Certificate Name: EuCertPlast Recycled Content Certificate",
            "Certificate Reference: ECP-2026-4412",
            "Issuing Organization: EuCertPlast",
            "Issue Date: 2026-01-10",
            "Expiration Date: 2027-01-09",
        ]
    )

    doc, ext = _upload_and_extract(
        tc, "supplier_spec.pdf", pdf_bytes, "application/pdf"
    )
    assert doc["processingStatus"] == "EXTRACTED"
    assert ext["status"] == "PENDING_REVIEW"
    assert ext["summary"]["ocrUsed"] is False

    by_key = {(f["componentName"], f["fieldName"]): f for f in ext["fields"]}
    assert all(f["documentId"] == doc["id"] for f in ext["fields"])
    assert by_key[("Document / Product Level", "supplier_name")]["currentValue"] == "EcoPoly Resin GmbH"
    assert by_key[("Document / Product Level", "declaration_date")]["normalizedValue"] == "2026-03-15"
    assert (
        by_key[("Document / Product Level", "declaration_date")]["originalExtractedValue"]
        == "March 15, 2026"
    )
    assert by_key[("Bottle Body", "weight_grams")]["normalizedValue"] == "18.5"
    assert by_key[("Bottle Body", "weight_grams")]["unit"] == "g"
    assert by_key[("Bottle Body", "recycled_content_pct")]["currentValue"] == "30"
    assert by_key[("Document / Product Level", "certificate_reference")]["currentValue"] == "ECP-2026-4412"

    # Extraction never auto-verifies
    assert all(f["verificationStatus"] == "PENDING_REVIEW" for f in ext["fields"])

    # Verify one fact, edit another (preserving originalExtractedValue), reject another
    weight_field = by_key[("Bottle Body", "weight_grams")]
    v_res = tc.post(f"/api/v1/extractions/{ext['id']}/fields/{weight_field['id']}/verify")
    assert v_res.status_code == 200
    updated_fields = {f["id"]: f for f in v_res.json()["fields"]}
    assert updated_fields[weight_field["id"]]["verificationStatus"] == "VERIFIED"

    rpet_field = by_key[("Bottle Body", "recycled_content_pct")]
    e_res = tc.post(
        f"/api/v1/extractions/{ext['id']}/fields/{rpet_field['id']}/edit",
        json={"editedValue": "35", "reviewNote": "Verified against page 2 annex"},
    )
    assert e_res.status_code == 200
    edited = {f["id"]: f for f in e_res.json()["fields"]}[rpet_field["id"]]
    assert edited["originalExtractedValue"] == "30%"
    assert edited["currentValue"] == "35"
    assert edited["normalizedValue"] == "35"
    assert edited["verificationStatus"] == "EDITED"
    assert len(edited["auditHistory"]) == 2
    assert edited["auditHistory"][-1]["action"] == "EDITED"

    cert_field = by_key[("Document / Product Level", "certificate_name")]
    rj_res = tc.post(f"/api/v1/extractions/{ext['id']}/fields/{cert_field['id']}/reject")
    assert rj_res.status_code == 200
    rejected = {f["id"]: f for f in rj_res.json()["fields"]}[cert_field["id"]]
    assert rejected["verificationStatus"] == "REJECTED"

    # Status endpoint reports review counts accurately
    st_res = tc.get(f"/api/v1/extractions/{ext['id']}/status").json()
    assert st_res["processingStatus"] == "EXTRACTED"
    assert st_res["totalFacts"] == len(ext["fields"])

    # Repeated extract call avoids redundant reprocessing
    again = tc.post(f"/api/v1/documents/{doc['id']}/extract").json()
    assert len(again["fields"]) == len(ext["fields"])


def test_scanned_pdf_and_png_image_ocr_extraction(client):
    tc, _, _ = client
    ocr_lines = [
        "Supplier Name: ClearCap Closures",
        "Component Name: Bottle Cap",
        "Packaging Material: HDPE",
        "Component Weight: 2.4 g",
    ]
    img = _render_lines_to_image(ocr_lines)

    # 1. Raster-only scanned PDF (pypdf yields empty text -> triggers RapidOCR)
    scanned_pdf_buf = io.BytesIO()
    img.save(scanned_pdf_buf, format="PDF", resolution=150.0)
    doc_pdf, ext_pdf = _upload_and_extract(
        tc, "scanned_cap_declaration.pdf", scanned_pdf_buf.getvalue(), "application/pdf"
    )
    assert doc_pdf["processingStatus"] == "EXTRACTED"
    assert ext_pdf["summary"]["ocrUsed"] is True
    assert len(ext_pdf["fields"]) >= 2
    assert any(
        f["componentName"] == "Bottle Cap" and f["fieldName"] == "material"
        for f in ext_pdf["fields"]
    )

    # 2. Standalone PNG image document (direct RapidOCR)
    png_buf = io.BytesIO()
    img.save(png_buf, format="PNG")
    # Distinct filename/hash since it's PNG bytes
    doc_img, ext_img = _upload_and_extract(
        tc, "cap_spec_scan.png", png_buf.getvalue(), "image/png"
    )
    assert doc_img["processingStatus"] == "EXTRACTED"
    assert ext_img["summary"]["ocrUsed"] is True
    assert any(
        f["componentName"] == "Bottle Cap" and f["fieldName"] == "weight_grams"
        for f in ext_img["fields"]
    )


def test_xlsx_and_csv_extraction_with_cell_references(client):
    tc, _, _ = client

    # XLSX multi-component BOM
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "PackagingBOM"
    ws.append(["Component", "Packaging Material", "Component Weight", "Recycled Content %"])
    ws.append(["Bottle Body", "PET", "0.019 kg", "25%"])
    ws.append(["Bottle Cap", "HDPE", "2.1 g", "0%"])
    xlsx_buf = io.BytesIO()
    wb.save(xlsx_buf)

    doc_xlsx, ext_xlsx = _upload_and_extract(
        tc,
        "bom_specs.xlsx",
        xlsx_buf.getvalue(),
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
    assert doc_xlsx["processingStatus"] == "EXTRACTED"
    body_weight = next(
        f
        for f in ext_xlsx["fields"]
        if f["componentName"] == "Bottle Body" and f["fieldName"] == "weight_grams"
    )
    assert body_weight["originalExtractedValue"] == "0.019 kg"
    assert body_weight["normalizedValue"] == "19"
    assert body_weight["unit"] == "g"
    assert body_weight["sourceReference"].startswith("PackagingBOM!")

    # CSV label declaration
    csv_bytes = (
        "Component Name,Packaging Material,Component Weight,Recycled Material Type\n"
        "Bottle Label,PP,1.1 g,Virgin PP\n"
    ).encode("utf-8")
    doc_csv, ext_csv = _upload_and_extract(tc, "label_bom.csv", csv_bytes, "text/csv")
    assert doc_csv["processingStatus"] == "EXTRACTED"
    label_mat = next(
        f
        for f in ext_csv["fields"]
        if f["componentName"] == "Bottle Label" and f["fieldName"] == "material"
    )
    assert label_mat["normalizedValue"] == "PP"
    assert label_mat["sourceReference"].startswith("Row 2")


def test_validation_ambiguous_component_conflicts_and_missing_fields(client):
    tc, _, _ = client

    # Document A: unambiguous Bottle Body weight + missing supplier/cert + invalid percentage + ambiguous weight + unknown material
    pdf_a = _build_text_pdf(
        [
            "Bottle Body",
            "Packaging Material: PET",
            "Component Weight: 18.5 g",
            "Recycled Content Percentage: 120%",
        ]
    )
    _, ext_a = _upload_and_extract(tc, "doc_a.pdf", pdf_a, "application/pdf")
    by_field_a = {f["fieldName"]: f for f in ext_a["fields"]}
    assert by_field_a["recycled_content_pct"]["verificationStatus"] == "FLAGGED"
    assert any(
        i["code"] == "INVALID_PERCENTAGE"
        for i in by_field_a["recycled_content_pct"]["validationIssues"]
    )
    # Missing fields are tracked cleanly in summary metadata without fabricating extracted facts
    missing_names = {m["fieldName"] for m in ext_a["summary"]["missingFields"]}
    assert "supplier_name" in missing_names
    assert "certificate_reference" in missing_names

    # Document B: conflicting Bottle Body weight + ambiguous unmapped weight + missing unit + unknown material
    csv_b = (
        "Attribute,Value\n"
        "Packaging Material,PolyX-Mystery\n"
        "Component Weight,15.0\n"
        "Bottle Body Weight,21.0 g\n"
    ).encode("utf-8")
    _, ext_b = _upload_and_extract(tc, "doc_b.csv", csv_b, "text/csv")
    issues_by_code = {
        issue["code"]
        for f in ext_b["fields"]
        for issue in f["validationIssues"]
    }
    assert "UNRECOGNIZED_MATERIAL" in issues_by_code
    assert "MISSING_UNIT" in issues_by_code
    assert "AMBIGUOUS_COMPONENT" in issues_by_code
    assert "CONFLICTING_VALUE" in issues_by_code

    ambiguous_fact = next(f for f in ext_b["fields"] if f["componentMappingStatus"] == "AMBIGUOUS")
    assert ambiguous_fact["componentName"] == "Unassigned (Requires Review)"


def test_failed_retry_creates_no_duplicate_facts_and_docai_provider_abstraction(client, monkeypatch):
    tc, _, TestingSession = client
    csv_bytes = b"Attribute,Value\nSupplier Name,PurePack Co.\n"
    up = tc.post(
        "/api/v1/documents/upload",
        files={"file": ("retry_test.csv", io.BytesIO(csv_bytes), "text/csv")},
        data={"product_id": "prod-aquapure-500"},
    )
    doc_id = up.json()["id"]

    # First run succeeds
    ext_res = tc.post(f"/api/v1/documents/{doc_id}/extract").json()
    ext_id = ext_res["id"]

    # Simulate failed job state and verify retry replaces without duplicating facts
    with TestingSession() as db:
        doc_row = db.get(EvidenceDocumentModel, doc_id)
        ext_row = db.get(ExtractionRecordModel, ext_id)
        assert doc_row is not None and ext_row is not None
        doc_row.processing_status = "FAILED"
        ext_row.status = "FAILED"
        ext_row.error_message = "Simulated upstream timeout"
        db.commit()

    retry_res = tc.post(f"/api/v1/extractions/{ext_id}/retry")
    assert retry_res.status_code == 200
    after_retry = tc.get(f"/api/v1/extractions/{ext_id}").json()
    assert after_retry["status"] == "PENDING_REVIEW"
    assert len(after_retry["fields"]) == 1

    # Verify Google Cloud Document AI provider handles API timeout cleanly without leaking secrets
    docai = GoogleCloudDocumentAIProvider()
    monkeypatch.setattr(docai, "_get_access_token", lambda: "fake-token")

    class _TimeoutClient:
        def __init__(self, timeout: float):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, *args, **kwargs):
            import httpx

            raise httpx.TimeoutException("Timed out")

    monkeypatch.setattr("app.extraction.provider.httpx.Client", _TimeoutClient)
    dummy_pdf = Path(documents_router.storage.base_dir) / "dummy.pdf"
    dummy_pdf.write_bytes(b"%PDF-1.4\n%%EOF")
    with pytest.raises(ProviderProcessingError, match="timed out"):
        docai.process_document(dummy_pdf, "pdf", "application/pdf", timeout_seconds=5.0)

import io
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base, get_db
from app.seed import seed_initial_data
from app.storage import LocalFileStorage
from app.routers import documents as documents_router
from main import app


@pytest.fixture()
def client(tmp_path: Path):
    db_path = tmp_path / "test_ecotrace.db"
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
        yield tc, test_storage

    app.dependency_overrides.clear()
    documents_router.storage = orig_storage


def test_initial_clean_state(client):
    tc, _ = client
    products = tc.get("/api/v1/products").json()
    assert len(products) == 1
    assert products[0]["name"] == "AquaPure PET Water Bottle"
    assert [c["name"] for c in products[0]["components"]] == [
        "Bottle Body",
        "Bottle Cap",
        "Bottle Label",
    ]
    assert tc.get("/api/v1/documents").json() == []
    assert tc.get("/api/v1/extractions").json() == []
    assert tc.get("/api/v1/assessments").json() == []
    assert tc.get("/api/v1/findings").json() == []
    assert tc.get("/api/v1/recommendations").json() == []

    overview = tc.get("/api/v1/dashboard/overview").json()
    assert overview["kpis"]["totalProducts"] == 1
    assert overview["kpis"]["totalDocuments"] == 0
    assert overview["kpis"]["complianceStatus"] == "NOT_ASSESSED"
    assert overview["kpis"]["pendingReviews"] == 0


def test_upload_validation_rejects_bad_files(client):
    tc, _ = client

    # Unsupported extension
    res = tc.post(
        "/api/v1/documents/upload",
        files={"file": ("notes.txt", b"hello", "text/plain")},
        data={"product_id": "prod-aquapure-500"},
    )
    assert res.status_code == 400
    assert "Unsupported file format" in res.json()["detail"]

    # Empty file
    res = tc.post(
        "/api/v1/documents/upload",
        files={"file": ("empty.csv", b"", "text/csv")},
        data={"product_id": "prod-aquapure-500"},
    )
    assert res.status_code == 400

    # Invalid PDF magic header
    res = tc.post(
        "/api/v1/documents/upload",
        files={"file": ("fake.pdf", b"not-a-pdf", "application/pdf")},
        data={"product_id": "prod-aquapure-500"},
    )
    assert res.status_code == 400


def _make_blank_pdf_bytes() -> bytes:
    from pypdf import PdfWriter

    writer = PdfWriter()
    writer.add_blank_page(width=612, height=792)
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


def test_upload_duplicate_preview_download_extract_delete(client):
    tc, test_storage = client
    pdf_bytes = _make_blank_pdf_bytes()

    # 1. Upload valid PDF
    res = tc.post(
        "/api/v1/documents/upload",
        files={"file": ("aquapure_spec.pdf", pdf_bytes, "application/pdf")},
        data={"product_id": "prod-aquapure-500", "category": "TECHNICAL_SPECIFICATION"},
    )
    assert res.status_code == 201
    doc = res.json()
    assert doc["name"] == "aquapure_spec.pdf"
    assert doc["fileExtension"] == "PDF"
    assert doc["processingStatus"] == "UPLOADED"
    assert doc["extractionId"] is None

    # 2. Duplicate upload returns 409 Conflict
    dup = tc.post(
        "/api/v1/documents/upload",
        files={"file": ("aquapure_spec_copy.pdf", pdf_bytes, "application/pdf")},
        data={"product_id": "prod-aquapure-500"},
    )
    assert dup.status_code == 409
    assert "Duplicate document detected" in dup.json()["detail"]

    # 3. Allow duplicate explicitly if user confirms
    dup_ok = tc.post(
        "/api/v1/documents/upload",
        files={"file": ("aquapure_spec_copy.pdf", pdf_bytes, "application/pdf")},
        data={"product_id": "prod-aquapure-500", "allow_duplicate": "true"},
    )
    assert dup_ok.status_code == 201
    dup_id = dup_ok.json()["id"]
    tc.delete(f"/api/v1/documents/{dup_id}")

    # 4. Preview & original file download preserve exact bytes
    preview = tc.get(f"/api/v1/documents/{doc['id']}/preview").json()
    assert preview["previewType"] == "pdf"
    dl = tc.get(f"/api/v1/documents/{doc['id']}/file?disposition=attachment")
    assert dl.status_code == 200
    assert dl.content == pdf_bytes
    assert "aquapure_spec.pdf" in dl.headers["content-disposition"]

    # 5. Start extraction -> queues processing without fabricating extraction fields
    ext_res = tc.post(f"/api/v1/documents/{doc['id']}/extract")
    assert ext_res.status_code == 200
    ext = ext_res.json()
    assert ext["status"] == "QUEUED"
    assert ext["fields"] == []

    updated_doc = tc.get(f"/api/v1/documents/{doc['id']}").json()
    assert updated_doc["processingStatus"] in ("QUEUED", "EXTRACTED")
    assert updated_doc["extractionId"] == ext["id"]
    ext_after = tc.get(f"/api/v1/extractions/{ext['id']}").json()
    assert ext_after["fields"] == []  # Blank PDF produces 0 fabricated facts

    # 6. Delete removes DB record and file from disk
    del_res = tc.delete(f"/api/v1/documents/{doc['id']}")
    assert del_res.status_code == 204
    assert tc.get(f"/api/v1/documents/{doc['id']}").status_code == 404
    assert list(test_storage.base_dir.iterdir()) == []


def test_csv_upload_and_preview(client):
    tc, _ = client
    csv_bytes = b"component,material\nBottle Body,PET\nBottle Cap,HDPE\n"
    res = tc.post(
        "/api/v1/documents/upload",
        files={"file": ("bom.csv", io.BytesIO(csv_bytes), "text/csv")},
        data={"product_id": "prod-aquapure-500"},
    )
    assert res.status_code == 201
    doc_id = res.json()["id"]

    preview = tc.get(f"/api/v1/documents/{doc_id}/preview").json()
    assert preview["previewType"] == "text"
    assert preview["lines"] == ["component,material", "Bottle Body,PET", "Bottle Cap,HDPE"]

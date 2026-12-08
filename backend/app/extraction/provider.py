from __future__ import annotations

import base64
import csv
import io
import os
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import httpx
import openpyxl
import pypdf
import pypdfium2
from PIL import Image

from app.config import settings


class ProviderProcessingError(Exception):
    """Raised when document parsing, OCR, or Document AI processing fails cleanly."""


@dataclass
class ParsedLine:
    text: str
    source_reference: str
    confidence: float | None = None


@dataclass
class ParsedPage:
    page_number: int
    title: str
    lines: list[ParsedLine] = field(default_factory=list)


@dataclass
class TableCellEntry:
    header: str
    value: str
    cell_ref: str


@dataclass
class ParsedTableRow:
    page_number: int
    source_reference: str
    entries: list[TableCellEntry] = field(default_factory=list)
    raw_line: str = ""


@dataclass
class ProviderEntity:
    entity_type: str
    mention_text: str
    normalized_value: str | None
    confidence: float | None
    page_number: int
    source_reference: str
    source_snippet: str


@dataclass
class DocumentReadResult:
    provider_name: str
    provider_version: str
    pages: list[ParsedPage]
    table_rows: list[ParsedTableRow] = field(default_factory=list)
    entities: list[ProviderEntity] = field(default_factory=list)
    ocr_used: bool = False

    @property
    def page_count(self) -> int:
        return max(1, len(self.pages))


_OCR_ENGINE: Any = None


def _get_ocr_engine() -> Any:
    global _OCR_ENGINE
    if _OCR_ENGINE is None:
        from rapidocr_onnxruntime import RapidOCR

        _OCR_ENGINE = RapidOCR()
    return _OCR_ENGINE


def _ocr_pil_image(img: Image.Image, source_prefix: str) -> list[ParsedLine]:
    import numpy as np

    if img.mode not in ("RGB", "L"):
        img = img.convert("RGB")
    elif img.mode == "L":
        img = img.convert("RGB")

    arr = np.array(img)
    ocr = _get_ocr_engine()
    result, _elapse = ocr(arr)
    lines: list[ParsedLine] = []
    if not result:
        return lines

    # Group OCR boxes sorted top-to-bottom, left-to-right so adjacent labels and values stay ordered cleanly.
    items: list[tuple[float, float, str, float | None]] = []
    for entry in result:
        if len(entry) < 2:
            continue
        box, text = entry[0], str(entry[1]).strip()
        conf = float(entry[2]) if len(entry) > 2 and entry[2] is not None else None
        if not text:
            continue
        top_y = min(pt[1] for pt in box) if box else 0.0
        left_x = min(pt[0] for pt in box) if box else 0.0
        items.append((top_y, left_x, text, conf))

    items.sort(key=lambda item: (round(item[0] / 14.0), item[1]))
    # Merge words on roughly the same horizontal baseline into clean logical lines
    grouped: list[list[tuple[float, float, str, float | None]]] = []
    for item in items:
        if not grouped or abs(item[0] - grouped[-1][0][0]) > 14.0:
            grouped.append([item])
        else:
            grouped[-1].append(item)

    for idx, row in enumerate(grouped, start=1):
        row.sort(key=lambda it: it[1])
        joined_text = " ".join(it[2] for it in row)
        confs = [it[3] for it in row if it[3] is not None]
        avg_conf = round(sum(confs) / len(confs), 3) if confs else None
        lines.append(
            ParsedLine(
                text=joined_text,
                source_reference=f"{source_prefix} (OCR Line {idx})",
                confidence=avg_conf,
            )
        )
    return lines


def _parse_csv(file_path: Path) -> DocumentReadResult:
    raw_bytes = file_path.read_bytes()
    decoded = None
    for enc in ("utf-8-sig", "utf-8", "latin-1"):
        try:
            decoded = raw_bytes.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    if decoded is None:
        decoded = raw_bytes.decode("utf-8", errors="replace")

    reader = csv.reader(io.StringIO(decoded))
    raw_rows = [row for row in reader if any(cell.strip() for cell in row)]
    if not raw_rows:
        raise ProviderProcessingError("CSV file contains no readable rows.")

    lines: list[ParsedLine] = []
    table_rows: list[ParsedTableRow] = []

    headers = [c.strip() for c in raw_rows[0]]
    is_two_col_kv = len(headers) == 2 and not any(
        kw in headers[0].lower() for kw in ("component", "part", "item", "material", "field")
    )

    if len(raw_rows) == 1 or is_two_col_kv:
        # Key-value CSV format (or single-row CSV)
        start_idx = 1
        if len(raw_rows) > 1 and any(
            h.lower() in ("field", "attribute", "key", "parameter", "property") for h in headers
        ):
            start_idx = 2
            lines.append(ParsedLine(text=" | ".join(raw_rows[0]), source_reference="Row 1"))
        for r_idx, row in enumerate(raw_rows[start_idx - 1 :], start=start_idx):
            cleaned = [c.strip() for c in row]
            text = ": ".join(cleaned[:2]) if len(cleaned) >= 2 and cleaned[1] else " | ".join(cleaned)
            lines.append(ParsedLine(text=text, source_reference=f"Row {r_idx}", confidence=1.0))
            if len(cleaned) >= 2 and cleaned[0]:
                table_rows.append(
                    ParsedTableRow(
                        page_number=1,
                        source_reference=f"Row {r_idx}, Col 1-2",
                        entries=[
                            TableCellEntry(
                                header=cleaned[0],
                                value=cleaned[1],
                                cell_ref=f"Row {r_idx}, Col 2",
                            )
                        ],
                        raw_line=text,
                    )
                )
    else:
        lines.append(ParsedLine(text=" | ".join(headers), source_reference="Row 1", confidence=1.0))
        for r_idx, row in enumerate(raw_rows[1:], start=2):
            entries: list[TableCellEntry] = []
            parts: list[str] = []
            for c_idx, cell in enumerate(row):
                val = cell.strip()
                header = headers[c_idx] if c_idx < len(headers) and headers[c_idx] else f"Col {c_idx + 1}"
                if val:
                    entries.append(
                        TableCellEntry(
                            header=header,
                            value=val,
                            cell_ref=f"Row {r_idx}, Col {c_idx + 1}",
                        )
                    )
                    parts.append(f"{header}: {val}")
            joined = " | ".join(parts)
            lines.append(ParsedLine(text=joined, source_reference=f"Row {r_idx}", confidence=1.0))
            if entries:
                table_rows.append(
                    ParsedTableRow(
                        page_number=1,
                        source_reference=f"Row {r_idx}",
                        entries=entries,
                        raw_line=joined,
                    )
                )

    return DocumentReadResult(
        provider_name="EcoTrace Tabular Preprocessor",
        provider_version="csv-1.0",
        pages=[ParsedPage(page_number=1, title="CSV Table", lines=lines)],
        table_rows=table_rows,
        ocr_used=False,
    )


def _col_letter(col_idx: int) -> str:
    result = ""
    idx = col_idx
    while idx > 0:
        idx, rem = divmod(idx - 1, 26)
        result = chr(65 + rem) + result
    return result or "A"


def _parse_xlsx(file_path: Path) -> DocumentReadResult:
    try:
        wb = openpyxl.load_workbook(file_path, data_only=True, read_only=True)
    except Exception as exc:
        raise ProviderProcessingError(f"Unable to read XLSX workbook: {exc}") from exc

    pages: list[ParsedPage] = []
    table_rows: list[ParsedTableRow] = []
    try:
        for s_idx, sheet_name in enumerate(wb.sheetnames, start=1):
            ws = wb[sheet_name]
            lines: list[ParsedLine] = []
            non_empty_rows: list[tuple[int, list[str]]] = []
            for r_idx, row in enumerate(ws.iter_rows(values_only=True), start=1):
                str_vals = ["" if v is None else str(v).strip() for v in row]
                if any(str_vals):
                    non_empty_rows.append((r_idx, str_vals))

            if not non_empty_rows:
                continue

            first_r_idx, first_row = non_empty_rows[0]
            # Detect whether first row looks like multi-column headers
            non_blank_first = [c for c in first_row if c]
            looks_like_table = len(non_blank_first) >= 3 and len(non_empty_rows) > 1
            if looks_like_table:
                headers = first_row
                lines.append(
                    ParsedLine(
                        text=" | ".join(c for c in headers if c),
                        source_reference=f"{sheet_name}!Row {first_r_idx}",
                        confidence=1.0,
                    )
                )
                for r_idx, row_vals in non_empty_rows[1:]:
                    entries: list[TableCellEntry] = []
                    parts: list[str] = []
                    for c_idx, val in enumerate(row_vals):
                        if not val:
                            continue
                        header = (
                            headers[c_idx]
                            if c_idx < len(headers) and headers[c_idx]
                            else f"Col {_col_letter(c_idx + 1)}"
                        )
                        cell_coord = f"{sheet_name}!{_col_letter(c_idx + 1)}{r_idx}"
                        entries.append(TableCellEntry(header=header, value=val, cell_ref=cell_coord))
                        parts.append(f"{header}: {val}")
                    joined = " | ".join(parts)
                    lines.append(
                        ParsedLine(
                            text=joined,
                            source_reference=f"{sheet_name}!Row {r_idx}",
                            confidence=1.0,
                        )
                    )
                    if entries:
                        table_rows.append(
                            ParsedTableRow(
                                page_number=s_idx,
                                source_reference=f"{sheet_name}!Row {r_idx}",
                                entries=entries,
                                raw_line=joined,
                            )
                        )
            else:
                for r_idx, row_vals in non_empty_rows:
                    filled = [(c_idx, v) for c_idx, v in enumerate(row_vals) if v]
                    if len(filled) >= 2:
                        k_idx, key_val = filled[0]
                        v_idx, val_str = filled[1]
                        coord = f"{sheet_name}!{_col_letter(v_idx + 1)}{r_idx}"
                        line_txt = f"{key_val}: {val_str}"
                        if len(filled) > 2:
                            extra = " | ".join(v for _, v in filled[2:])
                            line_txt = f"{line_txt} | {extra}"
                        lines.append(
                            ParsedLine(
                                text=line_txt,
                                source_reference=coord,
                                confidence=1.0,
                            )
                        )
                        table_rows.append(
                            ParsedTableRow(
                                page_number=s_idx,
                                source_reference=coord,
                                entries=[
                                    TableCellEntry(
                                        header=key_val,
                                        value=val_str,
                                        cell_ref=coord,
                                    )
                                ],
                                raw_line=line_txt,
                            )
                        )
                    elif filled:
                        c_idx, only_val = filled[0]
                        coord = f"{sheet_name}!{_col_letter(c_idx + 1)}{r_idx}"
                        lines.append(
                            ParsedLine(
                                text=only_val,
                                source_reference=coord,
                                confidence=1.0,
                            )
                        )

            pages.append(
                ParsedPage(
                    page_number=s_idx,
                    title=f"Sheet: {sheet_name}",
                    lines=lines,
                )
            )
    finally:
        wb.close()

    if not pages:
        raise ProviderProcessingError("XLSX workbook contains no readable cells.")

    return DocumentReadResult(
        provider_name="EcoTrace Tabular Preprocessor",
        provider_version="xlsx-1.0",
        pages=pages,
        table_rows=table_rows,
        ocr_used=False,
    )


class ExtractionProvider(ABC):
    provider_name: str
    provider_version: str

    @abstractmethod
    def supports_format(self, ext: str) -> bool:
        raise NotImplementedError

    @abstractmethod
    def process_document(
        self, file_path: Path, ext: str, mime_type: str, timeout_seconds: float
    ) -> DocumentReadResult:
        raise NotImplementedError


class LocalOCRAndDocumentProvider(ExtractionProvider):
    """
    Handles text-based PDFs (pypdf), scanned PDFs (pypdfium2 + RapidOCR),
    images (RapidOCR), CSV, and XLSX spreadsheets cleanly offline.
    """

    provider_name = "EcoTrace Document OCR & Parser"
    provider_version = "local-ocr-1.0"

    def supports_format(self, ext: str) -> bool:
        return ext.lower() in {"pdf", "xlsx", "csv", "png", "jpg", "jpeg"}

    def process_document(
        self, file_path: Path, ext: str, mime_type: str, timeout_seconds: float
    ) -> DocumentReadResult:
        normalized_ext = ext.lower().lstrip(".")
        if normalized_ext == "csv":
            return _parse_csv(file_path)
        if normalized_ext == "xlsx":
            return _parse_xlsx(file_path)
        if normalized_ext in ("png", "jpg", "jpeg"):
            return self._process_image(file_path)
        if normalized_ext == "pdf":
            return self._process_pdf(file_path)
        raise ProviderProcessingError(f"Unsupported format '.{normalized_ext}' for extraction.")

    def _process_image(self, file_path: Path) -> DocumentReadResult:
        try:
            with Image.open(file_path) as img:
                lines = _ocr_pil_image(img, source_prefix="Image Page 1")
        except Exception as exc:
            raise ProviderProcessingError(f"Image OCR failed: {exc}") from exc

        return DocumentReadResult(
            provider_name=self.provider_name,
            provider_version=f"{self.provider_version} (RapidOCR)",
            pages=[ParsedPage(page_number=1, title="Image OCR Text", lines=lines)],
            ocr_used=True,
        )

    def _process_pdf(self, file_path: Path) -> DocumentReadResult:
        try:
            reader = pypdf.PdfReader(str(file_path))
        except Exception as exc:
            raise ProviderProcessingError(f"Unable to open PDF document: {exc}") from exc

        pages: list[ParsedPage] = []
        ocr_used = False
        pdfium_doc = None
        try:
            for p_idx, page in enumerate(reader.pages, start=1):
                extracted = (page.extract_text() or "").strip()
                if len("".join(extracted.split())) >= 20:
                    page_lines = [
                        ParsedLine(
                            text=line.strip(),
                            source_reference=f"Page {p_idx}, Line {l_idx}",
                            confidence=0.98,
                        )
                        for l_idx, line in enumerate(extracted.splitlines(), start=1)
                        if line.strip()
                    ]
                    pages.append(
                        ParsedPage(page_number=p_idx, title=f"Page {p_idx}", lines=page_lines)
                    )
                else:
                    # Scanned/image-only PDF page -> render with pypdfium2 and run OCR
                    if pdfium_doc is None:
                        pdfium_doc = pypdfium2.PdfDocument(str(file_path))
                    bitmap = pdfium_doc[p_idx - 1].render(scale=2.0)
                    pil_img = bitmap.to_pil()
                    ocr_lines = _ocr_pil_image(pil_img, source_prefix=f"Page {p_idx}")
                    ocr_used = True
                    pages.append(
                        ParsedPage(
                            page_number=p_idx,
                            title=f"Page {p_idx} (OCR)",
                            lines=ocr_lines,
                        )
                    )
        except Exception as exc:
            raise ProviderProcessingError(f"PDF text/OCR processing failed: {exc}") from exc
        finally:
            if pdfium_doc is not None:
                pdfium_doc.close()

        return DocumentReadResult(
            provider_name=self.provider_name,
            provider_version=(
                f"{self.provider_version} (RapidOCR)" if ocr_used else f"{self.provider_version} (pypdf)"
            ),
            pages=pages or [ParsedPage(page_number=1, title="Page 1", lines=[])],
            ocr_used=ocr_used,
        )


class GoogleCloudDocumentAIProvider(ExtractionProvider):
    """
    Google Cloud Document AI v1 integration.
    Credentials remain exclusively on the backend via GOOGLE_APPLICATION_CREDENTIALS or ADC.
    Spreadsheets (CSV/XLSX) are automatically routed through the tabular preprocessor.
    """

    provider_name = "Google Cloud Document AI"

    def __init__(self) -> None:
        self.project_id = settings.docai_project_id.strip()
        self.location = settings.docai_location.strip() or "us"
        self.processor_id = settings.docai_processor_id.strip()
        self.processor_version = settings.docai_processor_version.strip()
        version_suffix = f"@{self.processor_version}" if self.processor_version else "@default"
        self.provider_version = f"{self.location}/{self.processor_id}{version_suffix}"
        self._tabular_fallback = LocalOCRAndDocumentProvider()

    def supports_format(self, ext: str) -> bool:
        return ext.lower() in {"pdf", "png", "jpg", "jpeg", "csv", "xlsx"}

    def _get_access_token(self) -> str:
        import google.auth
        from google.auth.transport.requests import Request

        if settings.google_application_credentials:
            os.environ.setdefault("GOOGLE_APPLICATION_CREDENTIALS", settings.google_application_credentials)
        creds, _ = google.auth.default(scopes=["https://www.googleapis.com/auth/cloud-platform"])
        creds.refresh(Request())
        if not creds.token:
            raise ProviderProcessingError("Failed to obtain Google Cloud access token.")
        return str(creds.token)

    def _extract_anchor_text(self, full_text: str, anchor: dict[str, Any] | None) -> str:
        if not anchor or not full_text:
            return ""
        segments = anchor.get("textSegments") or []
        parts: list[str] = []
        for seg in segments:
            start = int(seg.get("startIndex", 0))
            end = int(seg.get("endIndex", 0))
            if end > start:
                parts.append(full_text[start:end])
        return " ".join(parts).strip()

    def process_document(
        self, file_path: Path, ext: str, mime_type: str, timeout_seconds: float
    ) -> DocumentReadResult:
        normalized_ext = ext.lower().lstrip(".")
        if normalized_ext in ("csv", "xlsx"):
            # Document AI does not process tabular spreadsheets directly -> preprocess cleanly
            return self._tabular_fallback.process_document(
                file_path, normalized_ext, mime_type, timeout_seconds
            )

        endpoint = (
            f"https://{self.location}-documentai.googleapis.com/v1/projects/{self.project_id}"
            f"/locations/{self.location}/processors/{self.processor_id}"
        )
        if self.processor_version:
            endpoint += f"/processorVersions/{self.processor_version}"
        endpoint += ":process"

        raw_b64 = base64.b64encode(file_path.read_bytes()).decode("ascii")
        payload = {
            "rawDocument": {
                "content": raw_b64,
                "mimeType": mime_type,
            }
        }

        try:
            token = self._get_access_token()
            with httpx.Client(timeout=timeout_seconds) as client:
                resp = client.post(
                    endpoint,
                    headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
                    json=payload,
                )
            if resp.status_code >= 400:
                raise ProviderProcessingError(
                    f"Google Cloud Document AI returned HTTP {resp.status_code}."
                )
            body = resp.json()
        except httpx.TimeoutException as exc:
            raise ProviderProcessingError(
                f"Google Cloud Document AI timed out after {timeout_seconds}s."
            ) from exc
        except ProviderProcessingError:
            raise
        except Exception as exc:
            raise ProviderProcessingError(f"Google Cloud Document AI call failed: {exc}") from exc

        doc_obj = body.get("document") or {}
        full_text = str(doc_obj.get("text") or "")
        pages: list[ParsedPage] = []
        for idx, p in enumerate(doc_obj.get("pages") or [], start=1):
            p_num = int(p.get("pageNumber") or idx)
            p_lines: list[ParsedLine] = []
            for l_idx, line in enumerate(p.get("lines") or [], start=1):
                layout = line.get("layout") or {}
                txt = self._extract_anchor_text(full_text, layout.get("textAnchor"))
                if txt:
                    conf = layout.get("confidence")
                    p_lines.append(
                        ParsedLine(
                            text=txt,
                            source_reference=f"Page {p_num}, Line {l_idx}",
                            confidence=float(conf) if conf is not None else None,
                        )
                    )
            if not p_lines:
                txt = self._extract_anchor_text(full_text, (p.get("layout") or {}).get("textAnchor"))
                for l_idx, raw_line in enumerate(txt.splitlines(), start=1):
                    if raw_line.strip():
                        p_lines.append(
                            ParsedLine(
                                text=raw_line.strip(),
                                source_reference=f"Page {p_num}, Line {l_idx}",
                            )
                        )
            pages.append(ParsedPage(page_number=p_num, title=f"Page {p_num}", lines=p_lines))

        if not pages and full_text:
            pages = [
                ParsedPage(
                    page_number=1,
                    title="Page 1",
                    lines=[
                        ParsedLine(text=line.strip(), source_reference=f"Page 1, Line {i}")
                        for i, line in enumerate(full_text.splitlines(), start=1)
                        if line.strip()
                    ],
                )
            ]

        entities: list[ProviderEntity] = []
        for ent in doc_obj.get("entities") or []:
            mention = str(ent.get("mentionText") or "").strip()
            if not mention:
                continue
            page_refs = ((ent.get("pageAnchor") or {}).get("pageRefs") or [{}])
            page_num = int(page_refs[0].get("page", 0)) + 1 if page_refs else 1
            norm_obj = ent.get("normalizedValue") or {}
            norm_text = norm_obj.get("text")
            conf = ent.get("confidence")
            entities.append(
                ProviderEntity(
                    entity_type=str(ent.get("type") or ""),
                    mention_text=mention,
                    normalized_value=str(norm_text) if norm_text is not None else None,
                    confidence=float(conf) if conf is not None else None,
                    page_number=page_num,
                    source_reference=f"Page {page_num} (Document AI Entity)",
                    source_snippet=mention,
                )
            )

        return DocumentReadResult(
            provider_name=self.provider_name,
            provider_version=self.provider_version,
            pages=pages or [ParsedPage(page_number=1, title="Page 1", lines=[])],
            entities=entities,
            ocr_used=True,
        )


def get_extraction_provider() -> ExtractionProvider:
    if settings.docai_configured:
        return GoogleCloudDocumentAIProvider()
    return LocalOCRAndDocumentProvider()

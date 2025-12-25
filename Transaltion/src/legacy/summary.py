import os
import re
import logging
from typing import List, Optional

from dotenv import load_dotenv

load_dotenv()

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

try:
    import google.generativeai as genai
    from google.generativeai import types as genai_types  # noqa: F401
except Exception:
    genai = None
    genai_types = None
    logger.error("google-generativeai is not installed. Install with: pip install -U google-generativeai")

try:
    # Structured usage logging helper
    from .gemini_setup import log_gemini_usage  # type: ignore
except Exception:
    log_gemini_usage = None  # type: ignore

try:
    from PyPDF2 import PdfReader
except Exception:
    PdfReader = None

try:
    from docx import Document
except Exception:
    Document = None
try:
    from docx.oxml.ns import qn
except Exception:
    qn = None


def extract_text_from_pdf(pdf_path: str) -> str:
    """Extract all text from a PDF file using PyPDF2."""
    if PdfReader is None:
        raise ImportError("PyPDF2 not available. Install it to enable PDF text extraction.")
    if not os.path.exists(pdf_path):
        raise FileNotFoundError(f"PDF not found: {pdf_path}")
    reader = PdfReader(pdf_path)
    texts: List[str] = []
    for page in getattr(reader, "pages", []):
        try:
            page_text = page.extract_text() or ""
        except Exception:
            page_text = ""
        if page_text.strip():
            texts.append(page_text)
    return "\n\n".join(texts)


def extract_text_from_docx(docx_path: str) -> str:
    """Extract text from a DOCX file with simple line separators between headings, paragraphs, and tables.
    Also appends detected hyperlink URLs at the end of their paragraph as [link: URL].
    """
    if Document is None:
        raise ImportError("python-docx not available. Install it to enable DOCX text extraction.")
    if not os.path.exists(docx_path):
        raise FileNotFoundError(f"DOCX not found: {docx_path}")

    doc = Document(docx_path)
    SEP = "\n\n-----\n\n"
    segments: List[str] = []

    NS = {
        'w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
        'r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
    }

    def para_text_with_links(p) -> str:
        txt = getattr(p, 'text', '') or ''
        urls: List[str] = []
        try:
            # Extract hyperlink targets via XML if available
            if hasattr(p, '_p') and qn is not None:
                for h in p._p.xpath('.//w:hyperlink', namespaces=NS):
                    rid = h.get(qn('r:id')) if qn is not None else None
                    if rid and hasattr(doc.part, 'rels') and rid in doc.part.rels:
                        try:
                            target = getattr(doc.part.rels[rid], '_target', None)
                            if target and str(target) not in urls:
                                urls.append(str(target))
                        except Exception:
                            continue
        except Exception:
            pass
        if urls:
            # Append URLs succinctly
            txt = (txt or '').strip()
            txt = f"{txt} " + " ".join(f"[link: {u}]" for u in urls)
        return txt

    def collect_from_container(container) -> None:
        # Paragraphs (including headings)
        for p in getattr(container, 'paragraphs', []):
            text = para_text_with_links(p)
            if text.strip():
                segments.append(text)
        # Tables
        for table in getattr(container, 'tables', []):
            lines: List[str] = []
            for row in getattr(table, 'rows', []):
                row_cells: List[str] = []
                for cell in getattr(row, 'cells', []):
                    cell_parts: List[str] = []
                    for cp in getattr(cell, 'paragraphs', []):
                        t = para_text_with_links(cp)
                        if t.strip():
                            cell_parts.append(t)
                    row_cells.append(' '.join(cell_parts).strip())
                lines.append(' | '.join(c for c in row_cells if c))
            table_text = '\n'.join(l for l in lines if l.strip())
            if table_text.strip():
                segments.append(table_text)

    # Body
    collect_from_container(doc)
    # Headers/Footers
    try:
        for section in getattr(doc, 'sections', []):
            try:
                if getattr(section, 'header', None) is not None:
                    collect_from_container(section.header)
            except Exception:
                pass
            try:
                if getattr(section, 'footer', None) is not None:
                    collect_from_container(section.footer)
            except Exception:
                pass
    except Exception:
        pass

    # Join with separators between each logical item
    return SEP.join(s for s in segments if s and s.strip())


class SummaryClient:
    """Dedicated Gemini client for PDF summarization only."""

    def __init__(self, api_key: Optional[str] = None, model: Optional[str] = None):
        if genai is None:
            raise ImportError("google-generativeai not available. Please install it to use SummaryClient.")
        key = (
            api_key
            or os.environ.get("GEMINI_API_KEY")
        )
        if not key:
            raise ValueError("No API key for SummaryClient. Set SUMMARY_GEMINI_API_KEY or GOOGLE_API_KEY.")
        genai.configure(api_key=key)
        self.model = model or "gemini-2.5-flash"

    def _chunk_text(self, text: str, max_chars: int = 12000) -> List[str]:
        if not text:
            return []
        if len(text) <= max_chars:
            return [text]
        chunks: List[str] = []
        start = 0
        while start < len(text):
            end = min(start + max_chars, len(text))
            boundary = text.rfind("\n\n", start, end)
            if boundary == -1 or boundary <= start + int(0.5 * max_chars):
                boundary = end
            chunks.append(text[start:boundary])
            start = boundary
        return chunks

    def _summarize_once(self, text: str, target_language: Optional[str]) -> str:
        if not text:
            return ""
        instructions = "You are a concise expert summarizer. Write a faithful, well-structured summary."
        if target_language:
            instructions += f" The summary must be in {target_language}. THIS IS THE LANGUAGE CODE OF THE TARGET LANGUAGE ACT ACCORDINGLY"
        prompt = (
            f"{instructions}\n\n"
            f"""STRICTLY Summarize the following content IN 2 OR 3 SHORT PARAGRAPHS ONLY in about 2000 words or less be precise and concise. 
            PRESERVE key facts AND MEANING , numbers, names, and structure, ACRONYMS AND ABBREVIATIONS SHOULD ALSO BE TRANSLATED 
            IF YOU ARE NOT ABLE TO UNDERSTAND THE TRANSLATION OF THE WORD JUST WRITE IT IN THE TARGET LANGUAGE, 
            I REPEAT AND REQUEST  LEAVE NO WORD UNTRANSLATED.\n\n{text}"""
        )
        model = genai.GenerativeModel(self.model)
        cfg = genai.types.GenerationConfig(temperature=1.0, max_output_tokens=8192)
        # Optional pre-count tokens
        if os.environ.get("GEMINI_COUNT_TOKENS_BEFORE", "0").lower() in ("1", "true", "yes", "on"):
            try:
                ct = model.count_tokens(prompt)
                if log_gemini_usage is not None:
                    log_gemini_usage(
                        context="summary.count_tokens",
                        model=self.model,
                        usage_metadata={"prompt_token_count": getattr(ct, "total_tokens", 0)},
                        extra={"payload_chars": len(prompt)}
                    )
            except Exception:
                pass
        import time as _time
        _start = _time.time()
        resp = model.generate_content(prompt, generation_config=cfg)
        _latency_ms = int((_time.time() - _start) * 1000)
        try:
            if log_gemini_usage is not None:
                usage_meta = getattr(resp, 'usage_metadata', None)
                log_gemini_usage(
                    context="summary.generate",
                    model=self.model,
                    usage_metadata=usage_meta,
                    latency_ms=_latency_ms,
                    extra={"payload_chars": len(prompt)}
                )
        except Exception:
            pass
        try:
            return resp.text or ""
        except Exception:
            return ""

    def summarize_text(self, text: str, target_language: Optional[str] = None) -> str:
        chunks = self._chunk_text(text)
        if not chunks:
            return ""
        if len(chunks) == 1:
            return self._summarize_once(chunks[0], target_language)
        partials = [self._summarize_once(c, target_language) for c in chunks]
        stitched = "\n\n".join(p for p in partials if p)
        return self._summarize_once(stitched, target_language)

    def summarize_pdf(self, pdf_path: str, target_language: Optional[str] = None) -> str:
        full_text = extract_text_from_pdf(pdf_path)
        return self.summarize_text(full_text, target_language)

    def summarize_docx(self, docx_path: str, target_language: Optional[str] = None) -> str:
        # Simple, single-call summarization: extract all text with separators and cap at 900k words
        full_text = extract_text_from_docx(docx_path)
        try:
            words = re.findall(r'\S+', full_text)
            if len(words) > 900_000:
                full_text = ' '.join(words[:900_000])
        except Exception:
            pass
        return self._summarize_once(full_text, target_language)


def generate_pdf_summary(pdf_path: str, target_language: Optional[str] = None) -> str:
    client = SummaryClient()
    return client.summarize_pdf(pdf_path, target_language)


def generate_docx_summary(docx_path: str, target_language: Optional[str] = None) -> str:
    client = SummaryClient()
    return client.summarize_docx(docx_path, target_language)



import io
import re
from collections import Counter

from pypdf import PdfReader


CHUNK_SIZE = 800
CHUNK_OVERLAP = 150
_chunks: list[dict[str, object]] = []


def _split_text(text: str) -> list[str]:
    chunks: list[str] = []
    start = 0
    text = text.strip()
    while start < len(text):
        end = min(start + CHUNK_SIZE, len(text))
        chunk = text[start:end].strip()
        if chunk:
            chunks.append(chunk)
        if end == len(text):
            break
        start = end - CHUNK_OVERLAP
    return chunks


def index_pdf(filename: str, pdf_bytes: bytes) -> tuple[int, int]:
    reader = PdfReader(io.BytesIO(pdf_bytes))
    pages_indexed = len(reader.pages)
    chunks_created = 0

    for page_number, page in enumerate(reader.pages, start=1):
        page_text = page.extract_text() or ""
        for chunk_text in _split_text(page_text):
            _chunks.append({
                "filename": filename,
                "page": page_number,
                "text": chunk_text,
            })
            chunks_created += 1

    return pages_indexed, chunks_created

def retrieve_relevant_chunks(
    question: str,
    top_k: int = 6,
) -> list[dict[str, object]]:
    if not _chunks:
        return []

    def terms(text: str) -> set[str]:
        return {
            term
            for term in re.findall(r"[a-z0-9]+", text.lower())
            if len(term) > 1
        }

    q_lower = question.lower()
    summary_keywords = (
        "explain",
        "summary",
        "summarize",
        "overview",
        "resume",
        "about this",
        "what is this",
    )
    if any(k in q_lower for k in summary_keywords):
        return _chunks[:top_k]

    question_terms = terms(question)
    scored: list[tuple[float, dict[str, object]]] = []

    for chunk in _chunks:
        chunk_terms = terms(str(chunk["text"]))
        overlap_terms = question_terms & chunk_terms
        if not overlap_terms:
            continue
        question_counts = Counter(
            term for term in re.findall(r"[A-Za-z0-9]+", q_lower)
            if term in overlap_terms
        )
        score = sum(question_counts.values())
        scored.append((float(score), chunk))

    if not scored:
        return _chunks[:top_k]

    scored.sort(key=lambda item: item[0], reverse=True)
    return [chunk for _, chunk in scored[:top_k]]
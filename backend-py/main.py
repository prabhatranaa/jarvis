import logging
from pathlib import Path

from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from chat_service import generate_reply
import rag_service


logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
logger: logging.Logger = logging.getLogger(__name__)

app: FastAPI = FastAPI(title="JARVIS Python API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:8000",
        "http://localhost:8000",
        "http://127.0.0.1:5500",
    ],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ChatRequest(BaseModel):
    message: str = Field(max_length=2000)


class HealthResponse(BaseModel):
    status: str


class ChatResponse(BaseModel):
    reply: str
    provider: str
    latency_ms: float


class AskPdfRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)


class AskPdfResponse(BaseModel):
    answer: str
    source_pages: list[int]
    provider: str
    latency_ms: float


@app.get("/health")
async def health() -> HealthResponse:
    return HealthResponse(status="ok")


@app.post("/chat")
async def chat(request: ChatRequest) -> ChatResponse:
    try:
        reply, provider, latency_ms = await generate_reply(request.message)
        return ChatResponse(
            reply=reply,
            provider=provider,
            latency_ms=latency_ms,
        )
    except Exception as exc:
        logger.exception("Chat request failed")
        raise HTTPException(
            status_code=500,
            detail="An unexpected error occurred.",
        ) from exc


@app.post("/api/chat")
async def legacy_chat(request: ChatRequest) -> ChatResponse:
    return await chat(request)


@app.get("/api/config")
async def public_config() -> dict[str, str]:
    import os
    return {
        "githubUrl": os.getenv("GITHUB_URL", ""),
        "linkedinUrl": os.getenv("LINKEDIN_URL", ""),
    }


@app.post("/api/tts")
async def tts_not_configured() -> JSONResponse:
    return JSONResponse(
        status_code=501,
        content={"error": "TTS is not implemented by the FastAPI backend."},
    )


@app.post("/upload-pdf")
async def upload_pdf(file: UploadFile = File(...)) -> dict[str, object]:
    filename = file.filename or ""
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are accepted.")

    try:
        pdf_bytes = await file.read()
        pages_indexed, chunks_created = rag_service.index_pdf(filename, pdf_bytes)
    except Exception as exc:
        logger.warning("Failed to index PDF %s: %s", filename, exc)
        raise HTTPException(status_code=400, detail="Could not read the PDF file.") from exc

    return {
        "filename": filename,
        "pages_indexed": pages_indexed,
        "chunks_created": chunks_created,
    }


@app.post("/ask-pdf")
async def ask_pdf(request: AskPdfRequest) -> AskPdfResponse:
    chunks = rag_service.retrieve_relevant_chunks(request.question, top_k=4)
    if not chunks:
        return AskPdfResponse(
            answer="I could not find relevant context in any indexed PDF.",
            source_pages=[],
            provider="none",
            latency_ms=0.0,
        )

    context_parts = [
        f"[{chunk['filename']} - page {chunk['page']}]\n{chunk['text']}"
        for chunk in chunks
    ]
    grounded_prompt = (
        "Answer the question only from the provided context. "
        "If the answer is not present, clearly say that it is not in the provided context.\n\n"
        f"Context:\n{chr(10).join(context_parts)}\n\n"
        f"Question: {request.question}"
    )
    answer, provider, latency_ms = await generate_reply(grounded_prompt)
    source_pages = sorted(
        {int(chunk["page"]) for chunk in chunks}
    )
    return AskPdfResponse(
        answer=answer,
        source_pages=source_pages,
        provider=provider,
        latency_ms=latency_ms,
    )


FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"
if FRONTEND_DIR.is_dir():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")

import logging

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from chat_service import generate_reply
from settings import ALLOWED_ORIGIN


logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
logger: logging.Logger = logging.getLogger(__name__)

app: FastAPI = FastAPI(title="JARVIS Python API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[ALLOWED_ORIGIN],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


class ChatRequest(BaseModel):
    message: str = Field(max_length=2000)


class HealthResponse(BaseModel):
    status: str


class ChatResponse(BaseModel):
    reply: str


@app.get("/health")
async def health() -> HealthResponse:
    return HealthResponse(status="ok")


@app.post("/chat")
async def chat(request: ChatRequest) -> ChatResponse:
    try:
        return ChatResponse(reply=await generate_reply(request.message))
    except Exception as exc:
        logger.exception("Chat request failed")
        raise HTTPException(
            status_code=500,
            detail="An unexpected error occurred.",
        ) from exc

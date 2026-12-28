import logging
import time
from typing import Any

import httpx

from settings import (
    GEMINI_API_KEY,
    GEMINI_MODEL,
    NVIDIA_API_KEY,
    NVIDIA_MODEL,
)

logger = logging.getLogger(__name__)
NVIDIA_CHAT_URL: str = "https://integrate.api.nvidia.com/v1/chat/completions"
GEMINI_CHAT_URL: str = "https://generativelanguage.googleapis.com/v1beta/models"
SYSTEM_PROMPT: str = (
    "You are JARVIS, a professional AI assistant. "
    "Be calm, concise, precise, and helpful."
)
REQUEST_TIMEOUT: float = 30.0


async def _call_nvidia(prompt: str) -> str:
    if not NVIDIA_API_KEY:
        raise RuntimeError("NVIDIA_API_KEY is missing")

    payload: dict[str, Any] = {
        "model": NVIDIA_MODEL,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": prompt},
        ],
        "temperature": 0.7,
        "max_tokens": 1024,
    }

    async with httpx.AsyncClient(timeout=REQUEST_TIMEOUT) as client:
        response = await client.post(
            NVIDIA_CHAT_URL,
            headers={"Authorization": f"Bearer {NVIDIA_API_KEY}"},
            json=payload,
        )
        response.raise_for_status()
        data: Any = response.json()

    reply = data["choices"][0]["message"]["content"]
    if not isinstance(reply, str) or not reply.strip():
        raise ValueError("NVIDIA returned an empty or invalid chat response.")
    return reply.strip()


async def _call_gemini(prompt: str) -> str:
    if not GEMINI_API_KEY:
        raise RuntimeError("GEMINI_API_KEY is missing")

    model = GEMINI_MODEL or "gemini-2.0-flash"
    url = f"{GEMINI_CHAT_URL}/{model}:generateContent"
    payload = {
        "system_instruction": {"parts": [{"text": SYSTEM_PROMPT}]},
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.7, "maxOutputTokens": 1024},
    }

    async with httpx.AsyncClient(timeout=REQUEST_TIMEOUT) as client:
        response = await client.post(
            url,
            params={"key": GEMINI_API_KEY},
            json=payload,
        )
        response.raise_for_status()
        data: Any = response.json()

    candidates = data.get("candidates") or []
    if not candidates:
        raise ValueError("Gemini returned no candidates.")
    parts = candidates[0].get("content", {}).get("parts", [])
    reply = "".join(
        part.get("text", "")
        for part in parts
        if isinstance(part, dict)
    )
    if not reply.strip():
        raise ValueError("Gemini returned an empty or invalid chat response.")
    return reply.strip()


async def generate_reply(prompt: str) -> tuple[str, str, float]:
    started = time.perf_counter()

    try:
        reply = await _call_nvidia(prompt)
        provider = "nvidia"
    except httpx.HTTPStatusError as exc:
        status = exc.response.status_code
        if status == 429 or status >= 500:
            logger.warning(
                "NVIDIA request failed with HTTP %s; falling back to Gemini",
                status,
            )
            return await _generate_gemini_or_error(prompt, started)
        logger.warning("NVIDIA request failed with HTTP %s", status)
        reply = f"NVIDIA rejected the request with HTTP {status}."
        provider = "nvidia"
    except (httpx.TimeoutException, httpx.RequestError) as exc:
        logger.warning("NVIDIA request error; falling back to Gemini: %s", exc)
        return await _generate_gemini_or_error(prompt, started)
    except Exception as exc:
        logger.warning("NVIDIA unavailable; falling back to Gemini: %s", exc)
        return await _generate_gemini_or_error(prompt, started)

    latency_ms = (time.perf_counter() - started) * 1000.0
    return reply, provider, latency_ms


async def _generate_gemini_or_error(
    prompt: str,
    started: float,
) -> tuple[str, str, float]:
    try:
        reply = await _call_gemini(prompt)
        provider = "gemini"
    except Exception as exc:
        logger.warning("Gemini fallback failed: %s", exc)
        reply = (
            "AI providers are not configured or currently unavailable. "
            "Set NVIDIA_API_KEY or GEMINI_API_KEY in the root .env file."
        )
        provider = "none"

    latency_ms = (time.perf_counter() - started) * 1000.0
    return reply, provider, latency_ms

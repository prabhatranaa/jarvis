from typing import Any

import httpx

from settings import NVIDIA_API_KEY, NVIDIA_MODEL


NVIDIA_CHAT_URL: str = "https://integrate.api.nvidia.com/v1/chat/completions"
SYSTEM_PROMPT: str = (
    "You are JARVIS, a professional AI assistant. "
    "Be calm, concise, precise, and helpful."
)
REQUEST_TIMEOUT: float = 30.0


async def generate_reply(message: str) -> str:
    if not NVIDIA_API_KEY:
        raise RuntimeError("NVIDIA_API_KEY is missing from the root .env file.")

    payload: dict[str, Any] = {
        "model": NVIDIA_MODEL,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": message},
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

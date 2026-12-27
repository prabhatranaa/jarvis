import os
from pathlib import Path
from typing import Optional

from dotenv import dotenv_values


ROOT_ENV_FILE: Path = Path(__file__).resolve().parent.parent / ".env"
_env_values: dict[str, Optional[str]] = dotenv_values(ROOT_ENV_FILE)

GEMINI_API_KEY: Optional[str] = _env_values.get("GEMINI_API_KEY")
NVIDIA_API_KEY: Optional[str] = _env_values.get("NVIDIA_API_KEY")
NVIDIA_MODEL: str = "nvidia/nemotron-3.5-lightning-30b-a3b"
ALLOWED_ORIGIN: str = (
    os.getenv("ALLOWED_ORIGIN")
    or _env_values.get("ALLOWED_ORIGIN")
    or "http://localhost:3000"
).strip()

if ALLOWED_ORIGIN == "*":
    raise ValueError("ALLOWED_ORIGIN must be a specific origin, not '*'.")

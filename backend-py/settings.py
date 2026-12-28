import os
from pathlib import Path
from typing import Optional

from dotenv import dotenv_values

ROOT_ENV_FILE: Path = Path(__file__).resolve().parent.parent / ".env"
_env_values: dict[str, Optional[str]] = dotenv_values(ROOT_ENV_FILE)


def _env(name: str, default: str = "") -> str:
    value = os.getenv(name)
    if value is None:
        value = _env_values.get(name)
    return str(value).strip() if value is not None else default


NVIDIA_API_KEY: str = _env("NVIDIA_API_KEY")
NVIDIA_MODEL: str = _env(
    "NVIDIA_MODEL",
    "nvidia/nemotron-3.5-lightning-30b-a3b",
)
GEMINI_API_KEY: str = _env("GEMINI_API_KEY")
GEMINI_MODEL: str = _env("GEMINI_MODEL", "gemini-2.0-flash")

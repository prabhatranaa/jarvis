# Python Backend

FastAPI service with `GET /health`, a NVIDIA/Gemini `POST /chat` endpoint,
PDF indexing, and grounded PDF questions.
Chat requests accept a `message` string up to 2,000 characters.

## Configuration

The service reads API keys from the repository-root `.env` file:

- `NVIDIA_API_KEY` is required for chat requests.
- `GEMINI_API_KEY` is loaded but is not used by the current chat provider.
- `ALLOWED_ORIGIN` is optional and defaults to `http://localhost:3000`.

## Local run

From the repository root:

```powershell
python -m pip install -r backend-py/requirements.txt
python -m uvicorn main:app --app-dir backend-py --host 127.0.0.1 --port 8000 --reload
```

## Docker

Build from the repository root:

```powershell
docker build -f backend-py/Dockerfile -t jarvis-backend-py .
```

Run with the root `.env` mounted read-only:

```powershell
docker run --rm -p 8000:8000 --mount "type=bind,source=$($PWD.Path)\.env,target=/app/.env,readonly" jarvis-backend-py
```

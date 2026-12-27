FROM python:3.12-slim

WORKDIR /app

COPY backend-py/ /app/backend-py/
RUN pip install --no-cache-dir -r /app/backend-py/requirements.txt

WORKDIR /app/backend-py
EXPOSE 8000

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]

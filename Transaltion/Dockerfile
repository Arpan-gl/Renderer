FROM python:3.11-slim as base

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    VIRTUAL_ENV=/opt/venv \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PIP_DEFAULT_TIMEOUT=300

WORKDIR /app

# Install system packages required by PyMuPDF, font shaping, and PDF tooling
RUN apt-get update && \
    apt-get install -y --no-install-recommends \
        build-essential \
        libgl1 \
        libglib2.0-0 \
        libsm6 \
        libxext6 \
        libxrender1 \
        libharfbuzz-icu0 \
        libfontconfig1 \
        curl && \
    rm -rf /var/lib/apt/lists/*

# Create and activate a dedicated virtual environment
RUN python -m venv ${VIRTUAL_ENV} && \
    ${VIRTUAL_ENV}/bin/pip install --upgrade pip setuptools wheel

ENV PATH="${VIRTUAL_ENV}/bin:${PATH}"

COPY requirements.txt ./

# Install Python dependencies with retry logic to handle transient network issues
RUN set -eux; \
    for i in 1 2 3 4 5; do \
        pip install --no-cache-dir --prefer-binary -r requirements.txt && break; \
        echo "pip install failed on attempt $i, retrying..."; \
        sleep $((i * 5)); \
    done

COPY . .

# Ensure uploads directory exists and is writable for runtime artifacts
RUN mkdir -p /app/uploads && \
    adduser --disabled-password --gecos "" appuser && \
    chown -R appuser:appuser /app

USER appuser

EXPOSE 8000

CMD ["uvicorn", "src.api.app:app", "--host", "0.0.0.0", "--port", "8000"]
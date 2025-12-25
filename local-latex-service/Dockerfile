# Local LaTeX Compilation Service
# Full TeX Live with Python Flask API


# Use Ubuntu as base for full package control
FROM ubuntu:22.04

# Install TeX Live full, Python, Microsoft Core Fonts, and font utilities
RUN apt-get update && \
    DEBIAN_FRONTEND=noninteractive echo "ttf-mscorefonts-installer msttcorefonts/accepted-mscorefonts-eula select true" | debconf-set-selections && \
    apt-get install -y --no-install-recommends \
    texlive-full \
    python3 \
    python3-pip \
    python3-venv \
    curl \
    fontconfig \
    ttf-mscorefonts-installer \
    && rm -rf /var/lib/apt/lists/*

# Rebuild the font cache to make the new fonts available
RUN fc-cache -f -v

# Create work directory
WORKDIR /app

# Create a virtual environment
RUN python3 -m venv /app/venv
ENV PATH="/app/venv/bin:$PATH"

# Copy requirements and install dependencies
COPY requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

# Copy the application
COPY app.py /app/app.py

# Create work directories
RUN mkdir -p /work /tmp/latex

# Expose port
EXPOSE 8080

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
    CMD curl -f http://localhost:8080/health || exit 1

# Run with gunicorn for production
CMD ["gunicorn", "--bind", "0.0.0.0:8080", "--timeout", "300", "--workers", "2", "app:app"]

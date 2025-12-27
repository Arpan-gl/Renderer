# Local LaTeX Compilation Service
# Full TeX Live with Python Flask API
# Supports ALL languages and Unicode characters including Rupee symbol (₹)

# Use Ubuntu as base for full package control
FROM ubuntu:22.04

# Set environment to avoid interactive prompts
ENV DEBIAN_FRONTEND=noninteractive

# Install TeX Live full, Python, fonts for ALL languages
RUN apt-get update && \
    echo "ttf-mscorefonts-installer msttcorefonts/accepted-mscorefonts-eula select true" | debconf-set-selections && \
    apt-get install -y --no-install-recommends \
    # Full TeX Live (includes XeLaTeX, LuaLaTeX, all packages)
    texlive-full \
    # Python
    python3 \
    python3-pip \
    python3-venv \
    # Utilities
    curl \
    wget \
    fontconfig \
    # Microsoft Core Fonts
    ttf-mscorefonts-installer \
    # Google Noto fonts - covers ALL languages and scripts
    fonts-noto \
    fonts-noto-cjk \
    fonts-noto-cjk-extra \
    fonts-noto-color-emoji \
    fonts-noto-extra \
    fonts-noto-mono \
    fonts-noto-ui-core \
    fonts-noto-ui-extra \
    # Indian language fonts (Hindi, Tamil, Telugu, etc.)
    fonts-lohit-deva \
    fonts-lohit-deva-nepali \
    fonts-lohit-beng-assamese \
    fonts-lohit-beng-bengali \
    fonts-lohit-gujr \
    fonts-lohit-guru \
    fonts-lohit-knda \
    fonts-lohit-mlym \
    fonts-lohit-orya \
    fonts-lohit-taml \
    fonts-lohit-taml-classical \
    fonts-lohit-telu \
    fonts-samyak-deva \
    fonts-samyak-gujr \
    fonts-samyak-mlym \
    fonts-samyak-taml \
    fonts-indic \
    # Arabic fonts
    fonts-hosny-amiri \
    fonts-kacst \
    fonts-arabeyes \
    # Chinese fonts
    fonts-arphic-ukai \
    fonts-arphic-uming \
    fonts-wqy-zenhei \
    fonts-wqy-microhei \
    # Japanese fonts
    fonts-takao \
    fonts-ipafont \
    fonts-ipaexfont \
    # Korean fonts
    fonts-unfonts-core \
    fonts-unfonts-extra \
    fonts-baekmuk \
    # Thai fonts
    fonts-thai-tlwg \
    # Hebrew fonts
    fonts-liberation \
    # DejaVu fonts (good Unicode coverage)
    fonts-dejavu \
    fonts-dejavu-core \
    fonts-dejavu-extra \
    # FreeFont (excellent Unicode coverage)
    fonts-freefont-ttf \
    fonts-freefont-otf \
    # Liberation fonts
    fonts-liberation2 \
    && rm -rf /var/lib/apt/lists/*

# Rebuild the font cache to make all fonts available
RUN fc-cache -f -v

# Create a fonts directory for custom font detection
RUN mkdir -p /usr/local/share/fonts

# Ensure XeLaTeX and LuaLaTeX can find system fonts
ENV FONTCONFIG_PATH=/etc/fonts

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

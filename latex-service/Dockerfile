FROM texlive/texlive:latest

# Install fonts for Hindi/Devanagari and other languages
RUN apt-get update && apt-get install -y \
    fonts-noto \
    fonts-noto-core \
    fonts-noto-ui-core \
    fonts-noto-cjk \
    fonts-noto-extra \
    fonts-indic \
    fonts-deva \
    fonts-deva-extra \
    fonts-lohit-deva \
    fonts-samyak-deva \
    fonts-gargi \
    fonts-nakula \
    fonts-sahadeva \
    fonts-freefont-ttf \
    fonts-liberation \
    python3 \
    python3-pip \
    fontconfig \
    && fc-cache -fv \
    && rm -rf /var/lib/apt/lists/*

# Install Flask for API
RUN pip3 install flask gunicorn --break-system-packages

# Create app directory
WORKDIR /app

# Copy the server script
COPY latex_server.py /app/

# Expose port
EXPOSE 8002

# Run the server
CMD ["python3", "latex_server.py"]

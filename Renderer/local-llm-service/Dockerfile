# Local LLM Service for AI Detection Bypass
# Uses Ollama with a small, fast model for sentence rephrasing

FROM ollama/ollama:latest

# Set environment variables
ENV OLLAMA_HOST=0.0.0.0
ENV OLLAMA_MODELS=/root/.ollama/models

# Expose the Ollama port
EXPOSE 11434

# Create a startup script that pulls the model on first run
COPY start.sh /start.sh
RUN chmod +x /start.sh

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=3 \
    CMD curl -f http://localhost:11434/api/tags || exit 1

ENTRYPOINT ["/start.sh"]

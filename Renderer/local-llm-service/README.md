# Local LLM Service for AI Detection Bypass

This service runs a small, fast local LLM (Ollama with qwen2:0.5b) to add another layer of humanization by rephrasing random sentences with a different tokenizer.

## Why This Works

AI detectors look for patterns from specific models. By mixing text from multiple models with different tokenizers:
- Main generation: Gemini (Google's tokenizer)
- Rephrasing: qwen2 (Alibaba's tokenizer) or tinyllama (Meta's tokenizer)

The resulting text has mixed statistical patterns that confuse detectors.

## Quick Start

```bash
# Start the service
docker-compose up -d

# Check if running
docker logs local-llm-humanizer

# Test the service
curl http://localhost:11434/api/tags
```

## Models Included

1. **qwen2:0.5b** (~400MB) - Primary model, very fast
2. **tinyllama** (~600MB) - Backup model, different tokenizer

## API Usage

```bash
# Rephrase a sentence
curl http://localhost:11434/api/generate -d '{
  "model": "qwen2:0.5b",
  "prompt": "Rephrase this naturally: The results demonstrate significant improvement.",
  "stream": false
}'
```

## Resource Requirements

- RAM: 2-4GB
- Disk: ~2GB for models
- CPU: Any modern CPU (GPU optional)

## Stopping the Service

```bash
docker-compose down
```

## Troubleshooting

1. **Model not loading**: Wait 1-2 minutes on first start for model download
2. **Out of memory**: Reduce `OLLAMA_NUM_PARALLEL` to 1
3. **Slow responses**: Normal for CPU-only, ~2-5 seconds per rephrase

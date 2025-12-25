# RAG System - Embedding Service & Database

This folder contains the RAG (Retrieval-Augmented Generation) infrastructure for the LaTeX PDF Generator.

## Architecture

```
┌─────────────────────────┐     ┌─────────────────────────┐
│    Next.js App          │     │  Python Embedding       │
│    (Port 3000)          │────▶│  Service (Port 8001)    │
└───────────┬─────────────┘     │  - BGE-M3 Model         │
            │                   └─────────────────────────┘
            │
            ▼
┌─────────────────────────┐
│  RAG Database (Docker)  │
│  PostgreSQL + pgvector  │
│  (Port 5433)            │
└─────────────────────────┘
```

## Quick Start

### 1. Start the RAG Database (Docker)

```bash
# Windows
start-rag-db.bat

# Linux/Mac
chmod +x start-rag-db.sh
./start-rag-db.sh
```

This starts a PostgreSQL 16 container with pgvector extension on port **5433**.

### 2. Add to your `.env` file

```env
# RAG Database (separate from main app database)
RAG_DATABASE_URL=postgresql://rag_user:rag_password_change_me@localhost:5433/rag_database

# Embedding Service
EMBEDDING_SERVICE_URL=http://localhost:8001
```

### 3. Start the Embedding Service

```bash
# Create virtual environment (first time only)
python -m venv venv

# Activate
# Windows:
venv\Scripts\activate
# Linux/Mac:
source venv/bin/activate

# Install dependencies (first time only)
pip install -r requirements.txt

# Start the service
python main.py
```

The embedding service will:
- Download the BGE-M3 model on first run (~2GB)
- Run on port 8001
- Use GPU if CUDA is available, otherwise CPU

### 4. Start the Next.js App

```bash
cd ..
npm run dev
```

## Files

| File | Description |
|------|-------------|
| `docker-compose.yml` | Docker setup for PostgreSQL + pgvector |
| `init-rag-db.sql` | Database schema (runs on first container start) |
| `main.py` | FastAPI embedding service |
| `requirements.txt` | Python dependencies |
| `start-rag-db.bat` | Windows script to start database |
| `start-rag-db.sh` | Linux/Mac script to start database |
| `start.bat` | Windows script to start embedding service |
| `start.sh` | Linux/Mac script to start embedding service |

## Database Schema

### documents table
- `id` - UUID primary key
- `user_id` - User who owns the document
- `title` - Document title
- `document_type` - Type (research-paper, report, etc.)
- `latex_content` - Full LaTeX source
- `prompt` - Original generation prompt
- `status` - draft/processing/completed/error
- `created_at`, `updated_at` - Timestamps

### latex_chunks table
- `id` - UUID primary key
- `document_id` - Foreign key to documents
- `chunk_index` - Order within document
- `content` - Chunk text
- `node_type` - LaTeX structure type (section, equation, etc.)
- `section_path` - Hierarchical path (e.g., "Introduction > Background")
- `embedding` - VECTOR(1024) for BGE-M3
- `start_offset`, `end_offset` - Character positions
- `start_line`, `end_line` - Line numbers

## Commands

### Database Management

```bash
# Start database
docker-compose up -d

# Stop database
docker-compose down

# View logs
docker-compose logs -f

# Connect with psql
docker exec -it rag-postgres psql -U rag_user -d rag_database

# Reset database (delete all data)
docker-compose down -v
docker-compose up -d
```

### Embedding Service

```bash
# Check health
curl http://localhost:8001/health

# Test embedding
curl -X POST http://localhost:8001/embed \
  -H "Content-Type: application/json" \
  -d '{"texts": ["Hello world"], "instruction": "query"}'
```

## Ports

| Service | Port | Description |
|---------|------|-------------|
| Next.js App | 3000 | Main application |
| Embedding Service | 8001 | BGE-M3 embeddings |
| RAG Database | 5433 | PostgreSQL + pgvector |
| Main Database | 5432 | Your existing app database |

Note: RAG uses port **5433** to avoid conflicts with your main PostgreSQL database on 5432.

## Troubleshooting

### "Connection refused" to embedding service
- Make sure the Python service is running: `python main.py`
- Check if port 8001 is available

### "Connection refused" to database
- Make sure Docker is running
- Run `docker-compose up -d` in this folder
- Check with `docker ps` that the container is running

### Slow first embedding
- The model downloads on first use (~2GB)
- Subsequent requests are much faster

### Out of memory
- BGE-M3 needs ~4GB RAM on CPU
- Reduce batch size if needed
- Consider using a smaller model for testing

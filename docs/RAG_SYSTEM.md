# RAG System Documentation

## Overview

This document describes the RAG (Retrieval-Augmented Generation) system for the LaTeX PDF Generator. The system uses:

- **Gemini 3 Flash Preview** (`gemini-3-flash-preview`) for document generation and chat
- **BGE-M3** for high-quality semantic embeddings (1024 dimensions)
- **PostgreSQL with pgvector** for vector similarity search

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        Next.js Application                       │
├─────────────────────────────────────────────────────────────────┤
│                                                                  │
│  ┌──────────────┐    ┌──────────────┐    ┌──────────────────┐  │
│  │ /api/generate│    │/api/documents│    │/api/documents/   │  │
│  │              │    │    /[id]     │    │   [id]/chat      │  │
│  └──────┬───────┘    └──────┬───────┘    └────────┬─────────┘  │
│         │                   │                      │            │
│         ▼                   ▼                      ▼            │
│  ┌──────────────────────────────────────────────────────────┐  │
│  │                     RAG Service                           │  │
│  │  - createDocument()  - indexDocument()  - searchChunks() │  │
│  └──────────────────────────────────────────────────────────┘  │
│         │                   │                      │            │
│         ▼                   ▼                      ▼            │
│  ┌────────────┐    ┌────────────────┐    ┌─────────────────┐   │
│  │  Gemini    │    │  LaTeX Parser  │    │ Embeddings      │   │
│  │  Client    │    │                │    │ Client          │   │
│  └─────┬──────┘    └────────────────┘    └────────┬────────┘   │
│        │                                          │             │
└────────┼──────────────────────────────────────────┼─────────────┘
         │                                          │
         ▼                                          ▼
┌─────────────────┐                    ┌─────────────────────────┐
│ Google Gemini   │                    │  Python Embedding       │
│ API             │                    │  Service (FastAPI)      │
│                 │                    │  - BGE-M3 Model         │
│ gemini-3-flash- │                    │  - Port 8001            │
│ preview         │                    └───────────┬─────────────┘
└─────────────────┘                                │
                                                   ▼
                                    ┌─────────────────────────────┐
                                    │  PostgreSQL + pgvector      │
                                    │  - documents table          │
                                    │  - latex_chunks table       │
                                    │  - VECTOR(1024) columns     │
                                    └─────────────────────────────┘
```

## Setup Instructions

### 1. Environment Variables

Add to your `.env` file:

```env
# Gemini API Key (required)
GEMINI_API_KEY=your_gemini_api_key_here

# Embedding Service URL (default: http://localhost:8001)
EMBEDDING_SERVICE_URL=http://localhost:8001

# Database Connection (already configured)
DATABASE_URL=your_postgres_connection_string
```

### 2. Database Setup

Run the SQL setup script:

```bash
psql -d your_database -f sql-queries/08-setup-rag.sql
```

This creates:
- `pgvector` extension
- `documents` table for storing LaTeX documents
- `latex_chunks` table for document chunks with embeddings
- HNSW index for fast vector similarity search
- `search_similar_chunks()` function for semantic search

### 3. Python Embedding Service

Start the BGE-M3 embedding service:

```bash
cd embedding-service

# Create virtual environment
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate

# Install dependencies
pip install -r requirements.txt

# Start the service
python main.py
# Or use the startup scripts:
# ./start.sh (Linux/Mac) or start.bat (Windows)
```

The service will:
- Download the BGE-M3 model on first run (~2GB)
- Run on port 8001 by default
- Support GPU acceleration if CUDA is available

### 4. Start the Next.js App

```bash
npm run dev
```

## API Endpoints

### Document Generation

```
POST /api/generate
```

Request body:
```json
{
  "prompt": "Create a research paper on AI in healthcare",
  "documentType": "research-paper"
}
```

Response:
```json
{
  "documentId": "uuid",
  "title": "AI in Healthcare: A Comprehensive Review",
  "latex": "\\documentclass{article}...",
  "chunks": 15,
  "indexed": true
}
```

### Document Chat (RAG)

```
POST /api/documents/[id]/chat
```

Request body:
```json
{
  "message": "Can you add more details about machine learning?"
}
```

Response:
```json
{
  "response": "Based on the methodology section...",
  "relevantChunks": [...],
  "suggestedEdits": [...]
}
```

### Document CRUD

```
GET    /api/documents           # List user's documents
GET    /api/documents/[id]      # Get document details
PUT    /api/documents/[id]      # Update document
DELETE /api/documents/[id]      # Delete document and chunks
```

## LaTeX Parsing

The system parses LaTeX into structural chunks for high-quality RAG:

### Chunk Types
- `document` - Full document
- `section` - Sections, subsections, subsubsections
- `environment` - Equations, figures, tables, algorithms
- `preamble` - Document preamble

### Chunk Metadata
Each chunk includes:
- `startOffset` / `endOffset` - Character positions in source
- `startLine` / `endLine` - Line numbers
- `sectionPath` - Hierarchical path (e.g., "Introduction > Background")
- `nodeType` - The type of LaTeX structure

This metadata enables:
- Precise edit localization
- Context-aware retrieval
- Structured document navigation

## Embedding Model Details

**BGE-M3** was chosen for:
- **High quality**: State-of-the-art retrieval performance
- **1024 dimensions**: Good balance of quality vs storage
- **8192 token context**: Can handle long LaTeX sections
- **Multilingual**: Supports 100+ languages
- **MIT License**: Fully open source

Model size: ~2GB
Inference: ~50-200ms per embedding (CPU), ~10-50ms (GPU)

## Database Schema

### documents table
```sql
CREATE TABLE documents (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  document_type TEXT NOT NULL,
  prompt TEXT NOT NULL,
  latex_content TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

### latex_chunks table
```sql
CREATE TABLE latex_chunks (
  id UUID PRIMARY KEY,
  document_id UUID REFERENCES documents(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  content TEXT NOT NULL,
  node_type TEXT NOT NULL,
  section_path TEXT,
  start_offset INTEGER NOT NULL,
  end_offset INTEGER NOT NULL,
  start_line INTEGER NOT NULL,
  end_line INTEGER NOT NULL,
  embedding VECTOR(1024),
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

## Performance Considerations

1. **Chunk Size**: Chunks are based on LaTeX structure, not fixed token counts
2. **Index Type**: HNSW index for O(log n) similarity search
3. **Batch Embeddings**: Multiple chunks are embedded in parallel
4. **Connection Pooling**: Reuse database connections
5. **Embedding Caching**: Model stays loaded in memory

## Future Enhancements

- [ ] Streaming document generation
- [ ] Real-time collaborative editing
- [ ] PDF compilation and preview
- [ ] Citation management integration
- [ ] Template library
- [ ] Export to multiple formats

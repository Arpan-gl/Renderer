"""
BGE-M3 Embedding Service
High-quality embeddings for LaTeX document RAG

Run with: uvicorn main:app --host 0.0.0.0 --port 8001 --reload
"""

import os
import logging
from typing import List, Optional
from contextlib import asynccontextmanager

import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Global model reference
embedding_model = None


class EmbeddingRequest(BaseModel):
    """Request model for embedding generation"""
    texts: List[str] = Field(..., description="List of texts to embed", min_length=1)
    input_type: Optional[str] = Field(
        default="document",
        description="Type of input: 'query' or 'document'"
    )


class EmbeddingResponse(BaseModel):
    """Response model for embeddings"""
    embeddings: List[List[float]]
    model: str
    dimensions: int
    total_tokens: Optional[int] = None


class HealthResponse(BaseModel):
    """Health check response"""
    status: str
    model_loaded: bool
    model_name: str
    embedding_dimensions: int


def load_model():
    """Load BGE-M3 model"""
    global embedding_model
    
    try:
        from FlagEmbedding import BGEM3FlagModel
        
        logger.info("Loading BGE-M3 model... (this may take a few minutes on first run)")
        
        # Load BGE-M3 with FP16 for faster inference
        embedding_model = BGEM3FlagModel(
            'BAAI/bge-m3',
            use_fp16=True,  # Use FP16 for faster computation
            device='cuda' if is_cuda_available() else 'cpu'
        )
        
        logger.info(f"BGE-M3 model loaded successfully on {'CUDA' if is_cuda_available() else 'CPU'}")
        return True
        
    except Exception as e:
        logger.error(f"Failed to load BGE-M3 model: {e}")
        # Fallback to sentence-transformers version
        try:
            from sentence_transformers import SentenceTransformer
            
            logger.info("Falling back to sentence-transformers BGE-M3...")
            embedding_model = SentenceTransformer('BAAI/bge-m3')
            logger.info("Fallback model loaded successfully")
            return True
            
        except Exception as e2:
            logger.error(f"Fallback also failed: {e2}")
            return False


def is_cuda_available() -> bool:
    """Check if CUDA is available"""
    try:
        import torch
        return torch.cuda.is_available()
    except:
        return False


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Lifecycle manager - load model on startup"""
    logger.info("Starting embedding service...")
    success = load_model()
    if not success:
        logger.warning("Model loading failed, service may not work properly")
    yield
    logger.info("Shutting down embedding service...")


# Create FastAPI app
app = FastAPI(
    title="BGE-M3 Embedding Service",
    description="High-quality text embeddings for LaTeX document RAG using BGE-M3",
    version="1.0.0",
    lifespan=lifespan
)

# Add CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, restrict this
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", response_model=HealthResponse)
async def health_check():
    """Health check endpoint"""
    return HealthResponse(
        status="healthy" if embedding_model is not None else "unhealthy",
        model_loaded=embedding_model is not None,
        model_name="BAAI/bge-m3",
        embedding_dimensions=1024
    )


@app.post("/embed", response_model=EmbeddingResponse)
async def generate_embeddings(request: EmbeddingRequest):
    """
    Generate embeddings for a list of texts using BGE-M3.
    
    BGE-M3 supports 8192 token context and produces 1024-dimensional embeddings.
    Use input_type='query' for search queries and 'document' for documents to index.
    """
    if embedding_model is None:
        raise HTTPException(
            status_code=503,
            detail="Embedding model not loaded. Please wait or restart the service."
        )
    
    if not request.texts:
        raise HTTPException(status_code=400, detail="No texts provided")
    
    try:
        # Check if using FlagEmbedding or sentence-transformers
        if hasattr(embedding_model, 'encode') and hasattr(embedding_model, 'model'):
            # FlagEmbedding BGEM3FlagModel
            result = embedding_model.encode(
                request.texts,
                batch_size=12,
                max_length=8192,  # BGE-M3 supports up to 8192 tokens
            )
            
            # Extract dense embeddings
            if isinstance(result, dict):
                embeddings = result['dense_vecs']
            else:
                embeddings = result
                
        else:
            # sentence-transformers fallback
            embeddings = embedding_model.encode(
                request.texts,
                convert_to_numpy=True,
                normalize_embeddings=True
            )
        
        # Convert to list format
        if isinstance(embeddings, np.ndarray):
            embeddings_list = embeddings.tolist()
        else:
            embeddings_list = [emb.tolist() if hasattr(emb, 'tolist') else list(emb) for emb in embeddings]
        
        return EmbeddingResponse(
            embeddings=embeddings_list,
            model="BAAI/bge-m3",
            dimensions=len(embeddings_list[0]) if embeddings_list else 1024,
            total_tokens=None  # Could be calculated if needed
        )
        
    except Exception as e:
        logger.error(f"Embedding generation failed: {e}")
        raise HTTPException(
            status_code=500,
            detail=f"Embedding generation failed: {str(e)}"
        )


@app.post("/embed/batch")
async def generate_embeddings_batch(requests: List[EmbeddingRequest]):
    """
    Generate embeddings for multiple batches of texts.
    Useful for processing large documents in chunks.
    """
    results = []
    for req in requests:
        result = await generate_embeddings(req)
        results.append(result)
    return results


@app.get("/")
async def root():
    """Root endpoint with service info"""
    return {
        "service": "BGE-M3 Embedding Service",
        "version": "1.0.0",
        "model": "BAAI/bge-m3",
        "dimensions": 1024,
        "max_tokens": 8192,
        "endpoints": {
            "health": "/health",
            "embed": "/embed",
            "batch": "/embed/batch",
            "docs": "/docs"
        }
    }


if __name__ == "__main__":
    import uvicorn
    
    port = int(os.environ.get("EMBEDDING_SERVICE_PORT", 8001))
    host = os.environ.get("EMBEDDING_SERVICE_HOST", "127.0.0.1")
    
    logger.info(f"Starting BGE-M3 Embedding Service on {host}:{port}")
    
    uvicorn.run(
        "main:app",
        host=host,
        port=port,
        reload=True,
        log_level="info"
    )

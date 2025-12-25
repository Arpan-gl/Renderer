// BGE-M3 Embedding Client
// Connects to the Python FastAPI embedding service

export interface EmbeddingResult {
  embeddings: number[][];
  model: string;
  dimensions: number;
}

export interface EmbeddingServiceHealth {
  status: string;
  model_loaded: boolean;
  model_name: string;
  embedding_dimensions: number;
}

// Configuration
const EMBEDDING_SERVICE_URL = (process.env.EMBEDDING_SERVICE_URL || 'http://localhost:8001').replace(/\/$/, '');
const EMBEDDING_TIMEOUT = 60000; // 60 seconds for large batches

class EmbeddingClient {
  private baseUrl: string;

  constructor(baseUrl: string = EMBEDDING_SERVICE_URL) {
    // Normalize base URL: remove trailing slashes
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  /**
   * Check if the embedding service is healthy
   */
  async healthCheck(): Promise<EmbeddingServiceHealth> {
    try {
      const response = await fetch(`${this.baseUrl}/health`, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
      });

      if (!response.ok) {
        throw new Error(`Health check failed: ${response.status}`);
      }

      return await response.json();
    } catch (error) {
      console.error('Embedding service health check failed:', error);
      throw new Error(
        `Embedding service unavailable at ${this.baseUrl}. ` +
        'Please ensure the Python embedding service is running: cd embedding-service && python main.py'
      );
    }
  }

  /**
   * Generate embeddings for a list of texts
   * @param texts Array of text strings to embed
   * @param inputType 'query' for search queries, 'document' for documents to index
   */
  async embed(
    texts: string[],
    inputType: 'query' | 'document' = 'document'
  ): Promise<EmbeddingResult> {
    if (!texts || texts.length === 0) {
      throw new Error('No texts provided for embedding');
    }

    // Filter out empty texts
    const validTexts = texts.filter(t => t && t.trim().length > 0);
    if (validTexts.length === 0) {
      throw new Error('All provided texts were empty');
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), EMBEDDING_TIMEOUT);

      const response = await fetch(`${this.baseUrl}/embed`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          texts: validTexts,
          input_type: inputType,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(
          `Embedding request failed: ${response.status} - ${errorData.detail || 'Unknown error'}`
        );
      }

      const result = await response.json();
      
      return {
        embeddings: result.embeddings,
        model: result.model,
        dimensions: result.dimensions,
      };
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error('Embedding request timed out. The text batch may be too large.');
      }
      throw error;
    }
  }

  /**
   * Generate embedding for a single text (convenience method)
   */
  async embedSingle(
    text: string,
    inputType: 'query' | 'document' = 'document'
  ): Promise<number[]> {
    const result = await this.embed([text], inputType);
    return result.embeddings[0];
  }

  /**
   * Generate embeddings in batches for large datasets
   * @param texts Array of texts
   * @param batchSize Number of texts per batch (default 32)
   * @param inputType 'query' or 'document'
   */
  async embedBatch(
    texts: string[],
    batchSize: number = 32,
    inputType: 'query' | 'document' = 'document'
  ): Promise<EmbeddingResult> {
    const allEmbeddings: number[][] = [];
    let model = '';
    let dimensions = 0;

    // Process in batches
    for (let i = 0; i < texts.length; i += batchSize) {
      const batch = texts.slice(i, i + batchSize);
      const result = await this.embed(batch, inputType);
      
      allEmbeddings.push(...result.embeddings);
      model = result.model;
      dimensions = result.dimensions;

      // Small delay between batches to avoid overwhelming the service
      if (i + batchSize < texts.length) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    }

    return {
      embeddings: allEmbeddings,
      model,
      dimensions,
    };
  }

  /**
   * Calculate cosine similarity between two vectors
   */
  static cosineSimilarity(a: number[], b: number[]): number {
    if (a.length !== b.length) {
      throw new Error('Vectors must have same dimensions');
    }

    let dotProduct = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < a.length; i++) {
      dotProduct += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }

    normA = Math.sqrt(normA);
    normB = Math.sqrt(normB);

    if (normA === 0 || normB === 0) {
      return 0;
    }

    return dotProduct / (normA * normB);
  }

  /**
   * Find most similar embeddings from a list
   * @param queryEmbedding The query embedding vector
   * @param documentEmbeddings Array of document embeddings to search
   * @param topK Number of results to return
   */
  static findMostSimilar(
    queryEmbedding: number[],
    documentEmbeddings: number[][],
    topK: number = 5
  ): { index: number; similarity: number }[] {
    const similarities = documentEmbeddings.map((docEmb, index) => ({
      index,
      similarity: EmbeddingClient.cosineSimilarity(queryEmbedding, docEmb),
    }));

    // Sort by similarity descending
    similarities.sort((a, b) => b.similarity - a.similarity);

    return similarities.slice(0, topK);
  }

  /**
   * Convert embedding array to PostgreSQL vector format
   */
  static toPostgresVector(embedding: number[]): string {
    return `[${embedding.join(',')}]`;
  }
}

// Export singleton instance
let embeddingClient: EmbeddingClient | null = null;

export function getEmbeddingClient(): EmbeddingClient {
  if (!embeddingClient) {
    embeddingClient = new EmbeddingClient();
  }
  return embeddingClient;
}

// Export class for direct instantiation
export { EmbeddingClient };

// Convenience functions
export async function embedTexts(
  texts: string[],
  inputType: 'query' | 'document' = 'document'
): Promise<number[][]> {
  const client = getEmbeddingClient();
  const result = await client.embed(texts, inputType);
  return result.embeddings;
}

export async function embedQuery(query: string): Promise<number[]> {
  const client = getEmbeddingClient();
  return client.embedSingle(query, 'query');
}

export async function embedDocument(text: string): Promise<number[]> {
  const client = getEmbeddingClient();
  return client.embedSingle(text, 'document');
}

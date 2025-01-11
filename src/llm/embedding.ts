/*
An embedding is a vector of numbers corresponding to a position in the
conceptual space in which LLMs operate. They are useful for determining the
similarity of two strings.

Embeddings are created using EmbeddingClient.
*/

export interface Embedding {
  vector: number[];
  model: string;
  // Unix epoch milliseconds
  // Creation time of the embedding;
  // when ambiguous, this is when the response was received.
  timestamp: number;
}

export function cosineSimilarity(a: Embedding, b: Embedding): number {
  if (a.vector.length !== b.vector.length) {
    throw new Error("Embeddings must have the same dimensionality");
  }
  if (a.model !== b.model) {
    throw new Error("Embeddings must be from the same model");
  }

  const va = a.vector;
  const vb = b.vector;

  // Compute dot product and vector magnitudes in single pass
  let dotProduct = 0; // sum of element-wise products
  let normA = 0; // sum of squared elements of a
  let normB = 0; // sum of squared elements of b

  for (let i = 0; i < va.length; i++) {
    dotProduct += va[i] * vb[i];
    normA += va[i] * va[i];
    normB += vb[i] * vb[i];
  }

  // Return cosine similarity: dot product divided by product of magnitudes
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

export interface EmbeddingClient {
  readonly model: string;
  embed(content: string): Promise<EmbeddingResponse>;
}

export interface EmbeddingResponse {
  embedding: Embedding;
  usage: number; // number of input tokens used; 0 if unknown
}

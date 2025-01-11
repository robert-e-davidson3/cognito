/*
An embedding is a vector of numbers corresponding to a position in the
conceptual space in which LLMs operate. They are useful for determining the
similarity of two strings.

Embeddings are created using LLMClient.
*/

export type Embedding = number[];

export function cosineSimilarity(a: Embedding, b: Embedding): number {
  // Compute dot product and vector magnitudes in single pass
  let dotProduct = 0; // sum of element-wise products
  let normA = 0; // sum of squared elements of a
  let normB = 0; // sum of squared elements of b

  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }

  // Return cosine similarity: dot product divided by product of magnitudes
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

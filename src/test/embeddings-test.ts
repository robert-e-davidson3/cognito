// src/test/embeddings-test.ts
import { EmbeddingsService } from "../embeddings";

// Helper function to calculate cosine similarity
function cosineSimilarity(a: number[], b: number[]): number {
  const dotProduct = a.reduce((sum, val, i) => sum + val * b[i], 0);
  const magA = Math.sqrt(a.reduce((sum, val) => sum + val * val, 0));
  const magB = Math.sqrt(b.reduce((sum, val) => sum + val * val, 0));
  return dotProduct / (magA * magB);
}

async function testEmbeddings() {
  const service = EmbeddingsService.getInstance();
  console.time("Model Load");

  // Test texts (similar pairs)
  const texts = [
    "The quick brown fox jumps over the lazy dog",
    "A lazy dog sleeps while the quick brown fox jumps",
    "Python is a programming language",
    "JavaScript is a programming language",
  ];

  try {
    // Get embeddings and measure time
    console.timeEnd("Model Load");
    console.time("Embedding Generation");
    const embeddings = await service.getEmbeddings(texts);
    console.timeEnd("Embedding Generation");

    // Print dimensions
    console.log("\nEmbedding dimensions:", embeddings[0].length);

    // Compare similarities
    console.log("\nSimilarity Matrix:");
    for (let i = 0; i < texts.length; i++) {
      for (let j = i + 1; j < texts.length; j++) {
        const similarity = cosineSimilarity(embeddings[i], embeddings[j]);
        console.log(
          `\nComparing:\n1: ${texts[i]}\n2: ${texts[j]}\nSimilarity: ${similarity.toFixed(4)}`,
        );
      }
    }
  } catch (error) {
    console.error("Error:", error);
  }
}

// Run the test
console.log("Starting embedding test...");
testEmbeddings().catch(console.error);

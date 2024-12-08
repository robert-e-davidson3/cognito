// src/test/embeddings-test.ts
import { EmbeddingsService } from "../embeddings.js";

function cosineSimilarity(a: number[], b: number[]): number {
  const dotProduct = a.reduce((sum, val, i) => sum + val * b[i], 0);
  const magA = Math.sqrt(a.reduce((sum, val) => sum + val * val, 0));
  const magB = Math.sqrt(b.reduce((sum, val) => sum + val * val, 0));
  return dotProduct / (magA * magB);
}

async function testEmbeddings() {
  const service = EmbeddingsService.getInstance();
  console.time("Model Load");

  const texts = [
    "The quick brown fox jumps over the lazy dog",
    "A lazy dog sleeps while the quick brown fox jumps",
    "Python is a programming language",
    "JavaScript is a programming language",
  ];

  try {
    console.timeEnd("Model Load");
    console.time("Embedding Generation");
    const embeddings = await service.getEmbeddings(texts);
    console.timeEnd("Embedding Generation");

    console.log("\nEmbedding dimensions:", embeddings[0].length);

    console.log("\nEmbeddings:");
    for (let i = 0; i < texts.length; i++) {
      const text = texts[i];
      const embedding = embeddings[i];

      // Encode
      const encoded = Buffer.from(new Float32Array(embedding).buffer).toString(
        "base64",
      );

      // Decode - properly handle buffer offset and length
      const decodedBuffer = Buffer.from(encoded, "base64");
      const decoded = new Float32Array(
        decodedBuffer.buffer,
        decodedBuffer.byteOffset,
        decodedBuffer.length / 4,
      );

      console.log(`\nEncoded length: ${encoded.length}`);
      console.log(`Decoded length: ${decoded.length}`);
      console.log(`Embedding length: ${embedding.length}`);
      console.log(`First vector: ${embedding[0]}`);
      console.log(`First vector, decoded: ${decoded[0]}`);
      console.log(`text: "${text}", encoded: ${encoded}`);
    }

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

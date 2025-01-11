import { expect } from "chai";
import { cosineSimilarity, EmbeddingClient } from "./embedding.js";
import { OllamaEmbedder } from "./ollama-embedding.js";

describe("Embedding Utilities", () => {
  let embedder: EmbeddingClient;

  before(async () => {
    embedder = new OllamaEmbedder();
  });

  it("should handle similar sentences", async () => {
    const text1 = "The cat sat on the mat";
    const text2 = "A kitten was sitting on the mat";
    const embedding1 = await embedder.embed(text1);
    const embedding2 = await embedder.embed(text2);
    const similarity = cosineSimilarity(
      embedding1.embedding,
      embedding2.embedding,
    );
    expect(similarity).to.be.above(0.7);
  });

  it("should handle dissimilar sentences", async () => {
    const text1 = "The cat sat on the mat";
    const text2 = "Quantum physics describes fundamental particles";
    const embedding1 = await embedder.embed(text1);
    const embedding2 = await embedder.embed(text2);
    const similarity = cosineSimilarity(
      embedding1.embedding,
      embedding2.embedding,
    );
    expect(similarity).to.be.below(0.5);
  });

  it("should not error on empty text", async () => {
    const text = "";
    const embedding = (await embedder.embed(text)).embedding;
    expect(embedding.vector).to.be.an("array");
    expect(embedding.vector).to.have.length(0);
  });

  it("should handle nonsense text", async () => {
    const text = "asdfasdf qwerty zxcv";
    const embedding = (await embedder.embed(text)).embedding;
    expect(embedding.vector).to.be.an("array");
  });

  it("should return cosine similarity within expected range", async () => {
    const text1 = "Test string one";
    const text2 = "Test string two";
    const embedding1 = await embedder.embed(text1);
    const embedding2 = await embedder.embed(text2);
    const similarity = cosineSimilarity(
      embedding1.embedding,
      embedding2.embedding,
    );
    expect(similarity).to.be.within(-1, 1);
  });
});

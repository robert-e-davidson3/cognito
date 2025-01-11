import { expect } from "chai";
import { cosineSimilarity } from "./embedding.js";
import { LLMClient } from "./common.js";
import { OllamaClient } from "./ollama.js";

describe("Embedding Utilities", () => {
  let llm: LLMClient;

  before(async () => {
    llm = new OllamaClient();
  });

  it("should handle similar sentences", async () => {
    const text1 = "The cat sat on the mat";
    const text2 = "A kitten was sitting on the mat";
    const embedding1 = await llm.embedding(text1);
    const embedding2 = await llm.embedding(text2);
    const similarity = cosineSimilarity(embedding1, embedding2);
    expect(similarity).to.be.above(0.7);
  });

  it("should handle dissimilar sentences", async () => {
    const text1 = "The cat sat on the mat";
    const text2 = "Quantum physics describes fundamental particles";
    const embedding1 = await llm.embedding(text1);
    const embedding2 = await llm.embedding(text2);
    const similarity = cosineSimilarity(embedding1, embedding2);
    expect(similarity).to.be.below(0.5);
  });

  it("should handle empty text", async () => {
    const embedding = await llm.embedding("");
    expect(embedding).to.be.an("array");
    expect(embedding.length).to.be.above(0);
  });

  it("should handle nonsense text", async () => {
    const text = "asdfasdf qwerty zxcv";
    const embedding = await llm.embedding(text);
    expect(embedding).to.be.an("array");
  });

  it.only("should return cosine similarity within expected range", async () => {
    const text1 = "Test string one";
    const text2 = "Test string two";
    const embedding1 = await llm.embedding(text1);
    const embedding2 = await llm.embedding(text2);
    const similarity = cosineSimilarity(embedding1, embedding2);
    expect(similarity).to.be.within(-1, 1);
  });
});

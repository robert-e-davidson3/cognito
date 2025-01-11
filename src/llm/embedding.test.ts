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

  describe("Advanced Embedding Tests", () => {
    it("should preserve semantic relationships", async () => {
      const text1 = "Python is a programming language";
      const text2 = "JavaScript is a programming language";
      const text3 = "A cat is a type of animal";

      const emb1 = await embedder.embed(text1);
      const emb2 = await embedder.embed(text2);
      const emb3 = await embedder.embed(text3);

      const simLanguages = cosineSimilarity(emb1.embedding, emb2.embedding);
      const simUnrelated = cosineSimilarity(emb1.embedding, emb3.embedding);

      expect(simLanguages).to.be.above(
        0.5,
        "Programming languages should have high similarity",
      );
      expect(simUnrelated).to.be.below(
        0.7,
        "Unrelated concepts should have low similarity",
      );
    });

    it("should handle multilingual text", async () => {
      const texts = [
        { text: "The cat", lang: "English" },
        { text: "Le chat", lang: "French" },
        { text: "El gato", lang: "Spanish" },
      ];

      const embeddings = await Promise.all(
        texts.map(({ text }) => embedder.embed(text)),
      );

      for (let i = 0; i < texts.length; i++) {
        for (let j = i + 1; j < texts.length; j++) {
          const sim = cosineSimilarity(
            embeddings[i].embedding,
            embeddings[j].embedding,
          );
          expect(sim).to.be.above(
            0.32,
            `Expected similarity between "${texts[i].text}" (${texts[i].lang}) and "${texts[j].text}" (${texts[j].lang})`,
          );
        }
      }
    });

    it("should handle serialization and deserialization", async () => {
      const text = "Test embedding serialization";
      const original = await embedder.embed(text);

      // Serialize
      const serialized = Buffer.from(
        Float32Array.from(original.embedding.vector).buffer,
      ).toString("base64");

      // Deserialize
      const buffer = Buffer.from(serialized, "base64");
      const deserialized = new Float32Array(
        buffer.buffer,
        buffer.byteOffset,
        buffer.length / 4,
      );

      // Convert back to embedding format
      const reconstructed = {
        vector: Array.from(deserialized),
        model: original.embedding.model,
        timestamp: original.embedding.timestamp,
      };

      // Compare
      const sim = cosineSimilarity(original.embedding, reconstructed);
      expect(sim).to.equal(
        1.0,
        "Serialization should preserve embedding exactly",
      );
    });

    it("should handle text length variations", async () => {
      const texts = [
        "Short",
        "A bit longer text",
        "A much longer text that contains multiple words and should generate a meaningful embedding",
        "An extremely long text that goes into great detail about a specific topic. " +
          "It contains multiple sentences and should thoroughly test the embedding system's " +
          "ability to handle long-form content while maintaining semantic meaning and relationships " +
          "between different parts of the text.",
      ];

      const embeddings = await Promise.all(
        texts.map((text) => embedder.embed(text)),
      );

      embeddings.forEach((emb, i) => {
        expect(emb.embedding.vector).to.have.length.above(
          0,
          `Embedding for "${texts[i].slice(0, 20)}..." should have non-zero length`,
        );
      });
    });

    it("should maintain temporal consistency", async () => {
      const text = "Consistency check text";
      const embedding1 = await embedder.embed(text);
      const embedding2 = await embedder.embed(text);

      const sim = cosineSimilarity(embedding1.embedding, embedding2.embedding);
      expect(sim).to.be.above(
        0.99,
        "Same text should produce nearly identical embeddings",
      );
    });
  });
});

// src/embeddings.ts
import type { FeatureExtractionPipeline } from "@xenova/transformers";

export class EmbeddingsService {
  private pipe: FeatureExtractionPipeline | null = null;
  private modelName = "Xenova/all-MiniLM-L6-v2";
  private static instance: EmbeddingsService | null = null;

  private constructor() {}

  static getInstance(): EmbeddingsService {
    if (!EmbeddingsService.instance) {
      EmbeddingsService.instance = new EmbeddingsService();
    }
    return EmbeddingsService.instance;
  }

  private async initializePipeline(): Promise<FeatureExtractionPipeline> {
    if (!this.pipe) {
      const { pipeline } = await import("@xenova/transformers");
      const pipe = await pipeline("feature-extraction", this.modelName);
      if (!pipe) {
        throw new Error(`Failed to load pipeline for model ${this.modelName}`);
      }
      this.pipe = pipe as FeatureExtractionPipeline;
    }
    return this.pipe;
  }

  async getEmbedding(text: string): Promise<number[]> {
    const pipe = await this.initializePipeline();
    const result = await pipe(text, {
      pooling: "mean" as const,
      normalize: true,
    });
    return Array.from(result.data);
  }

  async getEmbeddings(texts: string[]): Promise<number[][]> {
    const pipe = await this.initializePipeline();
    const results = await Promise.all(
      texts.map((text) =>
        pipe(text, { pooling: "mean" as const, normalize: true }),
      ),
    );
    return results.map((result) => Array.from(result.data));
  }
}

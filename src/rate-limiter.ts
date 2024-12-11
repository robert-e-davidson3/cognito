export interface RateLimitConfig {
  // Number of calls allowed per window
  maxCallsPerWindow: number;
  // Window size in milliseconds
  windowMs: number;
  // Retry delay in milliseconds
  retryDelayMs: number;
  // Maximum number of retries before giving up
  maxRetries: number;
}

export class RateLimiter {
  private callTimes: number[] = [];
  private config: RateLimitConfig;

  constructor(config: RateLimitConfig) {
    this.config = config;
  }

  private cleanOldCalls() {
    const now = Date.now();
    const windowStart = now - this.config.windowMs;
    this.callTimes = this.callTimes.filter((time) => time > windowStart);
  }

  private async wait(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async runWithRetry<T>(
    operation: () => Promise<T>,
    onRetry?: (attempt: number, error: Error) => void,
  ): Promise<T> {
    let attempts = 0;

    while (true) {
      try {
        this.cleanOldCalls();

        if (this.callTimes.length >= this.config.maxCallsPerWindow) {
          const oldestCall = this.callTimes[0];
          const windowEnd = oldestCall + this.config.windowMs;
          const waitTime = windowEnd - Date.now();

          if (waitTime > 0) {
            await this.wait(waitTime);
          }
        }

        const result = await operation();
        this.callTimes.push(Date.now());
        return result;
      } catch (error: any) {
        attempts++;

        if (
          !this.isRateLimitError(error) ||
          attempts >= this.config.maxRetries
        ) {
          throw error;
        }

        if (onRetry) {
          onRetry(attempts, error);
        }

        await this.wait(this.config.retryDelayMs);
      }
    }
  }

  private isRateLimitError(error: any): boolean {
    // Customize based on your API's error format
    return (
      error.status === 429 ||
      error.error?.type === "rate_limit_error" ||
      error.message?.includes("rate limit")
    );
  }
}

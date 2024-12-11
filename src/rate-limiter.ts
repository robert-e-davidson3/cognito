export async function withRateLimit<T>(fn: () => Promise<T>): Promise<T> {
  const DEFAULT_RETRY_DELAY = 60000; // 1 minute in milliseconds

  try {
    return await fn();
  } catch (error) {
    if (
      isAnthropicError(error) &&
      error.error.error.type === "rate_limit_error"
    ) {
      // Get retry delay from headers or use default
      const retryDelay = error.headers?.["retry-after"]
        ? parseInt(error.headers["retry-after"]) * 1000
        : DEFAULT_RETRY_DELAY;

      if (process.env.DEBUG) {
        console.log(
          `Rate limit error, waiting for ${retryDelay} milliseconds before retrying`,
        );
      }

      // Wait for the specified delay
      await new Promise((resolve) => setTimeout(resolve, retryDelay));

      // Retry the function once
      return await fn();
    }

    // Not a rate limit error, rethrow
    throw error;
  }
}

export interface AnthropicHeaders {
  "retry-after"?: string;
  [key: string]: string | undefined;
}

export interface AnthropicError {
  error: {
    error: {
      type: string;
      message: string;
    };
  };
  headers?: AnthropicHeaders;
}

export const isAnthropicError = (err: unknown): err is AnthropicError => {
  return (
    !!err &&
    typeof err === "object" &&
    "error" in err &&
    !!err.error &&
    typeof err.error === "object" &&
    "error" in err.error
  );
};

export async function withRetry<T>(
  fn: () => Promise<T>,
  evaluator: (error: unknown) => number | null,
): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    const retryDelay = evaluator(error);

    if (retryDelay === null) {
      throw error;
    }

    await new Promise((resolve) => setTimeout(resolve, retryDelay));
    return await fn();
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

export function isAnthropicError(err: unknown): err is AnthropicError {
  return (
    !!err &&
    typeof err === "object" &&
    "error" in err &&
    !!err.error &&
    typeof err.error === "object" &&
    "error" in err.error
  );
}

export function evaluateRateLimit(error: unknown): number | null {
  const DEFAULT_RETRY_DELAY = 60000; // 1 minute in milliseconds

  if (
    isAnthropicError(error) &&
    error.error.error.type === "rate_limit_error"
  ) {
    return error.headers?.["retry-after"]
      ? parseInt(error.headers["retry-after"]) * 1000
      : DEFAULT_RETRY_DELAY;
  }

  return null;
}

export function evaluate500Error(error: unknown): number | null {
  const RETRY_DELAY = 5000; // 5 seconds

  if (
    error instanceof Error &&
    "status" in error &&
    typeof error.status === "number" &&
    error.status === 500
  ) {
    return RETRY_DELAY;
  }

  return null;
}

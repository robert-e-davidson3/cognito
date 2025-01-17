export async function retry<T>(n: number, fn: () => Promise<T>): Promise<T> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt < n; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error as Error;
      if (attempt === n - 1) break;
    }
  }

  throw new Error(
    `Failed after ${n} attempts. Last error: ${lastError?.message}`,
  );
}

export const IMPORT_USER_AGENT =
  'ChessReviewPro/0.1.0 (desktop-offline-chess-review; https://github.com/official-stockfish/Stockfish)';

export const RATE_LIMIT_WAIT_MS = 60_000;

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
export type SleepFn = (ms: number) => Promise<void>;

export class ImportNetworkError extends Error {
  readonly code: 'offline' | 'not_found' | 'rate_limited' | 'http_error';

  constructor(message: string, code: 'offline' | 'not_found' | 'rate_limited' | 'http_error') {
    super(message);
    this.name = 'ImportNetworkError';
    this.code = code;
  }
}

const defaultSleep: SleepFn = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isOfflineError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = `${err.message} ${String((err as { cause?: { code?: string; message?: string } }).cause?.code ?? '')} ${String((err as { cause?: { message?: string } }).cause?.message ?? '')}`.toLowerCase();
  return (
    msg.includes('enotfound') ||
    msg.includes('eai_again') ||
    msg.includes('econnrefused') ||
    msg.includes('enetunreach') ||
    msg.includes('etimedout') ||
    msg.includes('fetch failed') ||
    msg.includes('network')
  );
}

/**
 * Serialized HTTP client: runs one request at a time with descriptive User-Agent,
 * waits 60s on HTTP 429 before retrying, and surfaces clear offline errors.
 */
export class SerializedImportHttpClient {
  private queue: Promise<void> = Promise.resolve();
  private readonly fetchFn: FetchLike;
  private readonly sleepFn: SleepFn;
  private readonly max429Retries: number;

  constructor(options: {
    fetchFn?: FetchLike;
    sleepFn?: SleepFn;
    max429Retries?: number;
  } = {}) {
    this.fetchFn = options.fetchFn ?? ((url, init) => fetch(url, init));
    this.sleepFn = options.sleepFn ?? defaultSleep;
    this.max429Retries = options.max429Retries ?? 1;
  }

  getText(url: string, accept: string = 'application/json'): Promise<string> {
    const task = this.queue.then(() => this.executeWithRetry(url, accept));
    // Keep queue moving even if a request rejects
    this.queue = task.then(
      () => undefined,
      () => undefined
    );
    return task;
  }

  private async executeWithRetry(url: string, accept: string): Promise<string> {
    let attempt = 0;

    while (true) {
      let res: Response;
      try {
        res = await this.fetchFn(url, {
          method: 'GET',
          headers: {
            'User-Agent': IMPORT_USER_AGENT,
            Accept: accept
          }
        });
      } catch (err) {
        if (isOfflineError(err)) {
          throw new ImportNetworkError(
            'Unable to reach server. Check your internet connection and try again.',
            'offline'
          );
        }
        throw new ImportNetworkError(
          err instanceof Error ? err.message : 'Network request failed.',
          'offline'
        );
      }

      if (res.status === 429) {
        if (attempt < this.max429Retries) {
          attempt++;
          await this.sleepFn(RATE_LIMIT_WAIT_MS);
          continue;
        }
        throw new ImportNetworkError(
          'Rate limited (HTTP 429). Please wait 60 seconds and try again.',
          'rate_limited'
        );
      }

      if (res.status === 404) {
        throw new ImportNetworkError('Player or resource not found (HTTP 404).', 'not_found');
      }

      if (!res.ok) {
        throw new ImportNetworkError(`HTTP ${res.status}: ${res.statusText || 'Request failed.'}`, 'http_error');
      }

      return await res.text();
    }
  }
}

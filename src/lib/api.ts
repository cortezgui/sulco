export class ApiError extends Error {
  status: number;
  details?: { path: string; message: string }[];

  constructor(message: string, status: number, details?: { path: string; message: string }[]) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

interface ApiOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
}

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const { method = 'GET', body, signal } = options;
  let requestBody: BodyInit | undefined;
  let headers: Record<string, string> | undefined;
  if (body !== undefined) {
    if (typeof Blob !== 'undefined' && body instanceof Blob) {
      requestBody = body;
      headers = { 'Content-Type': body.type || 'application/octet-stream' };
    } else {
      requestBody = JSON.stringify(body);
      headers = { 'Content-Type': 'application/json' };
    }
  }
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers,
      body: requestBody,
      signal,
    });
  } catch (error) {
    if ((error as Error)?.name === 'AbortError') throw error;
    throw new ApiError('Não foi possível falar com o servidor. Verifique sua conexão e tente novamente.', 0);
  }

  const contentType = response.headers.get('content-type') ?? '';
  const isJson = contentType.includes('application/json');
  const payload = isJson ? await response.json().catch(() => null) : null;

  if (!response.ok) {
    const message =
      (payload && typeof payload === 'object' && 'error' in payload && String((payload as { error: unknown }).error)) ||
      `Não foi possível concluir a solicitação (erro ${response.status}).`;
    const details =
      payload && typeof payload === 'object' && 'details' in payload
        ? ((payload as { details?: { path: string; message: string }[] }).details ?? undefined)
        : undefined;
    throw new ApiError(message, response.status, details);
  }
  return payload as T;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.details && error.details.length > 0) {
      return error.details.map((d) => d.message).join(' ');
    }
    return error.message;
  }
  if (error instanceof Error) return error.message;
  return 'Algo deu errado. Tente novamente.';
}

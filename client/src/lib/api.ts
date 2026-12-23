import { LocalHttpError, handleLocalApiRequest } from '../local/localApi';

export const API_ORIGIN = '';

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return normalized;
}

export class ApiError extends Error {
  status: number;
  details?: Array<{ path: string; message: string }>;

  constructor(
    status: number,
    message: string,
    details?: Array<{ path: string; message: string }>
  ) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  try {
    return await handleLocalApiRequest<T>(path, options);
  } catch (err) {
    if (err instanceof LocalHttpError) {
      throw new ApiError(err.status, err.message, err.details);
    }
    throw new ApiError(
      500,
      err instanceof Error ? err.message : 'Local operation failed. Please try again.'
    );
  }
}

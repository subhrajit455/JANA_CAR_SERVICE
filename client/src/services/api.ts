import axios from 'axios';

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || '/api/v1';

export const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
});

let unauthorizedHandler: ((reason?: 'UNAUTHORIZED' | 'ACCOUNT_BLOCKED') => void) | null = null;

export function setUnauthorizedHandler(
  handler: ((reason?: 'UNAUTHORIZED' | 'ACCOUNT_BLOCKED') => void) | null,
): void {
  unauthorizedHandler = handler;
}

api.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (axios.isAxiosError(error)) {
      const status = error.response?.status;
      const url = error.config?.url ?? '';
      const code = (error.response?.data as ApiEnvelope<unknown> | undefined)?.error?.code;
      const isAuthBootstrapOrLogin =
        url.includes('/auth/me') ||
        url.includes('/auth/login') ||
        url.includes('/auth/otp/') ||
        url.includes('/auth/register/') ||
        url.includes('/auth/logout');

      if (
        !isAuthBootstrapOrLogin &&
        (status === 401 || (status === 403 && code === 'ACCOUNT_BLOCKED'))
      ) {
        unauthorizedHandler?.(code === 'ACCOUNT_BLOCKED' ? 'ACCOUNT_BLOCKED' : 'UNAUTHORIZED');
      }
    }
    return Promise.reject(error);
  },
);

export interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  error: { message: string; code?: string; details?: unknown } | null;
}

export function extractApiError(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as ApiEnvelope<unknown> | undefined;
    if (data?.error?.message) return data.error.message;
    return err.message;
  }
  if (err instanceof Error) return err.message;
  return 'Something went wrong';
}

export function getPrivateUploadUrl(filename: string | undefined): string {
  if (!filename) return '';
  return `${API_BASE_URL}/uploads/${encodeURIComponent(filename)}`;
}

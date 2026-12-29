import axios from 'axios';

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || '/api/v1';

export const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
});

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

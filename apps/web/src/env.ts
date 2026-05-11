export const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? '/api/v1';
export const VAPID_PUBLIC_KEY =
  (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) ?? '';

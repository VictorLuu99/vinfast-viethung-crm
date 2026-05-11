import { api } from '@/lib/api';
import { VAPID_PUBLIC_KEY } from '@/env';

const STORAGE_KEY = 'pushSubscriptionId';

function urlBase64ToUint8Array(b64: string): Uint8Array {
  const padding = '='.repeat((4 - (b64.length % 4)) % 4);
  const base64 = (b64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const arr = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return arr;
}

function arrayBufferToBase64Url(buffer: ArrayBuffer | null): string {
  if (!buffer) return '';
  const bytes = new Uint8Array(buffer);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
  return btoa(bin).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

export async function subscribeToPush(): Promise<{ id: string } | null> {
  if (!VAPID_PUBLIC_KEY) {
    console.error('VITE_VAPID_PUBLIC_KEY is not set');
    return null;
  }
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true, // mandatory for iOS and required by Chrome
    applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
  });
  const p256dh = arrayBufferToBase64Url(sub.getKey('p256dh'));
  const auth = arrayBufferToBase64Url(sub.getKey('auth'));
  if (!p256dh || !auth) throw new Error('Push subscription is missing required keys');

  const res = await api.post<{ data: { id: string } }>('/push/subscribe', {
    endpoint: sub.endpoint,
    keys: { p256dh, auth },
    userAgent: navigator.userAgent,
  });
  localStorage.setItem(STORAGE_KEY, res.data.id);
  return { id: res.data.id };
}

export async function unsubscribeFromPush(): Promise<void> {
  const id = localStorage.getItem(STORAGE_KEY);
  if (id) {
    try {
      await api.delete(`/push/subscribe/${id}`);
    } catch (e) {
      console.error('push unsubscribe DELETE failed', e);
    }
    localStorage.removeItem(STORAGE_KEY);
  }
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) await sub.unsubscribe();
    }
  } catch (e) {
    console.error('browser-side unsubscribe failed', e);
  }
}

export function getStoredSubscriptionId(): string | null {
  return localStorage.getItem(STORAGE_KEY);
}

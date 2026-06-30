/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core';
import { precacheAndRoute, cleanupOutdatedCaches, createHandlerBoundToURL } from 'workbox-precaching';
import { registerRoute, NavigationRoute } from 'workbox-routing';
import { StaleWhileRevalidate } from 'workbox-strategies';

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
};

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
// Once the user accepts the "Có bản mới" prompt (which posts SKIP_WAITING), take control of
// all open tabs immediately so the refreshed app is served without a manual cache clear.
clientsClaim();

// SPA navigation fallback (excluding /api so API requests always go to network).
// Use Workbox's precache-bound handler: it resolves the revisioned precache entry
// for /index.html and serves it straight from the cache. Hand-rolling cache.match()
// missed the `?__WB_REVISION__=...` key, then fell back to fetch('/index.html'),
// which Cloudflare Pages 308-redirects to '/' — and a redirected response is illegal
// for a navigation request, producing net::ERR_FAILED on every non-root reload.
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('/index.html'), {
    denylist: [/^\/api\//],
  }),
);

// Image cache — stale-while-revalidate
registerRoute(
  ({ request, url }: { request: Request; url: URL }) =>
    request.destination === 'image' && !url.pathname.startsWith('/api'),
  new StaleWhileRevalidate({ cacheName: 'images' }),
);

/* -------------------------------------------------------------------------
 * Web Push handlers
 * ------------------------------------------------------------------------- */

interface PushPayload {
  title: string;
  body: string;
  deepLinkUrl?: string;
  tag?: string;
}

self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload: PushPayload;
  try {
    payload = event.data.json() as PushPayload;
  } catch {
    payload = { title: 'CRM Việt Hùng', body: event.data.text() };
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/icon-192x192.png',
      badge: '/icon-192x192.png',
      tag: payload.tag,
      data: { deepLinkUrl: payload.deepLinkUrl ?? '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data as { deepLinkUrl?: string } | null)?.deepLinkUrl ?? '/';
  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clients) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          await client.navigate(url).catch(() => {});
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    })(),
  );
});

self.addEventListener('message', (event) => {
  if ((event.data as { type?: string } | null)?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

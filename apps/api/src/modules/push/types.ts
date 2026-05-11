export interface SubscribeInput {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  userAgent?: string | null;
}

export interface PushPayload {
  title: string;
  body: string;
  /** Path to deep-link to (e.g. "/leads/01H..."). Frontend prepends origin. */
  deepLinkUrl?: string;
  /** Optional tag to dedupe notifications on the device. */
  tag?: string;
}

export type SendResult =
  | { status: 'ok' }
  | { status: 'gone' }
  | { status: 'error'; httpStatus: number; body?: string };

/**
 * Workers-compatible Web Push sender.
 *
 * Implements VAPID JWT signing (RFC 8292) and aes128gcm payload encryption
 * (RFC 8291) using only Web Crypto APIs available in Cloudflare Workers.
 *
 * The npm `web-push` package depends on Node's crypto module and will not
 * run in the Workers runtime — that's why this is hand-rolled.
 */

import type { PushPayload, SendResult } from './types.js';

export interface SenderConfig {
  /** URL-safe base64 raw P-256 public key (65 bytes uncompressed). */
  vapidPublicKey: string;
  /** URL-safe base64 P-256 private scalar (JWK 'd' field, 32 bytes). */
  vapidPrivateKey: string;
  /** mailto: or https: URL identifying the sender. */
  vapidSubject: string;
  /** Injectable for tests. Defaults to globalThis.fetch. */
  fetch?: typeof fetch;
}

export interface SubscriptionTarget {
  endpoint: string;
  p256dhKey: string;
  authKey: string;
}

/* -------------------------------------------------------------------------
 * Base64 URL helpers
 * ------------------------------------------------------------------------- */

function b64urlEncode(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
  return btoa(bin).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function b64urlDecode(str: string): Uint8Array {
  const padded = str + '='.repeat((4 - (str.length % 4)) % 4);
  const bin = atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((sum, a) => sum + a.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

/* -------------------------------------------------------------------------
 * VAPID JWT (ES256)
 * ------------------------------------------------------------------------- */

async function importVapidPrivateKey(privateKeyB64: string, publicKeyB64: string): Promise<CryptoKey> {
  // JWK form: x and y are derived from the raw public key (drop 0x04 prefix, then split)
  const rawPub = b64urlDecode(publicKeyB64);
  if (rawPub.length !== 65 || rawPub[0] !== 0x04) {
    throw new Error('VAPID public key must be 65 bytes uncompressed P-256');
  }
  const x = b64urlEncode(rawPub.slice(1, 33));
  const y = b64urlEncode(rawPub.slice(33, 65));

  const jwk: JsonWebKey = {
    kty: 'EC',
    crv: 'P-256',
    x,
    y,
    d: privateKeyB64,
    ext: true,
  };

  return crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
}

async function signVapidJwt(
  audience: string,
  subject: string,
  privateKey: CryptoKey,
): Promise<string> {
  const header = { typ: 'JWT', alg: 'ES256' };
  const claims = {
    aud: audience,
    exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60, // 12h
    sub: subject,
  };
  const headerB64 = b64urlEncode(new TextEncoder().encode(JSON.stringify(header)));
  const claimsB64 = b64urlEncode(new TextEncoder().encode(JSON.stringify(claims)));
  const signingInput = `${headerB64}.${claimsB64}`;

  const sig = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    privateKey,
    new TextEncoder().encode(signingInput),
  );
  return `${signingInput}.${b64urlEncode(sig)}`;
}

/* -------------------------------------------------------------------------
 * Payload encryption (RFC 8291 — aes128gcm content-encoding)
 * ------------------------------------------------------------------------- */

async function hkdf(
  ikm: Uint8Array,
  salt: Uint8Array,
  info: Uint8Array,
  length: number,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt, info },
    key,
    length * 8,
  );
  return new Uint8Array(bits);
}

async function encryptPayload(
  plaintext: Uint8Array,
  recipientP256dh: Uint8Array,
  recipientAuth: Uint8Array,
): Promise<{ body: Uint8Array; salt: Uint8Array; localPublicKey: Uint8Array }> {
  // 1. Generate ephemeral ECDH P-256 keypair (the "as" key in spec).
  const localKeyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  );
  const localPublicRaw = new Uint8Array(
    await crypto.subtle.exportKey('raw', localKeyPair.publicKey),
  );

  // 2. Import recipient's public key (raw 65 bytes, uncompressed).
  const recipientPub = await crypto.subtle.importKey(
    'raw',
    recipientP256dh,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );

  // 3. ECDH shared secret.
  const sharedSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'ECDH', public: recipientPub },
      localKeyPair.privateKey,
      256,
    ),
  );

  // 4. PRK_key = HKDF-Extract(auth_secret, ECDH); info = "WebPush: info" || ua_public || as_public
  const keyInfo = concatBytes(
    new TextEncoder().encode('WebPush: info\0'),
    recipientP256dh,
    localPublicRaw,
  );
  const ikm = await hkdf(sharedSecret, recipientAuth, keyInfo, 32);

  // 5. Salt (16 random bytes), then derive CEK and nonce.
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cekInfo = new TextEncoder().encode('Content-Encoding: aes128gcm\0');
  const cek = await hkdf(ikm, salt, cekInfo, 16);
  const nonceInfo = new TextEncoder().encode('Content-Encoding: nonce\0');
  const nonce = await hkdf(ikm, salt, nonceInfo, 12);

  // 6. Pad: append 0x02 (final record indicator) + zero padding (we use 0 padding bytes).
  const padded = concatBytes(plaintext, new Uint8Array([0x02]));

  // 7. Encrypt with AES-128-GCM.
  const cekKey = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, cekKey, padded),
  );

  // 8. Build aes128gcm header: salt(16) || rs(4, big-endian, 4096) || idlen(1, 65) || keyid(65 = local pub).
  const rs = new Uint8Array([0, 0, 0x10, 0]); // 4096
  const idlen = new Uint8Array([65]);
  const header = concatBytes(salt, rs, idlen, localPublicRaw);

  return {
    body: concatBytes(header, ciphertext),
    salt,
    localPublicKey: localPublicRaw,
  };
}

/* -------------------------------------------------------------------------
 * Sender
 * ------------------------------------------------------------------------- */

export function createSender(config: SenderConfig) {
  const fetchFn = config.fetch ?? globalThis.fetch.bind(globalThis);
  let cachedKey: CryptoKey | null = null;

  async function getPrivateKey(): Promise<CryptoKey> {
    if (!cachedKey) {
      cachedKey = await importVapidPrivateKey(config.vapidPrivateKey, config.vapidPublicKey);
    }
    return cachedKey;
  }

  return {
    async send(target: SubscriptionTarget, payload: PushPayload): Promise<SendResult> {
      const endpointUrl = new URL(target.endpoint);
      const audience = `${endpointUrl.protocol}//${endpointUrl.host}`;

      const privateKey = await getPrivateKey();
      const jwt = await signVapidJwt(audience, config.vapidSubject, privateKey);

      const recipientP256dh = b64urlDecode(target.p256dhKey);
      const recipientAuth = b64urlDecode(target.authKey);
      const plaintext = new TextEncoder().encode(JSON.stringify(payload));

      const { body } = await encryptPayload(plaintext, recipientP256dh, recipientAuth);

      let res: Response;
      try {
        res = await fetchFn(target.endpoint, {
          method: 'POST',
          headers: {
            Authorization: `vapid t=${jwt}, k=${config.vapidPublicKey}`,
            'Content-Encoding': 'aes128gcm',
            'Content-Type': 'application/octet-stream',
            TTL: '60',
          },
          body,
        });
      } catch (err) {
        return { status: 'error', httpStatus: 0, body: err instanceof Error ? err.message : String(err) };
      }

      if (res.status === 201 || res.status === 200 || res.status === 202 || res.status === 204) {
        return { status: 'ok' };
      }
      if (res.status === 404 || res.status === 410) {
        return { status: 'gone' };
      }
      let bodyText: string | undefined;
      try { bodyText = await res.text(); } catch { /* ignore */ }
      return { status: 'error', httpStatus: res.status, body: bodyText };
    },
  };
}

export type Sender = ReturnType<typeof createSender>;

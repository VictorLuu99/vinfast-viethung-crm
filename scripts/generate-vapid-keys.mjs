#!/usr/bin/env node
/**
 * Generate a VAPID P-256 keypair for Web Push.
 * Outputs URL-safe base64-encoded public key (raw 65 bytes) and the private key
 * in JWK 'd' form (used by Web Crypto importKey).
 *
 * Usage: node scripts/generate-vapid-keys.mjs
 */

import { webcrypto } from 'node:crypto';

const { publicKey, privateKey } = await webcrypto.subtle.generateKey(
  { name: 'ECDSA', namedCurve: 'P-256' },
  true,
  ['sign', 'verify'],
);

const rawPublic = new Uint8Array(await webcrypto.subtle.exportKey('raw', publicKey));
const jwkPrivate = await webcrypto.subtle.exportKey('jwk', privateKey);

const b64url = (buf) =>
  Buffer.from(buf).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');

const publicKeyB64 = b64url(rawPublic);

console.log('=== VAPID Keypair ===\n');
console.log('VAPID_PUBLIC_KEY:');
console.log(publicKeyB64);
console.log('\nVAPID_PRIVATE_KEY (JWK d):');
console.log(jwkPrivate.d);
console.log('\n=== Setup instructions ===\n');
console.log('Backend (apps/api/.dev.vars for local, wrangler secret for prod):');
console.log(`  VAPID_PUBLIC_KEY=${publicKeyB64}`);
console.log(`  VAPID_PRIVATE_KEY=${jwkPrivate.d}`);
console.log('  VAPID_SUBJECT=mailto:admin@yourdomain.com  # change to a real contact');
console.log('\nProd secrets:');
console.log('  cd apps/api && wrangler secret put VAPID_PUBLIC_KEY');
console.log('  cd apps/api && wrangler secret put VAPID_PRIVATE_KEY');
console.log('  cd apps/api && wrangler secret put VAPID_SUBJECT');
console.log('\nFrontend (apps/web/.env, baked at build time):');
console.log(`  VITE_VAPID_PUBLIC_KEY=${publicKeyB64}`);

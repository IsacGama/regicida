// AES-256-GCM chat encryption using the Web Crypto API.
// Key is derived from the roomId via PBKDF2 — the server only ever
// sees IV + ciphertext and cannot read plaintext messages.

const PBKDF2_ITERATIONS = 100_000;
const KEY_USAGE: KeyUsage[] = ['encrypt', 'decrypt'];

// Cache derived keys so we don't re-derive on every message
const keyCache = new Map<string, CryptoKey>();

async function deriveKey(roomId: string): Promise<CryptoKey> {
  if (keyCache.has(roomId)) return keyCache.get(roomId)!;

  const enc = new TextEncoder();
  // Import the roomId as raw key material
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(roomId),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  // Fixed salt — purpose is domain separation, not secret
  const salt = enc.encode('regicida-chat-v1');

  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    KEY_USAGE
  );

  keyCache.set(roomId, key);
  return key;
}

function toBase64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return btoa(String.fromCharCode(...Array.from(bytes)));
}

function fromBase64(b64: string): Uint8Array {
  return new Uint8Array(Array.from(atob(b64), c => c.charCodeAt(0)));
}

export async function encryptMessage(
  roomId: string,
  plaintext: string
): Promise<{ iv: string; ciphertext: string }> {
  const key = await deriveKey(roomId);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const enc = new TextEncoder();

  const cipherbuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    enc.encode(plaintext)
  );

  return {
    iv: toBase64(iv),
    ciphertext: toBase64(cipherbuf),
  };
}

export async function decryptMessage(
  roomId: string,
  iv: string,
  ciphertext: string
): Promise<string> {
  const key = await deriveKey(roomId);
  const dec = new TextDecoder();

  const ivBytes = fromBase64(iv);
  const ctBytes = fromBase64(ciphertext);
  const plainbuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: ivBytes as unknown as ArrayBuffer },
    key,
    ctBytes as unknown as ArrayBuffer,
  );

  return dec.decode(plainbuf);
}

// Short-lived signed URLs: HMAC-SHA256 over "<path>:<unix-ts>", base64url.
// Runs on the Edge runtime with the global Web Crypto (`crypto.subtle`).

const encoder = new TextEncoder();

async function importKey(secret) {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

function toBase64Url(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(input) {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function signPath(path, unixTs, secret) {
  const key = await importKey(secret);
  const data = encoder.encode(`${path}:${unixTs}`);
  const signature = await crypto.subtle.sign("HMAC", key, data);
  return toBase64Url(signature);
}

export async function verifyPathSignature(path, searchParams, secret, ttlSec) {
  const tsRaw = searchParams.get("ts");
  const sigRaw = searchParams.get("sig");
  if (!tsRaw || !sigRaw) return false;

  const ts = Number(tsRaw);
  if (!Number.isFinite(ts)) return false;

  const now = Math.floor(Date.now() / 1000);
  if (Math.abs(now - ts) > ttlSec) return false; // stale or future-timestamped

  let provided;
  try {
    provided = fromBase64Url(sigRaw);
  } catch {
    return false;
  }

  const key = await importKey(secret);
  const data = encoder.encode(`${path}:${ts}`);
  return crypto.subtle.verify("HMAC", key, provided, data);
}

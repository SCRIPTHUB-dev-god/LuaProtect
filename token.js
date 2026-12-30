// Token resolution + constant-time comparison.
// Secrets are read from the Vercel environment; nothing sensitive is hardcoded.

export function getTokens() {
  return {
    internal: process.env.LOADER_INTERNAL || "",
    stage: process.env.LOADER_STAGE || "",
    hmac: process.env.LOADER_HMAC_SECRET || "",
  };
}

// Length-checked, constant-time string compare to avoid timing oracles.
export function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

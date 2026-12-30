// Best-effort sliding-window limiter kept in edge-isolate memory.
// Enough to blunt automated probing; for strict global limits use KV/Upstash.

export function createSlidingWindow({ windowMs, maxHits }) {
  const buckets = new Map();

  return {
    check(key) {
      const now = Date.now();
      let hits = buckets.get(key);
      if (!hits) {
        hits = [];
        buckets.set(key, hits);
      }

      while (hits.length > 0 && hits[0] <= now - windowMs) hits.shift();

      if (hits.length >= maxHits) {
        const oldest = hits[0];
        const retryAfter = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
        return { blocked: true, retryAfter };
      }

      hits.push(now);

      // Memory guard: drop everything if the isolate accumulates too many keys.
      if (buckets.size > 5000) buckets.clear();

      return { blocked: false, retryAfter: 0 };
    },
  };
}

// In-memory limiter. It is per API instance, which matches the single Railway replica.
function createRateLimiter({ limit, windowMs, now = Date.now }) {
  const hits = new Map();
  return function allow(key) {
    const time = now();
    if (hits.size > 5000) {
      for (const [stored, entry] of hits) if (entry.resetAt <= time) hits.delete(stored);
    }
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= time) {
      hits.set(key, { count: 1, resetAt: time + windowMs });
      return true;
    }
    entry.count += 1;
    return entry.count <= limit;
  };
}

module.exports = { createRateLimiter };

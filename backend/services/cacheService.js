/**
 * Cache Service — lightweight TTL cache for hot API responses.
 *
 * Uses an in-memory Map by default (zero dependencies, safe for single-process
 * deployments). If a Redis client is attached via `attachRedis(client)`, keys
 * are read/written to Redis as well so multiple processes can share entries.
 *
 * Design goals:
 *  - Never throw: a cache failure must never break a request.
 *  - Per-key TTL with lazy eviction + periodic sweep to bound memory.
 *  - Simple get/set/del/wrap API.
 */

const DEFAULT_TTL_SECONDS = 60;
const MAX_ENTRIES = 500;

const memory = new Map(); // key -> { value, expiresAt }
let redisClient = null;

function now() {
  return Date.now();
}

function sweep() {
  const t = now();
  for (const [key, entry] of memory) {
    if (entry.expiresAt <= t) memory.delete(key);
  }
}

// Periodic sweep every 60s; unref'd so it never keeps the process alive.
const sweepTimer = setInterval(sweep, 60 * 1000);
if (sweepTimer.unref) sweepTimer.unref();

/**
 * Attach an ioredis/node-redis compatible client. Optional.
 * The client only needs `.get(key)`, `.set(key, value, 'EX', seconds)` and `.del(key)`.
 */
function attachRedis(client) {
  redisClient = client || null;
}

async function get(key) {
  try {
    const entry = memory.get(key);
    if (entry) {
      if (entry.expiresAt <= now()) {
        memory.delete(key);
      } else {
        return entry.value;
      }
    }
    if (redisClient && typeof redisClient.get === 'function') {
      const raw = await redisClient.get(key);
      if (raw !== null && raw !== undefined) {
        try {
          const value = JSON.parse(raw);
          memory.set(key, { value, expiresAt: now() + DEFAULT_TTL_SECONDS * 1000 });
          return value;
        } catch {
          return raw;
        }
      }
    }
  } catch {
    // Swallow cache errors — the request should proceed uncached.
  }
  return null;
}

async function set(key, value, ttlSeconds = DEFAULT_TTL_SECONDS) {
  try {
    if (!key || value === undefined) return;
    if (memory.size >= MAX_ENTRIES) sweep();
    if (memory.size >= MAX_ENTRIES) {
      // Evict the oldest entry (Map preserves insertion order).
      const oldest = memory.keys().next().value;
      if (oldest !== undefined) memory.delete(oldest);
    }
    memory.set(key, { value, expiresAt: now() + ttlSeconds * 1000 });
    if (redisClient && typeof redisClient.set === 'function') {
      let serialized;
      try {
        serialized = JSON.stringify(value);
      } catch {
        return;
      }
      await redisClient.set(key, serialized, 'EX', ttlSeconds);
    }
  } catch {
    // Cache write failure must never affect the response.
  }
}

async function del(key) {
  try {
    memory.delete(key);
    if (redisClient && typeof redisClient.del === 'function') {
      await redisClient.del(key);
    }
  } catch {
    // ignore
  }
}

/**
 * Wrap an async producer with caching. If the key is present it is returned
 * without invoking the producer; otherwise the producer runs and its result is
 * stored for `ttlSeconds`.
 */
async function wrap(key, ttlSeconds, producer) {
  const cached = await get(key);
  if (cached !== null && cached !== undefined) return cached;
  const value = await producer();
  if (value !== undefined && value !== null) {
    await set(key, value, ttlSeconds);
  }
  return value;
}

module.exports = {
  attachRedis,
  get,
  set,
  del,
  wrap,
  _memory: memory, // exposed for tests
  DEFAULT_TTL_SECONDS,
  MAX_ENTRIES,
};

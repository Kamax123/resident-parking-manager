import crypto from 'node:crypto';

const MAX_FAILED_ATTEMPTS = 10;
const WINDOW_MS = 15 * 60 * 1000; // 15 minutes

export function createAuth(config) {
  // In-memory rate limiter only (IP addresses are never written to disk)
  const failedAttempts = new Map();

  function getClientKey(req) {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim()) {
      return forwarded.split(',')[0].trim();
    }
    return req.socket?.remoteAddress || 'unknown';
  }

  function pruneStale(now) {
    for (const [key, entry] of failedAttempts.entries()) {
      if (now - entry.windowStart > WINDOW_MS) {
        failedAttempts.delete(key);
      }
    }
  }

  function isRateLimited(req) {
    const now = Date.now();
    pruneStale(now);
    const key = getClientKey(req);
    const entry = failedAttempts.get(key);
    if (!entry) return false;
    if (now - entry.windowStart > WINDOW_MS) {
      failedAttempts.delete(key);
      return false;
    }
    return entry.count >= MAX_FAILED_ATTEMPTS;
  }

  function recordFailure(req) {
    const now = Date.now();
    const key = getClientKey(req);
    const entry = failedAttempts.get(key);
    if (!entry || now - entry.windowStart > WINDOW_MS) {
      failedAttempts.set(key, { count: 1, windowStart: now });
    } else {
      entry.count += 1;
    }
  }

  function clearFailures(req) {
    failedAttempts.delete(getClientKey(req));
  }

  function verifyPassword(candidate) {
    if (typeof candidate !== 'string') return false;
    const expectedBuf = Buffer.from(config.communityPassword, 'utf8');
    const providedBuf = Buffer.from(candidate.trim(), 'utf8');
    if (expectedBuf.length !== providedBuf.length) {
      // Perform dummy comparison to avoid leaking length timing trivially
      crypto.timingSafeEqual(expectedBuf, expectedBuf);
      return false;
    }
    return crypto.timingSafeEqual(expectedBuf, providedBuf);
  }

  function expectedToken() {
    // Bind token to both the persistent secret and the current community password
    // so changing COMMUNITY_PASSWORD immediately invalidates old tokens.
    return crypto
      .createHmac('sha256', config.tokenSecret)
      .update(`rpm-v2:${config.communityPassword}`)
      .digest('base64url');
  }

  function verifyToken(token) {
    if (typeof token !== 'string' || !token) return false;
    const expected = Buffer.from(expectedToken(), 'utf8');
    const provided = Buffer.from(token.trim(), 'utf8');
    if (expected.length !== provided.length) return false;
    return crypto.timingSafeEqual(expected, provided);
  }

  // Short-lived SSE stream ticket (valid for 2 minutes) so the main bearer token
  // does not need to sit in EventSource query strings permanently.
  function createStreamTicket() {
    const exp = Date.now() + 2 * 60 * 1000;
    const sig = crypto
      .createHmac('sha256', config.tokenSecret)
      .update(`rpm-sse:${config.communityPassword}:${exp}`)
      .digest('base64url');
    return `${exp}.${sig}`;
  }

  function verifyStreamTicket(ticket) {
    if (typeof ticket !== 'string') return false;
    const parts = ticket.split('.');
    if (parts.length !== 2) return false;
    const [expStr, sig] = parts;
    const exp = Number.parseInt(expStr, 10);
    if (!Number.isFinite(exp) || Date.now() > exp) return false;
    const expectedSig = crypto
      .createHmac('sha256', config.tokenSecret)
      .update(`rpm-sse:${config.communityPassword}:${exp}`)
      .digest('base64url');
    const a = Buffer.from(expectedSig, 'utf8');
    const b = Buffer.from(sig, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  function extractBearer(req) {
    const authHeader = req.headers.authorization;
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      return authHeader.slice(7).trim();
    }
    return '';
  }

  return {
    isRateLimited,
    recordFailure,
    clearFailures,
    verifyPassword,
    verifyPin: verifyPassword,
    issueToken: expectedToken,
    verifyToken,
    createStreamTicket,
    verifyStreamTicket,
    extractBearer,
  };
}

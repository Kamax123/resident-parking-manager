import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { createAuth } from './auth.js';
import { loadYardLayout } from './data/yardLayout.js';
import { createStore, AppError } from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
};

const MAX_BODY_BYTES = 32 * 1024;

function applySecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; base-uri 'self'; frame-ancestors 'none'"
  );
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) {
      throw new AppError(413, 'PAYLOAD_TOO_LARGE', 'Request body too large');
    }
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new AppError(400, 'INVALID_JSON', 'Request body must be valid JSON');
  }
}

export function createApp(customEnv = process.env) {
  const config = loadConfig(customEnv);
  const layout = loadYardLayout(config.layoutOverridesPath);
  const auth = createAuth(config);
  const store = createStore(config.dbPath, layout, config.retentionDays);

  // Run initial retention purge on startup + hourly background purge
  store.purgeExpired();
  const purgeTimer = setInterval(() => {
    try {
      store.purgeExpired();
    } catch (err) {
      console.error('[purge] Failed:', err.message);
    }
  }, 60 * 60 * 1000);
  purgeTimer.unref();

  const sseClients = new Set();
  const sseHeartbeat = setInterval(() => {
    for (const res of sseClients) {
      try {
        res.write(': keepalive\n\n');
      } catch {
        sseClients.delete(res);
      }
    }
  }, 25 * 1000);
  sseHeartbeat.unref();

  function broadcastChange(reason) {
    const payload = `event: state-changed\ndata: ${JSON.stringify({ reason, ts: Date.now() })}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(payload);
      } catch {
        sseClients.delete(res);
      }
    }
  }

  function requireAuth(req) {
    const token = auth.extractBearer(req);
    if (!auth.verifyToken(token)) {
      throw new AppError(401, 'UNAUTHORIZED', 'Valid community password session required');
    }
  }

  function serveStatic(res, relPath, cacheControl = 'public, max-age=300') {
    const normalized = path.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, '');
    const fullPath = path.join(PUBLIC_DIR, normalized);
    if (!fullPath.startsWith(PUBLIC_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    const content = fs.readFileSync(fullPath);
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': cacheControl,
      'Content-Length': content.length,
    });
    res.end(content);
  }

  const server = http.createServer(async (req, res) => {
    applySecurityHeaders(res);

    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = url.pathname;
      const method = req.method || 'GET';

      // Public health check
      if (method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, { ok: true, retentionDays: config.retentionDays });
      }

      // Disallow search engine indexing explicitly
      if (method === 'GET' && pathname === '/robots.txt') {
        const body = 'User-agent: *\nDisallow: /\n';
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
        res.end(body);
        return;
      }

      if (method === 'GET' && pathname === '/favicon.ico') {
        res.writeHead(204);
        res.end();
        return;
      }

      // Firebase Hosting auto-config probe returns empty object in local Node mode (avoids 404 console noise)
      if (method === 'GET' && pathname === '/__/firebase/init.json') {
        return sendJson(res, 200, {});
      }

      // Community password verification (rate-limited, zero cookies)
      if (method === 'POST' && pathname === '/api/auth/verify') {
        if (auth.isRateLimited(req)) {
          throw new AppError(429, 'RATE_LIMITED', 'Too many failed password attempts. Please try again in 15 minutes.');
        }
        const body = await readJsonBody(req);
        const candidate = typeof body.password === 'string' ? body.password : body.pin;
        if (typeof candidate !== 'string' || candidate.trim().length < 16) {
          auth.recordFailure(req);
          throw new AppError(400, 'PASSWORD_TOO_SHORT', 'Community password must be at least 16 characters');
        }
        if (!auth.verifyPassword(candidate)) {
          auth.recordFailure(req);
          throw new AppError(401, 'INVALID_PASSWORD', 'Incorrect community password');
        }
        auth.clearFailures(req);
        return sendJson(res, 200, {
          token: auth.issueToken(),
          apartments: layout.apartments,
          spots: layout.spots,
          apartmentSettings: store.getApartmentSettings(),
          publicUrl: config.publicUrl,
        });
      }

      // Issue short-lived SSE ticket (authenticated via Bearer header)
      if (method === 'POST' && pathname === '/api/events/ticket') {
        requireAuth(req);
        return sendJson(res, 200, { ticket: auth.createStreamTicket() });
      }

      // Server-Sent Events stream (authenticated via short-lived ticket, zero cookies)
      if (method === 'GET' && pathname === '/api/events') {
        const ticket = url.searchParams.get('ticket') || '';
        if (!auth.verifyStreamTicket(ticket)) {
          throw new AppError(401, 'UNAUTHORIZED', 'Invalid or expired stream ticket');
        }
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        });
        res.write(`event: connected\ndata: ${JSON.stringify({ ts: Date.now() })}\n\n`);
        sseClients.add(res);
        req.on('close', () => sseClients.delete(res));
        return;
      }

      // Protected API routes
      if (pathname.startsWith('/api/')) {
        requireAuth(req);

        if (method === 'GET' && pathname === '/api/bootstrap') {
          const start = url.searchParams.get('start');
          const end = url.searchParams.get('end');
          const data = store.getBootstrap(start, end);
          return sendJson(res, 200, { ...data, publicUrl: config.publicUrl });
        }

        const aptSettingsMatch = pathname.match(/^\/api\/apartments\/([A-Za-z0-9-]+)\/settings$/);
        if (method === 'PUT' && aptSettingsMatch) {
          const body = await readJsonBody(req);
          const saved = store.setApartmentDefaultSpot(aptSettingsMatch[1], body.defaultSpotId);
          broadcastChange('apartment-settings');
          return sendJson(res, 200, saved);
        }

        if (method === 'POST' && pathname === '/api/availability') {
          const body = await readJsonBody(req);
          const created = store.createAvailability(body);
          broadcastChange('availability-created');
          return sendJson(res, 201, created);
        }

        const availDeleteMatch = pathname.match(/^\/api\/availability\/(\d+)$/);
        if (method === 'DELETE' && availDeleteMatch) {
          const body = await readJsonBody(req);
          const ownerApt = url.searchParams.get('ownerApt') || body.ownerApt || undefined;
          const cancelled = store.cancelAvailability(availDeleteMatch[1], ownerApt ? { ownerApt } : {});
          broadcastChange('availability-cancelled');
          return sendJson(res, 200, cancelled);
        }

        if (method === 'POST' && pathname === '/api/bookings/instant') {
          const body = await readJsonBody(req);
          const booking = store.createInstantBooking(body);
          broadcastChange('booking-instant');
          return sendJson(res, 201, booking);
        }

        const reclaimMatch = pathname.match(/^\/api\/bookings\/(\d+)\/reclaim$/);
        if (method === 'POST' && reclaimMatch) {
          const body = await readJsonBody(req);
          const result = store.reclaimBooking(reclaimMatch[1], body);
          broadcastChange('booking-reclaimed');
          return sendJson(res, 200, result);
        }

        const cancelBookingMatch = pathname.match(/^\/api\/bookings\/(\d+)\/cancel$/);
        if (method === 'POST' && cancelBookingMatch) {
          const body = await readJsonBody(req);
          const result = store.cancelBookingByBorrower(cancelBookingMatch[1], body);
          broadcastChange('booking-cancelled');
          return sendJson(res, 200, result);
        }

        if (method === 'POST' && pathname === '/api/requests') {
          const body = await readJsonBody(req);
          const created = store.createRequest(body);
          broadcastChange('request-created');
          return sendJson(res, 201, created);
        }

        const reqGetMatch = pathname.match(/^\/api\/requests\/(\d+)$/);
        if (method === 'GET' && reqGetMatch) {
          const result = store.getRequestById(reqGetMatch[1]);
          return sendJson(res, 200, result);
        }

        if (method === 'DELETE' && reqGetMatch) {
          const result = store.cancelRequest(reqGetMatch[1]);
          broadcastChange('request-cancelled');
          return sendJson(res, 200, result);
        }

        const offerMatch = pathname.match(/^\/api\/requests\/(\d+)\/offer$/);
        if (method === 'POST' && offerMatch) {
          const body = await readJsonBody(req);
          const result = store.offerSpotForRequest(offerMatch[1], body);
          broadcastChange('request-filled');
          return sendJson(res, 201, result);
        }

        throw new AppError(404, 'NOT_FOUND', 'API endpoint not found');
      }

      // SPA routes (/ and /r/:id)
      if (method === 'GET' && (pathname === '/' || /^\/r\/[A-Za-z0-9_-]+\/?$/.test(pathname))) {
        return serveStatic(res, 'index.html', 'no-cache');
      }

      // Static files in /public
      if (method === 'GET') {
        return serveStatic(res, pathname.replace(/^\/+/, ''), 'public, max-age=300');
      }

      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
    } catch (err) {
      if (err instanceof AppError) {
        return sendJson(res, err.status, {
          error: err.code,
          message: err.message,
          ...(err.extra || {}),
        });
      }
      console.error('[server] Unexpected error:', err);
      return sendJson(res, 500, { error: 'INTERNAL_ERROR', message: 'Unexpected server error' });
    }
  });

  function close() {
    clearInterval(purgeTimer);
    clearInterval(sseHeartbeat);
    for (const res of sseClients) {
      try {
        res.end();
      } catch {
        // ignore
      }
    }
    sseClients.clear();
    store.close();
    return new Promise((resolve) => server.close(() => resolve()));
  }

  return { server, config, store, layout, close };
}

// Start directly when invoked as main entry point
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const { server, config } = createApp();
  if (config.isGeneratedPassword) {
    console.warn(`[security] COMMUNITY_PASSWORD not set — generated temporary dev password for this run: ${config.communityPassword}`);
    console.warn('[security] Set a 16+ character COMMUNITY_PASSWORD in .env for persistent local hosting.');
  } else if (config.isWeakPassword) {
    console.warn('[security] COMMUNITY_PASSWORD is shorter than 16 characters — please use at least 16 characters.');
  }
  server.listen(config.port, config.host, () => {
    console.log(`[parking] Listening on http://${config.host}:${config.port} (data: ${config.dataDir}, retention: ${config.retentionDays}d)`);
  });
}

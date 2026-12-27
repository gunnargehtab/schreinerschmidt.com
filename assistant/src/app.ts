// Hono app factory (docs/angebot.md §2.1). Every dependency is injected (config, store, mailer,
// clock, logger, job runner, rate limiter), so tests run the app in-process with app.request().
// Security headers on every response; `Cache-Control: no-store` on everything but /health.
import { isIP } from 'node:net';
import { getConnInfo } from '@hono/node-server/conninfo';
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { routePath } from 'hono/route';
import { ERROR_MSG, cors, createResponder, handleAnfrage } from './anfrage';
import { BODY_LIMIT } from './attachments';
import type { Config } from './config';
import type { JobRunner } from './jobs';
import { errorCode, type Logger } from './log';
import { listOutbox, type Mailer } from './mail/index';
import type { RateLimiter } from './ratelimit';
import { reviewRoutes } from './review/routes';
import type { Store } from './store';
import type { Clock } from './types';

export interface AppDeps {
  config: Config;
  store: Store;
  mailer: Mailer;
  clock: Clock;
  log: Logger;
  runner: JobRunner;
  limiter: RateLimiter;
  /**
   * Client address for the rate limit; default: the socket peer, or with TRUST_PROXY the last
   * X-Forwarded-For hop when the peer is loopback or private (defaultClientIp).
   */
  clientIp?: (c: Context) => string;
  /** The socket peer address (default: getConnInfo); tests inject it, app.request() has no socket. */
  peerAddress?: (c: Context) => string | undefined;
  /** Override of INLINE_MAIL_MS (tests). */
  inlineMailMs?: number;
  /** Override of BODY_LIMIT (tests). */
  bodyLimit?: number;
}

/** CSP for the backend's own responses; the review page (review/routes.ts) sets its own. */
const CSP = "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/** The socket peer, or undefined (no socket, e.g. app.request()). */
const socketPeer = (c: Context): string | undefined => {
  try {
    return getConnInfo(c).remote.address;
  } catch {
    return undefined;
  }
};

/**
 * Loopback or private: 127/8, ::1, 10/8, 172.16/12, 192.168/16, fc00::/7, also as IPv4-mapped
 * IPv6 (`::ffff:10.0.0.1`). Only such a peer can be our own reverse proxy.
 */
export function isPrivateAddress(ip: string): boolean {
  const a = ip.trim().toLowerCase();
  const v4 = a.startsWith('::ffff:') && isIP(a.slice(7)) === 4 ? a.slice(7) : a;
  if (isIP(v4) === 4) {
    const [p, q] = v4.split('.').map(Number) as [number, number];
    return p === 127 || p === 10 || (p === 172 && q >= 16 && q <= 31) || (p === 192 && q === 168);
  }
  if (isIP(a) !== 6) return false;
  if (a === '::1' || a === '0:0:0:0:0:0:0:1') return true;
  const first = a.startsWith('::') ? 0 : Number.parseInt(a.split(':')[0] ?? '', 16);
  return (first & 0xfe00) === 0xfc00;
}

/**
 * The rate-limit key: the socket peer; with TRUST_PROXY and a loopback/private peer (our proxy),
 * the last X-Forwarded-For hop instead (the address that proxy saw). A public peer's
 * X-Forwarded-For is ignored, so a client cannot pick its own key.
 */
export function defaultClientIp(
  config: Config,
  peerAddress: (c: Context) => string | undefined = socketPeer,
): (c: Context) => string {
  return (c) => {
    const peer = peerAddress(c) ?? 'unknown';
    if (config.trustProxy && isPrivateAddress(peer)) {
      const last = (c.req.header('x-forwarded-for') ?? '').split(',').at(-1)?.trim() ?? '';
      if (isIP(last)) return last;
    }
    return peer;
  };
}

export function createApp(d: AppDeps): Hono {
  const app = new Hono();
  const clientIp = d.clientIp ?? defaultClientIp(d.config, d.peerAddress);

  app.use('*', async (c, next) => {
    await next();
    const h = c.res.headers;
    h.set('X-Content-Type-Options', 'nosniff');
    // The review page sets `same-origin` (review/routes.ts: Origin on form POSTs); all else no-referrer.
    if (!h.has('Referrer-Policy')) h.set('Referrer-Policy', 'no-referrer');
    h.set('X-Frame-Options', 'DENY');
    if (!h.has('Content-Security-Policy')) h.set('Content-Security-Policy', CSP);
    if (c.req.path !== '/health') h.set('Cache-Control', 'no-store');
  });

  app.get('/health', (c) => c.body(null, 204));

  // Origin first: nothing else is looked at for a foreign origin (no CORS headers either).
  const origin: MiddlewareHandler = async (c, next) => {
    if (c.req.header('origin') !== d.config.siteOrigin) {
      return createResponder(c, d).failure(403, 'origin', ERROR_MSG.origin);
    }
    cors(c, d.config.siteOrigin);
    return next();
  };
  const multipart: MiddlewareHandler = async (c, next) => {
    if (!/^multipart\/form-data\s*;\s*boundary=/i.test(c.req.header('content-type') ?? '')) {
      return createResponder(c, d).failure(415, 'content_type', ERROR_MSG.content_type);
    }
    return next();
  };
  const rate: MiddlewareHandler = async (c, next) => {
    if (!d.limiter.hit(clientIp(c))) return createResponder(c, d).failure(429, 'rate_limited', ERROR_MSG.rate_limited);
    return next();
  };
  const size = bodyLimit({
    maxSize: d.bodyLimit ?? BODY_LIMIT,
    onError: (c) => createResponder(c, d).failure(413, 'body_too_large', ERROR_MSG.body_too_large),
  });

  // A cross-origin fetch with Accept: application/json is a simple request; the preflight answer
  // is only there for browsers that send one anyway.
  app.options('/anfrage', origin, (c) => {
    c.header('Access-Control-Allow-Methods', 'POST');
    c.header('Access-Control-Allow-Headers', 'Accept');
    c.header('Access-Control-Max-Age', '600');
    return c.body(null, 204);
  });
  app.post('/anfrage', origin, multipart, rate, size, (c) => handleAnfrage(c, d));

  // Owner review page and actions (7d).
  reviewRoutes(app, d, clientIp);

  // Development tool only: never in production, and only while nothing is really sent.
  if (d.config.nodeEnv !== 'production' && d.config.sendMode === 'dry-run') {
    app.get('/dev/outbox', async (c) => c.json(await listOutbox(d.config.dataDir)));
  }

  app.notFound((c) => c.text('Not found', 404));
  app.onError((err, c) => {
    d.log.error('unhandled', { route: routePath(c), code: errorCode(err) });
    return c.json({ success: false, error: 'network', error_msg: ERROR_MSG.internal }, 500);
  });
  return app;
}

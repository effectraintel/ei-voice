/* eiLogStore · our own Redis, wearing the shape eiTurnLog already speaks.
 *
 * Boss, 29 Nov 2026: "Logging should not have restrictions... I'm sure we can spin up our own redis
 * instance." The function does not need rewriting to get there. Its whole contract is:
 *
 *   POST /            Authorization: Bearer <token>
 *   body: ["XADD","ei:voice:turns","MAXLEN","~","20000","*","facility","mouth.spoke", ...]
 *   reply: {"result": "<id>"}
 *
 * That is Upstash's REST shape, so this service accepts exactly that and hands the command to a real
 * Redis over TCP. Point UPSTASH_REDIS_REST_URL at this and nothing else changes.
 */
const http = require('http');
const { createClient } = require('redis');

const PORT = Number(process.env.PORT || 8080);
const TOKEN = process.env.LOG_TOKEN || '';
const URL_IN = process.env.REDIS_URL || 'redis://redis:6379';

if (!TOKEN) { console.error('LOG_TOKEN missing — refusing to start an unauthenticated log store'); process.exit(1); }

const redis = createClient({ url: URL_IN });
redis.on('error', (e) => console.error('redis:', e.message));

const server = http.createServer(async (req, res) => {
  const send = (code, obj) => {
    const b = JSON.stringify(obj);
    res.writeHead(code, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(b) });
    res.end(b);
  };

  if (req.method === 'GET') return send(200, { ok: true, store: 'eiLogStore' });
  if (req.method !== 'POST') return send(405, { error: 'POST only' });

  const auth = String(req.headers.authorization || '');
  if (auth !== `Bearer ${TOKEN}`) return send(401, { error: 'bad token' });

  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 4_000_000) return send(413, { error: 'too large' });
  }

  let cmd;
  try { cmd = JSON.parse(body); } catch { return send(400, { error: 'body must be a JSON array' }); }
  if (!Array.isArray(cmd) || !cmd.length) return send(400, { error: 'body must be a non-empty JSON array' });

  const name = String(cmd[0]).toUpperCase();
  const args = cmd.slice(1).map((v) => String(v));

  try {
    if (!redis.isOpen) await redis.connect();
    // sendCommand is the raw path: it takes the command and its arguments exactly as given.
    const result = await redis.sendCommand([name, ...args]);
    return send(200, { result });
  } catch (e) {
    return send(500, { error: `${name}: ${e.message}` });
  }
});

server.listen(PORT, () => console.log(`eiLogStore listening on ${PORT} -> ${URL_IN}`));

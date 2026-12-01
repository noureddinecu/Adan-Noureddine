/**
 * Gold Rail LIVE relay — HTTP + WebSocket entry point.
 *
 *   GET  /            → small status page
 *   GET  /health      → {"ok":true,...}  (the app pings this to keep free hosts awake)
 *   WS   /ws?user=<tiktok username>&token=<ACCESS_TOKEN>
 *
 * Environment variables:
 *   PORT           port to listen on (Render/Railway set it automatically)
 *   ACCESS_TOKEN   shared secret the app must send (strongly recommended)
 *   EULER_API_KEY  optional Euler Stream key (raises the free signing rate limits)
 */
import http from 'node:http';
import { WebSocketServer } from 'ws';
import { TikTokLiveConnection, WebcastEvent, ControlEvent } from 'tiktok-live-connector';
import { createRelay } from './relay.js';

const PORT = Number(process.env.PORT || 8080);
const TOKEN = process.env.ACCESS_TOKEN || '';
const EULER = process.env.EULER_API_KEY || '';
const log = (...a) => console.log(new Date().toISOString(), ...a);
// bump on every server change → visible at /health so the host can check what Render runs
export const RELAY_VERSION = '3.5.0';   // 3.3: TikTok only · 3.4: «صح أم خطأ» front page · 3.5: never sleeps

/** the public front page of the server: «صح أم خطأ» status card (no secrets on it) */
function homePage(version, rooms, auth, awake) {
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>صح أم خطأ — خادم البث المباشر</title>
<style>
:root{--bg:#0b0820;--card:#151033;--line:#2c2360;--txt:#f2eeff;--mut:#a79fcf;--yes:#22e39a;--no:#ff3d71;--acc:#b56bff}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px 16px;background:radial-gradient(circle at 20% 10%,#2a1470 0,transparent 45%),radial-gradient(circle at 85% 90%,#0d4a5c 0,transparent 45%),var(--bg);color:var(--txt);font-family:system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif}
.card{width:100%;max-width:440px;background:var(--card);border:1px solid var(--line);border-radius:22px;padding:28px 24px;box-shadow:0 20px 60px rgba(0,0,0,.45),0 0 0 1px rgba(181,107,255,.15) inset;text-align:center}
.logo{display:flex;justify-content:center;gap:10px;margin-bottom:14px}.logo b{width:54px;height:54px;border-radius:14px;display:grid;place-items:center;font-size:28px;font-weight:900}
.y{background:rgba(34,227,154,.14);color:var(--yes);border:2px solid var(--yes)}.n{background:rgba(255,61,113,.14);color:var(--no);border:2px solid var(--no)}
h1{margin:0 0 4px;font-size:28px}h1 span{color:var(--acc)}.sub{margin:0 0 22px;color:var(--mut);font-size:15px}
.st{display:flex;align-items:center;justify-content:center;gap:10px;padding:12px;border-radius:14px;background:rgba(34,227,154,.1);color:var(--yes);font-weight:700;margin-bottom:18px}
.dot{width:10px;height:10px;border-radius:50%;background:var(--yes);box-shadow:0 0 0 0 rgba(34,227,154,.6);animation:p 1.8s infinite}@keyframes p{70%{box-shadow:0 0 0 10px rgba(34,227,154,0)}100%{box-shadow:0 0 0 0 rgba(34,227,154,0)}}
.row{display:flex;justify-content:space-between;padding:11px 4px;border-bottom:1px solid var(--line);font-size:15px}.row:last-child{border:0}.row span{color:var(--mut)}
.warn{margin-top:16px;padding:10px;border-radius:12px;background:rgba(255,61,113,.12);color:var(--no);font-size:14px}
.foot{margin-top:18px;color:var(--mut);font-size:13px}
</style></head><body><main class="card">
<div class="logo"><b class="y">✓</b><b class="n">✗</b></div>
<h1>صح <span>أم</span> خطأ</h1><p class="sub">خادم البث المباشر على TikTok LIVE</p>
<div class="st"><i class="dot"></i>الخادم يعمل</div>
<div class="row"><span>الإصدار</span><b>${version}</b></div>
<div class="row"><span>البثوث المتصلة الآن</span><b>${rooms}</b></div>
<div class="row"><span>البقاء مستيقظاً</span><b>${awake ? 'مفعّل ✓' : '—'}</b></div>
<div class="row"><span>الحماية بالرمز السري</span><b>${auth ? 'مفعّلة ✓' : 'غير مفعّلة'}</b></div>
${auth ? '' : '<div class="warn">⚠️ أضف ACCESS_TOKEN في إعدادات الخادم لحمايته</div>'}
<p class="foot">ينقل تعليقات البث المباشر إلى لعبة «صح أم خطأ»</p>
</main></body></html>`;
}

export function startServer({ port = PORT, token = TOKEN, createConnection, events } = {}) {
  const relay = createRelay({
    log,
    createConnection: createConnection || (id => new TikTokLiveConnection(id, {
      signApiKey: EULER || undefined,
      processInitialData: false,
      enableExtendedGiftInfo: false
    })),
    events: events || {
      CHAT: WebcastEvent.CHAT, ROOM_USER: WebcastEvent.ROOM_USER, STREAM_END: WebcastEvent.STREAM_END,
      GIFT: WebcastEvent.GIFT, LIKE: WebcastEvent.LIKE, FOLLOW: WebcastEvent.FOLLOW, SHARE: WebcastEvent.SHARE,
      DISCONNECTED: ControlEvent.DISCONNECTED, ERROR: ControlEvent.ERROR
    }
  });


  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (url.pathname === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: true, version: RELAY_VERSION, rooms: relay.rooms.size, auth: !!token, awake: !!awake, time: Date.now() }));
    }
    if (url.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(homePage(RELAY_VERSION, relay.rooms.size, !!token, !!awake));
    }
    res.writeHead(404); res.end('not found');
  });

  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });
  wss.on('connection', (ws, req) => {
    const url = new URL(req.url, 'http://x');
    if (token && url.searchParams.get('token') !== token) {
      ws.close(4401, 'bad token');
      return;
    }
    const user = url.searchParams.get('user');
    let detach = null;
    const client = { send: s => { if (ws.readyState === 1) ws.send(s); } };
    try { detach = relay.join(user, client); } catch (e) { ws.close(4400, 'bad user'); return; }
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('message', m => {
      try { const d = JSON.parse(String(m)); if (d.t === 'ping') client.send(JSON.stringify({ t: 'pong', ts: Date.now() })); } catch (_) { /* ignore */ }
    });
    ws.on('close', () => detach && detach());
  });
  // Render free plan: the server sleeps after ~15 minutes without visits. It visits its own public address
  // every 10 minutes so it never falls asleep (RENDER_EXTERNAL_URL is set by Render itself).
  const selfUrl = (process.env.KEEP_AWAKE_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/+$/, '');
  const awake = selfUrl ? setInterval(() => { fetch(selfUrl + '/health').catch(() => {}); }, 10 * 60 * 1000) : null;
  if (awake && awake.unref) awake.unref();
  const hb = setInterval(() => {
    for (const ws of wss.clients) { if (!ws.isAlive) { ws.terminate(); continue; } ws.isAlive = false; try { ws.ping(); } catch (_) { /* */ } }
  }, 25000);

  return new Promise(resolve => server.listen(port, () => {
    log(`relay v${RELAY_VERSION} listening on :${server.address().port} auth=${!!token} euler=${!!EULER}`);
    resolve({ server, wss, relay, port: server.address().port, close: () => { clearInterval(hb); clearInterval(awake); relay.shutdown(); wss.close(); server.close(); } });
  }));
}

if (import.meta.url === `file://${process.argv[1]}`) startServer();

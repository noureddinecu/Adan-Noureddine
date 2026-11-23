// PC / OBS: pc-config.js starts the game and connects to YouTube with no typing (1080x1920 like the OBS browser source).
import { EventEmitter } from 'node:events';
import { writeFileSync } from 'node:fs';
import { startServer } from '../src/server.js';
import { makeFactory, EVENTS } from './fake-tiktok.js';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || 'playwright');
const wait = ms => new Promise(r => setTimeout(r, ms));
let ok = true; const check = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) ok = false; };
const DIR = process.argv[2];   // a copy of web/ (pc-config.js is written into it)
const made = [];
const srv = await startServer({ port: 0, token: 'tok', createConnection: makeFactory(), events: EVENTS,
  createYouTube: target => { const c = new EventEmitter(); c.target = target; c.connect = async () => {}; c.disconnect = () => {}; made.push(c); return c; } });
writeFileSync(DIR + '/pc-config.js', `window.PC_CONFIG = { autostart: true, source: "youtube", relayUrl: "ws://127.0.0.1:${srv.port}", token: "tok", ytLink: "@morocco.update", user: "" };`);
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1080, height: 1920 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto('file://' + DIR + '/tf.html');
await p.waitForFunction(() => Live._debug().connState.state === 'connected', null, { timeout: 15000 }).catch(() => {});
check(await p.evaluate(() => Live.active), 'the live session started by itself');
check(await p.evaluate(() => Live._debug().connState.state === 'connected'), 'connected to YouTube with nothing typed');
check(made.length === 1 && made[0].target === '@morocco.update', 'the server opened the channel from pc-config.js — ' + (made[0] && made[0].target));
made[0].emit('chat', { content: 'العب', user: { displayId: 'UCa', nickname: 'Amine', avatarThumb: { urlList: [] } }, common: { msgId: 'x1' } });
await wait(700);
check(await p.evaluate(() => Object.keys(Quiz._debug().st.players).length === 1), 'a YouTube viewer joins');
await p.screenshot({ path: DIR + '/../obs.png' });
check(errs.length === 0, 'no JS errors ' + JSON.stringify(errs));
await b.close(); srv.close();
console.log(ok ? 'OBS E2E OK' : 'OBS E2E FAILED'); process.exit(ok ? 0 : 1);

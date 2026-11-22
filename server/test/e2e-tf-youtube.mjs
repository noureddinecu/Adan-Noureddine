// The game with YouTube LIVE comments: app ⇄ relay (platform=youtube) ⇄ a fake YouTube chat.
import { EventEmitter } from 'node:events';
import { startServer } from '../src/server.js';
import { makeFactory, EVENTS } from './fake-tiktok.js';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require(process.env.PW || 'playwright');
const wait = ms => new Promise(r => setTimeout(r, ms));
let ok = true; const check = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) ok = false; };

const made = [];
const srv = await startServer({ port: 0, token: 'yt', createConnection: makeFactory(), events: EVENTS,
  createYouTube: target => { const c = new EventEmitter(); c.target = target; c.connect = async () => {}; c.disconnect = () => {}; made.push(c); return c; } });
let n = 0;
const say = (name, text) => made.at(-1).emit('chat', { content: text, user: { displayId: 'UC' + name, nickname: name, avatarThumb: { urlList: [] } }, common: { msgId: 'm' + (n++) } });

const b = await chromium.launch();
const p = await (await b.newContext({ ...devices['Pixel 7'] })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto('file:///home/user/Adan-Noureddine/web/tf.html'); await wait(1800);
await p.tap('#hLive'); await wait(300);
await p.evaluate(() => document.querySelectorAll('#control .cp-group').forEach(g => g.classList.add('open')));
await p.selectOption('#cp_source', 'youtube');
check(await p.isVisible('#cp_ytLink') && !(await p.isVisible('#cp_user')), 'YouTube source: the YouTube link field shows (not the TikTok username)');
await p.fill('#cp_ytLink', 'https://youtube.com/live/VIDEO123456?si=x');
await p.fill('#cp_relayUrl', `ws://127.0.0.1:${srv.port}`); await p.fill('#cp_token', 'yt');
await p.tap('#cpStart');
await p.waitForFunction(() => Live._debug().connState.state === 'connected', null, { timeout: 15000 }).catch(() => {});
check(await p.evaluate(() => Live._debug().connState.state === 'connected'), 'connected to YouTube LIVE through the server');
check(made.length === 1 && made[0].target.includes('VIDEO123456'), 'the server opened the YouTube chat of the right live');
['Salma', 'Hamza', 'Nour'].forEach(x => say(x, 'لعب'));
say('Visitor', 'hello');
await wait(800);
const players = await p.evaluate(() => Object.keys(Quiz._debug().st.players));
check(players.length === 3 && !players.some(u => /Visitor/.test(u)), 'YouTube viewers join by writing «لعب» — ' + players.join(','));
await p.evaluate(() => { Live._debug().cfg.grace = 0; Quiz.ctl.next(); });
await p.waitForFunction(() => Quiz.phase === 'question', null, { timeout: 15000 });
const truth = await p.evaluate(() => Quiz._debug().st.q.truth);
say('Salma', truth ? 'نعم' : 'لا'); say('Hamza', truth ? 'yes' : 'no'); say('Nour', truth ? 'لا' : 'نعم');
await wait(700);
await p.evaluate(() => Quiz.ctl.reveal());
await p.waitForFunction(() => Quiz.phase === 'fall', null, { timeout: 10000 }); await wait(500);
const alive = await p.evaluate(() => Object.entries(Quiz._debug().st.players).filter(([, x]) => x.alive).map(([u]) => u).sort());
check(alive.length === 2 && !alive.some(u => /Nour/.test(u)), 'YouTube answers count: the wrong one falls — left ' + alive.join(','));
check(errs.length === 0, 'no JS errors ' + JSON.stringify(errs));
await b.close(); srv.close();
console.log(ok ? 'YOUTUBE E2E OK' : 'YOUTUBE E2E FAILED'); process.exit(ok ? 0 : 1);

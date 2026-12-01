// PC / OBS: no pc-config.js at all — the host types the account, the server and the token in the game's own settings
// (mouse + keyboard, like OBS «Interagir»), closes the game; next time it starts and connects by itself.
import { mkdtempSync, cpSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../src/server.js';
import { makeFactory, EVENTS } from './fake-tiktok.js';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || 'playwright');
const wait = ms => new Promise(r => setTimeout(r, ms));
let ok = true; const check = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) ok = false; };
const factory = makeFactory();
const srv = await startServer({ port: 0, token: 'sec', createConnection: factory, events: EVENTS });
const web = mkdtempSync(join(tmpdir(), 'tfpc-')); cpSync(new URL('../../web', import.meta.url).pathname, web, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), 'tfprof-'));          // like the OBS browser: keeps what was typed
const open = async () => { const ctx = await chromium.launchPersistentContext(profile, { viewport: { width: 1080, height: 1920 } }); const p = ctx.pages()[0] || await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); await p.goto('file://' + web + '/tf.html'); await wait(2200); return { ctx, p, errs }; };

let { ctx, p, errs } = await open();
check(await p.isVisible('#hSettings'), 'PC: a visible «⚙️ الإعدادات» button on the first screen');
check(await p.evaluate(() => !Live.active), 'empty settings: the game waits (no error box)');
await p.click('#hSettings'); await wait(400);
await p.click('#cp_user'); await p.keyboard.type('@my_new_account');
await p.click('#cp_relayUrl'); await p.keyboard.type(`ws://127.0.0.1:${srv.port}`);
await p.click('#cp_token'); await p.keyboard.type('sec');
await wait(300);
check(errs.length === 0, 'no JS errors ' + JSON.stringify(errs));
await ctx.close();                                                 // OBS closed without pressing anything else

({ ctx, p, errs } = await open());                                  // OBS opened again
await p.waitForFunction(() => Live._debug().connState.state === 'connected', null, { timeout: 15000 }).catch(() => {});
check(await p.evaluate(() => Live.active && Live._debug().connState.state === 'connected'), 'next time: starts and connects to TikTok by itself');
check(factory.made.at(-1) && factory.made.at(-1).id === 'my_new_account', 'with the account typed in the settings — ' + (factory.made.at(-1) && factory.made.at(-1).id));
factory.made.at(-1).chat('amine', 'لعب', 'Amine'); await wait(600);
check(await p.evaluate(() => Object.keys(Quiz._debug().st.players).length === 1), 'a viewer joins with «لعب»');
check(errs.length === 0, 'no JS errors ' + JSON.stringify(errs));
await ctx.close(); srv.close(); rmSync(web, { recursive: true, force: true }); rmSync(profile, { recursive: true, force: true });
console.log(ok ? 'PC SETTINGS E2E OK' : 'PC SETTINGS E2E FAILED'); process.exit(ok ? 0 : 1);

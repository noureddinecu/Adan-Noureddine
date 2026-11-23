// YouTube LIVE chat through the official Data API v3 — tested with a fake API (no network, no key needed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { parseYouTubeTarget, YouTubeChatConnection } from '../src/youtube.js';
import { startServer } from '../src/server.js';
import { makeFactory, EVENTS } from './fake-tiktok.js';

const wait = ms => new Promise(r => setTimeout(r, ms));

/** a fake googleapis: one channel, one live video, a chat that grows page by page */
function fakeApi({ live = true, inUploads = true } = {}) {
  const calls = [];
  const pages = [
    { items: [{ id: 'old1', snippet: { type: 'textMessageEvent', textMessageDetails: { messageText: 'old message' } }, authorDetails: { channelId: 'UCold', displayName: 'Old' } }] },
    { items: [
      { id: 'm1', snippet: { type: 'textMessageEvent', textMessageDetails: { messageText: 'العب' } }, authorDetails: { channelId: 'UCsalma', displayName: 'Salma', profileImageUrl: 'https://yt3.ggpht.com/s.jpg' } },
      { id: 'm2', snippet: { type: 'newSponsorEvent' }, authorDetails: { channelId: 'UCx', displayName: 'X' } },
      { id: 'm3', snippet: { type: 'textMessageEvent', textMessageDetails: { messageText: 'نعم' } }, authorDetails: { channelId: 'UChamza', displayName: 'Hamza' } }] },
    { items: [], offlineAt: '2026-01-01T00:00:00Z' }
  ];
  let page = 0;
  const fetchFn = async url => {
    const u = new URL(url); calls.push(u.pathname.split('/v3/')[1] + '?' + [...u.searchParams.keys()].filter(k => k !== 'key').join(','));
    assert.equal(u.searchParams.get('key'), 'KEY');
    const ok = body => ({ ok: true, status: 200, json: async () => body });
    const p = u.pathname;
    if (p.endsWith('/channels')) return ok({ items: [{ id: 'UCchan', contentDetails: { relatedPlaylists: { uploads: 'UUchan' } } }] });
    if (p.endsWith('/playlistItems')) return ok({ items: [{ contentDetails: { videoId: inUploads ? 'VIDEO123456' : 'OLDVIDEO000' } }, { contentDetails: { videoId: 'OLDVIDEO111' } }] });
    if (p.endsWith('/search')) return ok({ items: live ? [{ id: { videoId: 'VIDEO123456' } }] : [] });
    if (p.endsWith('/videos')) return ok({ items: u.searchParams.get('id').split(',').map(id => ({ id, liveStreamingDetails: live && id === 'VIDEO123456' ? { activeLiveChatId: 'CHAT1', concurrentViewers: '42' } : { actualEndTime: 'x' } })) });
    if (p.endsWith('/liveChat/messages')) { const b = { ...pages[Math.min(page, pages.length - 1)], nextPageToken: 'p' + (page + 1), pollingIntervalMillis: 10 }; page++; return ok(b); }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  return { fetchFn, calls };
}

test('YouTube links and handles are understood', () => {
  assert.deepEqual(parseYouTubeTarget('https://www.youtube.com/watch?v=o4kIXYWK0pU&t=3'), { videoId: 'o4kIXYWK0pU' });
  assert.deepEqual(parseYouTubeTarget('https://youtu.be/o4kIXYWK0pU?si=abc'), { videoId: 'o4kIXYWK0pU' });
  assert.deepEqual(parseYouTubeTarget('https://www.youtube.com/live/o4kIXYWK0pU?feature=share'), { videoId: 'o4kIXYWK0pU' });
  assert.deepEqual(parseYouTubeTarget('@MyChannel'), { handle: 'MyChannel' });
  assert.deepEqual(parseYouTubeTarget('https://www.youtube.com/@MyChannel/live'), { handle: 'MyChannel' });
  assert.equal(parseYouTubeTarget(''), null);
});

test('chat from a @handle: old messages skipped, only text messages, photo and name kept, end of the live', async () => {
  const { fetchFn, calls } = fakeApi();
  const c = new YouTubeChatConnection('@MyChannel', { apiKey: 'KEY', fetchFn, minDelay: 5, maxDelay: 20 });
  const got = [], viewers = []; let ended = false;
  c.on('chat', d => got.push(d)); c.on('viewers', v => viewers.push(v.viewerCount)); c.on('end', () => { ended = true; });
  await c.connect();
  await wait(150);
  assert.deepEqual(got.map(d => [d.user.nickname, d.content]), [['Salma', 'العب'], ['Hamza', 'نعم']]);
  assert.equal(got[0].user.displayId, 'UCsalma');
  assert.equal(got[0].user.avatarThumb.urlList[0], 'https://yt3.ggpht.com/s.jpg');
  assert.deepEqual(viewers, [42]);
  assert.ok(ended, 'offlineAt → end');
  assert.ok(calls.some(x => x.startsWith('playlistItems')), 'a handle finds the live in the uploads list (2 units)');
  assert.ok(!calls.some(x => x.startsWith('search')), 'no expensive search when the uploads list has the live');
});

test('live not in the uploads list yet → one search (100 units) finds it', async () => {
  const { fetchFn, calls } = fakeApi({ inUploads: false });
  const c = new YouTubeChatConnection('@OtherChannel', { apiKey: 'KEY', fetchFn, minDelay: 5, maxDelay: 20 });
  await c.connect(); c.disconnect();
  assert.equal(c.videoId, 'VIDEO123456');
  assert.equal(calls.filter(x => x.startsWith('search')).length, 1);
});

test('a channel that is not live → offline error', async () => {
  const { fetchFn } = fakeApi({ live: false });
  const c = new YouTubeChatConnection('@OfflineChannel', { apiKey: 'KEY', fetchFn });
  await assert.rejects(c.connect(), e => e.name === 'UserOfflineError');
});

test('no key on the server → a clear error', async () => {
  const c = new YouTubeChatConnection('VIDEO123456', { apiKey: '' });
  await assert.rejects(c.connect(), /YT_API_KEY/);
});

test('relay: the app gets YouTube comments with platform=youtube (TikTok untouched)', async () => {
  const { fetchFn } = fakeApi();
  const srv = await startServer({ port: 0, token: 't', createConnection: makeFactory(), events: EVENTS,
    createYouTube: target => new YouTubeChatConnection(target, { apiKey: 'KEY', fetchFn, minDelay: 5, maxDelay: 20 }) });
  const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws?platform=youtube&token=t&user=${encodeURIComponent('https://youtu.be/VIDEO123456')}`);
  const msgs = [];
  ws.on('message', m => msgs.push(JSON.parse(String(m))));
  await wait(400);
  ws.close(); srv.close();
  assert.ok(msgs.some(m => m.t === 'status' && m.state === 'connected'), 'connected');
  const chats = msgs.filter(m => m.t === 'chat');
  assert.deepEqual(chats.map(m => [m.n, m.c]), [['Salma', 'العب'], ['Hamza', 'نعم']]);
  assert.equal(chats[0].u, 'UCsalma');
  assert.ok(msgs.some(m => m.t === 'viewers' && m.n === 42));
});

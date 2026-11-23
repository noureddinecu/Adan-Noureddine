/**
 * YouTube LIVE chat → the same events as a TikTok connection (so the relay and the games work unchanged).
 *
 * Uses the OFFICIAL YouTube Data API v3 with the host's own free API key (env YT_API_KEY):
 *   1. the live video: from the link the host types (videos.list, 1 unit) — or from a @handle
 *      (channels.list once, then playlistItems + videos.list = 2 units; search.list 100 units only as a rare fallback)
 *   2. its activeLiveChatId (videos.list liveStreamingDetails)
 *   3. liveChat/messages polled with the interval YouTube asks for (5 units per call)
 * The free quota is 10 000 units a day ≈ 2 000 polls ≈ 3 hours of live per day.
 *
 *   new YouTubeChatConnection('https://youtube.com/watch?v=ID' | 'https://youtu.be/ID' | '/live/ID' | 'ID' | '@handle', { apiKey })
 *   events: 'chat' {content, user:{displayId, nickname, avatarThumb:{urlList}}, common:{msgId}},
 *           'viewers' {viewerCount}, 'end', 'disconnected', 'error'
 */
import { EventEmitter } from 'node:events';

const API = 'https://www.googleapis.com/youtube/v3/';
const channelOf = new Map();   // @handle → {id, uploads} (asked once: the handle never changes)
const searchedAt = new Map();  // @handle → last search.list time

/** what the host typed → {videoId} or {handle} */
export function parseYouTubeTarget(raw) {
  const s = String(raw || '').trim();
  let m = s.match(/(?:v=|youtu\.be\/|\/live\/|\/shorts\/|\/embed\/)([A-Za-z0-9_-]{11})/);
  if (m) return { videoId: m[1] };
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return { videoId: s };
  m = s.match(/@([A-Za-z0-9._-]{2,60})/);
  if (m) return { handle: m[1] };
  if (/^[A-Za-z0-9._-]{2,60}$/.test(s)) return { handle: s };
  return null;
}

export class YouTubeChatConnection extends EventEmitter {
  constructor(target, { apiKey = process.env.YT_API_KEY || '', fetchFn = (...a) => fetch(...a), minDelay = 2000, maxDelay = 10000 } = {}) {
    super();
    this.target = target; this.key = apiKey; this.fetch = fetchFn; this.minDelay = minDelay; this.maxDelay = maxDelay;
    this.stopped = false; this.timer = null; this.fails = 0; this.pageToken = '';
  }

  async api(path, params) {
    const q = new URLSearchParams({ ...params, key: this.key });
    const r = await this.fetch(API + path + '?' + q, { headers: { Accept: 'application/json' } });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      const reason = d.error && ((d.error.errors && d.error.errors[0] && d.error.errors[0].reason) || d.error.message);
      const e = new Error('YouTube API: ' + (reason || r.status)); e.reason = reason; e.status = r.status; throw e;
    }
    return d;
  }

  async connect() {
    if (!this.key) throw new Error('YT_API_KEY is missing on the server (Render → Environment)');
    const t = parseYouTubeTarget(this.target);
    if (!t) throw new Error('bad YouTube link');
    let videoId = t.videoId;
    if (!videoId) {
      const hk = t.handle.toLowerCase();
      let ch = channelOf.get(hk);
      if (!ch) {
        const r = await this.api('channels', { part: 'id,contentDetails', forHandle: '@' + t.handle });
        const it = r.items && r.items[0];
        if (it) { ch = { id: it.id, uploads: it.contentDetails && it.contentDetails.relatedPlaylists && it.contentDetails.relatedPlaylists.uploads }; channelOf.set(hk, ch); }
      }
      if (!ch) throw new Error('YouTube channel @' + t.handle + ' not found');
      // cheap way (2 units): a live broadcast is the newest item of the channel's uploads list
      if (ch.uploads) {
        const pl = await this.api('playlistItems', { part: 'contentDetails', playlistId: ch.uploads, maxResults: '5' });
        const ids = (pl.items || []).map(x => x.contentDetails && x.contentDetails.videoId).filter(Boolean);
        if (ids.length) {
          const vs = await this.api('videos', { part: 'liveStreamingDetails', id: ids.join(',') });
          const live = (vs.items || []).find(v => v.liveStreamingDetails && v.liveStreamingDetails.activeLiveChatId && !v.liveStreamingDetails.actualEndTime);
          if (live) videoId = live.id;
        }
      }
      // expensive way (100 units), at most once every 10 minutes per channel
      if (!videoId && Date.now() - (searchedAt.get(hk) || 0) > 600000) {
        searchedAt.set(hk, Date.now());
        try {
          const sr = await this.api('search', { part: 'id', channelId: ch.id, eventType: 'live', type: 'video', maxResults: '1' });
          videoId = sr.items && sr.items[0] && sr.items[0].id && sr.items[0].id.videoId;
        } catch (e) { if (e.reason === 'keyInvalid') throw e; /* rate limit on search: treat as «not live yet» */ }
      }
    }
    if (!videoId) { const e = new Error('YouTube channel is not live (offline)'); e.name = 'UserOfflineError'; throw e; }
    const v = await this.api('videos', { part: 'liveStreamingDetails', id: videoId });
    const det = v.items && v.items[0] && v.items[0].liveStreamingDetails;
    this.chatId = det && det.activeLiveChatId;
    if (!this.chatId) { const e = new Error('this YouTube video is not live now, or its chat is off (offline)'); e.name = 'UserOfflineError'; throw e; }
    this.videoId = videoId;
    if (det.concurrentViewers) this.emit('viewers', { viewerCount: Number(det.concurrentViewers) });
    this.first = true;
    this.poll();
  }

  async poll() {
    if (this.stopped) return;
    let delay = this.maxDelay;
    try {
      const d = await this.api('liveChat/messages', { liveChatId: this.chatId, part: 'snippet,authorDetails', maxResults: '200', ...(this.pageToken ? { pageToken: this.pageToken } : {}) });
      this.pageToken = d.nextPageToken || this.pageToken;
      delay = Math.max(this.minDelay, Math.min(this.maxDelay, Number(d.pollingIntervalMillis) || 5000));
      if (!this.first) {
        for (const m of d.items || []) {
          const sn = m.snippet || {}, au = m.authorDetails || {};
          if (sn.type && sn.type !== 'textMessageEvent' && sn.type !== 'superChatEvent') continue;
          const text = (sn.textMessageDetails && sn.textMessageDetails.messageText) || sn.displayMessage || '';
          this.emit('chat', {
            content: text,
            user: { displayId: au.channelId || '', nickname: au.displayName || '', avatarThumb: { urlList: au.profileImageUrl ? [au.profileImageUrl] : [] } },
            common: { msgId: m.id }
          });
        }
      }
      this.first = false;   // the first page is the history before the game connected: not sent
      this.fails = 0;
      if (d.offlineAt) { this.stopped = true; this.emit('end'); return; }
    } catch (e) {
      this.emit('error', e);
      if (e.reason === 'liveChatEnded' || e.reason === 'liveChatNotFound' || e.reason === 'liveChatDisabled') { this.stopped = true; this.emit('end'); return; }
      if (e.reason === 'quotaExceeded' || e.reason === 'keyInvalid' || e.reason === 'forbidden') { this.stopped = true; this.emit('disconnected'); return; }
      if (++this.fails >= 6) { this.stopped = true; this.emit('disconnected'); return; }
      delay = 4000;
    }
    this.timer = setTimeout(() => this.poll(), delay);
  }

  disconnect() { this.stopped = true; clearTimeout(this.timer); }
}

export const YT_EVENTS = { CHAT: 'chat', ROOM_USER: 'viewers', STREAM_END: 'end', DISCONNECTED: 'disconnected', ERROR: 'error' };

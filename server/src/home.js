/**
 * The public front page of the server (GET /): a «صح أم خطأ» status page.
 * Self-contained (no outside fonts or scripts), RTL Arabic, works on phones and computers.
 * It shows NO secret: only the version, the number of connected lives, the uptime and two on/off facts.
 * The numbers refresh every 15 seconds from /health.
 */
export function homePage({ version, rooms, auth, awake, startedAt }) {
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<meta name="theme-color" content="#0a0720">
<title>صح أم خطأ — خادم البث المباشر</title>
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#0a0720"/><path d="M14 33l8 8 14-17" stroke="#22e39a" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M40 26l12 12M52 26L40 38" stroke="#ff3d71" stroke-width="6" stroke-linecap="round"/></svg>')}">
<style>
:root{--bg:#0a0720;--bg2:#120c33;--card:rgba(255,255,255,.045);--line:rgba(255,255,255,.09);--txt:#f4f1ff;--mut:#a59fc9;
--yes:#22e39a;--no:#ff3d71;--acc:#a970ff;--cy:#25d7ff;--gold:#ffd23a}
*{box-sizing:border-box;margin:0}
html{scroll-behavior:smooth}
html{background:var(--bg)}
body{min-height:100vh;background:transparent;color:var(--txt);font-family:"Segoe UI",Tahoma,"Noto Sans Arabic",system-ui,sans-serif;line-height:1.6;overflow-x:hidden}
.bg{position:fixed;inset:0;z-index:-1;background:
 radial-gradient(60vw 60vw at 85% -10%,rgba(169,112,255,.28),transparent 60%),
 radial-gradient(50vw 50vw at -10% 110%,rgba(37,215,255,.18),transparent 60%),
 linear-gradient(180deg,var(--bg),var(--bg2))}
.bg:after{content:"";position:absolute;inset:0;background-image:linear-gradient(rgba(255,255,255,.035) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.035) 1px,transparent 1px);background-size:44px 44px;mask-image:radial-gradient(circle at 50% 30%,#000 0,transparent 75%)}
.wrap{max-width:1040px;margin:0 auto;padding:0 20px}
nav{display:flex;align-items:center;justify-content:space-between;padding:22px 0}
.brand{display:flex;align-items:center;gap:12px;font-weight:800;font-size:20px}
.mark{display:flex;gap:4px}.mark i{width:30px;height:30px;border-radius:9px;display:grid;place-items:center;font-style:normal;font-weight:900;font-size:16px}
.mark .y{background:rgba(34,227,154,.15);color:var(--yes);box-shadow:inset 0 0 0 2px var(--yes)}
.mark .n{background:rgba(255,61,113,.15);color:var(--no);box-shadow:inset 0 0 0 2px var(--no)}
.brand b{color:var(--acc)}
.pill{display:inline-flex;align-items:center;gap:8px;padding:7px 14px;border-radius:99px;background:rgba(34,227,154,.12);color:var(--yes);font-weight:700;font-size:14px;box-shadow:inset 0 0 0 1px rgba(34,227,154,.35)}
.pill.off{background:rgba(255,61,113,.12);color:var(--no);box-shadow:inset 0 0 0 1px rgba(255,61,113,.35)}
.dot{width:9px;height:9px;border-radius:50%;background:currentColor;animation:pulse 1.8s infinite}
@keyframes pulse{0%{box-shadow:0 0 0 0 currentColor}70%{box-shadow:0 0 0 9px transparent}100%{box-shadow:0 0 0 0 transparent}}
.hero{text-align:center;padding:42px 0 26px}
.tiles{display:flex;justify-content:center;gap:18px;margin-bottom:28px;perspective:600px}
.tile{width:92px;height:92px;border-radius:24px;display:grid;place-items:center;animation:float 4s ease-in-out infinite}
.tile svg{width:46px;height:46px}
.tile.y{background:linear-gradient(145deg,rgba(34,227,154,.25),rgba(34,227,154,.05));box-shadow:0 0 0 2px var(--yes),0 18px 50px -10px rgba(34,227,154,.55);transform:rotateY(12deg)}
.tile.n{background:linear-gradient(145deg,rgba(255,61,113,.25),rgba(255,61,113,.05));box-shadow:0 0 0 2px var(--no),0 18px 50px -10px rgba(255,61,113,.55);transform:rotateY(-12deg);animation-delay:-2s}
@keyframes float{50%{translate:0 -10px}}
h1{font-size:clamp(34px,6vw,58px);line-height:1.15;font-weight:900;letter-spacing:-.5px}
h1 .g{background:linear-gradient(90deg,var(--yes),var(--cy),var(--acc),var(--no));-webkit-background-clip:text;background-clip:text;color:transparent}
.lead{color:var(--mut);font-size:clamp(16px,2.2vw,19px);margin:14px auto 0;max-width:620px}
.flow{display:flex;align-items:center;justify-content:center;gap:0;margin:34px auto 0;max-width:720px}
.node{flex:0 0 auto;display:flex;flex-direction:column;align-items:center;gap:8px;font-size:14px;color:var(--mut);font-weight:600}
.node i{width:62px;height:62px;border-radius:18px;display:grid;place-items:center;font-style:normal;font-size:26px;background:var(--card);box-shadow:inset 0 0 0 1px var(--line)}
.node.mid i{background:linear-gradient(145deg,rgba(169,112,255,.35),rgba(37,215,255,.18));box-shadow:inset 0 0 0 1px rgba(169,112,255,.6),0 10px 40px -8px rgba(169,112,255,.6)}
.wire{flex:1;height:2px;margin:0 10px 26px;background:linear-gradient(90deg,transparent,var(--line),transparent);position:relative;overflow:hidden;min-width:40px}
.wire:after{content:"";position:absolute;top:-2px;width:26px;height:6px;border-radius:6px;background:var(--cy);box-shadow:0 0 12px var(--cy);animation:run 2.2s linear infinite}
.wire.b:after{animation-delay:-1.1s;background:var(--acc);box-shadow:0 0 12px var(--acc)}
@keyframes run{from{right:-30px}to{right:110%}}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin:38px 0 14px}
.card{background:var(--card);border-radius:18px;padding:18px 18px 16px;box-shadow:inset 0 0 0 1px var(--line);backdrop-filter:blur(8px)}
.card .k{color:var(--mut);font-size:13px;font-weight:600;display:flex;align-items:center;gap:7px}
.card .v{font-size:26px;font-weight:800;margin-top:6px;font-variant-numeric:tabular-nums;direction:ltr;text-align:right}
.card .v.ok{color:var(--yes)}
#sUp{direction:rtl}#sUp small{font-size:15px;font-weight:700;color:var(--mut)}
.badges{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin-bottom:46px}
.badge{display:inline-flex;align-items:center;gap:8px;padding:9px 15px;border-radius:12px;background:var(--card);box-shadow:inset 0 0 0 1px var(--line);font-size:14px;color:var(--mut)}
.badge b{color:var(--txt)}.badge .on{color:var(--yes)}.badge .no{color:var(--no)}
h2{font-size:24px;font-weight:800;text-align:center;margin-bottom:18px}
.steps{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-bottom:46px}
.step{position:relative;padding:22px 20px;border-radius:18px;background:var(--card);box-shadow:inset 0 0 0 1px var(--line)}
.step .n{position:absolute;top:16px;left:16px;font-size:44px;font-weight:900;line-height:1;color:rgba(255,255,255,.06)}
.step .ic{font-size:28px}.step h3{font-size:17px;margin:10px 0 6px}.step p{color:var(--mut);font-size:14.5px}
footer{border-top:1px solid var(--line);padding:22px 0 30px;color:var(--mut);font-size:13px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px}
@media (max-width:820px){.grid{grid-template-columns:repeat(2,1fr)}.steps{grid-template-columns:1fr}}
@media (max-width:480px){.tile{width:76px;height:76px}.node i{width:52px;height:52px;font-size:22px}.node{font-size:12px}.wire{margin:0 6px 22px;min-width:24px}.card .v{font-size:22px}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
</style></head><body><div class="bg"></div>
<div class="wrap">
<nav><div class="brand"><span class="mark"><i class="y">✓</i><i class="n">✗</i></span>صح <b>أم</b> خطأ</div>
<span class="pill" id="pill"><i class="dot"></i><span id="pillTxt">الخادم يعمل</span></span></nav>

<section class="hero">
<div class="tiles">
<div class="tile y"><svg viewBox="0 0 48 48"><path d="M10 25l9 9 19-21" stroke="#22e39a" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
<div class="tile n"><svg viewBox="0 0 48 48"><path d="M13 13l22 22M35 13L13 35" stroke="#ff3d71" stroke-width="6" stroke-linecap="round"/></svg></div>
</div>
<h1>خادم <span class="g">البث المباشر</span></h1>
<p class="lead">ينقل تعليقات المشاهدين من بث TikTok LIVE إلى لعبة «صح أم خطأ» في لحظتها، ليشارك الجميع ويجيبوا مباشرة.</p>
<div class="flow">
<div class="node"><i>🎥</i>بث TikTok</div><div class="wire"></div>
<div class="node mid"><i>⚡</i>الخادم</div><div class="wire b"></div>
<div class="node"><i>🎮</i>اللعبة</div>
</div>
</section>

<section class="grid">
<div class="card"><div class="k">🟢 الحالة</div><div class="v ok" id="sState">يعمل</div></div>
<div class="card"><div class="k">⏱️ مدة التشغيل</div><div class="v" id="sUp">—</div></div>
<div class="card"><div class="k">📡 البثوث المتصلة</div><div class="v" id="sRooms">${rooms}</div></div>
<div class="card"><div class="k">🏷️ الإصدار</div><div class="v" id="sVer">${version}</div></div>
</section>
<div class="badges">
<span class="badge">🔒 الحماية بالرمز السري: <b class="${auth ? 'on' : 'no'}">${auth ? 'مفعّلة' : 'غير مفعّلة'}</b></span>
<span class="badge">☀️ البقاء مستيقظاً: <b class="${awake ? 'on' : 'no'}">${awake ? 'مفعّل' : 'غير مفعّل'}</b></span>
<span class="badge">🕒 آخر تحديث: <b id="sAt">—</b></span>
</div>

<h2>كيف يعمل؟</h2>
<section class="steps">
<div class="step"><span class="n">1</span><div class="ic">💬</div><h3>المشاهدون يكتبون</h3><p>يكتبون «العب» للدخول، ثم «نعم» أو «لا» للإجابة في تعليقات البث.</p></div>
<div class="step"><span class="n">2</span><div class="ic">⚡</div><h3>الخادم ينقل</h3><p>يقرأ التعليقات فوراً ويرسلها إلى اللعبة عبر اتصال آمن محمي برمز سري.</p></div>
<div class="step"><span class="n">3</span><div class="ic">🏆</div><h3>اللعبة تحسم</h3><p>من يخطئ يسقط، ومن يبقى حتى النهاية يتوّج بطلاً أمام الجميع.</p></div>
</section>

<footer><span>© ${new Date().getFullYear()} صح أم خطأ · خادم البث المباشر</span><span>الإصدار <b id="fVer">${version}</b></span></footer>
</div>
<script>
(function(){
  var started=${Number(startedAt) || 0};
  function two(n){return n<10?'0'+n:''+n}
  function up(){if(!started)return;var s=Math.max(0,Math.floor((Date.now()-started)/1000)),d=Math.floor(s/86400),h=Math.floor(s%86400/3600),m=Math.floor(s%3600/60);
    var t='<span dir="ltr">'+two(h)+':'+two(m)+':'+two(s%60)+'</span>';
    document.getElementById('sUp').innerHTML=(d?'<small>'+(d===1?'يوم واحد':d===2?'يومان':d+' '+(d<=10?'أيام':'يوماً'))+' · </small>':'')+t}
  function now(){var t=new Date();document.getElementById('sAt').textContent=two(t.getHours())+':'+two(t.getMinutes())+':'+two(t.getSeconds())}
  function off(){var p=document.getElementById('pill');p.classList.add('off');document.getElementById('pillTxt').textContent='لا يستجيب';var s=document.getElementById('sState');s.textContent='متوقف';s.classList.remove('ok')}
  function load(){fetch('/health',{cache:'no-store'}).then(function(r){return r.json()}).then(function(d){
    document.getElementById('pill').classList.remove('off');document.getElementById('pillTxt').textContent='الخادم يعمل';
    var s=document.getElementById('sState');s.textContent='يعمل';s.classList.add('ok');
    document.getElementById('sRooms').textContent=d.rooms;document.getElementById('sVer').textContent=d.version;document.getElementById('fVer').textContent=d.version;
    if(d.startedAt)started=d.startedAt;now()}).catch(off)}
  up();now();setInterval(up,1000);setInterval(load,15000);
})();
</script></body></html>`;
}

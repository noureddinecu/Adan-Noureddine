/**
 * The public front page of the server (GET /): a «صح أم خطأ» status page.
 * Self-contained (no outside fonts or scripts), RTL Arabic, works on phones and computers.
 * It shows NO secret: only the version, connected lives/devices count, uptime, latency and on/off facts.
 * The numbers refresh every 15 seconds from /health.
 */
export function homePage({ version, rooms, live = 0, clients = 0, auth, awake, startedAt }) {
  const isLive = Number(live) > 0 || Number(rooms) > 0;
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<meta name="theme-color" content="#0a0720">
<title>صح أم خطأ — خادم البث المباشر</title>
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#0a0720"/><path d="M14 33l8 8 14-17" stroke="#22e39a" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M40 26l12 12M52 26L40 38" stroke="#ff3d71" stroke-width="6" stroke-linecap="round"/></svg>')}">
<style>
:root{--bg:#0a0720;--bg2:#120c33;--card:rgba(255,255,255,.048);--card2:rgba(255,255,255,.08);--line:rgba(255,255,255,.1);--txt:#f4f1ff;--mut:#a7a0cc;
--yes:#22e39a;--no:#ff3d71;--acc:#a970ff;--cy:#25d7ff;--gold:#ffb830}
*{box-sizing:border-box;margin:0}
html{scroll-behavior:smooth;background:var(--bg)}
body{min-height:100vh;background:transparent;color:var(--txt);font-family:"Tajawal","Cairo","IBM Plex Sans Arabic","Noto Sans Arabic","Segoe UI",Tahoma,system-ui,sans-serif;line-height:1.6;overflow-x:hidden}
.bg{position:fixed;inset:0;z-index:-1;background:
 radial-gradient(60vw 60vw at 85% -10%,rgba(169,112,255,.28),transparent 60%),
 radial-gradient(50vw 50vw at -10% 110%,rgba(37,215,255,.18),transparent 60%),
 linear-gradient(180deg,var(--bg),var(--bg2))}
.bg:after{content:"";position:absolute;inset:0;background-image:linear-gradient(rgba(255,255,255,.035) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.035) 1px,transparent 1px);background-size:44px 44px;mask-image:radial-gradient(circle at 50% 30%,#000 0,transparent 75%)}
.wrap{max-width:1040px;margin:0 auto;padding:0 20px}
nav{display:flex;align-items:center;justify-content:space-between;padding:16px 0}
.brand{display:flex;align-items:center;gap:12px;font-weight:800;font-size:20px}
.mark{display:flex;gap:4px}.mark i{width:30px;height:30px;border-radius:9px;display:grid;place-items:center;font-style:normal;font-weight:900;font-size:16px}
.mark .y{background:rgba(34,227,154,.15);color:var(--yes);box-shadow:inset 0 0 0 2px var(--yes)}
.mark .n{background:rgba(255,61,113,.15);color:var(--no);box-shadow:inset 0 0 0 2px var(--no)}
.brand b{color:var(--acc)}
.pill{display:inline-flex;align-items:center;gap:8px;padding:7px 14px;border-radius:99px;background:rgba(34,227,154,.12);color:var(--yes);font-weight:700;font-size:14px;box-shadow:inset 0 0 0 1px rgba(34,227,154,.35);transition:background .25s,color .25s,box-shadow .25s}
.pill.warn{background:rgba(255,184,48,.14);color:var(--gold);box-shadow:inset 0 0 0 1px rgba(255,184,48,.4)}
.pill.off{background:rgba(255,61,113,.14);color:var(--no);box-shadow:inset 0 0 0 1px rgba(255,61,113,.4)}
.dot{width:9px;height:9px;border-radius:50%;background:currentColor;animation:pulse 1.8s infinite}
@keyframes pulse{0%{box-shadow:0 0 0 0 currentColor}70%{box-shadow:0 0 0 9px transparent}100%{box-shadow:0 0 0 0 transparent}}
.hero{text-align:center;padding:20px 0 14px}
.tiles{display:flex;justify-content:center;gap:16px;margin-bottom:18px;perspective:600px}
.tile{width:78px;height:78px;border-radius:22px;display:grid;place-items:center;animation:float 4s ease-in-out infinite}
.tile svg{width:40px;height:40px}
.tile.y{background:linear-gradient(145deg,rgba(34,227,154,.25),rgba(34,227,154,.05));box-shadow:0 0 0 2px var(--yes),0 16px 42px -10px rgba(34,227,154,.55);transform:rotateY(12deg)}
.tile.n{background:linear-gradient(145deg,rgba(255,61,113,.25),rgba(255,61,113,.05));box-shadow:0 0 0 2px var(--no),0 16px 42px -10px rgba(255,61,113,.55);transform:rotateY(-12deg);animation-delay:-2s}
@keyframes float{50%{translate:0 -8px}}
h1{font-size:clamp(32px,5.5vw,52px);line-height:1.15;font-weight:900;letter-spacing:-.4px}
h1 .g{background:linear-gradient(90deg,var(--yes),var(--cy),var(--acc),var(--no));-webkit-background-clip:text;background-clip:text;color:transparent}
.lead{color:var(--mut);font-size:clamp(15px,2vw,18px);margin:10px auto 0;max-width:600px}
.actions{display:flex;flex-wrap:wrap;justify-content:center;gap:10px;margin:18px auto 0}
.btn{appearance:none;border:0;cursor:pointer;display:inline-flex;align-items:center;gap:8px;padding:10px 16px;border-radius:13px;font-family:inherit;font-size:14.5px;font-weight:700;color:var(--txt);background:var(--card);box-shadow:inset 0 0 0 1px var(--line);transition:transform .15s,background .2s,box-shadow .2s}
.btn:hover{background:var(--card2);box-shadow:inset 0 0 0 1px rgba(169,112,255,.55);transform:translateY(-1px)}
.btn:active{transform:translateY(0)}
.btn.primary{background:linear-gradient(135deg,rgba(34,227,154,.2),rgba(37,215,255,.16));box-shadow:inset 0 0 0 1px rgba(34,227,154,.5)}
.btn.primary:hover{box-shadow:inset 0 0 0 1px var(--yes),0 8px 24px -10px rgba(34,227,154,.55)}
.btn.done{background:rgba(34,227,154,.22);color:var(--yes);box-shadow:inset 0 0 0 1px var(--yes)}
.btn:disabled{opacity:.6;cursor:wait}
.flow{display:flex;align-items:center;justify-content:center;gap:0;margin:22px auto 0;max-width:700px}
.node{flex:0 0 auto;display:flex;flex-direction:column;align-items:center;gap:7px;font-size:13.5px;color:var(--mut);font-weight:600}
.node i{width:56px;height:56px;border-radius:16px;display:grid;place-items:center;font-style:normal;font-size:24px;background:var(--card);box-shadow:inset 0 0 0 1px var(--line)}
.node.mid i{background:linear-gradient(145deg,rgba(169,112,255,.35),rgba(37,215,255,.18));box-shadow:inset 0 0 0 1px rgba(169,112,255,.6),0 10px 36px -8px rgba(169,112,255,.6)}
.wire{flex:1;height:2px;margin:0 10px 24px;background:linear-gradient(90deg,transparent,var(--line),transparent);position:relative;overflow:hidden;min-width:40px}
.wire:after{content:"";position:absolute;top:-2px;width:26px;height:6px;border-radius:6px;background:var(--cy);box-shadow:0 0 12px var(--cy);animation:run 2.2s linear infinite}
.wire.b:after{animation-delay:-1.1s;background:var(--acc);box-shadow:0 0 12px var(--acc)}
@keyframes run{from{right:-30px}to{right:110%}}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:22px 0 12px}
.card{background:var(--card);border-radius:18px;padding:16px 16px 14px;box-shadow:inset 0 0 0 1px var(--line);backdrop-filter:blur(8px);transition:box-shadow .25s}
.card.live{box-shadow:inset 0 0 0 1px rgba(34,227,154,.55),0 10px 30px -14px rgba(34,227,154,.45)}
.card .k{color:var(--mut);font-size:13px;font-weight:700;display:flex;align-items:center;gap:7px}
.card .v{font-size:25px;font-weight:800;margin-top:5px;font-variant-numeric:tabular-nums;direction:ltr;text-align:right}
.card .v.ok{color:var(--yes)}
.card .v.warn{color:var(--gold)}
.card .v.off{color:var(--no)}
.card .sub{margin-top:4px;font-size:12.5px;color:var(--mut);min-height:19px}
.card .sub.live{color:var(--yes);font-weight:700}
#sUp{direction:rtl}#sUp small{font-size:14px;font-weight:700;color:var(--mut)}
#sRooms{direction:rtl;text-align:right}
.badges{display:flex;flex-wrap:wrap;gap:9px;justify-content:center;margin-bottom:26px}
.badge{display:inline-flex;align-items:center;gap:7px;padding:8px 14px;border-radius:12px;background:var(--card);box-shadow:inset 0 0 0 1px var(--line);font-size:13.5px;color:var(--mut)}
.badge b{color:var(--txt)}.badge .on{color:var(--yes)}.badge .warn{color:var(--gold)}.badge .no{color:var(--no)}
.alert{display:none;align-items:center;justify-content:center;gap:12px;flex-wrap:wrap;margin:0 auto 16px;padding:11px 16px;border-radius:14px;background:rgba(255,184,48,.12);box-shadow:inset 0 0 0 1px rgba(255,184,48,.4);color:var(--gold);font-size:14px;font-weight:700;max-width:640px}
.alert.show{display:flex}
.alert .btn{padding:6px 12px;font-size:13px}
h2{font-size:22px;font-weight:800;text-align:center;margin:28px 0 16px}
.steps{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-bottom:38px}
.step{position:relative;padding:20px 18px;border-radius:18px;background:var(--card);box-shadow:inset 0 0 0 1px var(--line)}
.step .n{position:absolute;top:14px;left:16px;font-size:42px;font-weight:900;line-height:1;color:rgba(255,255,255,.1)}
.step .ic{font-size:26px}.step h3{font-size:16.5px;margin:8px 0 6px}.step p{color:var(--mut);font-size:14px}
footer{border-top:1px solid var(--line);padding:18px 0 26px;color:var(--mut);font-size:13px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px}
.modal-bg{position:fixed;inset:0;z-index:50;display:none;align-items:center;justify-content:center;padding:16px;background:rgba(6,4,18,.72);backdrop-filter:blur(6px)}
.modal-bg.open{display:flex}
.modal{width:100%;max-width:480px;background:#140e36;border-radius:22px;padding:22px 20px;box-shadow:0 24px 64px rgba(0,0,0,.6),inset 0 0 0 1px rgba(169,112,255,.35)}
.modal-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px}
.modal-head h3{font-size:19px;font-weight:800}
.close-btn{appearance:none;border:0;width:34px;height:34px;border-radius:10px;background:var(--card);color:var(--txt);font-size:18px;cursor:pointer;display:grid;place-items:center}
.close-btn:hover{background:var(--card2)}
.check-list{list-style:none;padding:0;display:grid;gap:10px}
.check-list li{display:flex;gap:12px;align-items:flex-start;padding:12px;border-radius:14px;background:var(--card);box-shadow:inset 0 0 0 1px var(--line)}
.check-list .num{flex:0 0 28px;height:28px;border-radius:9px;background:rgba(34,227,154,.16);color:var(--yes);display:grid;place-items:center;font-weight:900;font-size:14px}
.check-list strong{display:block;font-size:15px;margin-bottom:2px}
.check-list span{display:block;font-size:13.5px;color:var(--mut)}
.modal-tip{margin-top:14px;padding:10px 12px;border-radius:12px;background:rgba(37,215,255,.1);color:var(--cy);font-size:13px;text-align:center}
@media (max-width:820px){.grid{grid-template-columns:repeat(2,1fr)}.steps{grid-template-columns:1fr}}
@media (max-width:480px){.tile{width:68px;height:68px}.node i{width:50px;height:50px;font-size:21px}.node{font-size:12px}.wire{margin:0 6px 20px;min-width:22px}.card .v{font-size:21px}.btn{font-size:13.5px;padding:9px 13px}}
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
<div class="actions">
<button type="button" class="btn primary" id="copyBtn">📋 نسخ رابط الخادم</button>
<button type="button" class="btn" id="pingBtn">⚡ فحص السرعة الآن</button>
<button type="button" class="btn" id="guideBtn">📝 تذكير قبل البث</button>
</div>
<div class="flow">
<div class="node"><i>🎥</i>بث TikTok</div><div class="wire"></div>
<div class="node mid"><i>⚡</i>الخادم</div><div class="wire b"></div>
<div class="node"><i>🎮</i>اللعبة</div>
</div>
</section>

<div class="alert" id="netAlert" role="alert">
<span>⚠️ تعذّر الاتصال بالخادم حالياً — قد يكون في لحظة إعادة تشغيل.</span>
<button type="button" class="btn" id="retryBtn">🔄 إعادة المحاولة</button>
</div>

<section class="grid">
<div class="card"><div class="k">🟢 الحالة</div><div class="v ok" id="sState">يعمل</div><div class="sub" id="sStateSub">جاهز لاستقبال البث</div></div>
<div class="card"><div class="k">⏱️ مدة التشغيل</div><div class="v" id="sUp">—</div><div class="sub">متواصل بدون توقف</div></div>
<div class="card${isLive ? ' live' : ''}" id="roomsCard"><div class="k">📡 البثوث المتصلة</div><div class="v${isLive ? ' ok' : ''}" id="sRooms">${isLive ? 'مباشر الآن' : rooms}</div><div class="sub${isLive ? ' live' : ''}" id="sRoomsSub">${isLive ? `${rooms} بث · ${clients} جهاز متصل` : (clients ? `${clients} جهاز متصل` : 'لا يوجد بث متصل حالياً')}</div></div>
<div class="card"><div class="k">🏷️ الإصدار</div><div class="v" id="sVer">${version}</div><div class="sub">تحديث تلقائي كل 15 ثانية</div></div>
</section>
<div class="badges">
<span class="badge">⚡ سرعة الاستجابة: <b id="sPing">—</b></span>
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

<div class="modal-bg" id="guideModal" aria-hidden="true">
<div class="modal" role="dialog" aria-modal="true" aria-labelledby="guideTitle">
<div class="modal-head"><h3 id="guideTitle">📝 تذكير سريع قبل البث</h3><button type="button" class="close-btn" id="closeGuide" aria-label="إغلاق">✕</button></div>
<ol class="check-list">
<li><span class="num">1</span><div><strong>افتح البث المباشر أولاً</strong><span>ابدأ البث على TikTok من الهاتف أو الحاسوب قبل ربط اللعبة حتى يلتقط الخادم التعليقات مباشرة.</span></div></li>
<li><span class="num">2</span><div><strong>تأكد من إعدادات اللعبة</strong><span>تحقق من اسم الحساب، رابط الخادم (يمكن نسخه بالزر بالأعلى)، والرمز السري داخل إعدادات اللعبة.</span></div></li>
<li><span class="num">3</span><div><strong>حدّث نافذة اللعبة وابدأ</strong><span>على الحاسوب، اضغط تحديث على مصدر المتصفح بعد تشغيل البث، ثم استمتع بالجولات مع المشاهدين.</span></div></li>
</ol>
<div class="modal-tip">💡 قبل الانطلاق، تأكد أن الشارة الخضراء «الخادم يعمل» مفعّلة وسرعة الاستجابة جيدة.</div>
</div>
</div>

<script>
(function(){
  var started=${Number(startedAt) || 0};
  var copyTimer=null;
  function two(n){return n<10?'0'+n:''+n}
  function up(){if(!started)return;var s=Math.max(0,Math.floor((Date.now()-started)/1000)),d=Math.floor(s/86400),h=Math.floor(s%86400/3600),m=Math.floor(s%3600/60);
    var t='<span dir="ltr">'+two(h)+':'+two(m)+':'+two(s%60)+'</span>';
    document.getElementById('sUp').innerHTML=(d?'<small>'+(d===1?'يوم واحد':d===2?'يومان':d+' '+(d<=10?'أيام':'يوماً'))+' · </small>':'')+t}
  function now(){var t=new Date();document.getElementById('sAt').textContent=two(t.getHours())+':'+two(t.getMinutes())+':'+two(t.getSeconds())}
  function fmtDevices(n){n=Number(n)||0;return n===0?'لا توجد أجهزة متصلة':n===1?'جهاز واحد متصل':n===2?'جهازان متصلان':n+(n<=10?' أجهزة متصلة':' جهازاً متصلاً')}
  function fmtRooms(n){n=Number(n)||0;return n===1?'بث واحد':n===2?'بثّان':n+(n<=10?' بثوث':' بثاً')}
  function setPing(ms){
    var el=document.getElementById('sPing');
    if(ms==null){el.textContent='غير متاح';el.className='no';return}
    var lbl=ms<300?'سريع':ms<800?'متوسط':'بطيء';
    el.className=ms<300?'on':ms<800?'warn':'no';
    el.textContent=ms+' مللي ثانية · '+lbl;
  }
  function setRooms(rooms,live,clients){
    var card=document.getElementById('roomsCard'),val=document.getElementById('sRooms'),sub=document.getElementById('sRoomsSub');
    var active=(Number(live)||0)>0||(Number(rooms)||0)>0;
    card.classList.toggle('live',active);
    val.classList.toggle('ok',active);
    sub.classList.toggle('live',active);
    if(active){
      val.textContent='مباشر الآن';
      sub.textContent=fmtRooms(rooms)+' · '+fmtDevices(clients);
    }else{
      val.textContent='0';
      sub.textContent=(Number(clients)||0)>0?fmtDevices(clients):'لا يوجد بث متصل حالياً';
    }
  }
  function off(){
    var p=document.getElementById('pill');p.classList.remove('off');p.classList.add('warn');
    document.getElementById('pillTxt').textContent='يعاود الاتصال...';
    var s=document.getElementById('sState');s.textContent='غير متاح مؤقتاً';s.className='v warn';
    document.getElementById('sStateSub').textContent='جرب إعادة المحاولة بعد ثوانٍ';
    document.getElementById('netAlert').classList.add('show');
    setPing(null);
  }
  function load(manual){
    var btn=document.getElementById('pingBtn');
    if(manual&&btn){btn.disabled=true;btn.textContent='⏳ جارٍ الفحص...'}
    var t0=(window.performance&&performance.now)?performance.now():Date.now();
    fetch('/health',{cache:'no-store'}).then(function(r){if(!r.ok)throw new Error('http');return r.json()}).then(function(d){
      var t1=(window.performance&&performance.now)?performance.now():Date.now();
      var ms=Math.max(1,Math.round(t1-t0));
      var p=document.getElementById('pill');p.classList.remove('off','warn');
      document.getElementById('pillTxt').textContent='الخادم يعمل';
      var s=document.getElementById('sState');s.textContent='يعمل';s.className='v ok';
      document.getElementById('sStateSub').textContent='جاهز لاستقبال البث';
      document.getElementById('netAlert').classList.remove('show');
      setRooms(d.rooms,d.live,d.clients);
      document.getElementById('sVer').textContent=d.version;document.getElementById('fVer').textContent=d.version;
      if(d.startedAt)started=d.startedAt;
      setPing(ms);now();
    }).catch(off).finally(function(){
      if(manual&&btn){btn.disabled=false;btn.textContent='⚡ فحص السرعة الآن'}
    });
  }
  function copyText(text){
    if(navigator.clipboard&&navigator.clipboard.writeText)return navigator.clipboard.writeText(text);
    return new Promise(function(res,rej){
      var ta=document.createElement('textarea');ta.value=text;ta.style.position='fixed';ta.style.opacity='0';
      document.body.appendChild(ta);ta.select();
      try{document.execCommand('copy')?res():rej(new Error('copy'))}catch(e){rej(e)}
      finally{document.body.removeChild(ta)}
    });
  }
  document.getElementById('copyBtn').addEventListener('click',function(){
    var btn=this;
    copyText(window.location.origin).then(function(){
      btn.classList.add('done');btn.textContent='✓ تم نسخ الرابط';
      clearTimeout(copyTimer);copyTimer=setTimeout(function(){btn.classList.remove('done');btn.textContent='📋 نسخ رابط الخادم'},2000);
    }).catch(function(){
      btn.textContent=window.location.origin;
      clearTimeout(copyTimer);copyTimer=setTimeout(function(){btn.textContent='📋 نسخ رابط الخادم'},3500);
    });
  });
  document.getElementById('pingBtn').addEventListener('click',function(){load(true)});
  document.getElementById('retryBtn').addEventListener('click',function(){load(true)});
  var modal=document.getElementById('guideModal');
  function openModal(){modal.classList.add('open');modal.setAttribute('aria-hidden','false')}
  function closeModal(){modal.classList.remove('open');modal.setAttribute('aria-hidden','true')}
  document.getElementById('guideBtn').addEventListener('click',openModal);
  document.getElementById('closeGuide').addEventListener('click',closeModal);
  modal.addEventListener('click',function(e){if(e.target===modal)closeModal()});
  document.addEventListener('keydown',function(e){if(e.key==='Escape'&&modal.classList.contains('open'))closeModal()});
  up();now();load(false);setInterval(up,1000);setInterval(function(){load(false)},15000);
})();
</script></body></html>`;
}

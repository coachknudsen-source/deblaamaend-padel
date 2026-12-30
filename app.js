/* De Blå Mænd — padel. Vanilla JS, no build step. */
(() => {
'use strict';
const C = window.PADEL_CONFIG;
const TK = 'dbm-padel-token';
const $ = s => document.querySelector(s);

/* ---------------- state ---------------- */
const LAST = 'dbm-last-name'; // navnet der sidst loggede ind på enheden (ikke hemmeligt)
// Mandags Fjer: ?fjer giver badminton-loginsiden på enheden, ?padel skifter tilbage.
const BRAND = 'dbm-brand', QS = location.search;
if (/[?&]fjer\b/.test(QS)) localStorage.setItem(BRAND, 'fjer');
if (/[?&]padel\b/.test(QS) || (/[?&]logud\b/.test(QS) && !/[?&]fjer\b/.test(QS))) localStorage.removeItem(BRAND); // padel-delelinket ?logud giver padel-login
if (/[?&](fjer|padel)\b/.test(QS) && !/[?&]logud\b/.test(QS)) history.replaceState(null, '', location.pathname + location.hash);
const isFjer = () => localStorage.getItem(BRAND) === 'fjer';
// Delelink: ?logud rydder et evt. gemt login på enheden, så man altid starter på "Hvem er du?".
if (/[?&]logud\b/.test(QS)) { localStorage.removeItem(TK); localStorage.removeItem('dbm-cache'); localStorage.removeItem(LAST); history.replaceState(null, '', location.pathname + '#/login'); }
let token = localStorage.getItem(TK);
let D = null;          // server data
let loginErr = '', loginQ = null, trOpen = null;
let loginSel = null;   // chosen player on login
let LU = null;         // lineup editor state
let lastRoute = null;

/* ---------------- utils ---------------- */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const MON = ['jan','feb','mar','apr','maj','jun','jul','aug','sep','okt','nov','dec'];
const MONL = ['januar','februar','marts','april','maj','juni','juli','august','september','oktober','november','december'];
const WD = ['søn','man','tir','ons','tor','fre','lør'];
const WDL = ['søndag','mandag','tirsdag','onsdag','torsdag','fredag','lørdag'];
const dt = s => { const [y,m,d] = s.split('-').map(Number); return new Date(y, m-1, d); };
const today = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };
const daysTo = s => Math.round((dt(s) - today()) / 864e5);
const relDay = s => { const n = daysTo(s); return n === 0 ? 'i dag' : n === 1 ? 'i morgen' : n < 0 ? `for ${-n} dage siden` : n < 14 ? `om ${n} dage` : `om ${Math.round(n/7)} uger`; };
const longDate = s => { const d = dt(s); return `${WDL[d.getDay()]} ${d.getDate()}. ${MONL[d.getMonth()]}`; };
const STATUS = {ja:'Kan spille', maaske:'Måske', nej:'Kan ikke'};
const STATUS_SHORT = {ja:'Kan', maaske:'Måske', nej:'Kan ikke'};
const ini = n => { const w = String(n).trim().split(/\s+/); return (w[0][0] + (w[1] ? w[1][0] : (w[0][1] || ''))).toUpperCase(); };
const TONES = ['#0E1525','#2440E6','#1F7A52','#9A6A12','#A83440','#5B4BC4','#0F7490','#6B7180'];
// Avatarer (Henriks tegninger): players.avatar peger på assets/av/<avatar>.jpg. Spillerne har 1-10,
// gæster får g1-g10 første gang de spiller (sker i databasen). Uden avatar vises initialer.
// Badminton har ingen spillerbilleder (Henriks ønske), kun initialer.
const onBad = () => (!token && isFjer()) || !!D && ((location.hash || '').startsWith('#/badminton') || !hasPadel());
const avOf = p => !onBad() && p && (p.avatar || (D && D.players && (D.players.find(x => x.id === p.id) || {}).avatar)) || '';
const avImg = p => avOf(p) ? `<img src="assets/av/${esc(avOf(p))}.jpg?v=8" alt="" width="128" height="128" decoding="async">` : '';
// Til admin: gæster uden avatar, fordi alle gæste-avatarer er brugt.
const avNotice = () => isAdmin() && D && D.guests_no_av && D.guests_no_av.length ? `<div class="av-note" role="status"><b>Gæste-avatarerne er brugt op.</b> ${D.guests_no_av.map(esc).join(', ')} har ingen avatar endnu. Lav flere gæste-avatarer, så sætter Claude dem ind.</div>` : '';
const mono = (p, cls='') => p ? (avOf(p) ? `<span class="mono av ${cls}" aria-hidden="true">${avImg(p)}</span>` : `<span class="mono ${cls}" style="--c:${TONES[p.id % TONES.length]}" aria-hidden="true">${esc(ini(p.name))}</span>`) : '';
const person = (p, extra='') => `<span class="person"${extra}>${mono(p)}<span>${esc(p.name)}</span></span>`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

const courtArt = (stroke='#fff') => `<svg class="court-art" viewBox="0 0 400 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true" fill="none" stroke="${stroke}" stroke-width=".8" opacity=".5">
  <rect x="20" y="20" width="360" height="160" rx="2"/><line x1="200" y1="14" x2="200" y2="186" stroke-dasharray="2 3"/>
  <line x1="72" y1="20" x2="72" y2="180"/><line x1="328" y1="20" x2="328" y2="180"/><line x1="72" y1="100" x2="328" y2="100"/>
  <circle cx="290" cy="64" r="7" fill="#D7F25A" stroke="none" opacity=".9"/></svg>`;

/* ---------------- api ---------------- */
async function rpc(fn, args = {}) {
  const r = await fetch(`${C.url}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: {'apikey': C.key, 'Content-Type': 'application/json'}, body: JSON.stringify(args)
  });
  const txt = await r.text();
  let body = null; try { body = txt ? JSON.parse(txt) : null; } catch (_) {}
  if (!r.ok) {
    const msg = (body && body.message) || 'Noget gik galt. Prøv igen.';
    if (msg === 'Ikke logget ind') logoutLocal();
    throw new Error(msg);
  }
  return body;
}
/* ---------------- adviseringer (web push) ---------------- */
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const pushCapable = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
let swReg = null;
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(r => { swReg = r; }).catch(() => {});
const b64u = s => { const p = '='.repeat((4 - s.length % 4) % 4), b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); };
async function pushState() {
  if (!pushCapable()) return isIOS() && !isStandalone() ? 'ios-install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = swReg || await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (sub && Notification.permission === 'granted' && token && !pushSynced) {
    // Sørg for at serveren kender telefonens abonnement (fx efter "Slå fra" eller nyt login).
    pushSynced = true; const j = sub.toJSON();
    rpc('padel_push_subscribe', {p_token: token, p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth}).catch(() => { pushSynced = false; });
  }
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}
let pushSynced = false;
async function enablePush() {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') { toast(perm === 'denied' ? 'Telefonen blokerer adviseringer. Se vejledningen herunder.' : 'Du sagde ikke ja til adviseringer. Prøv igen.', true); return false; }
  const st = await rpc('padel_push_status', {p_token: token});
  const reg = swReg || await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: b64u(st.public_key)});
  const j = sub.toJSON();
  await rpc('padel_push_subscribe', {p_token: token, p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth});
  pushSynced = true;
  const r = await notify('test', 'x');
  toast(r.sent ? 'Adviseringer er slået til. Der er sendt en test.' : 'Adviseringer er slået til');
  return true;
}
async function disablePush() {
  const reg = swReg || await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription();
  if (sub) { await rpc('padel_push_unsubscribe', {p_token: token, p_endpoint: sub.endpoint}).catch(() => {}); await sub.unsubscribe().catch(() => {}); }
  toast('Adviseringer er slået fra');
}
// Beder serveren sende en advisering. Modtagere og tekst bestemmes på serveren.
async function notify(event, ref) {
  try {
    const r = await fetch(`${C.url}/functions/v1/padel-push`, {method: 'POST', headers: {'apikey': C.key, 'Content-Type': 'application/json'}, body: JSON.stringify({token, event, ref: String(ref)})});
    return await r.json().catch(() => ({}));
  } catch (_) { return {}; }
}
function pushBox(state) {
  const head = '<div class="section-head" style="margin-bottom:16px"><h2 class="h2">Adviseringer</h2></div>';
  const why = '<p class="small mute" style="margin:0 0 16px;max-width:52ch">Få besked på telefonen om ekstra træninger, nye kampe, når du er sat på holdet, og når du skal betale for banen.</p>';
  if (state === 'ios-install') return `<section class="section push-box">${head}${why}
    <ol class="push-steps"><li><span>Åbn siden i <b>Safari</b>.</span></li><li><span>Tryk på <b>Del</b>-knappen <span class="mute">(firkanten med pilen)</span>.</span></li><li><span>Vælg <b>Føj til hjemmeskærm</b>.</span></li><li><span>Åbn <b>Blå Mænd</b> fra hjemmeskærmen, log ind, og slå adviseringer til her.</span></li></ol></section>`;
  if (state === 'unsupported') return `<section class="section push-box">${head}<p class="small mute">Din browser understøtter ikke adviseringer. Prøv Chrome på Android eller Safari på iPhone (iOS 16.4 eller nyere).</p></section>`;
  if (state === 'denied') return `<section class="section push-box">${head}<p class="small mute" style="margin:0 0 12px">Telefonen har blokeret adviseringer for siden. Sådan slår du dem til igen:</p>
    <ol class="push-steps">${isIOS() ? '<li><span>Åbn <b>Indstillinger</b> → <b>Notifikationer</b> → <b>Blå Mænd</b>, og slå <b>Tillad notifikationer</b> til.</span></li><li><span>Luk Blå Mænd helt: swipe op fra bunden og skub appen væk.</span></li><li><span>Åbn Blå Mænd igen fra hjemmeskærmen og kom tilbage hertil.</span></li>' : '<li><span>Tryk på hængelåsen ved adressefeltet → <b>Tilladelser</b> → <b>Notifikationer</b> → <b>Tillad</b>.</span></li><li><span>Genindlæs siden og kom tilbage hertil.</span></li>'}</ol></section>`;
  return `<section class="section push-box">${head}${why}
    <div class="actions">${state === 'on' ? '<span class="badge badge-blue">Slået til på denne telefon</span><button class="btn" data-act="push-test">Send en test</button><button class="btn btn-ghost" data-act="push-off">Slå fra</button>' : '<button class="btn btn-blue btn-lg" data-act="push-on">Slå adviseringer til</button>'}</div></section>`;
}
let pushCache = null;
function refreshPush() { pushState().then(st => { if (st !== pushCache) { pushCache = st; if (location.hash === '#/profil') render(true); } }).catch(() => {}); }

// opt: ændr D med det samme (optimistisk), så knappen reagerer uden at vente på serveren.
async function act(fn, args, okMsg, opt) {
  if (opt && D) { try { opt(D); D = {...D}; render(true); } catch (_) {} }
  try { const r = await rpc(fn, {p_token: token, ...args}); if (okMsg) toast(okMsg); await load(true); return r; }
  catch (e) { toast(e.message, true); if (opt) load(true).catch(() => {}); throw e; }
}
const CACHE = 'dbm-cache';
function setData(raw) {
  D = raw; D.P = {}; D.players.forEach(p => D.P[p.id] = p);
  D.matches.sort((x, y) => (x.date + ' ' + (x.time || '99:99')).localeCompare(y.date + ' ' + (y.time || '99:99')) || x.id - y.id); // altid kronologisk
}
async function load(quiet) {
  if (!token) return;
  const raw = await rpc('padel_data', {p_token: token});
  try { localStorage.setItem(CACHE, JSON.stringify(raw)); } catch (_) {}
  setData(raw);
  if (D && D.me && !hasPadel()) localStorage.setItem(BRAND, 'fjer'); // kun badminton: næste login er Mandags Fjer
  render(quiet);
}
function logoutLocal() { token = null; D = null; localStorage.removeItem(TK); localStorage.removeItem(CACHE); location.hash = '#/login'; render(); }

/* Telefonen husker login. Først efter 180 dage uden brug skal man logge ind igen (serveren håndhæver det samme). */
const IDLE_MS = 180 * 86400e3, LA = 'dbm-padel-active';
let lastTouch = 0;
function touch() { const n = Date.now(); if (token && n - lastTouch > 30e3) { lastTouch = n; localStorage.setItem(LA, n); } }
function idleCheck() {
  if (!token) return false;
  const t = +localStorage.getItem(LA);
  if (t && Date.now() - t > IDLE_MS) { logoutLocal(); toast('Du er logget ud, fordi siden ikke har været brugt i et halvt år'); return true; }
  if (!t) touch();
  return false;
}
['pointerdown', 'keydown', 'scroll'].forEach(ev => addEventListener(ev, touch, {passive: true}));
document.addEventListener('visibilitychange', () => { if (!document.hidden) idleCheck(); });

/* ---------------- ny udgave ---------------- */
// En åben fane kører videre på den gamle kode, og browseren gemmer filerne i 10 minutter. Når man vender tilbage
// til siden, spørger vi derfor, om index.html har fået nyt ?v=, og genindlæser én gang. Aldrig midt i noget:
// ikke mens man skriver, sætter hold eller kører en turnering.
const verOf = s => (String(s).match(/app\.js\?v=([\w.-]+)/) || [])[1] || '';
const VERSION = verOf((document.currentScript || {}).src);
let newVer = '', verAt = 0;
const busy = () => /^#\/admin|^#\/kampe\/liste|\/ny$|\/t\/\d+/.test(location.hash) || !!document.querySelector('#app input:focus, #app textarea:focus, #app select:focus')
  || [...document.querySelectorAll('#app input:not([type=checkbox]):not([type=radio]), #app textarea')].some(i => i.value !== i.defaultValue);
const applyVersion = () => {
  if (!newVer || newVer === VERSION || document.hidden || busy() || sessionStorage.getItem('dbm-ver') === newVer) return;
  sessionStorage.setItem('dbm-ver', newVer); location.reload();
};
async function checkVersion() {
  if (!VERSION || document.hidden) return;
  if (Date.now() - verAt > 60000) {
    verAt = Date.now();
    try { const r = await fetch('index.html', {cache: 'no-store'}); if (r.ok) newVer = verOf(await r.text()) || newVer; } catch (_) { verAt = 0; }
  }
  applyVersion();
}
document.addEventListener('visibilitychange', checkVersion);
window.addEventListener('focus', checkVersion);
window.addEventListener('hashchange', checkVersion);
window.addEventListener('load', checkVersion);
setInterval(idleCheck, 60e3);

function toast(msg, err) {
  $('#toastmsg').textContent = msg;
  const t = $('#toast'); t.classList.toggle('err', !!err); t.classList.add('show');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 2800);
}

/* ---------------- selectors ---------------- */
const isAdmin = () => !!(D && D.me.is_admin);
const canMatches = () => !!(D && (D.me.is_admin || D.me.can_matches));
const sp = p => (p && p.sports) || ['padel'];
const hasPadel = () => sp(D.me).includes('padel'), hasBad = () => sp(D.me).includes('badminton');
const active = () => D.players.filter(p => p.active && !p.guest && sp(p).includes('padel'));
const pl = id => D.P[id] || {id, name:'?'};
const signups = mid => D.signups.filter(s => s.match_id === mid);
const statusOf = (mid, pid) => (D.signups.find(s => s.match_id === mid && s.player_id === pid) || {}).status || '';
const mine = mid => statusOf(mid, D.me.id);
const lineup = mid => D.lineups.filter(l => l.match_id === mid);
const isPast = m => daysTo(m.date) < 0;
const upcoming = () => D.matches.filter(m => !isPast(m));
const tally = mid => { const ids = new Set(active().map(p => p.id)), s = signups(mid).filter(x => ids.has(x.player_id)), c = k => s.filter(x => x.status === k).length;
  return {ja:c('ja'), maaske:c('maaske'), nej:c('nej'), none: Math.max(0, ids.size - s.length)}; };
/* Indskrevne spillere: én plads til hver aktiv padelspiller (list_no sendes kun til admin). */
const listNo = p => (p && p.list_no) || 0;
const byList = (a, b) => (listNo(a) || 99) - (listNo(b) || 99);
const listed = () => { const ps = active(), L = Array(Math.max(ps.length, ...ps.map(listNo))).fill(null); ps.forEach(p => { if (listNo(p)) L[listNo(p) - 1] = p; }); return L; };
const inLineup = (m, pid) => m.published && lineup(m.id).some(l => l.player_id === pid);
function gamesOf(m, pid) {
  if (!m.published) return [];
  const L = lineup(m.id);
  return L.filter(l => l.player_id === pid).sort((a,b) => a.round - b.round).map(l => {
    const mate = L.find(x => x.round === l.round && x.dbl === l.dbl && x.slot !== l.slot);
    return {round:l.round, dbl:l.dbl, mate: mate ? pl(mate.player_id).name : '—'};
  });
}

/* ---------------- components ---------------- */
// Spillergalleri: holdet i fuld figur på én række øverst på Træning og Kampe. Figurerne er klippet ud af Henriks
// holdtegning (assets/fig/<avatar>.webp) og vises i samme målestok. [bredde, højde, kroppens venstre og højre kant],
// i tegningens pixels. Rækkefølgen er som på tegningen.
const FIG = [['2',318,698,2,315],['1',351,864,2,348],['4',344,835,2,341],['5',307,861,2,304],['6',412,846,2,409],['3',296,341,2,293],['7',266,1252,2,263],['8',282,913,2,279],['9',371,803,2,368],['10',335,864,2,332]];
// figur(p): spilleren i fuld figur, ellers det runde billede (gæster). Bruges i galleriet og på turneringens baner.
const figOf = p => FIG.find(f => f[0] === avOf(p));
const figur = p => { const f = figOf(p);
  return f ? `<span class="gal-fig" style="--w:${f[1]};--h:${f[2]};--l:${f[3]};--b:${f[4] - f[3]}"><img src="assets/fig/${f[0]}.webp?v=6" alt="" width="${f[1]}" height="${f[2]}"></span>` : `<span class="gal-fig gal-round">${mono(p, 'mono-xl')}</span>`; };
const gallery = () => { const ps = active(), ix = p => { const f = figOf(p); return f ? FIG.indexOf(f) : 99; };
  return `<section class="gal" aria-label="Spillerne"><ul>${[...ps].sort((a, b) => ix(a) - ix(b)).map(p => `<li>${figur(p)}<span class="gal-name">${esc(p.name)}</span></li>`).join('')}</ul></section>`; };

const rsvp = (m, size='') => { const s = mine(m.id);
  return `<div class="rsvp ${size}" role="group" aria-label="Din tilmelding til ${esc(m.opponent)}">${['ja','maaske','nej'].map(k =>
    `<button type="button" class="${k}" aria-pressed="${s===k}" data-act="signup" data-m="${m.id}" data-s="${k}"><span class="pip"></span>${STATUS_SHORT[k]}</button>`).join('')}</div>`; };

const tallyBar = m => { const t = tally(m.id), n = active().length || 1;
  return `<div class="bar" aria-hidden="true"><i style="width:${t.ja/n*100}%;background:var(--yes)"></i><i style="width:${t.maaske/n*100}%;background:#D6A64A"></i><i style="width:${t.nej/n*100}%;background:#D9A1A8"></i></div>
  <div class="tally"><span class="c-yes"><b>${t.ja}</b> kan</span><span class="c-maybe"><b>${t.maaske}</b> måske</span><span class="c-none"><b>${t.none}</b> mangler</span></div>`; };

const youLine = m => { const g = gamesOf(m, D.me.id);
  if (g.length) return `<div class="fx-you"><span class="ballmark"></span>Du spiller ${g.map(x => `${x.dbl}. double i runde ${x.round} med ${esc(x.mate)}`).join(' og ')}</div>`;
  if (m.published && !isPast(m) && mine(m.id) === 'ja') return `<div class="fx-you mute">Du er reserve til denne kamp</div>`;
  return ''; };

const fixture = m => { const d = dt(m.date), past = isPast(m);
  return `<li class="fx ${past?'past':''}" data-go="#/kamp/${m.id}">
    <div class="fx-date num"><span class="d">${d.getDate()}</span><span class="mw"><span>${MON[d.getMonth()]}</span><span>${WD[d.getDay()]}</span></span></div>
    <div class="fx-main">
      <div class="fx-title"><a href="#/kamp/${m.id}" class="link">${esc(m.opponent)}</a>${m.result ? `<span class="badge badge-ink num">${esc(m.result)}</span>` : m.published ? '<span class="badge badge-blue">Hold sat</span>' : ''}</div>
      <div class="fx-meta"><span>${m.home ? 'Hjemme' : 'Ude'}</span>${m.time ? `<i>·</i><span class="num">${esc(m.time)}</span>` : ''}${m.location ? `<i>·</i><span>${esc(m.location)}</span>` : ''}${!past ? `<i>·</i><span>${relDay(m.date)}</span>` : ''}</div>
      ${youLine(m)}
    </div>
    <div class="fx-side">${past ? '' : rsvp(m)}${past ? '' : tallyBar(m)}</div>
  </li>`; };

const courtRow = (m, round, dbl, draft) => { const L = lineup(m.id);
  const slot = s => { const x = L.find(l => l.round === round && l.dbl === dbl && l.slot === s);
    if (!x) return '<div class="slot empty">Ikke sat</div>';
    const me = x.player_id === D.me.id; return `<div class="slot ${me?'me':''}"><span>${esc(pl(x.player_id).name)}</span></div>`; };
  return `<div class="court ${draft?'draft':''}"><div class="no">${dbl}</div>${slot(1)}${slot(2)}</div>`; };

const lineupView = (m, draft) => `<div class="lineup">${[1,2].map(r => `<div>
  <div class="round-title"><span class="serif">Runde ${r}</span></div>
  ${[1,2,3].map(d => courtRow(m, r, d, draft)).join('')}</div>`).join('')}</div>`;

/* ---------------- views ---------------- */
function vLogin() {
  const sel = loginSel;
  const first = sel ? esc(sel.name.split(' ')[0]) : '';
  const fj = isFjer();
  const sponsors = fj ? '' : `<div class="lg-spons"><span>Støttet af</span><img src="assets/vvs-en-gros.png" alt="VVS en Gros" width="185" height="89"><img src="assets/fynske-bank.png" alt="Fynske Bank" width="200" height="72"></div>`;
  const last = localStorage.getItem(LAST) || '';
  const pick = `<form id="whof" class="lg-step" autocomplete="on" novalidate>
      <div class="eyebrow">Log ind</div>
      <h2 class="lg-q">Hvem er <span class="serif">du?</span></h2>
      <div class="field lg-who-field"><label for="who">Dit navn eller dine initialer</label>
        <input class="input lg-big" id="who" name="username" type="text" value="${esc(loginQ != null ? loginQ : last)}" placeholder="Fx Henrik K eller HK" autocomplete="username" autocapitalize="words" autocorrect="off" spellcheck="false" enterkeyhint="next" required aria-describedby="who-help">
        <span class="hint${loginErr ? ' lg-err' : ''}" id="who-help" role="${loginErr ? 'alert' : ''}">${loginErr ? esc(loginErr) : 'Skriv det, som du står på holdlisten.'}</span></div>
      <button class="btn btn-primary btn-lg lg-go">Fortsæt <span class="arrow">→</span></button>
      <p class="lg-help">Første gang? Skriv dit navn, så vælger du en kode bagefter.</p>
    </form>`;
  const pw = sel ? `<form id="loginf" class="lg-step lg-pw" autocomplete="on">
      <button type="button" class="lg-back" data-act="unpick">← Ikke ${first}?</button>
      <div class="lg-who">${mono(sel, 'mono-xl')}<div><div class="eyebrow">${sel.has_password ? 'Velkommen tilbage' : 'Første gang'}</div>
        <h2 class="lg-q">Hej <span class="serif">${first}.</span></h2></div></div>
      <input type="text" name="username" value="${esc(sel.name)}" autocomplete="username" hidden>
      <div class="field"><label for="pw">${sel.has_password ? 'Din adgangskode' : 'Vælg en adgangskode'}</label>
        <div class="lg-input"><input class="input" type="password" id="pw" required minlength="4" autocomplete="${sel.has_password ? 'current-password' : 'new-password'}" enterkeyhint="${sel.has_password ? 'go' : 'next'}"><button type="button" class="lg-eye" data-act="pwshow" aria-label="Vis adgangskode">Vis</button></div>
        ${sel.has_password ? '' : '<span class="hint">Mindst 4 tegn. Koden bliver din fremover.</span>'}</div>
      ${sel.has_password ? '' : `<div class="field"><label for="pw2">Gentag koden</label><input class="input" type="password" id="pw2" required minlength="4" autocomplete="new-password" enterkeyhint="go"></div>`}
      <button class="btn btn-primary btn-lg lg-go">Log ind <span class="arrow">→</span></button>
      ${sel.has_password ? '<p class="lg-help">Glemt koden? Bed Henrik K om at nulstille den.</p>' : ''}
    </form>` : '';
  return `<section class="lg">
    <div class="lg-stage">
      ${fj ? `<h1 class="sr">Mandags Fjer · Badminton</h1>
      <img class="lg-emblem lg-fjer" src="assets/fjer-1200.webp" srcset="assets/fjer-640.webp 640w, assets/fjer-1200.webp 1200w" sizes="(min-width:900px) 560px, 320px" width="1200" height="1200" alt="Mandags Fjer Badminton" fetchpriority="high">
      <p class="lg-tag">Badminton i Skårup. Mandage kl. 20–21.</p>` : `<h1 class="sr">De Blå Mænd · Padel</h1>
      <img class="lg-emblem" src="assets/logo-1200.jpg" srcset="assets/logo-640.jpg 640w, assets/logo-1200.jpg 1200w" sizes="(min-width:900px) 560px, 320px" width="1200" height="1200" alt="De Blå Mænd Padel" fetchpriority="high">
      <p class="lg-tag">Træning, holdkampe og rangliste. Ét sted.</p>`}
    </div>
    <div class="lg-sheet${sel ? ' is-pw' : ''}">
      <div class="lg-inner">${sel ? pw : pick}</div>
      ${sponsors}
    </div>
  </section>`;
}

function vKampe() {
  const up = upcoming(), past = D.matches.filter(isPast), next = up[0];
  const missing = up.filter(m => !mine(m.id)).length;
  const myCount = D.matches.filter(m => inLineup(m, D.me.id)).length;
  const first = D.me.name.split(' ')[0];
  return `<div class="wrap view">
    ${gallery()}
    <section class="hero">
      <div>
        <div class="eyebrow">Hej ${esc(first)}</div>
        <h1 class="display" style="margin-top:18px">Sæsonens<br><span class="serif">kampe.</span></h1>
      </div>
      <div class="hero-meta">
      ${next ? `<div class="next">${courtArt()}
          <div class="eyebrow">Næste kamp · <span class="count">${relDay(next.date)}</span></div>
          <h2>${esc(next.opponent)}</h2>
          <p>${longDate(next.date)}${next.time ? ' kl. ' + esc(next.time) : ''}${next.location ? ' · ' + esc(next.location) : ''}</p>
          <div class="row-end">${rsvp(next)}${placeQ(next) ? `<a class="more" href="${esc(mapsUrl(placeQ(next)))}" target="_blank" rel="noopener">Vis vej</a>` : ''}<a class="more" href="#/kamp/${next.id}">Se kampen →</a></div>
        </div>` : `<p class="lead">${isAdmin() ? 'Der er ingen kommende kampe. Opret sæsonens første kamp, så kan spillerne melde sig til.' : 'Der er ingen kommende kampe endnu. De dukker op her, så snart de er oprettet.'}</p>`}
      </div>
    </section>
    <div class="stats">
      <div class="stat"><b class="num">${up.length}</b><span>kommende kampe</span></div>
      <div class="stat"><b class="num ${missing?'alert':''}">${missing}</b><span>${missing ? 'mangler dit svar' : 'du har svaret på alt'}</span></div>
      <div class="stat"><b class="num">${myCount}</b><span>gange på holdet</span></div>
    </div>
    <section class="section">
      <div class="section-head"><h2 class="h2">Kommende kampe</h2>${canMatches() ? '<a class="btn btn-blue btn-sm" href="#/admin/ny">Opret kamp</a>' : ''}</div>
      ${up.length ? `<ol class="fixtures">${up.map(fixture).join('')}</ol>` : `<div class="empty"><span class="serif">Intet på programmet endnu</span>${canMatches() ? '<a class="btn btn-primary" style="margin-top:16px" href="#/admin/ny">Opret første kamp</a>' : 'Kampene dukker op her.'}</div>`}
    </section>
    ${isAdmin() ? vList() : ''}
    ${past.length ? `<section class="section"><div class="section-head"><h2 class="h2">Spillet</h2><span class="mute small">${plural(past.length,'kamp','kampe')}</span></div><ol class="fixtures">${past.map(fixture).join('')}</ol></section>` : ''}
  </div>`;
}

function vList() {
  const L = listed(), ps = active().slice().sort((a, b) => a.name.localeCompare(b.name, 'da')), off = ps.filter(p => !L.includes(p)), n = L.filter(Boolean).length;
  return `<section class="section en" id="indskrevne">
    <div class="section-head"><h2 class="h2">Indskrevne spillere</h2><span class="eyebrow">Kun admin</span></div>
    <div class="en-grid">
      <div class="en-txt"><p>Forslaget til hold følger listen. Den spiller, der står højest og er med i kampen, spiller altid 1. double i første runde.</p>
        <p class="small mute">Vælger du en, der allerede står på listen, bytter de to plads.</p>
        ${off.length ? `<p class="small mute">${n ? 'Ikke på listen' : 'Listen er tom. Vælg mellem'}: ${off.map(p => esc(p.name)).join(', ')}</p>` : ''}</div>
      <ol class="en-list">${L.map((p, i) => `<li class="${p ? '' : 'free'}"><span class="no num">${i + 1}</span>${p ? mono(p) : '<span class="mono en-free" aria-hidden="true"></span>'}
        <select data-list="${i}" aria-label="Plads ${i + 1} på listen"><option value="">${p ? 'Fjern fra listen' : 'Vælg spiller'}</option>${ps.map(x => `<option value="${x.id}" ${p && p.id === x.id ? 'selected' : ''}>${esc(x.name)}${listNo(x) && x !== p ? ` (nr. ${listNo(x)})` : ''}</option>`).join('')}</select></li>`).join('')}</ol>
    </div>
  </section>`;
}
async function saveList(i, pid) {
  const ids = listed().map(p => p ? p.id : null), from = pid ? ids.indexOf(pid) : -1;
  if (from >= 0) ids[from] = ids[i]; // allerede på listen: byt plads
  ids[i] = pid;
  await act('padel_save_list', {p_ids: ids}, pid ? `${pl(pid).name} er nummer ${i + 1}` : `Plads ${i + 1} er tom`,
    d => d.players.forEach(p => { p.list_no = ids.indexOf(p.id) + 1 || null; })).catch(() => {});
}

function vKamp(id) {
  const m = D.matches.find(x => x.id === id);
  if (!m) return notFound();
  const past = isPast(m), hasL = lineup(m.id).length > 0;
  const grp = k => active().filter(p => statusOf(m.id, p.id) === k);
  const none = active().filter(p => !statusOf(m.id, p.id));
  const ppl = arr => arr.length ? `<div class="people">${arr.map(p => isAdmin()
      ? `<span class="person tap" role="button" tabindex="0" data-act="adminsig" data-p="${p.id}" data-m="${m.id}" title="Skift svar for ${esc(p.name)}">${mono(p)}<span>${esc(p.name)}</span></span>`
      : person(p)).join('')}</div>` : '<span class="mute small">—</span>';
  return `<div class="wrap view">
    <a class="back" href="#/kampe">← Kampe</a>
    <section class="match-head">
      <div>
        <div class="eyebrow">${m.home ? 'Hjemmekamp' : 'Udekamp'} · ${past ? 'Spillet' : relDay(m.date)}</div>
        <h1 class="display" style="margin-top:14px">${esc(m.opponent)}</h1>
      </div>
      ${canMatches() ? `<div class="actions"><a class="btn btn-sm" href="#/admin/kamp/${m.id}">Redigér</a>${isAdmin() ? `<a class="btn btn-blue btn-sm" href="#/admin/hold/${m.id}">${hasL ? 'Ret opstilling' : 'Sæt hold'}</a>` : ''}</div>` : ''}
    </section>
    <div class="match-facts">
      <div class="fact"><span class="eyebrow">Dato</span><b>${longDate(m.date)}</b></div>
      ${m.time ? `<div class="fact"><span class="eyebrow">Tid</span><b class="num">${esc(m.time)}</b></div>` : ''}
      ${m.location || m.address ? `<div class="fact"><span class="eyebrow">Sted</span><b>${esc(m.location || m.address)}</b>${m.location && m.address ? `<span class="small mute">${esc(m.address)}</span>` : ''}</div>` : ''}
      ${m.result ? `<div class="fact"><span class="eyebrow">Resultat</span><b class="num">${esc(m.result)}</b></div>` : ''}
      ${past ? '' : `<div class="fact" style="margin-left:auto"><span class="eyebrow">Din tilmelding</span>${rsvp(m,'rsvp-lg')}</div>`}
    </div>
    ${placeQ(m) && !past ? `<div class="nav-row">${navBtn(m)}${isApple() ? `<a class="link small" href="${esc(mapsUrl(placeQ(m), true))}" target="_blank" rel="noopener">Åbn i Google Maps i stedet</a>` : ''}</div>` : ''}
    ${m.note ? `<p class="note">“${esc(m.note)}”</p>` : ''}

    <section class="section">
      <div class="section-head"><h2 class="h2">Holdet</h2>${m.published ? '<span class="badge badge-blue">Offentliggjort</span>' : hasL && isAdmin() ? '<span class="badge">Kladde · kun du kan se den</span>' : ''}</div>
      <div style="margin-top:24px">${hasL && (m.published || isAdmin()) ? lineupView(m, !m.published) + youLine(m)
        : `<div class="empty"><span class="serif">Holdet er ikke sat endnu</span>${isAdmin() ? `<a class="btn btn-primary" style="margin-top:16px" href="#/admin/hold/${m.id}">Sæt holdet</a>` : 'Du får det at se her, når det er klar.'}</div>`}</div>
    </section>

    <section class="section">
      <div class="section-head"><h2 class="h2">Tilmeldinger</h2>${isAdmin() ? '<span class="mute small">Tryk på en spiller for at ændre svaret</span>' : ''}</div>
      <div class="groups">
        <div class="group"><h4><span class="pip c-yes"></span>Kan spille <span class="n">${grp('ja').length}</span></h4>${ppl(grp('ja'))}</div>
        <div class="group"><h4><span class="pip c-maybe"></span>Måske <span class="n">${grp('maaske').length}</span></h4>${ppl(grp('maaske'))}</div>
        <div class="group"><h4><span class="pip c-no"></span>Kan ikke <span class="n">${grp('nej').length}</span></h4>${ppl(grp('nej'))}</div>
        <div class="group"><h4><span class="pip c-none"></span>Mangler svar <span class="n">${none.length}</span></h4>${ppl(none)}</div>
      </div>
    </section>
  </div>`;
}

function vOversigt() {
  const ms = D.matches, ps = active();
  if (!ms.length) return `<div class="wrap view"><section class="hero"><div><div class="eyebrow">Overblik</div><h1 class="display" style="margin-top:18px">Sæsonen<br><span class="serif">samlet.</span></h1></div></section><div class="empty section"><span class="serif">Ingen kampe endnu</span></div></div>`;
  const sym = {ja:'✓', maaske:'?', nej:'–'};
  const label = {ja:'kan', maaske:'måske', nej:'kan ikke'};
  const rows = ps.map(p => {
    let n = 0;
    const cells = ms.map(m => {
      if (inLineup(m, p.id)) { n++; return `<td><span class="cell cell-play" title="På holdet"><span class="sr">på holdet</span></span></td>`; }
      const s = statusOf(m.id, p.id);
      return `<td>${s ? `<span class="cell cell-${s}" title="${label[s]}">${sym[s]}</span>` : '<span class="sr">intet svar</span>'}</td>`;
    }).join('');
    return `<tr><td>${person(p)}</td>${cells}<td class="tot">${n}</td></tr>`;
  }).join('');
  const head = ms.map(m => { const d = dt(m.date); return `<th scope="col"><a href="#/kamp/${m.id}"><b class="num">${d.getDate()}. ${MON[d.getMonth()]}</b>${esc(m.opponent.length > 12 ? m.opponent.slice(0,11)+'…' : m.opponent)}</a></th>`; }).join('');
  const pub = ms.filter(m => m.published);
  return `<div class="wrap view">
    <section class="hero"><div><div class="eyebrow">Overblik</div><h1 class="display" style="margin-top:18px">Sæsonen<br><span class="serif">samlet.</span></h1></div>
      <p class="lead">Hvem kan hvornår, og hvem der faktisk er sat på holdet. Tallet til højre er antal kampe på holdet i sæsonen.</p></section>
    <section class="section">
      <div class="section-head"><h2 class="h2">Tilmeldinger og hold</h2></div>
      <div class="legend"><span><span class="cell cell-play"></span>På holdet</span><span><span class="cell cell-ja">✓</span>Kan</span><span><span class="cell cell-maaske">?</span>Måske</span><span><span class="cell cell-nej">–</span>Kan ikke</span></div>
      <div class="matrix-wrap"><table class="matrix"><thead><tr><th scope="col">Spiller</th>${head}<th scope="col">Kampe</th></tr></thead><tbody>${rows}</tbody></table></div>
    </section>
    <section class="section">
      <div class="section-head"><h2 class="h2">Hvem spiller hvad</h2></div>
      ${pub.length ? `<ul class="squad">${pub.map(m => { const ids = [...new Set(lineup(m.id).map(l => l.player_id))];
        return `<li><a class="when" href="#/kamp/${m.id}"><b>${esc(m.opponent)}</b><span>${longDate(m.date)}</span></a><div class="people">${ids.map(i => person(pl(i))).join('')}</div></li>`; }).join('')}</ul>`
        : '<div class="empty"><span class="serif">Ingen hold er sat endnu</span></div>'}
    </section>
  </div>`;
}

/* Vis vej: Apple Kort på iPhone/iPad/Mac, ellers Google Maps. */
const isApple = () => /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
const mapsUrl = (q, g) => (!g && isApple()) ? `https://maps.apple.com/?daddr=${encodeURIComponent(q)}&dirflg=d` : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q)}`;
const pin = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="10" r="2.6" fill="currentColor"/></svg>';
const placeQ = m => [m.location, m.address].filter(Boolean).join(', ');
function navBtn(m, cls) {
  const q = placeQ(m); if (!q) return '';
  return `<a class="btn ${cls || 'btn-blue'} nav-btn" href="${esc(mapsUrl(q))}" target="_blank" rel="noopener">${pin}Vis vej</a>`;
}

function vMatchForm(id) {
  const m = id ? D.matches.find(x => x.id === id) : {home: true};
  if (!m) return notFound();
  const row = (lab, html, hint) => `<div class="ts-row mf-row"><span class="ts-lab">${lab}</span><div class="mf-ctl">${html}${hint ? `<span class="hint">${hint}</span>` : ''}</div></div>`;
  return `<div class="wrap view mform">
    <a class="back" href="${id ? '#/kamp/' + id : '#/kampe'}">← Tilbage</a>
    <header class="ts-hero"><div class="eyebrow">Kampe · ${id ? "Redigér kamp" : "Ny kamp"}</div><h1 class="display" style="margin-top:18px">${id ? esc(m.opponent) : 'Ny<br><span class="serif">kamp.</span>'}</h1></header>
    <form id="matchf" class="mf" autocomplete="off">
      <section class="ts-step"><span class="ts-num">01</span><div class="ts-body"><h2 class="h2">Modstander</h2>
        <input class="mf-big" id="f-opp" name="opponent" required maxlength="60" value="${esc(m.opponent||'')}" placeholder="Fx Padel Club Nord 2" aria-label="Modstander">
        <div class="ts-rows">${row('Hjemme eller ude', `<div class="seg" role="radiogroup"><input type="radio" id="h1" name="home" value="true" ${m.home?'checked':''}><label for="h1">Hjemme</label><input type="radio" id="h0" name="home" value="false" ${!m.home?'checked':''}><label for="h0">Ude</label></div>`)}</div>
      </div></section>
      <section class="ts-step"><span class="ts-num">02</span><div class="ts-body"><h2 class="h2">Tidspunkt</h2>
        <div class="ts-rows">
          ${row('Dato', `<input class="mf-in" type="date" id="f-date" name="date" required value="${esc(m.date||'')}" aria-label="Dato">`)}
          ${row('Klokken', `<input class="mf-in num" type="time" id="f-time" name="time" value="${esc(m.time||'')}" aria-label="Klokken">`)}
        </div></div></section>
      <section class="ts-step"><span class="ts-num">03</span><div class="ts-body"><h2 class="h2">Lokation</h2>
        <div class="ts-rows">
          ${row('Sted', `<input class="mf-in" id="f-loc" name="location" maxlength="80" value="${esc(m.location||'')}" placeholder="Fx Padelhuset Odense">`)}
          ${row('Adresse', `<input class="mf-in" id="f-addr" name="address" maxlength="120" value="${esc(m.address||'')}" placeholder="Fx Ørbækvej 260, 5220 Odense">`, 'Bruges af “Vis vej”, så spillerne kan navigere derhen.')}
        </div>
        <div class="mf-maps" id="mf-maps">${placeQ(m) ? `<a class="link small" href="${esc(mapsUrl(placeQ(m), true))}" target="_blank" rel="noopener">${pin} Tjek placeringen på kortet</a>` : ''}</div>
      </div></section>
      <section class="ts-step"><span class="ts-num">04</span><div class="ts-body"><h2 class="h2">Besked til holdet</h2>
        <textarea class="mf-area" id="f-note" name="note" maxlength="300" placeholder="Valgfri. Fx mødetid, parkering eller trøjefarve." aria-label="Besked til holdet">${esc(m.note||'')}</textarea>
        ${id ? `<div class="ts-rows">${row('Resultat', `<input class="mf-in num" id="f-res" name="result" maxlength="20" value="${esc(m.result||'')}" placeholder="Fx 4–2">`, 'Udfyldes efter kampen.')}</div>` : ''}
      </div></section>
      <div class="mf-actions"><button class="btn btn-primary btn-lg">${id ? 'Gem ændringer' : 'Opret kamp'} <span class="arrow">→</span></button>${id ? `<button type="button" class="link small danger-link" data-act="delmatch" data-m="${id}">Slet kamp</button>` : ''}</div>
    </form>
  </div>`;
}

/* lineup editor */
function initLU(m) { LU = {mid: m.id, slots: {}}; lineup(m.id).forEach(l => LU.slots[`${l.round}-${l.dbl}-${l.slot}`] = l.player_id); }
function checkLU(m) {
  const cnt = {}, per = {1:{}, 2:{}}, out = [];
  Object.entries(LU.slots).forEach(([k, v]) => { if (!v) return; cnt[v] = (cnt[v]||0) + 1; per[k[0]][v] = (per[k[0]][v]||0) + 1; });
  const ids = Object.keys(cnt).map(Number), filled = Object.values(LU.slots).filter(Boolean).length;
  out.push(filled === 12 ? ['ok','Alle 12 pladser er udfyldt'] : ['bad', `${filled} af 12 pladser er udfyldt`]);
  out.push(ids.length === 6 ? ['ok','6 forskellige spillere'] : ['bad', `${ids.length} forskellige spillere — der skal bruges 6`]);
  const wrong = ids.filter(i => cnt[i] !== 2);
  out.push(wrong.length ? ['bad', 'Skal spille præcis 2 kampe: ' + wrong.map(i => `${pl(i).name} (${cnt[i]})`).join(', ')] : ids.length ? ['ok','Alle spiller præcis 2 kampe'] : null);
  for (let i = out.length - 1; i >= 0; i--) if (!out[i]) out.splice(i, 1);
  const dup = new Set();
  [1,2].forEach(r => Object.keys(per[r]).forEach(i => { if (per[r][i] > 1) { dup.add(+i); out.push(['bad', `${pl(+i).name} står to gange i runde ${r}`]); } }));
  const pairsOf = r => [1,2,3].map(d => [LU.slots[`${r}-${d}-1`], LU.slots[`${r}-${d}-2`]]).filter(p => p[0] && p[1]).map(p => Math.min(...p) + ':' + Math.max(...p));
  const r1 = new Set(pairsOf(1));
  pairsOf(2).filter(k => r1.has(k)).forEach(k => { const [x, y] = k.split(':').map(Number); out.push(['bad', `${pl(x).name} og ${pl(y).name} er makkere i begge runder`]); });
  if (ids.length === 6) {
    const top = ids.map(pl).filter(listNo).sort(byList)[0], off = ids.map(pl).filter(p => !listNo(p));
    if (top) out.push([LU.slots['1-1-1'], LU.slots['1-1-2']].includes(top.id)
      ? ['ok', `${top.name} (nr. ${listNo(top)}) spiller 1. double i runde 1`]
      : ['bad', `${top.name} står højest på listen (nr. ${listNo(top)}) og skal spille 1. double i runde 1`]);
    if (off.length) out.push(['warn', 'Ikke på listen over indskrevne spillere: ' + off.map(p => p.name).join(', ')]);
  }
  const notYes = ids.filter(i => statusOf(m.id, i) !== 'ja');
  if (notYes.length) out.push(['warn', 'Har ikke meldt "kan spille": ' + notYes.map(i => pl(i).name).join(', ')]);
  return {out, valid: !out.some(o => o[0] === 'bad'), cnt, dup};
}
/* ---------- opstillingsforslag (kun admin) ----------
   Listen over indskrevne spillere bestemmer, hvem der er med, og hvem der er stærkest.
   Regel: den højest placerede i kampen spiller ALTID 1. double i runde 1.
   Træningspoint bruges kun til at sortere spillere uden for listen. Makker-kemi = vundne kampe sammen til træning. */
const PAIRINGS = (() => { const out = [], rec = (left, acc) => { if (!left.length) { out.push(acc); return; } const [a, ...rest] = left; rest.forEach((b, i) => rec(rest.filter((_, j) => j !== i), acc.concat([[a, b]]))); }; rec([0,1,2,3,4,5], []); return out; })();
function trainingStats() {
  const done = (D.tournaments || []).filter(t => t.status === 'done');
  const res = D.tresults || [], agg = {};
  res.forEach(r => { const a = agg[r.p] || (agg[r.p] = {pts: 0, n: 0}); a.pts += r.pts; a.n++; });
  const all = Object.values(agg), mean = all.length ? all.reduce((s, a) => s + a.pts / a.n, 0) / all.length : 0;
  const pair = {}, key = (x, y) => x < y ? x + ':' + y : y + ':' + x;
  done.forEach(t => ((t.state || {}).rounds || []).forEach(r => (r.m || []).forEach(m => {
    if (!m.res || !m.a || !m.b) return;
    [['a', m.a], ['b', m.b]].forEach(([side, p]) => { const k = key(p[0], p[1]), o = pair[k] || (pair[k] = {g: 0, w: 0, d: 0}); o.g++; if (m.res === 'd') o.d++; else if (m.res === side) o.w++; });
  })));
  const rating = id => { const a = agg[id] || {pts: 0, n: 0}; return (a.pts + 2 * mean) / (a.n + 2); };
  const chem = (x, y) => { const o = pair[key(x, y)]; return o ? ((o.w + o.d / 2) + 1) / (o.g + 2) - 0.5 : 0; };
  return {agg, mean, rating, chem, pairRec: (x, y) => pair[key(x, y)], n: done.length};
}
function suggestLineup(m) {
  const S = trainingStats();
  const by = st => active().filter(p => statusOf(m.id, p.id) === st).sort((a, b) => byList(a, b) || S.rating(b.id) - S.rating(a.id));
  const yes = by('ja'), maybe = by('maaske');
  const pool = yes.concat(yes.length < 6 ? maybe.slice(0, 6 - yes.length) : []);
  if (pool.length < 6) return {S, short: 6 - pool.length, yes, maybe};
  // Sortér igen, så en "måske"-spiller højt på listen også tæller som den øverste.
  const six = pool.slice(0, 6).sort((a, b) => byList(a, b) || S.rating(b.id) - S.rating(a.id)), out = pool.slice(6);
  const R = six.map((p, i) => 6 - i), top = 6;
  const pv = ([i, j]) => (R[i] + R[j]) / top + 1.5 * S.chem(six[i].id, six[j].id);
  // To makkerdelinger uden et eneste fælles par. Mest kemi vinder; ved lige stand
  // balancerede par og de stærkeste par øverst.
  const lead = listNo(six[0]) > 0;
  const ordered = (pg, first) => pg.slice().sort((a, b) => (first && lead ? b.includes(0) - a.includes(0) : 0) || pv(b) - pv(a));
  const score = (pg, first) => { const o = ordered(pg, first), vals = o.map(pv);
    return o.reduce((s, p) => s + 1.5 * S.chem(six[p[0]].id, six[p[1]].id), 0) - 0.05 * (Math.max(...vals) - Math.min(...vals)) + o.reduce((s, p, d) => s + pv(p) * (3 - d) * 0.001, 0); };
  const pk = p => Math.min(...p) + ':' + Math.max(...p);
  let best = null;
  PAIRINGS.forEach(a => { const ka = new Set(a.map(pk)), sa = score(a, true);
    PAIRINGS.forEach(b => { if (b.some(p => ka.has(pk(p)))) return; const sc = sa + score(b);
      if (!best || sc > best.sc + 1e-9) best = {sc, a, b}; }); });
  const toPairs = (pg, first) => ordered(pg, first).map(([i, j]) => R[i] >= R[j] ? [six[i], six[j]] : [six[j], six[i]]);
  const rounds = [toPairs(best.a, true), toPairs(best.b)];
  return {S, six, out, rounds, pairs: rounds[0], maybeUsed: six.filter(p => statusOf(m.id, p.id) === 'maaske')};
}
function vSuggest(m) {
  const sg = suggestLineup(m), S = sg.S, f1 = x => x.toLocaleString('da-DK', {maximumFractionDigits: 1, minimumFractionDigits: 1});
  const nL = listed().filter(Boolean).length;
  const why = p => { const a = S.agg[p.id]; return (listNo(p) ? `Nr. ${listNo(p)} på listen · ` : nL ? 'Ikke på listen · ' : '') + (a ? `${f1(a.pts / a.n)} p i snit · ${a.n} ${a.n === 1 ? 'træning' : 'træninger'}` : 'Ingen træningsresultater endnu'); };
  const head = `<div class="section-head"><h2 class="h2">Forslag til hold</h2><span class="eyebrow">Kun synligt for admin</span></div>`;
  if (sg.short) return `<section class="section suggest">${head}<p class="mute">Der mangler ${sg.short} ${sg.short === 1 ? 'spiller' : 'spillere'}, der har meldt "kan spille" eller "måske", før jeg kan lave et forslag.</p></section>`;
  const prs = r => sg.rounds[r].map((pr, d) => { const rec = S.pairRec(pr[0].id, pr[1].id);
    return `<li><span class="no">${d + 1}.</span><div class="grow"><b>${esc(pr[0].name)} &amp; ${esc(pr[1].name)}</b><span>${rec ? `Sammen til træning: ${rec.w} vundet, ${rec.d} uafgjort, ${rec.g - rec.w - rec.d} tabt` : 'Har ikke spillet sammen til træning'}</span></div></li>`; }).join('');
  return `<section class="section suggest">${head}
    <p class="mute small" style="max-width:60ch">${nL ? `De 6 tilmeldte, der står højest på listen, er valgt. ${listNo(sg.six[0]) ? `${esc(sg.six[0].name)} står øverst af dem og spiller derfor 1. double i runde 1. ` : ''}` : 'Listen over indskrevne spillere er tom, så de 6 er valgt efter træningsform. '}Makkerne er sat efter, hvem der har vundet mest sammen til træning. Ingen spiller med samme makker i begge runder. <a class="link" href="#/kampe/liste">${nL ? 'Ret listen' : 'Udfyld listen'}</a></p>
    <div class="suggest-grid">
      <div>${[0,1].map(r => `<div class="eyebrow" style="margin:${r ? 24 : 0}px 0 8px">Runde ${r + 1}</div><ol class="list sg-pairs">${prs(r)}</ol>`).join('')}</div>
      <div><div class="eyebrow" style="margin-bottom:8px">${nL ? 'Tilmeldte efter listen' : 'Tilmeldte efter træningsform'}</div><ol class="list sg-rank">${sg.six.concat(sg.out).map((p, i) => `<li class="${i >= 6 ? 'off' : ''}"><span class="no">${i + 1}</span><div class="grow" style="display:flex;align-items:center;gap:12px">${mono(p)}<div><b>${esc(p.name)}${statusOf(m.id, p.id) === 'maaske' ? ' <em class="mute">(måske)</em>' : ''}</b><span>${why(p)}</span></div></div>${i >= 6 ? '<span class="small mute">Reserve</span>' : ''}</li>`).join('')}</ol></div>
    </div>
    <div class="actions" style="margin-top:24px"><button class="btn btn-primary btn-lg" data-act="lu-suggest">Brug forslaget <span class="arrow">↓</span></button><span class="small mute" style="align-self:center">Du kan rette bagefter, før du gemmer.</span></div>
  </section>`;
}

function vLineup(id) {
  const m = D.matches.find(x => x.id === id);
  if (!m) return notFound();
  if (!LU || LU.mid !== id) initLU(m);
  const rank = {ja:0, maaske:1, '':2, nej:3}, mark = {ja:'✓ ', maaske:'? ', nej:'✕ ', '':''};
  const ps = active().slice().sort((a,b) => rank[statusOf(id,a.id)] - rank[statusOf(id,b.id)] || byList(a, b) || a.name.localeCompare(b.name, 'da'));
  const {out, valid, cnt, dup} = checkLU(m);
  const sel = (r, d, s) => { const k = `${r}-${d}-${s}`, v = LU.slots[k], st = v ? statusOf(id, v) : 'ja';
    const cls = v && (dup.has(v) || cnt[v] > 2) ? 'bad' : v && st !== 'ja' ? 'warn' : '';
    return `<div class="slot"><select data-slot="${k}" class="${cls}" aria-label="Runde ${r}, ${d}. double, spiller ${s}"><option value="">Vælg spiller</option>${ps.map(p => `<option value="${p.id}" ${v===p.id?'selected':''}>${mark[statusOf(id,p.id)]}${listNo(p) ? listNo(p) + '. ' : ''}${esc(p.name)}</option>`).join('')}</select></div>`; };
  const yes = active().filter(p => statusOf(id, p.id) === 'ja').sort(byList);
  return `<div class="wrap view">
    <a class="back" href="#/kamp/${id}">← ${esc(m.opponent)}</a>
    <section class="match-head"><div><div class="eyebrow">Holdopstilling · ${longDate(m.date)}</div><h1 class="h1" style="margin-top:14px">${esc(m.opponent)}</h1></div>
</section>
    <div class="match-facts" style="display:block">
      <span class="eyebrow">Har meldt "kan spille" (${yes.length})${yes.length ? ' · tryk for at sætte på næste ledige plads' : ''}</span>
      <div class="pool">${yes.length ? yes.map(p => `<button type="button" data-act="lu-add" data-p="${p.id}" class="chip ${cnt[p.id]===2?'full':cnt[p.id]>2?'over':''}" aria-label="Sæt ${esc(p.name)} på næste ledige plads">${mono(p)}${listNo(p) ? listNo(p) + '. ' : ''}${esc(p.name)} <span class="k">${cnt[p.id]||0}/2</span></button>`).join('') : '<span class="mute small">Ingen endnu. Du kan stadig vælge alle spillere i listerne.</span>'}</div>
    </div>
    ${vSuggest(m)}
    <section class="section" id="lu-board" style="margin-top:48px">
      <div class="lineup">${[1,2].map(r => `<div><div class="round-title"><span class="serif">Runde ${r}</span></div>${[1,2,3].map(d => `<div class="court edit"><div class="no">${d}</div>${sel(r,d,1)}${sel(r,d,2)}</div>`).join('')}</div>`).join('')}</div>
      <ul class="checks" aria-live="polite">${out.map(([t, s]) => `<li class="${t}"><span class="ico">${t==='ok'?'✓':t==='bad'?'!':'?'}</span><span>${esc(s)}</span></li>`).join('')}</ul>
      <div class="actions lu-actions">
        <button class="btn btn-blue btn-lg" data-act="lu-save" data-pub="1" ${valid ? '' : 'disabled'}>Offentliggør holdet <span class="arrow">→</span></button>
        <button class="btn btn-lg" data-act="lu-save" data-pub="0">Gem som kladde</button>
        <button class="btn btn-lg btn-ghost" data-act="lu-clear">Ryd alle pladser</button>
      </div>
      <p class="small mute" style="margin-top:14px">${m.published ? 'Holdet er synligt for spillerne. Gemmer du som kladde, bliver det skjult igen.' : 'En kladde kan kun ses af dig.'}</p>
    </section>
  </div>`;
}

function vAdmin() {
  return `<div class="wrap view">
    <section class="hero" style="grid-template-columns:1fr"><div><div class="eyebrow">Admin</div><h1 class="display" style="margin-top:18px">Styr<br><span class="serif">sæsonen.</span></h1></div></section>
    ${avNotice()}
    <div class="admin-grid section">
      <section>
        <div class="section-head"><h2 class="h2">Kampe</h2><a class="btn btn-blue btn-sm" href="#/admin/ny">Opret kamp</a></div>
        ${D.matches.length ? `<ul class="list">${D.matches.map(m => `<li><div class="grow"><b>${esc(m.opponent)}</b><span>${longDate(m.date)} · ${m.published ? 'Hold offentliggjort' : lineup(m.id).length ? 'Kladde' : 'Intet hold'} · ${tally(m.id).ja} kan</span></div>
          <a class="btn btn-sm" href="#/admin/kamp/${m.id}">Redigér</a><a class="btn btn-sm" href="#/admin/hold/${m.id}">Hold</a></li>`).join('')}</ul>`
          : '<div class="empty"><span class="serif">Ingen kampe endnu</span></div>'}
      </section>
      <section>
        <div class="section-head"><h2 class="h2">Truppen</h2><span class="mute small">${D.players.filter(p => p.active && !p.guest && p.has_password).length} af ${D.players.filter(p => p.active && !p.guest).length} har logget ind</span></div>
        <ul class="tr-list">${D.players.map(p => { const me = p.id === D.me.id, open = trOpen === p.id;
          return `<li class="${p.active ? '' : 'off'}${open ? ' open' : ''}">
          <div class="tr-row">${mono(p)}<div class="tr-name"><b>${p.active && !p.guest ? `<span class="tr-dot${p.has_password ? ' on' : ''}" title="${p.has_password ? 'Logget ind' : 'Ikke logget ind'}"></span>` : ''}${esc(p.name)}</b><span>${!p.active ? 'Inaktiv' : p.guest ? 'Gæst' : me ? 'Admin · logget ind' : p.has_password ? 'Logget ind' : 'Ikke logget ind endnu'}</span></div>
            <span class="tr-tg" role="group" aria-label="Adgang for ${esc(p.name)}">${[['padel','Padel'],['badminton','Badm.']].map(([k, t]) => `<button type="button" aria-pressed="${sp(p).includes(k)}" data-act="sport" data-p="${p.id}" data-s="${k}" aria-label="${k === 'padel' ? 'Padel' : 'Badminton'}">${t}</button>`).join('')}${!me && !p.guest ? `<button type="button" aria-pressed="${!!p.can_matches}" data-act="canmatch" data-p="${p.id}" aria-label="Opretter kampe" title="Må oprette og redigere kampe">Kampe</button>` : ''}</span>
            ${me ? '<span class="tr-more-sp"></span>' : `<button type="button" class="tr-more" data-act="trmore" data-p="${p.id}" aria-expanded="${open}" aria-label="Flere valg for ${esc(p.name)}"><span></span><span></span><span></span></button>`}</div>
          ${open ? `<div class="tr-actions">${p.has_password && !p.guest ? `<button class="btn btn-sm btn-ghost" data-act="resetpw" data-p="${p.id}">Nulstil kode</button>` : ''}<button class="btn btn-sm" data-act="toggleactive" data-p="${p.id}" data-a="${p.active ? 0 : 1}">${p.active ? 'Deaktivér' : 'Aktivér'}</button></div>` : ''}
          </li>`; }).join('')}</ul>
        <form id="addpf" class="inline-form"><label class="sr" for="np">Ny spiller</label><input class="input" id="np" name="name" placeholder="Navn på ny spiller" maxlength="30" required><button class="btn btn-primary" style="height:48px">Tilføj</button></form>
      </section>
    </div>
  </div>`;
}

function vPhone() {
  return `<div class="wrap view">
    <section class="ts-hero"><div class="eyebrow">Velkommen, ${esc(D.me.name.split(' ')[0])}</div><h1 class="display" style="margin-top:18px">Dit<br><span class="serif">mobilnummer.</span></h1></section>
    <form id="phonef" class="mf" style="max-width:520px">
      <p class="lead" style="margin:0 0 24px">Når du booker en bane, kan de andre betale dig direkte på MobilePay. Nummeret ses kun af holdet.</p>
      <label class="bk-f" style="padding:16px 18px"><span>Mobilnummer</span><input name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="Fx 20 30 40 50" maxlength="16" required></label>
      <div class="mf-actions" style="border:0;padding-top:20px"><button class="btn btn-primary btn-lg">Gem nummer <span class="arrow">→</span></button><button type="button" class="link small" style="appearance:none;border:0;background:none;cursor:pointer;color:var(--mute);font:500 14px var(--sans)" data-act="phone-skip">Spring over for nu</button></div>
    </form>
  </div>`;
}

function vProfil() {
  return `<div class="wrap view">
    <section class="hero" style="grid-template-columns:1fr"><div><div class="eyebrow">Din profil</div><h1 class="display" style="margin-top:18px">${esc(D.me.name.split(' ')[0])}<span class="serif">.</span></h1></div></section>
    ${pushBox(pushCache || 'off')}
    ${calBox()}
    <form id="phonef" class="form section" style="margin-top:48px">
      <div class="section-head" style="margin-bottom:24px"><h2 class="h2">Mobilnummer</h2></div>
      <div class="field"><label for="ph">Bruges til MobilePay, når du booker</label><input class="input" id="ph" name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="16" value="${esc(D.me.phone || '')}" placeholder="Fx 20 30 40 50"></div>
      <div class="actions"><button class="btn btn-lg">Gem nummer</button></div>
    </form>
    <form id="pwf" class="form section" style="margin-top:48px">
      <div class="section-head" style="margin-bottom:24px"><h2 class="h2">Skift adgangskode</h2></div>
      <input type="text" name="username" value="${esc(D.me.name)}" autocomplete="username" hidden>
      <div class="field"><label for="po">Nuværende adgangskode</label><input class="input" type="password" id="po" name="old" required autocomplete="current-password"></div>
      <div class="field"><label for="pn">Ny adgangskode</label><input class="input" type="password" id="pn" name="new" required minlength="4" autocomplete="new-password"><span class="hint">Mindst 4 tegn.</span></div>
      <div class="actions"><button class="btn btn-primary btn-lg">Gem ny kode</button><button type="button" class="btn btn-lg btn-ghost" data-act="logout">Log ud</button></div>
    </form>
  </div>`;
}
/* Kalenderabonnement: personligt, hemmeligt link (kan ikke bruges til at logge ind). */
let calKey = null;
const calHttps = k => `${C.url}/functions/v1/padel-cal?k=${k}`;
function calBox() {
  const name = hasPadel() ? 'træninger og kampe' : 'badmintontræninger';
  return `<section class="section push-box" style="margin-top:48px"><div class="section-head" style="margin-bottom:16px"><h2 class="h2">Kalender</h2></div>
    <p class="small mute" style="margin:0 0 16px;max-width:52ch">Få alle ${name} ind i telefonens kalender. De opdaterer sig selv, og hver aftale har et link direkte til tilmeldingen.</p>
    <div class="actions">${isIOS() || !/Android/.test(navigator.userAgent) ? '<button class="btn btn-blue btn-lg" data-act="cal-ios">Tilføj til kalender</button>' : ''}<button class="btn ${isIOS() ? '' : 'btn-blue btn-lg'}" data-act="cal-google">Google Kalender</button><button class="btn btn-ghost" data-act="cal-copy">Kopiér link</button></div>
    ${calKey ? '<p class="small mute" style="margin:14px 0 0">Linket er personligt. Del det ikke. <button class="linkbtn" data-act="cal-reset">Lav et nyt link</button> hvis det er kommet ud.</p>' : ''}</section>`;
}
async function getCalKey(reset) {
  if (!calKey || reset) calKey = await rpc('padel_cal_link', {p_token: token, p_reset: !!reset});
  return calKey;
}
const notFound = () => `<div class="wrap view"><div class="empty section"><span class="serif">Siden findes ikke</span><a class="link" href="#/traening">Til forsiden</a></div></div>`;

/* ---------------- nav + router ---------------- */
// Ikoner til menulinjen på mobil (streg, 24px).
const NAVI = (() => { const w = d => `<svg class="ni" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  return {
    cal: w('<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M9 14.5l2 2 4-4"/>'),
    shield: w('<path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.2-7.5 9.5-4.3-1.3-7.5-4.9-7.5-9.5V6z"/><path d="M8.5 12.5l2.3 2.3 4.7-4.8"/>'),
    grid: w('<rect x="3.5" y="4" width="17" height="16" rx="3"/><path d="M3.5 9.5h17M3.5 15h17M9.5 4v16"/>'),
    shuttle: w('<g transform="rotate(35 12 12)"><path d="M9 16.5h6v1a3 3 0 0 1-6 0z"/><path d="M9.3 16.5L6.5 4.5M14.7 16.5L17.5 4.5M12 16.5V3.8M6.5 4.5Q12 2.6 17.5 4.5M7.6 9.6h8.8"/></g>'),
    sliders: w('<path d="M5 6h9M18 6h1M5 12h3M12 12h7M5 18h11M20 18h-1"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2" transform="translate(-1 0)"/>'),
  }; })();
function renderNav(h) {
  if (!D) { $('#nav').innerHTML = ''; return; }
  const cur = h.startsWith('#/badminton') ? '#/badminton' : h.startsWith('#/kamp/') || h.startsWith('#/kampe') ? '#/kampe' : !h.startsWith('#/') || h === '#/' ? '#/traening' : h.startsWith('#/kamp/') ? '#/kampe' : h.startsWith('#/admin') ? '#/admin' : h.startsWith('#/traening') ? '#/traening' : h;
  const items = hasPadel() ? [['#/traening','Træning','cal'],['#/kampe','Kampe','shield'],['#/oversigt','Overblik','grid']] : [];
  if (hasBad()) items.push(['#/badminton','Badminton','shuttle']);
  if (isAdmin()) items.push(['#/admin','Admin','sliders']);
  $('#nav').innerHTML = items.map(([href, t, ic]) => `<a href="${href}" ${cur === href ? 'aria-current="page"' : ''}>${NAVI[ic]}<span>${t}</span></a>`).join('')
    + `<a class="me" href="#/profil" ${cur === '#/profil' ? 'aria-current="page"' : ''} aria-label="Din profil">${mono(D.me)}<span>${esc(D.me.name.split(' ')[0])}</span></a>`;
}
function render(quiet) {
  const h = location.hash || '#/traening';
  const routeChanged = h !== lastRoute; lastRoute = h;
  document.body.classList.toggle('no-anim', !!quiet && !routeChanged);
  let html, title = 'De Blå Mænd — Padel';
  document.body.classList.toggle('is-login', !token);
  if (!token) {
    html = vLogin(); title = isFjer() ? 'Log ind — Mandags Fjer' : 'Log ind — De Blå Mænd';
  } else if (h === '#/login') { location.replace('#/traening'); return; }
  else if (!D) html = '<div class="wrap"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
  else if (!D.me.phone && !sessionStorage.getItem('dbm-phone-skip') && h !== '#/profil') { html = vPhone(); title = 'Mobilnummer — De Blå Mænd'; }
  else if (!hasPadel() && !h.startsWith('#/badminton') && h !== '#/profil') { location.replace('#/badminton'); return; }
  else {
    let m;
    if (h.startsWith('#/badminton') && hasBad() && window.Badminton) { html = window.Badminton.view(h); title = 'Badminton — Mandags Fjer'; }
    else if ((m = h.match(/^#\/kamp\/(\d+)$/))) { html = vKamp(+m[1]); const x = D.matches.find(y => y.id === +m[1]); if (x) title = `${x.opponent} — De Blå Mænd`; }
    else if (h.startsWith('#/traening') && window.Training) { html = window.Training.view(h); title = 'Træning — De Blå Mænd'; }
    else if (h === '#/oversigt') { html = vOversigt(); title = 'Overblik — De Blå Mænd'; }
    else if (h === '#/profil') html = vProfil();
    else if (isAdmin() && h === '#/admin') html = vAdmin();
    else if (canMatches() && h === '#/admin/ny') html = vMatchForm(null);
    else if (canMatches() && (m = h.match(/^#\/admin\/kamp\/(\d+)$/))) html = vMatchForm(+m[1]);
    else if (isAdmin() && (m = h.match(/^#\/admin\/hold\/(\d+)$/))) html = vLineup(+m[1]);
    else if (h === '#/kampe' || h === '#/kampe/liste') html = vKampe();
    else if (window.Training) { html = window.Training.view('#/traening'); title = 'Træning — De Blå Mænd'; }
    else html = '<div class="wrap"><div class="skel"></div><div class="skel"></div></div>';
  }
  document.title = title;
  if (h === '#/profil' && token) refreshPush();
  document.documentElement.classList.toggle('sport-badminton', onBad());
  { const bad = document.documentElement.classList.contains('sport-badminton'), br = document.querySelector('.brand'); if (br) { br.href = bad ? '#/badminton' : '#/traening'; br.setAttribute('aria-label', (bad ? 'Mandags Fjer' : 'De Blå Mænd') + ', forside'); } }
  renderNav(h);
  const galX = ($('.gal ul') || {}).scrollLeft || 0; // behold galleriets plads, når siden tegnes igen
  $('#app').innerHTML = html;
  if (galX && $('.gal ul')) $('.gal ul').scrollLeft = galX;
}

/* ---------------- events ---------------- */
window.addEventListener('hashchange', () => { if (!location.hash.startsWith('#/admin/hold/')) LU = null; render(); if (!(window.Training && window.Training.keepScroll)) window.scrollTo({top:0}); $('#app').focus({preventScroll:true}); if (location.hash === '#/kampe/liste') { const b = $('#indskrevne'); if (b) b.scrollIntoView({block:'start'}); } });
window.addEventListener('scroll', () => $('#head').classList.toggle('scrolled', scrollY > 8), {passive:true});

async function handle(el, e) {
  const a = el.dataset.act;
  if (a === 'trmore') { const id = +el.dataset.p; trOpen = trOpen === id ? null : id; render(true); }
  else if (a === 'unpick') { loginSel = null; loginErr = ''; render(true); setTimeout(() => { const w = $('#who'); if (w) { w.focus({preventScroll:true}); w.select(); } }, 60); }
  else if (a === 'pwshow') { const p = $('#pw'), on = p.type === 'password'; p.type = on ? 'text' : 'password'; const p2 = $('#pw2'); if (p2) p2.type = p.type; el.textContent = on ? 'Skjul' : 'Vis'; el.setAttribute('aria-label', on ? 'Skjul adgangskode' : 'Vis adgangskode'); p.focus(); }
  else if (a === 'signup') {
    const mid = +el.dataset.m, s = el.dataset.s, cur = mine(mid);
    const nx = cur === s ? '' : s;
    await act('padel_set_signup', {p_match_id: mid, p_status: nx}, nx ? `Gemt · ${STATUS[s]}` : 'Dit svar er fjernet',
      d => { d.signups = d.signups.filter(x => !(x.match_id === mid && x.player_id === d.me.id)); if (nx) d.signups.push({match_id: mid, player_id: d.me.id, status: nx}); }).catch(() => {});
  }
  else if (a === 'adminsig') {
    const mid = +el.dataset.m, pid = +el.dataset.p, next = {'':'ja', ja:'maaske', maaske:'nej', nej:''}[statusOf(mid, pid)];
    await act('padel_admin_signup', {p_match_id: mid, p_player_id: pid, p_status: next}, `${pl(pid).name} · ${next ? STATUS[next] : 'intet svar'}`).catch(() => {});
  }
  else if (a === 'delmatch') {
    if (!el.dataset.confirm) { el.dataset.confirm = 1; el.textContent = 'Tryk igen for at slette'; return; }
    await act('padel_match_remove', {p_match_id: +el.dataset.m}, 'Kampen er slettet').then(() => location.hash = '#/kampe').catch(() => {});
  }
  else if (a === 'lu-save') {
    const slots = Object.entries(LU.slots).filter(([, v]) => v).map(([k, v]) => { const [round, dbl, slot] = k.split('-').map(Number); return {round, dbl, slot, player_id: v}; });
    const pub = el.dataset.pub === '1', mid = LU.mid;
    await act('padel_save_lineup', {p_match_id: mid, p_slots: slots, p_published: pub}, pub ? 'Holdet er offentliggjort' : 'Kladden er gemt').then(() => { if (pub) { notify('lineup_published', mid); location.hash = '#/kamp/' + mid; } }).catch(() => {});
  }
  else if (a === 'lu-suggest') {
    const m = D.matches.find(x => x.id === LU.mid), sg = m && suggestLineup(m); if (!sg || !sg.pairs) return;
    LU.slots = {}; [1,2].forEach(r => sg.rounds[r-1].forEach((pr, i) => { LU.slots[`${r}-${i+1}-1`] = pr[0].id; LU.slots[`${r}-${i+1}-2`] = pr[1].id; }));
    render(true); toast('Forslaget er sat ind. Husk at gemme.'); const b = document.getElementById('lu-board'); if (b) b.scrollIntoView({behavior:'smooth', block:'start'});
  }
  else if (a === 'lu-clear') { LU.slots = {}; render(true); }
  else if (a === 'lu-add') {
    const pid = +el.dataset.p, used = r => Object.entries(LU.slots).some(([k, v]) => v === pid && k[0] === String(r));
    let placed = false;
    for (const r of [1,2]) { if (used(r)) continue;
      for (const d of [1,2,3]) { for (const sl of [1,2]) { const k = `${r}-${d}-${sl}`; if (!LU.slots[k]) { LU.slots[k] = pid; placed = true; break; } } if (placed) break; }
      if (placed) break; }
    if (!placed) toast(`${pl(pid).name} kan ikke placeres flere steder`, true);
    render(true);
  }
  else if (a === 'resetpw') {
    if (!el.dataset.confirm) { el.dataset.confirm = 1; el.textContent = 'Bekræft nulstilling'; return; }
    await act('padel_update_player', {p_player_id: +el.dataset.p, p_name: null, p_active: null, p_reset_password: true}, 'Koden er nulstillet. Spilleren vælger en ny ved næste login.').catch(() => {});
  }
  else if (a === 'push-on') { el.disabled = true; try { await enablePush(); } catch (e) { toast(e.message || 'Kunne ikke slå adviseringer til', true); } pushCache = null; refreshPush(); }
  else if (a === 'push-off') { await disablePush(); pushCache = null; refreshPush(); }
  else if (a === 'push-test') { const r = await notify('test', 'x'); toast(r.sent ? 'Testbeskeden er sendt' : (r.error || r.note || 'Ingen telefoner modtog beskeden'), !r.sent); }
  else if (a === 'cal-ios' || a === 'cal-google' || a === 'cal-copy' || a === 'cal-reset') {
    // Åbn et vindue med det samme (inden await), så telefonen ikke blokerer det som pop-up.
    const w = a === 'cal-google' ? window.open('', '_blank') : null;
    try {
      const k = await getCalKey(a === 'cal-reset'), https = calHttps(k), webcal = https.replace(/^https:/, 'webcal:');
      if (a === 'cal-ios') location.href = webcal;
      else if (a === 'cal-google') { const u = 'https://calendar.google.com/calendar/r?cid=' + encodeURIComponent(webcal); if (w) w.location = u; else location.href = u; }
      else if (a === 'cal-copy') { await navigator.clipboard.writeText(https).then(() => toast('Kalenderlinket er kopieret'), () => prompt('Kopiér linket', https)); }
      else toast('Du har fået et nyt link. Det gamle virker ikke længere, så tilføj kalenderen igen.');
      render(true);
    } catch (err) { if (w) w.close(); toast(err.message || 'Kunne ikke hente kalenderlinket', true); }
  }
  else if (a === 'push-hide') { localStorage.setItem('dbm-push-hide', '1'); render(true); }
  else if (a === 'canmatch') { const p = pl(+el.dataset.p), on = !p.can_matches; await act('padel_player_matches', {p_player_id: p.id, p_on: on}, on ? `${p.name} kan nu oprette kampe` : `${p.name} kan ikke længere oprette kampe`).catch(() => {}); }
  else if (a === 'phone-skip') { sessionStorage.setItem('dbm-phone-skip', '1'); render(); }
  else if (a === 'sport') {
    const p = pl(+el.dataset.p), k = el.dataset.s, cur = sp(p), next = cur.includes(k) ? cur.filter(x => x !== k) : cur.concat(k);
    if (!next.length) { toast('En spiller skal have mindst én sport', true); return; }
    await act('padel_player_sports', {p_player_id: p.id, p_sports: next}, `${p.name}: ${next.map(x => x === 'padel' ? 'Padel' : 'Badminton').join(' og ')}`).catch(() => {});
  }
  else if (a === 'toggleactive') await act('padel_update_player', {p_player_id: +el.dataset.p, p_name: null, p_active: el.dataset.a === '1', p_reset_password: false}, 'Gemt').catch(() => {});
  else if (a === 'logout') { try { await rpc('padel_logout', {p_token: token}); } catch (_) {} logoutLocal(); }
}
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (el) { if (el.dataset.act.startsWith('t-')) return; e.preventDefault(); if (!el.disabled) handle(el, e); return; }
  const row = e.target.closest('[data-go]');
  if (row && !e.target.closest('a,button,select,input')) location.hash = row.dataset.go;
});
document.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role="button"][data-act]')) { e.preventDefault(); handle(e.target, e); }
});
document.addEventListener('change', e => {
  const li = e.target.dataset.list;
  if (li !== undefined) { saveList(+li, e.target.value ? +e.target.value : null); return; }
  const k = e.target.dataset.slot;
  if (k && LU) { LU.slots[k] = e.target.value ? +e.target.value : null; render(true); const s = document.querySelector(`[data-slot="${k}"]`); if (s) s.focus(); }
});
async function doLogin(id, pw) {
  const r = await rpc('padel_login', {p_player_id: id, p_password: pw});
  if (r && r.error) throw new Error(r.error);
  token = r.token; localStorage.setItem(TK, token); if (loginSel) localStorage.setItem(LAST, loginSel.name); loginSel = null; loginErr = ''; sessionStorage.removeItem('dbm-phone-skip'); lastTouch = 0; touch();
  toast(r.first ? `Velkommen, ${r.name.split(' ')[0]}. Din kode er gemt.` : `Velkommen, ${r.name.split(' ')[0]}`);
  const go = isFjer() ? '#/badminton' : '#/traening';
  if (location.hash === go || (!location.hash && go === '#/traening')) render(); else location.hash = go;
  await load();
}
document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, fd = Object.fromEntries(new FormData(f)), btn = f.querySelector('button:not([type=button])');
  if (btn) btn.disabled = true;
  try {
    if (f.id === 'whof') {
      const q = ($('#who').value || '').trim(); loginQ = q;
      if (!q) { loginErr = 'Skriv dit navn eller dine initialer'; render(true); $('#who').focus(); return; }
      const r = await rpc('padel_login_lookup', {p_name: q});
      if (r && r.error) { loginErr = r.error; render(true); const w = $('#who'); if (w) { w.focus({preventScroll:true}); w.select(); } return; }
      loginSel = r; loginErr = ''; render(true); setTimeout(() => { const p = $('#pw'); if (p) p.focus({preventScroll:true}); }, 60);
    } else if (f.id === 'loginf') {
      const pw2 = $('#pw2');
      if (pw2 && pw2.value !== $('#pw').value) { toast('De to adgangskoder er ikke ens', true); return; }
      await doLogin(loginSel.id, $('#pw').value);
    } else if (f.id === 'phonef') {
      await act('padel_set_phone', {p_phone: fd.phone || ''}, fd.phone ? 'Dit mobilnummer er gemt' : 'Nummeret er fjernet');
    } else if (f.id === 'matchf') {
      const id = (location.hash.match(/kamp\/(\d+)/) || [])[1];
      const mid = await act('padel_save_match', {p_match: {...fd, id: id ? +id : null, home: fd.home === 'true'}}, id ? 'Kampen er opdateret' : 'Kampen er oprettet');
      if (!id && mid) notify('match_created', mid);
      location.hash = '#/kamp/' + (id || mid);
    } else if (f.id === 'addpf') {
      await act('padel_add_player', {p_name: fd.name}, `${fd.name} er tilføjet`);
    } else if (f.id === 'pwf') {
      await act('padel_change_password', {p_old: fd.old, p_new: fd.new}, 'Din adgangskode er ændret'); f.reset();
    }
  } catch (err) {
    if (f.id === 'loginf' || f.id === 'whof') toast(err.message, true);
  } finally { if (btn && btn.isConnected) btn.disabled = false; }
});

document.addEventListener('input', e => {
  if (e.target.id !== 'f-loc' && e.target.id !== 'f-addr') return;
  const box = $('#mf-maps'); if (!box) return;
  const q = placeQ({location: $('#f-loc').value.trim(), address: $('#f-addr').value.trim()});
  box.innerHTML = q ? `<a class="link small" href="${esc(mapsUrl(q, true))}" target="_blank" rel="noopener">${pin} Tjek placeringen på kortet</a>` : '';
});

window.PADEL = {setData, notify, pushState, isIOS, isStandalone, 
  get D() { return D; }, get token() { return token; },
  rpc, act, load, render, toast, esc, mono, avImg, gallery, figur, avNotice, hasAv: p => !!avOf(p), person, plural, courtArt,
  dt, today, daysTo, relDay, longDate, MON, MONL, WD, WDL, TONES, ini, isAdmin, pl, active
};
idleCheck();
render();
// Vis sidst kendte data med det samme, og hent friske data bagefter.
if (token) { try { const c = JSON.parse(localStorage.getItem(CACHE) || 'null'); if (c && c.me) { setData(c); render(); } } catch (_) {} }
if (token) load(!!D).catch(e => toast(e.message, true));
})();

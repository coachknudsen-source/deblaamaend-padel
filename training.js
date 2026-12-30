/* De Blå Mænd — træning (padel onsdag / badminton mandag): kalender, turnering, rangliste, spillere.
   Samme motor bruges til begge sportsgrene via makeSport(C). */
'use strict';
function makeSport(C) {
const P = window.PADEL;
const $ = s => document.querySelector(s);
const { esc, mono, dt, MON, MONL, WD, WDL } = P;
// Sport-afgrænset udsnit af data: spillere, dage (ugedag) og turneringer for netop denne sport.
let _src = null, _view = null;
const D = () => {
  const G = P.D; if (!G) return G;
  if (_src === G && _view) return _view;
  const has = p => (p.sports || ['padel']).includes(C.sport);
  const isDay = d => C.extra ? dt(d).getDay() !== 1 : dt(d).getDay() === C.wd;
  const players = G.players.filter(has), Pm = {}; players.forEach(p => Pm[p.id] = p);
  const tournaments = G.tournaments.filter(t => (t.sport || 'padel') === C.sport), tids = new Set(tournaments.map(t => t.id));
  _view = {...G, players, P: Pm, tournaments, tresults: G.tresults.filter(r => tids.has(r.t)),
    tdays: G.tdays.filter(x => isDay(x.day)), tsignups: G.tsignups.filter(x => isDay(x.day)), tbookers: G.tbookers.filter(x => isDay(x.day))};
  _src = G; return _view;
};
const mine = () => C.sport === 'badminton' ? location.hash.startsWith(C.base) : !location.hash.startsWith('#/badminton');
const courtName = k => C.courts[k];

/* ---------------- local state ---------------- */
const S = {
  open: {},             // fremtidige træninger der er foldet ud
  setup: null,          // setup form state
  tcache: {},           // tournament id -> {id, day, status, state}
  sel: null,            // selected player (racket) in play view
  editing: null,        // player id being renamed
  showFix: false,
  rankTab: 'point',
  saving: {},
};
const T = { left: 0, total: 0, running: false, end: 0, h: null, lock: null, rung: false };

/* ---------------- helpers ---------------- */
const iso = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const todayIso = () => iso(P.today());
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const key = (a, b) => a < b ? a + '-' + b : b + '-' + a;
const all = () => D().players.filter(p => p.active);
const team = () => all().filter(p => !p.guest);
const pl = id => (D().P[id]) || (P.D && P.D.P[id]) || {id, name: '?'};
const first = n => { const f = String(n).split(' ')[0]; const P0 = window.PADEL.D; return P0 && P0.players.filter(p => p.active && String(p.name).split(' ')[0] === f).length > 1 ? String(n) : f; };
const fmtDay = s => { const d = dt(s); return `${WDL[d.getDay()]} ${d.getDate()}. ${MONL[d.getMonth()]}`; };
const shortDay = s => { const d = dt(s); return `${d.getDate()}. ${MON[d.getMonth()]}`; };
const nameOf = (st, id) => (st && st.names && st.names[id]) || pl(id).name;

function calDays() {
  const base = wednesdays(), t = todayIso();
  const extra = D().tdays.filter(x => x.extra && x.day >= t).map(x => x.day);
  return [...new Set(base.concat(extra))].sort();
}
function wednesdays() {
  const out = [], t = P.today(), end = new Date(t); end.setDate(end.getDate() + 61);
  const d = new Date(t); while (d.getDay() !== C.wd) d.setDate(d.getDate() + 1);
  for (; d <= end; d.setDate(d.getDate() + 7)) out.push(iso(d));
  return out;
}
const tday = day => D().tdays.find(x => x.day === day) || {day, rantz: false, city: false};
const tsign = day => D().tsignups.filter(s => s.day === day);
const tstatus = (day, pid) => (D().tsignups.find(s => s.day === day && s.player_id === pid) || {}).status || '';
const bookers = day => D().tbookers.filter(b => b.day === day).sort((a, b) => a.slot - b.slot);

/* ---------------- ranking ---------------- */
function doneTournaments() { return D().tournaments.filter(t => t.status === 'done').sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : a.id - b.id); }
function ranking() {
  const agg = {};
  all().forEach(p => agg[p.id] = {id: p.id, total: 0, n: 0, wins: 0, sort: p.sort || p.id});
  D().tresults.forEach(r => { const a = agg[r.p]; if (!a) return; a.total += r.pts; a.n++; a.wins += r.w; });
  const list = Object.values(agg).map(a => ({...a, avg: a.n ? a.total / a.n : 0}));
  list.sort((x, y) => (y.n > 0) - (x.n > 0) || y.avg - x.avg || y.total - x.total || x.sort - y.sort);
  list.forEach(a => { a.place = a.n ? 1 + list.filter(b => b.n && b.avg > a.avg + 1e-9).length : null; });
  return list;
}
const placeOf = (rows, val) => 1 + rows.filter(v => v > val).length;
function lastPodium() {
  const ts = doneTournaments(); if (!ts.length) return null;
  const t = ts[ts.length - 1], rs = D().tresults.filter(r => r.t === t.id);
  if (!rs.length) return null;
  const pts = rs.map(r => r.pts);
  const steps = {1: [], 2: [], 3: []};
  rs.forEach(r => { const p = placeOf(pts, r.pts); if (p <= 3) steps[p].push(r); });
  return {t, steps};
}

/* ---------------- tournament engine ---------------- */
function history(rounds) {
  const h = {pp: {}, oo: {}, games: {}, rests: {}};
  rounds.forEach(r => {
    r.m.forEach(m => {
      [m.a, m.b].forEach(pr => { h.pp[key(pr[0], pr[1])] = (h.pp[key(pr[0], pr[1])] || 0) + 1; pr.forEach(x => h.games[x] = (h.games[x] || 0) + 1); });
      m.a.forEach(x => m.b.forEach(y => h.oo[key(x, y)] = (h.oo[key(x, y)] || 0) + 1));
    });
    r.rest.forEach(x => h.rests[x] = (h.rests[x] || 0) + 1);
  });
  return h;
}
function buildRounds(o) {
  // o: {ids, rankIdx:{id:i}, courts, from, total, format, fixed:[[a,b]], prev:[rounds]}
  const h = history(o.prev);
  const fixed = (o.fixed || []).filter(f => o.ids.includes(f[0]) && o.ids.includes(f[1]));
  const inFixed = {}; fixed.forEach(f => { inFixed[f[0]] = f; inFixed[f[1]] = f; });
  const rk = id => o.rankIdx[id] ?? 99;
  const out = [];
  for (let r = o.from; r < o.total; r++) {
    const n = o.ids.length, c = Math.max(0, Math.min(o.courts, Math.floor(n / 4))), need = 4 * c;
    if (!c) { out.push({m: [], rest: o.ids.slice()}); continue; }
    // units
    const units = []; const seen = {};
    o.ids.forEach(id => { if (seen[id]) return; const f = inFixed[id]; if (f) { units.push(f.slice()); seen[f[0]] = seen[f[1]] = 1; } else { units.push([id]); seen[id] = 1; } });
    const g = id => h.games[id] || 0, rs = id => h.rests[id] || 0;
    shuffle(units).sort((a, b) => Math.max(...a.map(g)) - Math.max(...b.map(g)) || Math.min(...b.map(rs)) - Math.min(...a.map(rs)));
    const play = [], rest = [];
    units.forEach(u => { if (play.length + u.length <= need) play.push(...u); else rest.push(...u); });
    if (play.length < need) { // fill by splitting a fixed pair if needed
      while (play.length < need && rest.length) play.push(rest.shift());
    }
    let best = null, bs = 1e12;
    const fixedPairs = fixed.filter(f => play.includes(f[0]) && play.includes(f[1]));
    const singles = play.filter(x => !fixedPairs.some(f => f.includes(x)));
    for (let k = 0; k < 2500; k++) {
      const sg = shuffle(singles.slice()), pairs = fixedPairs.map(f => f.slice());
      for (let i = 0; i < sg.length; i += 2) pairs.push([sg[i], sg[i + 1]]);
      shuffle(pairs);
      let s = 0; const ms = [];
      for (let i = 0; i < pairs.length; i += 2) {
        const A = pairs[i], B = pairs[i + 1]; ms.push({a: A, b: B, res: null});
        [A, B].forEach(pr => { const fx = fixedPairs.some(f => f.includes(pr[0]) && f.includes(pr[1])); if (!fx) s += 1000 * (h.pp[key(pr[0], pr[1])] || 0); });
        A.forEach(x => B.forEach(y => s += 3 * (h.oo[key(x, y)] || 0)));
        const sa = rk(A[0]) + rk(A[1]), sb = rk(B[0]) + rk(B[1]);
        if (o.format === 'topbund') {
          s += 2.5 * Math.abs(sa - sb);
          [A, B].forEach(pr => s += 1.2 * Math.max(0, n - Math.abs(rk(pr[0]) - rk(pr[1]))));
        } else s += 0.6 * Math.abs(sa - sb);
      }
      if (s < bs) { bs = s; best = ms; }
    }
    best.sort((x, y) => (rk(x.a[0]) + rk(x.a[1]) + rk(x.b[0]) + rk(x.b[1])) - (rk(y.a[0]) + rk(y.a[1]) + rk(y.b[0]) + rk(y.b[1])));
    best.forEach(m => {
      [m.a, m.b].forEach(pr => { h.pp[key(pr[0], pr[1])] = (h.pp[key(pr[0], pr[1])] || 0) + 1; pr.forEach(x => h.games[x] = (h.games[x] || 0) + 1); });
      m.a.forEach(x => m.b.forEach(y => h.oo[key(x, y)] = (h.oo[key(x, y)] || 0) + 1));
    });
    rest.forEach(x => h.rests[x] = (h.rests[x] || 0) + 1);
    out.push({m: best, rest});
  }
  return out;
}
function repeats(rounds, fixed) {
  const pp = {}; let rep = 0;
  const isFixed = (a, b) => (fixed || []).some(f => f.includes(a) && f.includes(b));
  rounds.forEach(r => r.m.forEach(m => [m.a, m.b].forEach(pr => { if (isFixed(pr[0], pr[1])) return; const k = key(pr[0], pr[1]); pp[k] = (pp[k] || 0) + 1; if (pp[k] > 1) rep++; })));
  return rep;
}
function bestBuild(o) {
  const t0 = Date.now(); let best = null, br = 1e9;
  let it = 0; do { const r = buildRounds(o), rep = repeats(o.prev.concat(r), o.fixed); if (rep < br) { br = rep; best = r; } it++; } while (br > 0 && it < 300 && Date.now() - t0 < 1200);
  return best;
}
function feasibility(n, courts, R, fixedCount) {
  const c = Math.min(courts, Math.floor(n / 4)); if (!c) return {ok: false, msg: 'Der skal mindst være 4 spillere.'};
  const slots = R * 2 * c - (fixedCount ? R * Math.min(fixedCount, 2 * c) : 0);
  const avail = n * (n - 1) / 2 - fixedCount;
  const perPlayer = R * 4 * c / n;
  if (slots > avail || perPlayer > n - 1) return {ok: true, warn: `Med ${n} spillere og ${R} runder kan det ikke undgås, at nogle makkerpar gentages.`};
  return {ok: true};
}
function standings(st) {
  const o = {};
  st.players.forEach(i => o[i] = {id: i, pts: 0, w: 0, d: 0, l: 0, b: 0, played: 0});
  st.rounds.forEach(r => r.m.forEach(m => {
    if (!m.res) return;
    const all4 = m.a.concat(m.b); all4.forEach(i => { if (!o[i]) o[i] = {id: i, pts: 0, w: 0, d: 0, l: 0, b: 0, played: 0}; o[i].played++; });
    if (m.res === 'd') { all4.forEach(i => { o[i].d++; o[i].pts += 1; }); return; }
    const W = m.res === 'a' ? m.a : m.b, L = m.res === 'a' ? m.b : m.a;
    const rp = i => (st.rp && st.rp[i]) || 0;
    const bonus = (rp(W[0]) + rp(W[1])) < (rp(L[0]) + rp(L[1])) ? 1 : 0;
    W.forEach(i => { o[i].w++; o[i].pts += 2 + bonus; o[i].b += bonus; });
    L.forEach(i => o[i].l++);
  }));
  const list = Object.values(o).sort((a, b) => b.pts - a.pts || b.w - a.w || a.l - b.l);
  const pts = list.map(x => x.pts); list.forEach(x => x.place = placeOf(pts, x.pts));
  return list;
}

/* ---------------- persistence ---------------- */
async function getT(id, force) {
  if (!force && S.tcache[id]) return S.tcache[id];
  const fromList = D().tournaments.find(t => t.id === id);
  if (!force && fromList && fromList.state) { S.tcache[id] = JSON.parse(JSON.stringify(fromList)); return S.tcache[id]; }
  const t = await P.rpc('padel_tournament_get', {p_token: P.token, p_id: id});
  if (t) S.tcache[id] = t;
  return t;
}
function persist(t) {
  clearTimeout(S.saving[t.id]);
  S.saving[t.id] = setTimeout(() => {
    P.rpc('padel_tournament_save', {p_token: P.token, p_id: t.id, p_day: null, p_state: t.state, p_results: null})
      .catch(e => P.toast('Kunne ikke gemme: ' + e.message, true));
  }, 350);
}

/* ---------------- shared components ---------------- */
function ball(p, size) {
  if (P.hasAv(p)) return `<span class="tb av ${size || ''}" aria-hidden="true">${P.avImg(p)}</span>`;
  const c = P.TONES[p.id % P.TONES.length];
  return `<span class="tb ${size || ''}" style="--c:${c}" aria-hidden="true"><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="19" fill="var(--ball)"/><path d="M3 14c9 5 25 5 34 0M3 26c9-5 25-5 34 0" stroke="#fff" stroke-width="1.6" fill="none" opacity=".9"/></svg><b>${esc(P.ini(p.name))}</b></span>`;
}
function subnav(cur) {
  const items = [[C.base + '', 'Kalender'], [C.base + '/rangliste', 'Rangliste'], [C.base + '/spillere', 'Spillere']];
  return `<nav class="subnav" aria-label="${C.name}">${items.map(([h, t]) => `<a href="${h}" ${cur === h ? 'aria-current="page"' : ''}>${t}</a>`).join('')}<span class="sp"></span><a class="btn btn-primary btn-sm" href="${C.base}/ny">Byg turnering</a></nav>`;
}
function podium() {
  const pd = lastPodium();
  if (!pd) return `<div class="pod pod-empty" aria-label="Skamlen er tom">
    <div class="pod-head"><div><div class="eyebrow">Skamlen</div><div class="pod-day">Venter på første turnering</div></div><a class="more" href="${C.base}/ny">Byg turnering →</a></div>
    <div class="pod-steps">${[2, 1, 3].map(n => `<div class="pod-col p${n}"><div class="pod-who"><div class="pod-av"><span class="pod-mono none">?</span></div><div class="pod-name pod-faint">Ledig</div><div class="pod-pts">&nbsp;</div></div><div class="pod-block"><span class="serif">${n}</span></div></div>`).join('')}</div>
  </div>`;
  const meId = D().me.id;
  const names = rs => { const n = rs.map(r => esc(first(pl(r.p).name))); return n.length > 1 ? n.slice(0, -1).join(', ') + ' & ' + n[n.length - 1] : n[0]; };
  const step = n => {
    const rs = pd.steps[n];
    const who = rs.length ? `<div class="pod-av${rs.length > 1 ? ' multi' : ''}">${rs.map(r => { const p = pl(r.p); return `<span class="pod-mono${p.id === meId ? ' me' : ''}${P.hasAv(p) ? ' av' : ''}" style="--c:${P.TONES[p.id % P.TONES.length]}">${P.hasAv(p) ? P.avImg(p) : esc(P.ini(p.name))}</span>`; }).join('')}</div>
      <div class="pod-name">${names(rs)}</div><div class="pod-pts num">${rs[0].pts} point${rs.length > 1 ? ' · delt' : ''}</div>`
      : '<div class="pod-av"><span class="pod-mono none">–</span></div><div class="pod-name pod-faint">Ingen</div><div class="pod-pts">&nbsp;</div>';
    return `<div class="pod-col p${n}"><div class="pod-who">${who}</div><div class="pod-block"><span class="serif">${n}</span></div></div>`;
  };
  return `<div class="pod" aria-label="Top 3 fra seneste træning">
    <div class="pod-head"><div><div class="eyebrow">Skamlen</div><div class="pod-day">Seneste træning · ${shortDay(pd.t.day)}</div></div><a class="more" href="${C.base}/rangliste">Rangliste →</a></div>
    <div class="pod-steps">${step(2)}${step(1)}${step(3)}</div>
  </div>`;
}
function runningBanner() {
  const r = D().tournaments.filter(t => t.status === 'running');
  if (!r.length) return '';
  return r.map(t => { const st = t.state || {}; const cur = (st.cur || 0) + 1, tot = (st.rounds || []).length;
    return `<a class="live" href="${C.base}/t/${t.id}"><span class="dotlive"></span><span><b>Turnering i gang</b> · ${shortDay(t.day)} · runde ${cur} af ${tot}</span><span class="arrow">→</span></a>`; }).join('');
}

/* ---------------- view: calendar / overview ---------------- */
function vHome() {
  const days = calDays(), next = days[0];
  const me = D().me;
  const nextCard = () => {
    const d = tday(next), s = tsign(next), yes = s.filter(x => x.status === 'ja').length, booked = Object.keys(C.courts).some(k => d[k]), mine = tstatus(next, me.id);
    return `<div class="next">${P.courtArt()}
      <div class="eyebrow">Næste træning · <span class="count">${P.relDay(next)}</span></div>
      <h2>${fmtDay(next)}</h2>
      <p>${d.extra ? 'Ekstra træning · ' : ''}${d.time || C.time ? `Kl. ${esc(d.time || C.time)}` : '<span style="color:#F2A93B">Tid ikke sat</span>'} · ${booked ? `${C.bookedTxt(Object.keys(C.courts).filter(k => d[k]).map(courtName))}` : `<span style="color:#F2A93B">${C.notBooked}</span>`} · ${yes} tilmeldt</p>
      ${C.pay && d.city && d.door_code ? `<p class="door">Dørkode City <b class="num">${esc(d.door_code)}</b></p>` : ''}
      <div class="row-end"><div class="rsvp" role="group" aria-label="Din tilmelding">${signBtn(next, 'ja', mine)}${signBtn(next, 'nej', mine)}</div></div></div>`;
  };
  return `<div class="wrap view">
    ${C.sport === 'padel' ? P.gallery() : ''}
    <section class="hero">
      <div><div class="eyebrow">${C.eyebrow}</div><h1 class="display" style="margin-top:18px">${C.title}</h1></div>
      <div class="hero-meta">${nextCard()}</div>
    </section>
    ${C.pay ? P.avNotice() : ''}
    ${runningBanner()}
    ${pushPrompt()}
    <section class="section" style="margin-top:56px">${podium()}</section>
    <section class="section">${subnav(C.base + '')}
      ${C.extra ? addTraining() : ''}
      <ol class="cal">${days.map((d, i) => calRow(d, i >= 2 && !S.open[d] && !location.hash.endsWith('/dag/' + d))).join('')}</ol>
    </section>
  </div>`;
}
function pushPrompt() {
  if (localStorage.getItem('dbm-push-hide') || !('Notification' in window || P.isIOS())) return '';
  if ('Notification' in window && Notification.permission !== 'default') return '';
  return `<div class="push-prompt"><div><b>Få besked på telefonen</b><span>Om ekstra træninger, nye kampe og når du er sat på holdet.</span></div><a class="btn btn-sm btn-blue" href="#/profil">Slå til</a><button class="icon" data-act="push-hide" aria-label="Skjul">×</button></div>`;
}
function addTraining() {
  const t = new Date(P.today()); t.setDate(t.getDate() + 1); if (t.getDay() === 3 || t.getDay() === 1) t.setDate(t.getDate() + 1);
  return `<details class="addtr"><summary><span class="plus">+</span>Tilføj træning<span class="mute small">på en anden dag end onsdag</span></summary>
    <div class="addtr-f">
      <label class="bk-f"><span>Dato</span><input type="date" id="at-day" value="${iso(t)}" min="${todayIso()}"></label>
      <label class="bk-f"><span>Tidspunkt</span><input id="at-time" placeholder="Fx 17–19" maxlength="20"></label>
      <button class="btn btn-primary" data-act="t-addtr">Opret træning</button>
    </div>
    <p class="small mute">Du bliver selv tilmeldt. Mandag er badmintondag, så den kan ikke vælges.</p></details>`;
}
const signBtn = (day, k, mine) => `<button type="button" class="${k}" aria-pressed="${mine === k}" data-act="t-sign" data-day="${day}" data-s="${k}"><span class="pip"></span>${k === 'ja' ? 'Tilmeld' : 'Meld afbud'}</button>`;
/* Booking: dørkode (City), pris og betaling via MobilePay. */
const kr = v => (Math.round(v * 100) / 100).toLocaleString('da-DK', {maximumFractionDigits: 2}) + ' kr.';
function bookingBox(day, td, yes, bk) {
  const me = D().me, price = td.price != null ? +td.price : null, n = yes.length;
  const per = price && n ? Math.ceil(price / n) : null;
  const booker = bk[0] ? pl(bk[0].player_id) : null, iAmBooker = bk.some(b => b.player_id === me.id);
  const paid = new Set((D().tpaid || []).filter(x => x.day === day).map(x => x.player_id));
  const meIn = yes.some(x => x.player_id === me.id), phone = booker && booker.phone;
  const payers = yes.map(x => x.player_id).filter(id => !booker || id !== booker.id);
  const msg = per && booker ? `Padel ${fmtDay(day)}: ${per} kr. pr. person til ${booker.name}${phone ? ' på MobilePay ' + phone : ''}. Tak!` : '';
  let pay = '';
  if (per && booker && meIn && !iAmBooker) {
    const me_paid = paid.has(me.id);
    pay = `<div class="bk-pay ${me_paid ? 'done' : ''}"><div class="bk-pay-t"><b>${me_paid ? 'Du har betalt' : `Betal ${esc(first(booker.name))} ${per} kr.`}</b><span>${phone ? `MobilePay <span class="num">${esc(phone)}</span>` : `${esc(first(booker.name))} har ikke tilføjet sit MobilePay-nummer endnu`}</span></div>
      <div class="bk-act">${phone && !me_paid ? `<a class="btn btn-sm btn-mp" href="mobilepay://" data-act="t-copy" data-txt="${esc(phone)}" data-amt="${per}" data-open="1">MobilePay ${per} kr.</a><button class="btn btn-sm" data-act="t-copy" data-txt="${per}" data-what="Beløbet">Kopiér beløb</button>` : ''}<button class="btn btn-sm ${me_paid ? 'btn-ghost' : ''}" data-act="t-paid" data-day="${day}" data-p="${me.id}" data-v="${!me_paid}">${me_paid ? 'Fortryd' : 'Jeg har betalt'}</button></div></div>`;
  }
  if (per && (iAmBooker || P.isAdmin()) && payers.length) {
    const nPaid = payers.filter(id => paid.has(id)).length;
    pay += `<div class="bk-col"><div class="bk-col-h"><span class="eyebrow">Betalinger · ${nPaid} af ${payers.length}</span><span class="bk-links">${nPaid < payers.length ? `<button class="link small" data-act="t-remind" data-day="${day}">Send påmindelse</button>` : ''}<button class="link small" data-act="t-copy" data-txt="${esc(msg)}">Kopiér besked</button></span></div>
      <div class="bk-chips">${payers.map(id => `<button type="button" class="bk-chip ${paid.has(id) ? 'on' : ''}" aria-pressed="${paid.has(id)}" data-act="t-paid" data-day="${day}" data-p="${id}" data-v="${!paid.has(id)}">${paid.has(id) ? '✓ ' : ''}${esc(pl(id).name)}</button>`).join('')}</div>
      ${iAmBooker && !(me.phone || pl(me.id).phone) ? `<label class="bk-phone"><span>Dit MobilePay-nummer, så de andre kan betale dig</span><input data-tphone="1" inputmode="tel" placeholder="Fx 20 30 40 50" maxlength="16"></label>` : ''}</div>`;
  }
  return `<div class="bk">
    <div class="bk-grid">
      ${td.city ? `<label class="bk-f"><span>Dørkode City</span><input class="num" data-tdoor="${day}" value="${esc(td.door_code || '')}" placeholder="Skriv koden" maxlength="20" autocomplete="off"></label>` : ''}
      <label class="bk-f"><span>Banepris i alt</span><span class="bk-kr"><input class="num" data-tprice="${day}" value="${price != null ? String(price).replace('.', ',') : ''}" placeholder="0" inputmode="decimal" maxlength="8"><em>kr.</em></span></label>
      <div class="bk-f bk-per"><span>Pr. spiller</span><b class="num">${per ? per + ' kr.' : '–'}</b><small>${n ? `${n} tilmeldt${per && per * n !== price ? ', rundet op' : ''}` : 'Ingen tilmeldt endnu'}</small></div>
    </div>${pay}
  </div>`;
}
// Dåseøl
const BEER = '<svg class="beer-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M7.6 3.2h8.8l1.4 2.5v12.6l-1.4 2.5H7.6l-1.4-2.5V5.7z" fill="#F2B233"/><path d="M7.6 3.2h8.8l1.4 2.5H6.2zM6.2 18.3h11.6l-1.4 2.5H7.6z" fill="#B9C0CB"/><path d="M7.4 3.2h9.2" stroke="#8C95A4" stroke-width="1.3" stroke-linecap="round"/><path d="M10.6 2.2h2.8" stroke="#8C95A4" stroke-width="1.3" stroke-linecap="round"/><path d="M6.2 9.3h11.6v5.4H6.2z" fill="#fff"/><path d="M6.2 9.3h11.6M6.2 14.7h11.6" stroke="#D9951C" stroke-width=".8"/><circle cx="12" cy="12" r="1.6" fill="#D9951C"/><path d="M8.2 6.6v11" stroke="#fff" stroke-opacity=".6" stroke-width="1.1" stroke-linecap="round"/></svg>';
const BEER_TWO = 8; // fra så mange tilmeldte skal to tage øl med
const beerIds = td => [td.beer, td.beer2].filter(Boolean);
const beerIcon = (day, id, title) => `<span class="beer-icon" data-beer="${day}:${id}"${title ? ` title="${title}"` : ''}>${BEER}</span>`;
function beerRow(day, td, yes, me) {
  if (!C.pay || day < todayIso() || calDays().filter(x => x >= todayIso()).indexOf(day) > 1) return ''; // kun de to næste træninger
  const ids = beerIds(td), mineB = ids.includes(me.id), two = yes.length >= BEER_TWO;
  const nm = id => id === me.id ? 'du' : esc(first(pl(id).name));
  const take = txt => `<div class="beer-row"><button type="button" class="beer-take" data-act="t-beer" data-day="${day}" data-take="1">${beerIcon(day, 0)}<span>${txt}</span><b>Jeg har</b></button></div>`;
  if (!ids.length) return take(two ? 'Hvilke to har øl med?' : 'Hvem har øl med?');
  const missing = two && ids.length === 1;
  const names = [...ids].sort((a, b) => (b === me.id) - (a === me.id)).map(nm).join(' og ');
  const drop = ids.filter(id => id === me.id || P.isAdmin()).map(id => `<button type="button" class="linkbtn small" data-act="t-beer" data-day="${day}" data-take="" data-p="${id}">${id === me.id ? 'Giv fra mig' : ids.length > 1 ? `Fjern ${nm(id)}` : 'Fjern'}</button>`).join('');
  const held = `<div class="beer-row held">${ids.filter(id => !yes.some(x => x.player_id === id)).map(id => beerIcon(day, id)).join('')}<span class="beer-txt">${names[0].toUpperCase() + names.slice(1)} har øl med${missing && mineB ? '. Der mangler en mere' : ''}.</span>${drop}</div>`;
  if (!missing || mineB) return held;
  return (P.isAdmin() || !yes.some(x => x.player_id === ids[0]) ? held : '') + take(`Hvem har øl med sammen med ${nm(ids[0])}?`);
}
// Flyt øllen med en lille bue fra knappen hen til spillerens navn (eller tilbage).
function flyBeer(day, id, from) {
  if (!from || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const to = document.querySelector(`[data-beer="${day}:${id}"]`); if (!to) return;
  const a = from, b = to.getBoundingClientRect(); if (!b.width) return;
  const ghost = document.createElement('span'); ghost.className = 'beer-ghost'; ghost.innerHTML = BEER;
  Object.assign(ghost.style, {left: a.left + 'px', top: a.top + 'px', width: a.width + 'px', height: a.height + 'px'});
  document.body.appendChild(ghost); to.style.opacity = '0';
  const dx = b.left - a.left, dy = b.top - a.top, lift = Math.min(-40, dy / 2 - 50), s = b.width / a.width;
  ghost.animate([{transform: 'translate(0,0) rotate(0) scale(1)'}, {transform: `translate(${dx / 2}px,${lift}px) rotate(-18deg) scale(1.25)`, offset: .5}, {transform: `translate(${dx}px,${dy}px) rotate(0) scale(${s})`}],
    {duration: 650, easing: 'cubic-bezier(.3,.7,.2,1)'}).onfinish = () => { ghost.remove(); to.style.opacity = ''; to.animate([{transform: 'scale(1.35)'}, {transform: 'scale(1)'}], {duration: 260, easing: 'ease-out'}); };
}
function calRow(day, compact) {
  const d = dt(day), td = tday(day), s = tsign(day), me = D().me, mine = tstatus(day, me.id);
  const yes = s.filter(x => x.status === 'ja'), no = s.filter(x => x.status === 'nej');
  const answered = new Set(s.map(x => x.player_id)); const missing = team().filter(p => !answered.has(p.id));
  const booked = Object.keys(C.courts).some(k => td[k]), bk = bookers(day);
  const opts = (slot) => { const cur = (bk.find(b => b.slot === slot) || {}).player_id;
    return `<select class="mini-select" data-tbook="${day}" data-slot="${slot}" aria-label="Bane booket af, plads ${slot}"><option value="">${slot === 1 ? 'Booket af…' : '+ booker 2'}</option>${team().map(p => `<option value="${p.id}" ${cur === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>`; };
  const others = P.isAdmin() ? all().filter(p => !answered.has(p.id) && p.id !== me.id) : all().filter(p => p.guest && !answered.has(p.id));
  if (compact) return `<li class="cd cd-compact ${booked ? 'booked' : 'unbooked'}" id="cd-${day}">
    <div class="cd-icon"><span class="w">${WD[d.getDay()]}</span><span class="d num">${d.getDate()}</span><span class="m">${MON[d.getMonth()]}</span></div>
    <div class="cd-main">
      ${td.extra ? `<div class="cd-extra"><span class="tag">Ekstra træning</span><span>${td.time ? `kl. ${esc(td.time)}` : ''}</span></div>` : ''}
      <div class="cd-top"><div class="cd-counts num"><span class="c-yes"><b>${yes.length}</b> tilmeldt</span>${no.length ? `<span class="c-no"><b>${no.length}</b> afbud</span>` : ''}${C.timeEdit ? `<span class="c-none">${td.time ? `kl. ${esc(td.time)}` : 'tid ikke sat'}</span>` : ''}${booked ? `<span class="c-none">${Object.keys(C.courts).filter(k => td[k]).map(courtName).join(' og ')}</span>` : ''}</div>
        <div class="rsvp" role="group" aria-label="Din tilmelding ${fmtDay(day)}">${signBtn(day, 'ja', mine)}${signBtn(day, 'nej', mine)}</div></div>
      <button type="button" class="cd-more" data-act="t-open" data-day="${day}" aria-expanded="false">Vis tilmeldte og booking</button>
    </div>
  </li>`;
  return `<li class="cd ${booked ? 'booked' : 'unbooked'}" id="cd-${day}">
    <div class="cd-icon" title="${booked ? 'Bane booket' : 'Husk at booke bane'}"><span class="w">${WD[d.getDay()]}</span><span class="d num">${d.getDate()}</span><span class="m">${MON[d.getMonth()]}</span></div>
    <div class="cd-main">
      ${td.extra ? `<div class="cd-extra"><span class="tag">Ekstra træning</span><span>${fmtDay(day)}${td.time ? ` · kl. ${esc(td.time)}` : ''}${td.created_by ? ` · oprettet af ${esc(pl(td.created_by).name)}` : ''}</span>${td.created_by === me.id || P.isAdmin() ? `<button class="link small danger-link" data-act="t-canceltr" data-day="${day}">Aflys</button>` : ''}</div>` : ''}
      <div class="cd-top"><div class="cd-counts num"><span class="c-yes"><b>${yes.length}</b> tilmeldt</span><span class="c-no"><b>${no.length}</b> afbud</span><span class="c-none"><b>${missing.length}</b> mangler svar</span></div>
        <div class="rsvp" role="group" aria-label="Din tilmelding ${fmtDay(day)}">${signBtn(day, 'ja', mine)}${signBtn(day, 'nej', mine)}</div></div>
      ${yes.length ? `<ol class="order">${yes.map((x, i) => `<li class="${x.player_id === me.id ? 'me' : ''}${C.pay && beerIds(td).includes(x.player_id) ? ' has-beer' : ''}"><span class="n num">${i + 1}</span>${P.hasAv(pl(x.player_id)) ? `<span class="o-av">${P.avImg(pl(x.player_id))}</span>` : ''}${esc(pl(x.player_id).name)}${C.pay && beerIds(td).includes(x.player_id) ? beerIcon(day, x.player_id, 'Har øl med') : ''}${pl(x.player_id).guest ? ' <em>gæst</em>' : ''}${(P.isAdmin() || pl(x.player_id).guest) && x.player_id !== me.id ? `<button class="x" data-act="t-sign-other" data-day="${day}" data-p="${x.player_id}" data-s="" aria-label="Fjern ${esc(pl(x.player_id).name)}">×</button>` : ''}</li>`).join('')}</ol>` : ''}
      ${beerRow(day, td, yes, me)}
      ${no.length ? `<div class="absent small mute">Afbud: ${no.map(x => esc(pl(x.player_id).name)).join(', ')}</div>` : ''}
      <div class="cd-tools">
        ${C.timeEdit ? `<label class="tfield${td.time ? '' : ' empty'}"><span>Kl.</span><input data-ttime="${day}" value="${esc(td.time || '')}" placeholder="Sæt tid" maxlength="20" ${day < todayIso() ? 'disabled' : ''} enterkeyhint="done" autocomplete="off" aria-label="Tidspunkt ${fmtDay(day)}"></label>` : ''}
        <div class="courts ${Object.keys(C.courts).length === 1 ? 'one' : ''}" role="group" aria-label="Bane booket hos">${Object.keys(C.courts).map(k => `<button type="button" aria-pressed="${td[k]}" data-act="t-court" data-day="${day}" data-c="${k}">${courtName(k)}</button>`).join('')}</div>
        ${C.bookers === false ? '' : `<div class="bookers">${opts(1)}${bk.length ? opts(2) : ''}</div>`}
        ${others.length ? `<select class="mini-select ghosty" data-tother="${day}" aria-label="Tilmeld en anden"><option value="">+ Tilmeld ${P.isAdmin() ? 'en anden' : 'gæst'}</option>${others.map(p => `<option value="${p.id}">${esc(p.name)}${p.guest ? ' (gæst)' : ''}</option>`).join('')}</select>` : ''}
      </div>
      ${C.pay && booked ? bookingBox(day, td, yes, bk) : ''}
    </div>
  </li>`;
}

/* ---------------- view: ranking ---------------- */
function vRank(tab) {
  const R = ranking(), ts = doneTournaments(), me = D().me;
  const res = (t, p) => D().tresults.find(r => r.t === t && r.p === p);
  const dayPlace = {}; ts.forEach(t => { const rs = D().tresults.filter(r => r.t === t.id), pts = rs.map(r => r.pts); rs.forEach(r => dayPlace[t.id + ':' + r.p] = placeOf(pts, r.pts)); });
  let rows = R.filter(r => r.n || !pl(r.id).guest);
  if (tab === 'flittigste') { rows = rows.slice().sort((a, b) => b.n - a.n || b.avg - a.avg); const ns = rows.map(r => r.n); rows.forEach(r => r.fplace = placeOf(ns, r.n)); }
  const medal = p => p === 1 ? 'gold' : p === 2 ? 'silver' : p === 3 ? 'bronze' : '';
  const body = rows.map(r => { const p = pl(r.id), place = tab === 'flittigste' ? r.fplace : r.place;
    return `<tr class="${r.id === me.id ? 'meRow' : ''}"><td class="pl-cell"><span class="place num ${medal(place)}">${place || '–'}</span>${ball(p, 'sm')}<span>${esc(p.name)}${p.guest ? ' <em class="g">gæst</em>' : ''}</span></td>
      <td class="num strong">${tab === 'flittigste' ? r.n : (r.n ? r.avg.toFixed(2).replace('.', ',') : '–')}</td><td class="num">${r.total}</td><td class="num">${tab === 'flittigste' ? (r.n ? r.avg.toFixed(2).replace('.', ',') : '–') : r.n}</td>
      ${ts.slice().reverse().map(t => { const x = res(t.id, r.id); if (!x) return '<td class="num faint">·</td>'; const dp = dayPlace[t.id + ':' + r.id];
        return `<td class="num">${dp === 1 ? '<span class="cup" title="Dagens vinder">🏆</span>' : ''}${x.pts}<sup>${dp}.</sup></td>`; }).join('')}</tr>`; }).join('');
  return `<div class="wrap view">
    <section class="hero"><div><div class="eyebrow">${C.label}</div><h1 class="display" style="margin-top:18px">Rang&shy;<br><span class="serif">listen.</span></h1></div>
      <p class="lead">Placering efter gennemsnit: samlede point delt med antal gange spillet. Sejr 2, uafgjort 1, nederlag 0, plus bonuspoint, når et lavere rangeret par vinder.</p></section>
    <section class="section">${subnav(C.base + '/rangliste')}
      <div class="tabs" role="tablist"><a role="tab" href="${C.base}/rangliste" aria-selected="${tab !== 'flittigste'}">Point</a><a role="tab" href="${C.base}/rangliste/flittigste" aria-selected="${tab === 'flittigste'}">Flittigste</a></div>
      <div class="matrix-wrap"><table class="matrix rank"><thead><tr><th scope="col">Spiller</th><th scope="col">${tab === 'flittigste' ? 'Gange' : 'Snit'}</th><th scope="col">Point</th><th scope="col">${tab === 'flittigste' ? 'Snit' : 'Gange'}</th>
        ${ts.slice().reverse().map(t => `<th scope="col"><a href="${C.base}/t/${t.id}/overblik"><b class="num">${shortDay(t.day)}</b>se</a></th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>
    </section>
    <section class="section"><div class="section-head"><h2 class="h2">Gemte turneringer</h2><span class="mute small">${P.plural(ts.length, 'turnering', 'turneringer')}</span></div>
      ${ts.length ? `<ul class="list">${ts.slice().reverse().map(t => { const rs = D().tresults.filter(r => r.t === t.id), top = rs.slice().sort((a, b) => b.pts - a.pts)[0];
        return `<li><div class="grow"><b>${fmtDay(t.day)}</b><span>${rs.length} spillere${top ? ` · vinder: ${esc(pl(top.p).name)} (${top.pts} p)` : ''}</span></div><a class="btn btn-sm" href="${C.base}/t/${t.id}/overblik">Se</a>${P.isAdmin() ? `<button class="btn btn-sm btn-ghost btn-danger" data-act="t-del" data-id="${t.id}">Slet</button>` : ''}</li>`; }).join('')}</ul>`
        : '<div class="empty"><span class="serif">Ingen turneringer endnu</span><a class="btn btn-primary" style="margin-top:16px" href="' + C.base + '/ny">Byg den første</a></div>'}
    </section></div>`;
}

/* ---------------- view: players ---------------- */
function vPlayers() {
  const R = ranking(), admin = P.isAdmin(), byId = {}; R.forEach(r => byId[r.id] = r);
  const list = all().slice().sort((a, b) => (a.sort || a.id) - (b.sort || b.id));
  return `<div class="wrap view">
    <section class="hero"><div><div class="eyebrow">${C.label}</div><h1 class="display" style="margin-top:18px">Spil&shy;<br><span class="serif">lerne.</span></h1></div>
      <p class="lead">Holdspillere kan udtages til holdkampe. Gæster spiller kun træning. Rækkefølgen bruges som styrke, indtil der er spillet turneringer.</p></section>
    <section class="section">${subnav(C.base + '/spillere')}
      <ul class="list plist">${list.map((p, i) => { const r = byId[p.id] || {};
        return `<li><span class="num mute" style="width:22px">${i + 1}</span>${ball(p)}
          <div class="grow">${S.editing === p.id ? `<form class="inline-rename" data-tren="${p.id}"><input class="input" name="name" value="${esc(p.name)}" maxlength="30" aria-label="Nyt navn" required><button class="btn btn-sm btn-primary">Gem</button></form>` : `<b>${esc(p.name)}</b><span class="num">${r.n ? `${r.avg.toFixed(2).replace('.', ',')} i snit · ${r.total} point · ${r.n} gange` : 'Ingen turneringer endnu'}</span>`}</div>
          ${admin && p.id !== D().me.id ? `<button class="chip-toggle ${p.guest ? 'guest' : ''}" data-act="t-guest" data-p="${p.id}" data-v="${!p.guest}" title="Tryk for at skifte">${p.guest ? 'Gæst' : 'Holdspiller'}</button>` : `<span class="chip-toggle static ${p.guest ? 'guest' : ''}">${p.guest ? 'Gæst' : 'Holdspiller'}</span>`}
          ${admin ? `<span class="ctrl"><button class="icon" data-act="t-move" data-p="${p.id}" data-v="up" aria-label="Flyt ${esc(p.name)} op" ${i === 0 ? 'disabled' : ''}>↑</button><button class="icon" data-act="t-move" data-p="${p.id}" data-v="down" aria-label="Flyt ${esc(p.name)} ned" ${i === list.length - 1 ? 'disabled' : ''}>↓</button><button class="icon" data-act="t-rename" data-p="${p.id}" aria-label="Omdøb ${esc(p.name)}">✎</button>${p.id !== D().me.id ? `<button class="icon danger" data-act="t-delp" data-p="${p.id}" aria-label="Slet ${esc(p.name)}">×</button>` : ''}</span>` : ''}
        </li>`; }).join('')}</ul>
      <form class="inline-form" id="t-addguest"><label class="sr" for="gname">Ny gæst</label><input class="input" id="gname" name="name" placeholder="Navn på gæst" maxlength="30" required><button class="btn btn-primary" style="height:48px">Tilføj gæst</button></form>
      ${admin ? '<p class="small mute" style="margin-top:12px">Nye holdspillere med login tilføjes under Admin.</p>' : ''}
    </section></div>`;
}

/* ---------------- view: setup ---------------- */
function defaultDay() { if (C.extra && calDays().includes(todayIso())) return todayIso(); const t = P.today(); const d = new Date(t); while (d.getDay() !== C.wd) d.setDate(d.getDate() + 1); return iso(t.getDay() === C.wd ? t : d); }
function initSetup() {
  const day = defaultDay();
  const yes = D().tsignups.filter(s => s.day === day && s.status === 'ja').map(s => s.player_id);
  S.setup = {day, courts: 2, len: 15, total: 120, format: 'all', present: yes.filter(id => D().P[id] && D().P[id].active), fixed: []};
}
function vSetup() {
  if (!S.setup) initSetup();
  const s = S.setup, R = Math.max(1, Math.floor(s.total / s.len)), n = s.present.length;
  const order = ranking().map(r => r.id).filter(id => D().P[id]);
  const f = feasibility(n, s.courts, R, s.fixed.length);
  const can = n >= 4, c = Math.min(s.courts, Math.floor(n / 4)), rest = can ? n - 4 * c : 0;
  const seg = (k, vals, lab) => `<div class="seg" role="radiogroup">${vals.map(v => `<input type="radio" id="s-${k}-${v}" name="s-${k}" data-tset="${k}" value="${v}" ${s[k] === v ? 'checked' : ''}><label for="s-${k}-${v}">${lab(v)}</label>`).join('')}</div>`;
  const used = new Set([].concat(...s.fixed)), free = s.present.filter(id => !used.has(id));
  const warn = !can ? 'Der skal være mindst 4 spillere.' : f.warn || '';
  return `<div class="wrap view tsetup">
    <a class="back" href="${C.base}">← ${C.name}</a>
    <header class="ts-hero"><div class="eyebrow">Ny turnering · ${fmtDay(s.day)}</div><h1 class="display" style="margin-top:18px">Aftenens<br><span class="serif">turnering.</span></h1></header>
    <div class="ts-layout">
      <div class="ts-steps">
        <section class="ts-step"><span class="ts-num">01</span><div class="ts-body"><h2 class="h2">Rammerne</h2>
          <div class="ts-rows">
            <div class="ts-row"><span class="ts-lab">Dato</span><label class="ts-date"><span>${fmtDay(s.day)}</span><span class="link small">Skift</span><input type="date" data-tset="day" value="${s.day}" aria-label="Dato"></label></div>
            <div class="ts-row"><span class="ts-lab">Baner</span>${seg('courts', [1, 2], v => v === 1 ? '1 bane' : '2 baner')}</div>
            <div class="ts-row"><span class="ts-lab">Minutter pr. kamp</span>${seg('len', [10, 12, 15, 20, 25, 30], v => v)}</div>
            <div class="ts-row"><span class="ts-lab">Samlet tid</span>${seg('total', [60, 75, 90, 105, 120], v => v)}</div>
          </div></div></section>
        <section class="ts-step"><span class="ts-num">02</span><div class="ts-body"><h2 class="h2">Format</h2>
          <div class="ts-opts">${[['all', 'Alle mod alle', 'Alle roterer. Ingen får samme makker igen, og modstanderne skifter mest muligt.'], ['topbund', 'Top/bund', 'Stærke og svage sættes sammen efter ranglisten, så kampene bliver jævne.']].map(([v, t, d]) => `<input type="radio" id="f-${v}" name="format" data-tset="format" value="${v}" ${s.format === v ? 'checked' : ''}><label for="f-${v}"><span class="dot"></span><span><b>${t}</b><span>${d}</span></span></label>`).join('')}</div></div></section>
        <section class="ts-step"><span class="ts-num">03</span><div class="ts-body">
          <div class="ts-headrow"><h2 class="h2">Hvem er mødt op?</h2><span class="ts-count num">${n}<span class="mute"> / ${order.length}</span></span></div>
          <p class="small mute">Udfyldt fra tilmeldingerne til ${shortDay(s.day)}. Tryk for at ændre.</p>
          <div class="ts-chips">${order.map(id => { const p = pl(id), on = s.present.includes(id);
            return `<button type="button" class="ts-chip ${on ? 'on' : ''}" aria-pressed="${on}" data-act="t-present" data-p="${id}"><span class="mono">${esc(P.ini(p.name))}</span>${esc(p.name)}${p.guest ? '<em>gæst</em>' : ''}</button>`; }).join('')}</div>
          <form class="ts-guest" id="t-addguest2"><label class="sr" for="g2">Ny gæst</label><input id="g2" name="name" placeholder="+ Tilføj gæst" maxlength="30" required><button class="link small">Tilføj</button></form>
        </div></section>
        <section class="ts-step"><span class="ts-num">04</span><div class="ts-body">
          <div class="ts-headrow"><h2 class="h2">Par der skal træne</h2><span class="mute small">Valgfrit · ${s.fixed.length}/6</span></div>
          <p class="small mute">Faste par spiller sammen, hver gang de er på banen, og sidder over sammen.</p>
          ${s.fixed.length ? `<ul class="ts-fixed">${s.fixed.map((fx, i) => `<li><b>${esc(pl(fx[0]).name)}</b><span class="serif">&amp;</span><b>${esc(pl(fx[1]).name)}</b><button class="icon danger" data-act="t-unfix" data-i="${i}" aria-label="Fjern par">×</button></li>`).join('')}</ul>` : ''}
          ${s.fixed.length < 6 && free.length >= 2 ? `<div class="ts-fixadd"><select class="select" id="fx-a" aria-label="Spiller"><option value="">Spiller</option>${free.map(id => `<option value="${id}">${esc(pl(id).name)}</option>`).join('')}</select><span class="serif">&amp;</span><select class="select" id="fx-b" aria-label="Makker"><option value="">Makker</option>${free.map(id => `<option value="${id}">${esc(pl(id).name)}</option>`).join('')}</select><button class="btn" data-act="t-fix">Tilføj</button></div>` : ''}
        </div></section>
      </div>
      <aside class="ts-sum" aria-live="polite">
        <div class="eyebrow">Aftenens plan</div>
        <dl class="ts-stats">
          <div><dt>Spillere</dt><dd class="num">${n}</dd></div>
          <div><dt>Baner i brug</dt><dd class="num">${c || '–'}</dd></div>
          <div><dt>Runder</dt><dd class="num">${R}</dd></div>
          <div><dt>Min. pr. kamp</dt><dd class="num">${s.len}</dd></div>
        </dl>
        <p class="ts-line">${s.format === 'all' ? 'Alle mod alle' : 'Top/bund'}${s.fixed.length ? ` · ${s.fixed.length} faste par` : ''}${rest ? ` · ${rest} sidder over pr. runde, fordelt retfærdigt` : ''}</p>
        ${warn ? `<p class="ts-warn">${esc(warn)}</p>` : ''}
        <button class="btn btn-lg ts-go" data-act="t-build" ${can ? '' : 'disabled'}>Byg turnering <span class="arrow">→</span></button>
        <svg class="ts-art" viewBox="0 0 200 100" aria-hidden="true"><rect x="1" y="1" width="198" height="98" rx="3"/><line x1="100" y1="1" x2="100" y2="99"/><line x1="40" y1="1" x2="40" y2="99"/><line x1="160" y1="1" x2="160" y2="99"/><line x1="40" y1="50" x2="160" y2="50"/></svg>
      </aside>
    </div>
    <div class="ts-mbar" aria-live="polite"><div class="ts-mtxt"><b class="num">${n} spillere · ${R} runder</b><span>${warn ? esc(warn) : `${c || 0} ${c === 1 ? 'bane' : 'baner'} · ${s.len} min${rest ? ` · ${rest} over` : ''}`}</span></div><button class="btn btn-blue" data-act="t-build" ${can ? '' : 'disabled'}>Byg <span class="arrow">→</span></button></div>
  </div>`;
}

/* ---------------- view: play ---------------- */
function racket(st, id) {
  const name = nameOf(st, id), out = st.out && st.out[id] !== undefined;
  return `<button type="button" class="pt ${S.sel === id ? 'sel' : ''} ${out ? 'out' : ''}" data-act="t-racket" data-p="${id}" aria-label="${esc(name)}${out ? ' (ude)' : ''}"><span class="pt-mono">${esc(P.ini(name))}</span><span class="pt-name">${esc(first(name))}</span></button>`;
}
function vPlay(t) {
  const st = t.state, r = st.rounds[st.cur], last = st.cur === st.rounds.length - 1, all4 = r.m.every(m => m.res);
  const outNames = Object.keys(st.out || {}).map(Number), total = st.len * 60, left = T.left || total;
  return `<div class="wrap view play">
    <div class="play-top"><a class="back" style="margin:0" href="${C.base}">← ${C.name}</a><a class="link small" href="${C.base}/t/${t.id}/overblik">Overblik</a></div>
    <header class="round-head"><div class="eyebrow">${fmtDay(t.day)} · ${st.format === 'topbund' ? 'Top/bund' : 'Alle mod alle'}</div>
      <h1 class="display num">Runde ${st.cur + 1}<span class="serif"> af ${st.rounds.length}</span></h1>
      <div class="rbar" aria-hidden="true">${st.rounds.map((x, i) => `<span class="${i < st.cur || x.m.every(m => m.res) ? 'done' : ''} ${i === st.cur ? 'cur' : ''}"></span>`).join('')}</div></header>
    <section class="clock" role="timer">
      <div class="t num ${left <= 60 ? 'low' : ''}" id="t-clock">${fmtT(left)}</div>
      <div class="clock-r"><button class="btn ${T.running ? 'btn-ghost' : 'btn-light'}" data-act="t-timer">${T.running ? 'Pause' : left < total ? 'Fortsæt' : 'Start'}</button><button class="link small" data-act="t-treset">Nulstil</button></div>
      <div class="clock-bar"><i id="t-bar" style="width:${(left / total * 100).toFixed(2)}%"></i></div>
      <p class="clock-tip">Slå automatisk lås fra på telefonen, så skærmen er tændt under kampen.</p>
    </section>
    ${r.m.length ? r.m.map((m, i) => `<section class="court2 ${m.res ? 'has' : ''}">
      <div class="c2-head"><span class="serif">Bane ${i + 1}</span><button class="c2-draw" data-act="t-res" data-m="${i}" data-s="d" aria-pressed="${m.res === 'd'}">Uafgjort</button></div>
      <div class="c2">${['a', 'b'].map(sd => `<div class="c2-half ${m.res === sd ? 'won' : m.res && m.res !== 'd' ? 'lost' : m.res === 'd' ? 'draw' : ''}">
          <div class="c2-pl">${m[sd].map(x => racket(st, x)).join('')}</div>
          <button type="button" class="c2-win" data-act="t-res" data-m="${i}" data-s="${sd}" aria-pressed="${m.res === sd}" aria-label="${m[sd].map(x => esc(nameOf(st, x))).join(' og ')} vandt">${m.res === sd ? '✓ Vandt' : 'Vandt'}</button>
        </div>`).join('<div class="c2-net" aria-hidden="true"></div>')}</div>
    </section>`).join('') : '<div class="empty">Ingen kampe i denne runde.</div>'}
    ${S.sel ? `<div class="selbar"><span>${esc(nameOf(st, S.sel))}</span>${st.out && st.out[S.sel] !== undefined ? `<button class="btn btn-sm" data-act="t-in" data-p="${S.sel}">Sæt tilbage i turneringen</button>` : `<button class="btn btn-sm btn-danger" data-act="t-out" data-p="${S.sel}">Marker som ude</button>`}<button class="btn btn-sm btn-ghost" data-act="t-unsel">Annuller</button></div>` : ''}
    ${r.rest.length ? `<div class="rest2"><span class="eyebrow">Sidder over</span><span>${r.rest.map(x => esc(nameOf(st, x))).join(', ')}</span></div>` : ''}
    <p class="small mute" style="margin-top:16px">Tryk “Vandt” under vinderparret. Tryk på et navn, hvis en spiller må udgå.${outNames.length ? ` Ude: ${outNames.map(x => esc(nameOf(st, x))).join(', ')}.` : ''}</p>
    <div class="pnav"><button class="btn btn-lg" data-act="t-prev" ${st.cur === 0 ? 'disabled' : ''}>← Forrige</button>${last ? `<a class="btn btn-lg ${all4 ? 'btn-blue' : ''}" href="${C.base}/t/${t.id}/overblik">Resultat →</a>` : `<button class="btn btn-lg ${all4 ? 'btn-blue' : ''}" data-act="t-next">Næste runde →</button>`}</div>
    <div class="play-foot"><a class="link small" href="${C.base}/t/${t.id}/spillere">Ret spillere</a><button class="link small" data-act="t-finish" data-id="${t.id}">Afslut og gem resultater</button><button class="link small danger-link" data-act="t-del" data-id="${t.id}" data-run="1">Slet turnering</button></div>
  </div>`;
}
function vEditPlayers(t) {
  const st = t.state, inT = new Set(st.players);
  const others = all().filter(p => !inT.has(p.id));
  return `<div class="wrap view">
    <a class="back" href="${C.base}/t/${t.id}">← Tilbage til runden</a>
    <section class="match-head"><div><div class="eyebrow">Turnering · ${fmtDay(t.day)}</div><h1 class="h1" style="margin-top:14px">Ret spillere</h1></div></section>
    <p class="lead" style="margin-top:16px">Marker spillere som ude, eller tag nye med. De resterende runder lægges om, så turneringen kan fortsætte uden gentagne makkere, hvor det kan undgås. Spillede runder røres ikke.</p>
    <ul class="list section" style="margin-top:32px">${st.players.map(id => { const out = st.out && st.out[id] !== undefined;
      return `<li>${ball({id, name: nameOf(st, id)})}<div class="grow"><b>${esc(nameOf(st, id))}</b><span>${out ? `Ude fra runde ${st.out[id] + 1}` : 'Med'}</span></div>${out ? `<button class="btn btn-sm" data-act="t-in" data-p="${id}">Sæt tilbage</button>` : `<button class="btn btn-sm btn-danger" data-act="t-out" data-p="${id}">Marker som ude</button>`}</li>`; }).join('')}</ul>
    ${others.length ? `<div class="section-head" style="margin-top:40px"><h2 class="h2">Tag flere med</h2></div><div class="tiles">${others.map(p => `<button type="button" class="tile" data-act="t-join" data-p="${p.id}">${ball(p)}<span>${esc(p.name)}</span></button>`).join('')}</div>` : ''}
  </div>`;
}
function vOver(t) {
  const st = t.state, sd = standings(st), done = t.status === 'done', fin = st.rounds.every(r => r.m.every(m => m.res));
  const tm = (a, w) => `<span class="${w ? 'w' : ''}">${a.map(i => esc(first(nameOf(st, i)))).join(' &amp; ')}</span>`;
  const rep = repeats(st.rounds, st.fixed);
  const medal = p => p === 1 ? 'gold' : p === 2 ? 'silver' : p === 3 ? 'bronze' : '';
  return `<div class="wrap view">
    <a class="back" href="${done ? C.base + '/rangliste' : C.base + '/t/' + t.id}">← ${done ? 'Ranglisten' : 'Tilbage til runden'}</a>
    <section class="match-head"><div><div class="eyebrow">${done ? 'Gemt turnering' : 'Overblik'} · ${fmtDay(t.day)}</div><h1 class="display" style="margin-top:14px">Stil<span class="serif">lingen.</span></h1></div></section>
    <section class="section" style="margin-top:40px"><div class="matrix-wrap"><table class="matrix rank"><thead><tr><th>Spiller</th><th>Point</th><th>S</th><th>U</th><th>T</th><th>Bonus</th></tr></thead><tbody>
      ${sd.map(s => `<tr><td class="pl-cell"><span class="place num ${medal(s.place)}">${s.place}</span>${ball({id: s.id, name: nameOf(st, s.id)}, 'sm')}<span>${esc(nameOf(st, s.id))}</span></td><td class="num strong">${s.pts}</td><td class="num">${s.w}</td><td class="num">${s.d}</td><td class="num">${s.l}</td><td class="num">${s.b || ''}</td></tr>`).join('')}
    </tbody></table></div>
    <p class="small mute" style="margin-top:12px">${rep ? `${rep} makkerpar gentages (kunne ikke undgås med dette antal spillere og runder).` : 'Ingen gentagne makkerpar.'}</p></section>
    <section class="section"><div class="section-head"><h2 class="h2">Runder</h2></div>
      <ol class="rounds-list">${st.rounds.map((r, ri) => `<li ${done ? '' : `data-act="t-goto" data-r="${ri}" role="button" tabindex="0"`} class="${ri === st.cur && !done ? 'cur' : ''}"><span class="serif">Runde ${ri + 1}</span><div>${r.m.map((m, i) => `<div class="small">Bane ${i + 1}: ${tm(m.a, m.res === 'a')} <span class="mute">${m.res === 'd' ? 'uafgjort' : m.res ? 'mod' : 'mod'}</span> ${tm(m.b, m.res === 'b')}${m.res ? '' : ' <em class="mute">ikke spillet</em>'}</div>`).join('')}${r.rest.length ? `<div class="small mute">Over: ${r.rest.map(i => esc(nameOf(st, i))).join(', ')}</div>` : ''}</div></li>`).join('')}</ol>
    </section>
    ${done ? (P.isAdmin() ? `<div class="actions"><button class="btn btn-ghost btn-danger" data-act="t-del" data-id="${t.id}">Slet turnering</button></div>` : '')
      : `<div class="actions"><button class="btn btn-blue btn-lg" data-act="t-finish" data-id="${t.id}">${fin ? 'Gem resultater' : 'Afslut turnering og gem resultater'}</button><a class="btn btn-lg" href="${C.base}/t/${t.id}">Tilbage til runden</a></div>${fin ? '' : '<p class="small mute" style="margin-top:10px">Kun kampe med resultat tæller.</p>'}`}
  </div>`;
}

/* ---------------- timer ---------------- */
const fmtT = s => `${String(Math.floor(Math.max(0, s) / 60)).padStart(2, '0')}:${String(Math.max(0, Math.round(s)) % 60).padStart(2, '0')}`;
function tick() {
  if (!T.running) return;
  T.left = Math.max(0, (T.end - Date.now()) / 1000);
  const el = $('#t-clock'); if (el) { el.textContent = fmtT(T.left); el.classList.toggle('low', T.left <= 60); }
  const bar = $('#t-bar'); if (bar && T.total) bar.style.width = (T.left / T.total * 100).toFixed(2) + '%';
  if (T.left <= 0) { T.running = false; bell(); P.render(true); return; }
  T.h = setTimeout(tick, 250);
}
function bell() {
  try { const A = new (window.AudioContext || window.webkitAudioContext)();
    [0, .45, .9].forEach(o => { const os = A.createOscillator(), g = A.createGain(); os.type = 'sine'; os.frequency.value = 880; os.connect(g); g.connect(A.destination);
      g.gain.setValueAtTime(.0001, A.currentTime + o); g.gain.exponentialRampToValueAtTime(.4, A.currentTime + o + .02); g.gain.exponentialRampToValueAtTime(.0001, A.currentTime + o + .4);
      os.start(A.currentTime + o); os.stop(A.currentTime + o + .42); }); } catch (_) {}
  if (navigator.vibrate) navigator.vibrate([300, 150, 300]);
  P.toast('Tiden er gået');
}
async function wake(on) {
  try { if (on && 'wakeLock' in navigator) T.lock = await navigator.wakeLock.request('screen'); else if (!on && T.lock) { T.lock.release(); T.lock = null; } } catch (_) {}
}

/* ---------------- router ---------------- */
let pending = null;
function view(h) {
  let m;
  if (h === C.base + '' || h === C.base + '/') return vHome();
  if ((m = h.match(/\/dag\/(\d{4}-\d{2}-\d{2})$/)) && h.startsWith(C.base + '/dag/')) {
    // Dybt link fra advisering eller kalender: vis kalenderen og hop til dagen.
    const day = m[1];
    if (S.deep !== h) { S.deep = h; setTimeout(() => { const el = document.getElementById('cd-' + day); if (el) { el.scrollIntoView({block: 'center'}); el.classList.add('cd-focus'); setTimeout(() => el.classList.remove('cd-focus'), 2600); } }, 80); }
    return vHome();
  }
  if (h === C.base + '/rangliste') return vRank('point');
  if (h === C.base + '/rangliste/flittigste') return vRank('flittigste');
  if (h === C.base + '/spillere') return vPlayers();
  if (h === C.base + '/ny') return vSetup();
  if ((m = h.match(C.reT))) {
    const id = +m[1], t = S.tcache[id] || (() => { const x = D().tournaments.find(y => y.id === id); return x && x.state ? (S.tcache[id] = JSON.parse(JSON.stringify(x))) : null; })();
    if (!t) { if (pending !== id) { pending = id; getT(id, true).then(() => { pending = null; P.render(true); }).catch(e => P.toast(e.message, true)); } return '<div class="wrap"><div class="skel"></div><div class="skel"></div></div>'; }
    if (t.status === 'done' && m[3] !== 'overblik') { location.replace(`${C.base}/t/${id}/overblik`); return ''; }
    if (m[3] === 'overblik') return vOver(t);
    if (m[3] === 'spillere') return vEditPlayers(t);
    return vPlay(t);
  }
  return vHome();
}

/* ---------------- actions ---------------- */
const curT = () => { const m = location.hash.match(C.reT0); return m ? S.tcache[+m[1]] : null; };
function rebuildFrom(t, from) {
  const st = t.state;
  const ids = st.players.filter(i => !(st.out && st.out[i] !== undefined));
  const prev = st.rounds.slice(0, from);
  const next = bestBuild({ids, rankIdx: st.rankIdx, courts: st.courts, from, total: st.rounds.length, format: st.format, fixed: st.fixed, prev});
  st.rounds = prev.concat(next);
}
const firstOpenRound = st => { for (let i = st.cur; i < st.rounds.length; i++) if (!st.rounds[i].m.some(m => m.res)) return i; return st.rounds.length; };

async function handle(el) {
  const a = el.dataset.act, D0 = D();
  if (a === 't-sign' || a === 't-sign-other') {
    const day = el.dataset.day, s = el.dataset.s, pid = el.dataset.p ? +el.dataset.p : null;
    const cur = tstatus(day, pid || D0.me.id), next = a === 't-sign' && cur === s ? '' : s;
    const who = pid || D0.me.id;
    await P.act('padel_training_signup', {p_day: day, p_player_id: pid, p_status: next}, next === 'ja' ? 'Du er tilmeldt' : next === 'nej' ? 'Afbud registreret' : 'Svar fjernet',
      d => { d.tsignups = d.tsignups.filter(x => !(x.day === day && x.player_id === who)); if (next) d.tsignups.push({day, player_id: who, status: next}); }).catch(() => {});
  }
  else if (a === 't-court') { const day = el.dataset.day, c = el.dataset.c, on = el.getAttribute('aria-pressed') !== 'true';
    await P.act('padel_training_court', {p_day: day, p_court: c, p_on: on}, on ? C.bookedTxt([courtName(c)]) : 'Booking fjernet',
      d => { let r = d.tdays.find(x => x.day === day); if (!r) { r = {day}; d.tdays.push(r); } r[c] = on; }).catch(() => {}); }
  else if (a === 't-open') { S.open[el.dataset.day] = 1; P.render(true); }
  else if (a === 't-beer') {
    const day = el.dataset.day, take = !!el.dataset.take, pid = take ? D0.me.id : +el.dataset.p;
    const src = document.querySelector(`[data-beer="${day}:${take ? 0 : pid}"]`), from = src && src.getBoundingClientRect();
    await P.act('padel_training_beer_set', {p_day: day, p_take: take, p_player_id: take ? null : pid}, take ? 'Du har øl med. Skål!' : 'Øllen er ledig igen',
      d => { let r = d.tdays.find(x => x.day === day); if (!r) { r = {day}; d.tdays.push(r); }
        const ids = beerIds(r).filter(id => id !== pid); if (take) ids.push(pid);
        r.beer = ids[0] || null; r.beer2 = ids[1] || null;
        requestAnimationFrame(() => flyBeer(day, take ? pid : 0, from)); }).catch(() => {});
  }
  else if (a === 't-addtr') {
    const day = ($('#at-day') || {}).value, time = ($('#at-time') || {}).value || '';
    if (!day) { P.toast('Vælg en dato', true); return; }
    const ok = await P.act('padel_training_add', {p_day: day, p_time: time}, `Ekstra træning oprettet ${fmtDay(day)}`).then(() => true).catch(() => false);
    if (ok) P.notify('training_added', day);
  }
  else if (a === 't-canceltr') {
    if (!el.dataset.confirm) { el.dataset.confirm = 1; el.textContent = 'Tryk igen for at aflyse'; return; }
    await P.act('padel_training_cancel', {p_day: el.dataset.day}, 'Træningen er aflyst').catch(() => {});
  }
  else if (a === 't-remind') {
    const r = await P.notify('pay_reminder', el.dataset.day);
    P.toast(r.sent ? `Påmindelse sendt til ${r.sent} ${r.sent === 1 ? 'telefon' : 'telefoner'}` : (r.note || r.error || 'Ingen af dem, der mangler at betale, har slået adviseringer til'), !r.sent);
  }
  else if (a === 't-paid') await P.act('padel_training_paid', {p_day: el.dataset.day, p_player_id: +el.dataset.p, p_paid: el.dataset.v === 'true'}, el.dataset.v === 'true' ? 'Markeret som betalt' : 'Markering fjernet').catch(() => {});
  else if (a === 't-copy') {
    const txt = el.dataset.txt; try { await navigator.clipboard.writeText(txt); } catch (_) {}
    if (el.dataset.open) { P.toast(`Nummeret er kopieret. Sæt det ind i MobilePay og skriv ${el.dataset.amt} kr.`); setTimeout(() => { location.href = 'mobilepay://'; }, 600); }
    else P.toast(`${el.dataset.what || 'Teksten'} er kopieret`);
  }
  else if (a === 't-del') {
    if (!el.dataset.confirm) { el.dataset.confirm = 1; el.textContent = 'Tryk igen for at slette'; return; }
    const id = +el.dataset.id, run = el.dataset.run; T.running = false; clearTimeout(T.h);
    await P.act('padel_tournament_delete', {p_id: id}, 'Turneringen er slettet').then(() => { delete S.tcache[id]; location.hash = run ? C.base + '' : C.base + '/rangliste'; }).catch(() => {});
  }
  else if (a === 't-guest') await P.act('padel_player_admin', {p_player_id: +el.dataset.p, p_action: 'guest', p_value: el.dataset.v}, 'Gemt').catch(() => {});
  else if (a === 't-move') await P.act('padel_player_admin', {p_player_id: +el.dataset.p, p_action: el.dataset.v, p_value: null}).catch(() => {});
  else if (a === 't-rename') { S.editing = +el.dataset.p; P.render(true); setTimeout(() => { const i = document.querySelector('.inline-rename input'); if (i) { i.focus(); i.select(); } }, 20); }
  else if (a === 't-delp') {
    if (!el.dataset.confirm) { el.dataset.confirm = 1; el.textContent = 'Slet?'; el.classList.add('wide'); return; }
    await P.act('padel_player_admin', {p_player_id: +el.dataset.p, p_action: 'delete', p_value: null}, 'Spilleren er slettet').catch(() => {});
  }
  else if (a === 't-present') { const id = +el.dataset.p, s = S.setup; s.present = s.present.includes(id) ? s.present.filter(x => x !== id) : s.present.concat(id); s.fixed = s.fixed.filter(f => s.present.includes(f[0]) && s.present.includes(f[1])); P.render(true); }
  else if (a === 't-fix') { const x = +($('#fx-a') || {}).value, y = +($('#fx-b') || {}).value; if (!x || !y || x === y) { P.toast('Vælg to forskellige spillere', true); return; } S.setup.fixed.push([x, y]); S.showFix = true; P.render(true); }
  else if (a === 't-unfix') { S.setup.fixed.splice(+el.dataset.i, 1); P.render(true); }
  else if (a === 't-build') {
    const s = S.setup, R = Math.max(1, Math.floor(s.total / s.len)), rk = ranking(), order = rk.map(r => r.id);
    const ids = order.filter(id => s.present.includes(id));
    const rankIdx = {}; ids.forEach((id, i) => rankIdx[id] = i);
    const rp = {}; rk.forEach(r => rp[r.id] = Math.round(r.avg * 100) / 100);
    el.disabled = true; el.textContent = 'Bygger…';
    await new Promise(r => setTimeout(r, 30));
    const rounds = bestBuild({ids, rankIdx, courts: s.courts, from: 0, total: R, format: s.format, fixed: s.fixed, prev: []});
    const names = {}; ids.forEach(id => names[id] = pl(id).name);
    const state = {v: 1, courts: s.courts, len: s.len, total: s.total, format: s.format, players: ids, rankIdx, rp, fixed: s.fixed, names, out: {}, rounds, cur: 0};
    try {
      const id = await P.rpc('padel_tournament_create', {p_token: P.token, p_day: s.day, p_state: state, p_sport: C.sport});
      S.tcache[id] = {id, day: s.day, status: 'running', state}; S.setup = null; T.left = 0; T.running = false;
      await P.load(true); location.hash = C.base + '/t/' + id;
    } catch (e) { P.toast(e.message, true); el.disabled = false; el.textContent = 'Byg turnering'; }
  }
  else if (a === 't-res') { const t = curT(); if (!t) return; const m = t.state.rounds[t.state.cur].m[+el.dataset.m]; m.res = m.res === el.dataset.s ? null : el.dataset.s; persist(t); P.render(true); }
  else if (a === 't-prev' || a === 't-next') { const t = curT(); if (!t) return; t.state.cur = Math.max(0, Math.min(t.state.rounds.length - 1, t.state.cur + (a === 't-next' ? 1 : -1))); S.sel = null; T.running = false; T.left = 0; clearTimeout(T.h); persist(t); P.render(); window.scrollTo({top: 0, behavior: 'smooth'}); }
  else if (a === 't-goto') { const t = curT(); if (!t) return; t.state.cur = +el.dataset.r; persist(t); location.hash = C.base + '/t/' + t.id; }
  else if (a === 't-racket') { S.sel = S.sel === +el.dataset.p ? null : +el.dataset.p; P.render(true); }
  else if (a === 't-unsel') { S.sel = null; P.render(true); }
  else if (a === 't-out' || a === 't-in' || a === 't-join') {
    const t = curT(); if (!t) return; const st = t.state, id = +el.dataset.p; st.out = st.out || {};
    if (a === 't-out') { const from = firstOpenRound(st); st.out[id] = from; }
    else if (a === 't-in') delete st.out[id];
    else { st.players.push(id); st.names[id] = pl(id).name; st.rankIdx[id] = Object.keys(st.rankIdx).length; const r = ranking().find(x => x.id === id); st.rp[id] = r ? Math.round(r.avg * 100) / 100 : 0; }
    const from = firstOpenRound(st);
    if (from < st.rounds.length) rebuildFrom(t, from);
    S.sel = null; persist(t); P.toast(a === 't-out' ? `${nameOf(st, id)} er ude. Resten af runderne er lagt om.` : 'Runderne er lagt om'); P.render(true);
  }
  else if (a === 't-finish') {
    const t = curT(); if (!t) return;
    if (!el.dataset.confirm) { el.dataset.confirm = 1; el.textContent = 'Tryk igen for at gemme og afslutte'; return; }
    const sd = standings(t.state).filter(s => s.played > 0);
    if (!sd.length) { P.toast('Der er ingen kampe med resultat endnu', true); return; }
    try {
      await P.rpc('padel_tournament_save', {p_token: P.token, p_id: t.id, p_day: null, p_state: t.state, p_results: sd.map(s => ({p: s.id, pts: s.pts, w: s.w, d: s.d, l: s.l, b: s.b}))});
      t.status = 'done'; T.running = false; clearTimeout(T.h); wake(false);
      P.toast('Resultaterne er gemt'); await P.load(true); location.hash = `${C.base}/t/${t.id}/overblik`;
    } catch (e) { P.toast(e.message, true); }
  }
  else if (a === 't-timer') {
    const t = curT(); if (!t) return;
    if (T.running) { T.running = false; T.left = Math.max(0, (T.end - Date.now()) / 1000); clearTimeout(T.h); wake(false); }
    else { T.total = t.state.len * 60; if (!T.left) T.left = T.total; T.end = Date.now() + T.left * 1000; T.running = true; wake(true); tick(); }
    P.render(true);
  }
  else if (a === 't-treset') { const t = curT(); T.running = false; clearTimeout(T.h); T.left = t ? t.state.len * 60 : 0; wake(false); P.render(true); }
}

document.addEventListener('click', e => {
  if (!mine()) return;
  const el = e.target.closest('[data-act^="t-"]'); if (!el || el.disabled) return;
  e.preventDefault(); handle(el);
});
document.addEventListener('keydown', e => { if (mine() && (e.key === 'Enter' || e.key === ' ') && e.target.matches('[role="button"][data-act^="t-"]')) { e.preventDefault(); handle(e.target); } });
document.addEventListener('change', async e => {
  if (!mine()) return;
  const t = e.target;
  if (t.dataset.tset && S.setup) {
    const k = t.dataset.tset, v = t.value;
    if (k === 'day') { S.setup.day = v; const yes = D().tsignups.filter(s => s.day === v && s.status === 'ja').map(s => s.player_id); if (yes.length) S.setup.present = yes.filter(id => D().P[id]); }
    else if (k === 'format') S.setup.format = v;
    else S.setup[k] = +v;
    P.render(true); return;
  }
  if (t.dataset.tdoor !== undefined || t.dataset.tprice !== undefined) {
    const day = t.dataset.tdoor || t.dataset.tprice, td = tday(day), box = t.closest('.bk');
    const door = box.querySelector('[data-tdoor]'), pr = box.querySelector('[data-tprice]');
    const raw = pr ? pr.value.replace(/\s/g, '').replace(',', '.') : '';
    const price = raw === '' ? null : Number(raw);
    if (price !== null && !(price >= 0)) { P.toast('Skriv prisen som et tal, fx 480', true); return; }
    await P.act('padel_training_details', {p_day: day, p_door_code: door ? door.value : (td.door_code || null), p_price: price}, t.dataset.tdoor !== undefined ? 'Dørkoden er gemt' : 'Prisen er gemt').catch(() => {});
    return;
  }
  if (t.dataset.tphone) { await P.act('padel_set_phone', {p_phone: t.value}, 'Dit MobilePay-nummer er gemt').catch(() => {}); return; }
  if (t.dataset.ttime) { const day = t.dataset.ttime, v = t.value.trim().replace(/\s*-\s*/g, '–').replace(/^kl\.?\s*/i, '');
    if (v === (tday(day).time || '')) return;
    await P.act('padel_training_time', {p_day: day, p_time: v}, v ? `Tid sat: kl. ${v}` : 'Tiden er fjernet',
      d => { let r = d.tdays.find(x => x.day === day); if (!r) { r = {day}; d.tdays.push(r); } r.time = v || null; }).catch(() => {}); return; }
  if (t.dataset.tbook) { await P.act('padel_training_booker', {p_day: t.dataset.tbook, p_slot: +t.dataset.slot, p_player_id: t.value ? +t.value : null}, t.value ? `Bane booket af ${pl(+t.value).name}` : 'Booker fjernet').catch(() => {}); return; }
  if (t.dataset.tother && t.value) { await P.act('padel_training_signup', {p_day: t.dataset.tother, p_player_id: +t.value, p_status: 'ja'}, `${pl(+t.value).name} er tilmeldt`).catch(() => {}); }
});
document.addEventListener('submit', async e => {
  if (!mine()) return;
  const f = e.target;
  if (f.id === 't-addguest' || f.id === 't-addguest2') {
    e.preventDefault(); e.stopImmediatePropagation();
    const name = new FormData(f).get('name');
    try { const id = await P.rpc('padel_add_guest', {p_token: P.token, p_name: name, p_sport: C.sport}); P.toast(`${name} er tilføjet som gæst`); if (f.id === 't-addguest2' && S.setup) S.setup.present.push(id); await P.load(true); } catch (err) { P.toast(err.message, true); }
  } else if (f.dataset.tren) {
    e.preventDefault(); e.stopImmediatePropagation();
    const id = +f.dataset.tren, name = new FormData(f).get('name'); S.editing = null;
    await P.act('padel_player_admin', {p_player_id: id, p_action: 'rename', p_value: name}, 'Navnet er ændret').catch(() => {});
  }
}, true);

return { view, keepScroll: false };
}

const RE = b => [new RegExp('^#\\/' + b + '\\/t\\/(\\d+)(\\/(overblik|spillere))?$'), new RegExp('^#\\/' + b + '\\/t\\/(\\d+)')];
window.Training = makeSport({sport: 'padel', name: 'Træning', base: '#/traening', reT: RE('traening')[0], reT0: RE('traening')[1], wd: 3, time: '', timeEdit: true,
  label: 'Onsdagstræning', eyebrow: 'Fællestræning · onsdag', title: '<span class="ss-o">O</span>nsdags&shy;<br><span class="serif">træning.</span>',
  courts: {rantz: 'Rantz', city: 'City'}, bookedTxt: n => 'Bane booket hos ' + n.join(' og '), notBooked: 'Bane ikke booket endnu', pay: true, extra: true});
window.Badminton = makeSport({sport: 'badminton', name: 'Badminton', base: '#/badminton', reT: RE('badminton')[0], reT0: RE('badminton')[1], wd: 1, time: '20–21',
  label: 'Badminton · mandag', eyebrow: 'Badminton · mandag 20–21', title: 'Mandags&shy;<br><span class="serif">badminton.</span>',
  courts: {rantz: 'Skårup'}, bookedTxt: () => 'Booket i Skårup', notBooked: 'Skårup ikke booket endnu', bookers: false});
if (!location.hash || location.hash === '#/' || location.hash.startsWith('#/traening') || location.hash.startsWith('#/badminton')) window.PADEL.render();

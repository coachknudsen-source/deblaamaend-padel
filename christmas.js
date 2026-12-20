/* De Blå Mænd — sæsontema i december (efter telefonens dato).
   1.–24. december: juletema. Sne på alle sider, nissehue på O'et i "Onsdagstræning" og en
                     "Glædelig Jul"-hilsen med sne, når man åbner siden.
   25.–31. december: nytårstema. Guldkonfetti på alle sider, guldstjerne på logoet
                     og en "Godt Nytår"-hilsen med fyrværkeri.
   Fra 1. januar er alt væk igen af sig selv.
   Hilsenen kommer én gang pr. besøg (sessionStorage), lukkes ved tryk og glider
   selv væk efter et par sekunder. Test: ?jul eller ?nytaar i adressen. */
(() => {
  const now = new Date(), m = now.getMonth(), d = now.getDate(), Y = now.getFullYear();
  const q = location.search;
  const mode = /[?&]jul\b/.test(q) ? 'jul' : /[?&]nytaar\b/.test(q) ? 'nytaar'
    : m !== 11 ? null : d <= 24 ? 'jul' : 'nytaar';
  if (!mode) return;
  const forced = /[?&](jul|nytaar)\b/.test(q);
  const JUL = mode === 'jul';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const html = document.documentElement;
  const isFjer = () => html.classList.contains('sport-badminton') || (() => { try { return localStorage.getItem('dbm-brand') === 'fjer'; } catch (_) { return false; } })();

  // ---------- pynt ----------
  const HAT = cls => `<svg class="${cls}" viewBox="0 0 64 52" aria-hidden="true">`
    + '<path d="M8 40C9 22 21 7 38 6c11-.6 18 6 20 17l-5 1.5c-1.6-5-4.4-7.4-7.6-7C49 23 51 31 51 40z" fill="#C8202E"/>'
    + '<path d="M38 6c11-.6 18 6 20 17l-5 1.5c-1.6-5-4.4-7.4-7.6-7C41 12 33 10 26 12c3.6-3.6 7.6-5.7 12-6z" fill="#E8505A" opacity=".5"/>'
    + '<rect x="3" y="37" width="54" height="13" rx="6.5" fill="#fff" stroke="rgba(14,21,37,.12)"/>'
    + '<circle cx="56" cy="25" r="6.5" fill="#fff" stroke="rgba(14,21,37,.12)"/></svg>';
  const STAR = cls => `<svg class="${cls}" viewBox="0 0 40 40" aria-hidden="true"><path d="M20 2l3.2 13.3L36 20l-12.8 4.7L20 38l-3.2-13.3L4 20l12.8-4.7z"/></svg>`;
  const deco = JUL ? HAT : STAR;

  // ---------- tema på hele siden ----------
  // Nissehuen måles ind på selve O'ets glyf (bredde, midte og top), så kanten
  // ligger præcis på bogstavet uanset skærmstørrelse.
  const cvM = document.createElement('canvas').getContext('2d');
  const fitHat = o => {
    if (!o.querySelector('.ss-ohat')) o.insertAdjacentHTML('beforeend', '<i class="ss-bl"></i>' + HAT('ss-deco ss-ohat'));
    const h = o.querySelector('.ss-ohat'), bl = o.querySelector('.ss-bl'), cs = getComputedStyle(o);
    cvM.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const mt = cvM.measureText('O');
    const gl = -mt.actualBoundingBoxLeft, gr = mt.actualBoundingBoxRight, asc = mt.actualBoundingBoxAscent;
    const base = bl.offsetTop, top = base - asc, gw = gr - gl, cxO = (gl + gr) / 2;
    // Hue: kant x 3–57 (midte 30), kantens underside y 50, viewBox 64 x 52.
    const sc = gw * 1.02 / 54;
    h.style.width = 64 * sc + 'px';
    h.style.left = cxO - 30 * sc + 'px';
    h.style.top = top + asc * .2 - 50 * sc + 'px';
    // Plads over overskriften, så huen ikke rammer linjen over den.
    const ttl = o.closest('h1'), hatTop = top + asc * .2 - 50 * sc;
    if (ttl) ttl.style.paddingTop = Math.max(0, -hatTop - 6) + 'px';
  };
  const dress = () => {
    // Jul: nissehuen sidder på det store O i "Onsdagstræning". Nytår: stjerne på logoet.
    if (JUL) document.querySelectorAll('.ss-o').forEach(fitHat);
    const br = document.querySelector('.brand');
    if (!JUL && br && !br.querySelector('.ss-deco')) br.insertAdjacentHTML('afterbegin', deco('ss-deco ss-brand'));
    // Nytår: lille guldstjerne på det store logo på login-siden. (Jul: ingen hue der.)
    if (!JUL) document.querySelectorAll('.lg-emblem').forEach(img => {
      const st = img.parentElement;
      if (!st) return;
      let h = st.querySelector(':scope > .ss-emb');
      if (img.offsetWidth === 0) { if (h) h.style.display = 'none'; return; }
      if (!h) { st.insertAdjacentHTML('beforeend', deco('ss-deco ss-emb')); h = st.querySelector(':scope > .ss-emb'); }
      const w = img.offsetWidth;
      h.style.display = '';
      h.style.width = Math.round(w * .1) + 'px';
      h.style.left = Math.round(img.offsetLeft + w * .84) + 'px';
      h.style.top = Math.round(img.offsetTop + w * .06) + 'px';
    });
    // Sne/konfetti ligger bag indholdet. På login-siden kun over den mørke flade.
    const fall = document.querySelector('.ss-fall'), stage = document.querySelector('.lg-stage');
    if (fall) {
      if (document.body.classList.contains('is-login') && stage) {
        const r = stage.getBoundingClientRect();
        fall.style.zIndex = 25;
        fall.style.clipPath = `inset(${Math.max(0, r.top)}px ${Math.max(0, innerWidth - r.right)}px ${Math.max(0, innerHeight - r.bottom)}px ${Math.max(0, r.left)}px)`;
      } else { fall.style.zIndex = ''; fall.style.clipPath = ''; }
    }
  };
  let busy = false;
  const dressSoon = () => { if (busy) return; busy = true; requestAnimationFrame(() => { busy = false; dress(); }); };
  const theme = () => {
    html.classList.add('ss-on', JUL ? 'ss-jul' : 'ss-nytaar');
    dress();
    new MutationObserver(dressSoon).observe(document.getElementById('app') || document.body, {childList: true, subtree: true});
    addEventListener('resize', dressSoon);
    addEventListener('scroll', dressSoon, {passive: true});
    addEventListener('load', dressSoon);
    if (document.fonts) document.fonts.ready.then(dressSoon);
    document.addEventListener('load', e => { if (e.target.classList && e.target.classList.contains('lg-emblem')) dressSoon(); }, true);
    if (reduce) return;
    // Sne (jul) eller guldkonfetti (nytår), let og i baggrunden.
    const cv = document.createElement('canvas'); cv.className = 'ss-fall'; cv.setAttribute('aria-hidden', 'true');
    document.body.appendChild(cv);
    const cx = cv.getContext('2d'); let W, H, fl = [];
    const GOLD = ['#E9C46A', '#F2D58A', '#D4A73C', '#C9CED8', '#2440E6'];
    const size = () => {
      const r = Math.min(devicePixelRatio || 1, 2);
      W = innerWidth; H = innerHeight; cv.width = W * r; cv.height = H * r; cx.setTransform(r, 0, 0, r, 0, 0);
      const n = Math.round(Math.min(JUL ? 60 : 45, W * H / (JUL ? 22000 : 26000)));
      fl = Array.from({length: n}, () => ({x: Math.random() * W, y: Math.random() * H, r: 1 + Math.random() * 2.4, s: .2 + Math.random() * .5,
        w: Math.random() * 6.28, a: Math.random() * 6.28, c: GOLD[Math.random() * GOLD.length | 0]}));
    };
    const draw = () => {
      cx.clearRect(0, 0, W, H);
      for (const f of fl) {
        f.y += f.s * (0.5 + f.r * .3); f.w += .01; f.x += Math.sin(f.w) * .3; f.a += .03;
        if (f.y > H + 6) { f.y = -6; f.x = Math.random() * W; }
        if (JUL) {
          cx.globalAlpha = .55 + f.r * .12; cx.fillStyle = '#E3E9F6'; cx.shadowColor = 'rgba(36,56,120,.55)'; cx.shadowBlur = 4;
          cx.beginPath(); cx.arc(f.x, f.y, f.r, 0, 6.283); cx.fill();
        } else {
          // konfetti, der vender sig i luften
          const k = Math.abs(Math.cos(f.a * 1.7));
          cx.globalAlpha = .75; cx.fillStyle = f.c; cx.shadowBlur = 0;
          cx.save(); cx.translate(f.x, f.y); cx.rotate(f.a); cx.fillRect(-f.r * 1.4, -(f.r * k + .8) / 2, f.r * 2.8, f.r * k + .8); cx.restore();
        }
      }
      requestAnimationFrame(draw);
    };
    size(); addEventListener('resize', size); requestAnimationFrame(draw); dress();
  };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', theme); else theme();

  // ---------- velkomsthilsen, én gang pr. besøg ----------
  const KEY = `dbm-${mode}-${Y}`;
  try { if (!forced && sessionStorage.getItem(KEY)) return; sessionStorage.setItem(KEY, '1'); } catch (_) {}
  const left = 24 - d;
  const nextY = m === 11 ? Y + 1 : Y;

  const show = () => {
    const fjer = isFjer(), club = fjer ? 'Mandags Fjer' : 'De Blå Mænd';
    const sub = JUL
      ? `Tak for ${fjer ? 'fjerboldene' : 'kampene'}, grinene og øllene i år.<br>${left <= 0 ? 'Det er juleaften i dag.' : left === 1 ? 'Kun 1 dag til juleaften.' : `${left} dage til juleaften.`}`
      : `Tak for ${nextY - 1}, ${fjer ? 'fjerboldene' : 'kampene'} og øllene.<br>Vi ses ${fjer ? 'i hallen' : 'på banen'} i ${nextY}.`;
    const el = document.createElement('div');
    el.className = 'jul' + (fjer ? ' jul-fjer' : '') + (JUL ? '' : ' jul-ny');
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', JUL ? 'Glædelig jul' : 'Godt nytår');
    el.innerHTML = `
      <canvas class="jul-snow" aria-hidden="true"></canvas>
      <div class="jul-card">
        ${STAR('jul-star')}
        <p class="jul-eyebrow">${club} · ${JUL ? Y : nextY}</p>
        <h1 class="jul-title">${JUL ? 'Glædelig <em>Jul</em>' : 'Godt <em>Nytår</em>'}</h1>
        <p class="jul-sub">${sub}</p>
        <button type="button" class="jul-go">Videre til siden</button>
      </div>`;
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add('in'));

    const cv = el.querySelector('.jul-snow'), cx = cv.getContext('2d');
    let W, H, raf = 0, alive = true, flakes = [], sparks = [], lastBurst = -1e9;
    const size = () => {
      const r = Math.min(devicePixelRatio || 1, 2);
      W = innerWidth; H = innerHeight; cv.width = W * r; cv.height = H * r; cx.setTransform(r, 0, 0, r, 0, 0);
      const n = Math.round(Math.min(140, W * H / 9000));
      flakes = Array.from({length: JUL ? n : Math.round(n / 3)}, () => ({x: Math.random() * W, y: Math.random() * H, r: .6 + Math.random() * (JUL ? 2.2 : 1.1), s: .25 + Math.random() * .8, w: Math.random() * 6.28}));
    };
    // Fyrværkeri (nytår): guld, hvid og klubblå
    const COL = ['#F2D58A', '#E9C46A', '#FFFFFF', '#AFC0FF', '#F2D58A'];
    const burst = () => {
      const x = W * (.15 + Math.random() * .7), y = H * (.1 + Math.random() * .3), c = COL[Math.random() * COL.length | 0];
      const n = 46 + (Math.random() * 20 | 0);
      for (let i = 0; i < n; i++) { const a = i / n * 6.283, v = 2 + Math.random() * 2.8; sparks.push({x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, c}); }
    };
    const draw = t => {
      cx.clearRect(0, 0, W, H);
      cx.fillStyle = '#fff';
      for (const f of flakes) {
        if (!reduce) { f.y += f.s * (0.6 + f.r * .35); f.w += .012; f.x += Math.sin(f.w) * .35; if (f.y > H + 4) { f.y = -4; f.x = Math.random() * W; } }
        cx.globalAlpha = .35 + f.r * .22;
        cx.beginPath(); cx.arc(f.x, f.y, f.r, 0, 6.283); cx.fill();
      }
      if (!JUL) {
        if (reduce) { if (!sparks.length) { burst(); burst(); burst(); sparks.forEach(s => { s.x += s.vx * 22; s.y += s.vy * 22; s.life = .8; }); } }
        else if (t - lastBurst > 650) { burst(); lastBurst = t; }
        for (const s of sparks) {
          if (!reduce) { s.x += s.vx; s.y += s.vy; s.vx *= .985; s.vy = s.vy * .985 + .035; s.life -= .011; }
          cx.globalAlpha = Math.max(0, s.life); cx.fillStyle = s.c;
          cx.beginPath(); cx.arc(s.x, s.y, 2.3, 0, 6.283); cx.fill();
        }
        if (!reduce) sparks = sparks.filter(s => s.life > 0);
      }
      if (alive && !reduce) raf = requestAnimationFrame(draw);
    };
    size(); draw(performance.now());
    addEventListener('resize', size);

    const close = () => {
      if (!alive) return; alive = false;
      el.classList.remove('in'); el.classList.add('out');
      removeEventListener('resize', size); document.removeEventListener('keydown', key);
      setTimeout(() => { cancelAnimationFrame(raf); el.remove(); }, 700);
    };
    const key = e => { if (e.key === 'Escape' || e.key === 'Enter') close(); };
    el.addEventListener('click', close);
    document.addEventListener('keydown', key);
    setTimeout(close, 6500);
  };
  // Vent til app.js har sat sport/brand, så Mandags Fjer får sin egen hilsen.
  if (document.readyState === 'complete') setTimeout(show, 60); else addEventListener('load', () => setTimeout(show, 60));
})();

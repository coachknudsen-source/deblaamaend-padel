/* De Blå Mænd — julehilsen.
   Vises fra 1. december til og med 24. december (efter telefonens dato) og
   forsvinder af sig selv fra den 25. Hilsenen kommer én gang pr. besøg
   (sessionStorage), lukkes ved tryk og glider selv væk efter et par sekunder. */
(() => {
  const now = new Date(), m = now.getMonth(), d = now.getDate();
  const force = /[?&]jul\b/.test(location.search);
  if (!force && !(m === 11 && d <= 24)) return;
  const KEY = 'dbm-jul-' + now.getFullYear();
  try { if (!force && sessionStorage.getItem(KEY)) return; sessionStorage.setItem(KEY, '1'); } catch (_) {}

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const left = 24 - d;
  const sub = left === 0 ? 'Det er juleaften i dag.' : left === 1 ? 'Kun 1 dag til juleaften.' : `${left} dage til juleaften.`;

  const show = () => {
    const html = document.documentElement;
    const fjer = html.classList.contains('sport-badminton') || (() => { try { return localStorage.getItem('dbm-brand') === 'fjer'; } catch (_) { return false; } })();
    const el = document.createElement('div');
    el.className = 'jul' + (fjer ? ' jul-fjer' : '');
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Glædelig jul');
    el.innerHTML = `
      <canvas class="jul-snow" aria-hidden="true"></canvas>
      <div class="jul-card">
        <svg class="jul-star" viewBox="0 0 40 40" aria-hidden="true"><path d="M20 2l3.2 13.3L36 20l-12.8 4.7L20 38l-3.2-13.3L4 20l12.8-4.7z"/></svg>
        <p class="jul-eyebrow">${fjer ? 'Mandags Fjer' : 'De Blå Mænd'} · ${now.getFullYear()}</p>
        <h1 class="jul-title">Glædelig <em>Jul</em></h1>
        <p class="jul-sub">Tak for ${fjer ? 'fjerboldene' : 'kampene'}, grinene og øllene i år.<br>${sub}</p>
        <button type="button" class="jul-go">Videre til siden</button>
      </div>`;
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add('in'));

    // Sne
    const cv = el.querySelector('.jul-snow'), cx = cv.getContext('2d');
    let W, H, flakes = [], raf = 0, alive = true;
    const size = () => {
      const r = Math.min(devicePixelRatio || 1, 2);
      W = innerWidth; H = innerHeight; cv.width = W * r; cv.height = H * r; cx.setTransform(r, 0, 0, r, 0, 0);
      const n = Math.round(Math.min(140, W * H / 9000));
      flakes = Array.from({length: n}, () => ({x: Math.random() * W, y: Math.random() * H, r: .6 + Math.random() * 2.2, s: .25 + Math.random() * .8, w: Math.random() * 6.28}));
    };
    const draw = () => {
      cx.clearRect(0, 0, W, H);
      cx.fillStyle = '#fff';
      for (const f of flakes) {
        if (!reduce) { f.y += f.s * (0.6 + f.r * .35); f.w += .012; f.x += Math.sin(f.w) * .35; if (f.y > H + 4) { f.y = -4; f.x = Math.random() * W; } }
        cx.globalAlpha = .35 + f.r * .22;
        cx.beginPath(); cx.arc(f.x, f.y, f.r, 0, 6.283); cx.fill();
      }
      if (alive && !reduce) raf = requestAnimationFrame(draw);
    };
    size(); draw();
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

(() => {
  'use strict';

  // ---- config -------------------------------------------------------------
  // One continuous frame sequence:
  //   f_001..f_252  overhead -> face -> eye -> blink closes   (Flow clips, 24 fps)
  //   f_253..f_412  eye reopens -> dive through the iris into the pupil -> black (20 fps)
  //   f_413         full black
  //   f_414..f_833  story v4: dot -> Big Bang -> nebula -> the man appears, turns, welcomes, walks into the portal (24 fps)
  const FRAME_COUNT = 833;
  const isSmall = matchMedia('(max-width: 640px)').matches;
  const FRAME_DIR = isSmall ? 'assets/frames-m' : 'assets/frames';   // phones get 720px frames
  const frameSrc = i => `${FRAME_DIR}/f_${String(i + 1).padStart(3, '0')}.webp`;
  // scroll timeline (0..1 over the whole track)
  // The track grew from 1300vh to TRACK_VH so the old part keeps its scroll speed per frame.
  // R rescales scroll fractions that were tuned for the old 1300vh track (hero, nav, hint).
  const TRACK_VH = 1611;
  const R = (TRACK_VH - 100) / (1300 - 100);
  const T = {
    videoEnd: 0.96,    // frames finish here, last frame holds
    heroFade: 0.06 / R // hero text gone by here
  };
  // scroll position (0..1) of story frame s (1..420; f_414 is story frame 1)
  const storyP = s => ((412 + s) / (FRAME_COUNT - 1)) * T.videoEnd;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ?dust=1 : after the last Big Bang frame the video turns into particles that become the figure
  const DUST = new URLSearchParams(location.search).get('dust') === '1';
  const D = { start: 0.58, end: 0.90 };          // dissolve runs over this part of the scroll
  if (DUST) { T.videoEnd = D.start; }
  let dust = null;

  // ---- elements -----------------------------------------------------------
  const $ = s => document.querySelector(s);
  const track = $('#track'), vCanvas = $('#video');
  const vctx = vCanvas.getContext('2d');
  const hero = $('#hero-copy'), nav = $('#nav'), bangCopy = $('#bang-copy'), welcome = $('#welcome-copy');
  const bar = $('#progress i'), loader = $('#loader'), loaderPct = $('#loader-pct');
  const fadeHero = [...document.querySelectorAll('.fade-hero')];   // quote + social links
  const fadeFast = [...document.querySelectorAll('.fade-fast')];   // scroll mouse

  // ---- sizing -------------------------------------------------------------
  let W = 0, H = 0, DPR = 1;
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 1.5);
    W = innerWidth; H = innerHeight;
    vCanvas.width = Math.round(W * DPR); vCanvas.height = Math.round(H * DPR);
    lastFrame = -1; dirty = true;
  }

  // ---- frame preload ------------------------------------------------------
  const frames = new Array(FRAME_COUNT);
  let loaded = 0;
  function loadFrames() {
    return new Promise(resolve => {
      let next = 0, active = 0;
      const MAX = 8;
      const pump = () => {
        while (active < MAX && next < FRAME_COUNT) {
          const i = next++; active++;
          const img = new Image();
          img.decoding = 'async';
          img.onload = img.onerror = () => {
            if (img.naturalWidth) frames[i] = img;
            loaded++; active--;
            loaderPct.textContent = Math.round(loaded / FRAME_COUNT * 100);
            dirty = true;
            if (loaded === FRAME_COUNT) resolve(); else pump();
          };
          img.src = frameSrc(i);
        }
      };
      pump();
    });
  }

  // ---- video canvas -------------------------------------------------------
  let lastFrame = -1;
  function drawFrame(idx) {
    let i = idx;
    while (i > 0 && !frames[i]) i--;                 // nearest loaded frame at or before idx
    const img = frames[i];
    if (!img || i === lastFrame) return;
    lastFrame = i;
    const cw = vCanvas.width, ch = vCanvas.height;
    const s = Math.max(cw / img.naturalWidth, ch / img.naturalHeight);   // cover
    const w = img.naturalWidth * s, h = img.naturalHeight * s;
    vctx.fillStyle = '#000'; vctx.fillRect(0, 0, cw, ch);
    vctx.imageSmoothingQuality = 'high';
    vctx.drawImage(img, (cw - w) / 2, (ch - h) / 2, w, h);
  }

  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const seg = (p, a, b) => clamp((p - a) / (b - a));

  // ---- scroll state -------------------------------------------------------
  let target = 0, cur = 0, dirty = true;
  function readScroll() {
    const max = track.offsetHeight - innerHeight;
    target = clamp(scrollY / Math.max(1, max));
  }
  addEventListener('scroll', readScroll, { passive: true });
  addEventListener('resize', () => { resize(); readScroll(); });

  function render(p) {
    const vp = seg(p, 0, T.videoEnd);
    drawFrame(Math.round(vp * (FRAME_COUNT - 1)));

    // hero text + nav
    const h = seg(p, 0, T.heroFade);
    hero.style.opacity = 1 - h;
    hero.style.transform = `translateY(${h * -24}px)`;
    nav.style.opacity = 1 - seg(p, 0.02 / R, 0.12 / R);
    nav.style.pointerEvents = h > .9 ? 'none' : 'auto';
    for (const el of fadeHero) { el.style.opacity = 1 - h; el.style.pointerEvents = h > .9 ? 'none' : ''; }
    for (const el of fadeFast) el.style.opacity = 1 - seg(p, 0, 0.025 / R);   // scroll hint goes on first scroll

    // closing title over the cosmos
    if (DUST) {
      bangCopy.style.opacity = seg(p, 0.46, 0.52) * (1 - seg(p, 0.565, 0.61));
      welcome.style.opacity = seg(p, 0.84, 0.90);
      const op = seg(p, D.start - 0.03, D.start - 0.005);             // crossfade video -> particles just before the video ends
      if (dust) dust.setState(seg(p, D.start, D.end), op);
      vCanvas.style.visibility = op >= 1 ? 'hidden' : 'visible';
    } else {
      // "In the beginning" over the Big Bang, "Welcome to my universe" over the welcome gesture
      bangCopy.style.opacity = seg(p, storyP(24), storyP(38)) * (1 - seg(p, storyP(80), storyP(96)));
      welcome.style.opacity = seg(p, storyP(292), storyP(306)) * (1 - seg(p, storyP(346), storyP(362)));
    }

    bar.style.transform = `scaleY(${p})`;
  }

  function tick() {
    const d = target - cur;
    if (Math.abs(d) > 0.00005 || dirty) {
      cur = reduced ? target : cur + d * 0.14;
      if (Math.abs(target - cur) < 0.00005) cur = target;
      render(cur);
      dirty = false;
    }
    requestAnimationFrame(tick);
  }

  // ---- boot ---------------------------------------------------------------
  track.style.height = TRACK_VH + 'vh';
  if (DUST) track.style.height = '2100vh';       // keep the video's scroll speed; add room for the dissolve
  resize(); readScroll();
  history.scrollRestoration = 'manual';
  scrollTo(0, 0);
  loadFrames().then(() => {
    dirty = true;
    setTimeout(() => loader.classList.add('done'), 250);
    if (DUST) {
      import('./dust.js?v=2')
        .then(m => m.createDust({ stage: $('#stage'), lastFrameSrc: frameSrc(FRAME_COUNT - 1), poseSrc: 'assets/pose-v4.png', small: isSmall }))
        .then(d => { dust = d; dirty = true; window.__dust = d; })
        .catch(err => console.error('dust failed', err));
    }
  });
  requestAnimationFrame(tick);

  // debug hook for testing: window.__setP(0..1)
  window.__setP = v => { target = cur = clamp(v); dirty = true; };
})();

// dust.js : the last Big Bang frame dissolves into particles, which flow into the figure.
// Loaded on demand by main.js (only with ?dust=1). Uses Three.js from lab/vendor via the import map in index.html.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
const tick = () => new Promise(r => setTimeout(r, 0));          // let the page breathe between heavy steps

export async function createDust({ stage, lastFrameSrc, poseSrc, small }) {
  /* ---- the last video frame, as pixels ---- */
  const vimg = await loadImg(lastFrameSrc);
  const IW = vimg.naturalWidth, IH = vimg.naturalHeight, STRIDE = 2;
  const vc = document.createElement('canvas'); vc.width = IW; vc.height = IH;
  const vx = vc.getContext('2d', { willReadFrequently: true }); vx.drawImage(vimg, 0, 0);
  const vd = vx.getImageData(0, 0, IW, IH).data;
  await tick();

  /* ---- you, cut out of the pose image ---- */
  const W = 768, H = 1376;
  const img = await loadImg(poseSrc);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0, W, H);
  const d = cx.getImageData(0, 0, W, H).data;
  let bg = [0, 0, 0], nn = 0;
  for (const [x0, y0] of [[0, 0], [W - 40, 0], [0, H - 40], [W - 40, H - 40]])
    for (let y = 0; y < 40; y += 4) for (let x = 0; x < 40; x += 4) { const i = ((y0 + y) * W + x0 + x) * 4; bg[0] += d[i]; bg[1] += d[i + 1]; bg[2] += d[i + 2]; nn++; }
  bg = bg.map(v => v / nn);
  const fg = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, a = d[i] - bg[0], b = d[i + 1] - bg[1], c = d[i + 2] - bg[2];
    fg[y * W + x] = Math.sqrt(a * a + b * b + c * c) > 30 ? 1 : 0;
  }
  const fg2 = new Uint8Array(W * H);
  for (let y = 3; y < H - 3; y++) for (let x = 3; x < W - 3; x++) {
    if (!fg[y * W + x]) continue; let c = 0;
    for (let dy = -3; dy <= 3; dy += 3) for (let dx = -3; dx <= 3; dx += 3) c += fg[(y + dy) * W + x + dx];
    fg2[y * W + x] = c >= 5 ? 1 : 0;
  }
  await tick();
  const XB_L = 256, XB_R = W - 256, PIV_L = [252, 398], PIV_R = [W - 252, 398];
  function forearmAngle(piv, left) {
    let sx = 0, sy = 0, c = 0;
    for (let y = 380; y < 860; y += 2) for (let x = 0; x < W; x += 2) {
      if (!fg2[y * W + x]) continue; if (left ? x >= XB_L : x <= XB_R) continue;
      const r = Math.hypot(x - piv[0], y - piv[1]); if (r > 190 && r < 330) { sx += x; sy += y; c++; }
    }
    return Math.atan2(sy / c - piv[1], sx / c - piv[0]);
  }
  const norm = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  const LIFT = 4 * Math.PI / 180;
  const dL = norm(Math.atan2(-Math.sin(LIFT), -Math.cos(LIFT)) - forearmAngle(PIV_L, true));
  const dR = norm(Math.atan2(-Math.sin(LIFT), Math.cos(LIFT)) - forearmAngle(PIV_R, false));
  const edgeL = new Float32Array(H).fill(XB_L), edgeR = new Float32Array(H).fill(XB_R);
  for (let y = 640; y < H; y++) {
    let run = 0, x = 300;
    for (; x > 150; x--) { if (fg2[y * W + x]) run = 0; else if (++run >= 6) break; }
    edgeL[y] = run >= 6 ? x + run + 1 : XB_L;
    run = 0; x = W - 300;
    for (; x < W - 150; x++) { if (fg2[y * W + x]) run = 0; else if (++run >= 6) break; }
    edgeR[y] = run >= 6 ? x - run - 1 : XB_R;
  }
  function raise(x, y) {
    let w, piv, dl;
    const yi = Math.min(H - 1, Math.max(0, Math.round(y))), xl = edgeL[yi] - 2, xr = edgeR[yi] + 2;
    if (x < xl) { w = 1 - sstep(xl - 14, xl, x); piv = PIV_L; dl = dL; }
    else if (x > xr) { w = sstep(xr, xr + 14, x); piv = PIV_R; dl = dR; }
    else return [x, y];
    w *= sstep(372, 404, y) * (1 - sstep(840, 880, y));
    if (w <= 0) return [x, y];
    const a = dl * w, ca = Math.cos(a), sa = Math.sin(a), px = x - piv[0], py = y - piv[1];
    return [piv[0] + px * ca - py * sa, piv[1] + px * sa + py * ca];
  }
  const figKeep = small ? 0.35 : 0.7;
  const figT = [], figC = [];
  for (let y = 4; y < H - 4; y++) for (let x = 4; x < W - 4; x++) {
    if (!fg2[y * W + x] || Math.random() > figKeep) continue;
    const i = (y * W + x) * 4;
    const edge = (!fg2[y * W + x + 4] || !fg2[y * W + x - 4] || !fg2[(y + 4) * W + x] || !fg2[(y - 4) * W + x]) ? 1 : 0;
    const [rx, ry] = raise(x + Math.random() - .5, y + Math.random() - .5);
    figT.push([(rx - W / 2) / 688, -(ry - 688) / 688, (Math.random() - .5) * 0.03]);
    const lift = 0.42, r0 = d[i] / 255, g0 = d[i + 1] / 255, b0 = d[i + 2] / 255;
    figC.push([Math.min(1.3, lift * .45 + r0 * 1.15 + edge * .25), Math.min(1.3, lift * .75 + g0 * 1.15 + edge * .55), Math.min(1.3, lift * 1.1 + b0 * 1.15 + edge * .95)]);
  }
  await tick();

  /* ---- one grain per bright video pixel, each with a destination ---- */
  const aPix = [], aC0 = [], aC1 = [], aT = [], aR = [], aF = [];
  const haloN = small ? 25000 : 70000;
  for (let y = 0; y < IH; y += STRIDE) for (let x = 0; x < IW; x += STRIDE) {
    const i = (y * IW + x) * 4, r = vd[i] / 255, g = vd[i + 1] / 255, b = vd[i + 2] / 255;
    const lum = 0.3 * r + 0.59 * g + 0.11 * b;
    if (lum < 0.03) continue;
    aPix.push(x, y); aC0.push(r, g, b);
    let c1, tg;
    if (Math.random() < figT.length / (figT.length + haloN) && figT.length) {
      const k = (Math.random() * figT.length) | 0; tg = figT[k]; c1 = figC[k]; aF.push(1);
    } else {
      aF.push(0);
      const th = Math.random() * 2 * Math.PI, R = 1.3 + Math.random() * 1.5;
      tg = [Math.cos(th) * R * 1.25, Math.sin(th) * R * 0.62 + (Math.random() - .5) * 0.5, -0.4 - Math.random() * 1.2];
      c1 = [r * 0.6, g * 0.6, b * 0.6];
    }
    aT.push(...tg); aC1.push(...c1);
    aR.push(Math.random(), Math.random(), Math.random(), lum);
  }
  const N = aR.length / 4;

  /* ---- renderer + bloom ---- */
  const canvas = document.createElement('canvas');
  canvas.id = 'dust';
  Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block', opacity: '0', pointerEvents: 'none', zIndex: '1' });
  stage.insertBefore(canvas, document.getElementById('nav'));
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  renderer.setClearColor(0x000000, 1);
  const scene = new THREE.Scene();
  const FOV = 35, CAMZ = 3.7;
  const cam = new THREE.PerspectiveCamera(FOV, 1, 0.1, 60); cam.position.set(0, 0, CAMZ);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(N * 3), 3));
  geo.setAttribute('aPix', new THREE.Float32BufferAttribute(aPix, 2));
  geo.setAttribute('aC0', new THREE.Float32BufferAttribute(aC0, 3));
  geo.setAttribute('aC1', new THREE.Float32BufferAttribute(aC1, 3));
  geo.setAttribute('aT', new THREE.Float32BufferAttribute(aT, 3));
  geo.setAttribute('aR', new THREE.Float32BufferAttribute(aR, 4));
  geo.setAttribute('aF', new THREE.Float32BufferAttribute(aF, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uT: { value: 0 }, uTime: { value: 0 }, uU: { value: 0.002 }, uScale: { value: 1000 }, uStride: { value: STRIDE }, uGain: { value: 0.44 }, uCen: { value: new THREE.Vector2(IW / 2, IH / 2) } },
    vertexShader: `
      attribute vec2 aPix; attribute vec3 aC0; attribute vec3 aC1; attribute vec3 aT; attribute vec4 aR; attribute float aF;
      uniform float uT, uTime, uU, uScale, uStride; uniform vec2 uCen; varying vec3 vC; varying float vA;
      float ss(float a,float b,float x){ float t=clamp((x-a)/(b-a),0.,1.); return t*t*(3.-2.*t); }
      void main(){
        float rnd = aR.x, rnd2 = aR.y, rnd3 = aR.z, lum = aR.w;
        vec3 p0 = vec3((aPix.x-uCen.x)*uU, -(aPix.y-uCen.y)*uU, 0.);
        float a = ss(0.00, 0.40, uT);
        vec3 radial = normalize(p0 + vec3(0.,0.,0.0001));
        vec3 flow = vec3(sin(p0.y*2.3 + 1.7*sin(p0.x*1.3) + uTime*.15),
                         sin(p0.x*2.1 + 1.3*sin(p0.y*1.7) + uTime*.12),
                         sin(p0.x*1.9 + p0.y*1.4 + uTime*.1));
        vec3 swirl = vec3(-p0.y, p0.x, 0.) * 0.55;
        vec3 sw = vec3(sin(uTime*.35+rnd*30.), cos(uTime*.3+rnd2*30.), sin(uTime*.25+rnd3*30.));
        vec3 p1 = p0 + a*(radial*(0.10+0.55*lum)*(0.6+0.8*rnd) + flow*0.42 + swirl + sw*0.05 + vec3(0.,0.,(rnd2-.5)*0.9 + 0.5*flow.z));
        float k = ss(0., 1., clamp((uT - 0.34 - rnd*0.30)/0.34, 0., 1.));
        vec3 mid = mix(p1, aT, k);
        vec3 side = normalize(cross(aT - p1 + vec3(0.001), vec3(0.,0.,1.)));
        mid += side * sin(3.14159*k) * (0.5*(rnd2-.5)) * 1.6;
        mid += k * 0.004 * vec3(sin(uTime*1.3+rnd*80.), cos(uTime*1.1+rnd*60.), 0.);
        vec4 mv = modelViewMatrix * vec4(mid, 1.);
        float sz = uStride * uU * 2.4 * mix(1.0, 0.65 + 0.55*rnd2, a);
        sz *= mix(1.0, 0.62, k * aF);
        gl_PointSize = clamp(sz * uScale / max(0.3, -mv.z), 1.0, 22.);
        gl_Position = projectionMatrix * mv;
        vec3 c0 = aC0; float g0 = dot(c0, vec3(.3,.59,.11));
        c0 = max(vec3(0.), mix(vec3(g0), c0, 1.7));
        vec3 c = mix(c0, aC1, ss(0.45,0.95,k));
        float glow = 1.0 + 0.7 * sin(3.14159*k) * (0.5+lum);
        vC = c * glow * mix(1.0, 0.62, a);
        vA = aF * ss(0.55, 0.95, k);
      }`,
    fragmentShader: `
      uniform float uGain; varying vec3 vC; varying float vA;
      void main(){
        float r = length(gl_PointCoord-.5);
        float cover = smoothstep(.5, .0, r);
        vec3 rgb = vC * mix(uGain, 0.95, vA);
        gl_FragColor = vec4(rgb * cover, cover * vA);
      }`
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; scene.add(pts);
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, cam));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), small ? 0.2 : 0.24, 0.6, 0.4));

  function resize() {
    const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio || 1, small ? 1 : 1.5);
    renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); composer.setPixelRatio(dpr); composer.setSize(w, h);
    cam.aspect = w / h; cam.position.z = h > w ? CAMZ * 1.5 : CAMZ; cam.updateProjectionMatrix();
    const worldH = 2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * cam.position.z, worldW = worldH * (w / h);
    mat.uniforms.uU.value = Math.max(worldW / IW, worldH / IH);                    // 'cover', same as the video canvas
    mat.uniforms.uScale.value = (h * dpr) / (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
  }
  addEventListener('resize', resize); resize();

  let t = 0, opacity = 0, running = false, mx = 0, my = 0;
  addEventListener('pointermove', e => { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; });
  const t0 = performance.now();
  function frame(now) {
    if (!running) return;
    mat.uniforms.uT.value = t; mat.uniforms.uTime.value = (now - t0) / 1000;
    cam.position.x += (mx * 0.3 - cam.position.x) * 0.05; cam.position.y += (-my * 0.2 - cam.position.y) * 0.05;
    cam.lookAt(0, 0, 0);
    composer.render();
    requestAnimationFrame(frame);
  }
  function setState(nt, nop) {
    t = nt; opacity = nop;
    canvas.style.opacity = String(opacity);
    const should = opacity > 0.001;
    if (should && !running) { running = true; requestAnimationFrame(frame); }
    else if (!should && running) running = false;
  }
  return { setState, canvas, grains: N };
}

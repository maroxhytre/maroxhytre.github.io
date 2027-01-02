/* MX DECK — living fleet command deck.
   All DOM, CSS and shaders are generated at runtime from deck.html's single <script>.
   Background: WebGL FBM/noise organism (falls back to 2D canvas, then static gradient).
   HUD: orbital node ring, radar sweep, status legend, last-sync, MX DECK title, back glyph.
   Hardened: context-loss resilience, RAF error guard, prefers-reduced-motion static mode.
*/

(function () {
  'use strict';

  // ---------- palette / config ----------
  const STATUS_COLORS = { ok: '#34d399', warn: '#fbbf24', down: '#f87171', away: '#818cf1' };
  const STATUS_LABELS = { ok: 'OK', warn: 'WARN', down: 'DOWN', away: 'AWAY' };
  const BASE_COLOR = '#0b0620';

  // ---------- helpers ----------
  function hashStr32(s) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function clampPulse(v) { return Math.max(0, Math.min(100, Number(v) || 0)); }

  function normalizeNode(n) {
    if (!n || typeof n !== 'object') {
      return { id: 'N-?', status: 'ok', pulse: 0, note: '' };
    }
    return {
      id: String(n.id || 'N-?'),
      status: STATUS_COLORS[n.status] ? n.status : 'ok',
      pulse: clampPulse(n.pulse),
      note: String(n.note || '')
    };
  }

  // ---------- seed: UTC date + localStorage visit counter ----------
  let seed = 0;
  try {
    const now = new Date();
    const dayKey = now.getUTCFullYear() + '-' + (now.getUTCMonth() + 1) + '-' + now.getUTCDate();
    let visits = Number(localStorage.getItem('mx_visits') || '0') || 0;
    visits += 1;
    localStorage.setItem('mx_visits', String(visits));
    seed = hashStr32(dayKey + '|' + visits) / 0xFFFFFFFF;
  } catch (_) {
    // storage unavailable/locked: deterministic fallback so the page still boots
    seed = ((Date.now() % 1000) / 1000);
  }

  // ---------- prefers-reduced-motion ----------
  const reducedMotion = (function () {
    try {
      return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (_) {
      return false;
    }
  })();

  // ---------- document styling ----------
  document.documentElement.style.margin = '0';
  document.documentElement.style.height = '100%';
  document.body.style.margin = '0';
  document.body.style.height = '100%';
  document.body.style.background = BASE_COLOR;
  document.body.style.overflow = 'hidden';
  document.body.style.touchAction = 'none';

  // ---------- background canvas ----------
  const bg = document.createElement('canvas');
  bg.id = 'mx-bg';
  Object.assign(bg.style, {
    position: 'fixed', inset: '0', width: '100%', height: '100%',
    zIndex: '-1', display: 'block'
  });
  document.body.insertBefore(bg, document.body.firstChild);

  const DPR = Math.min(window.devicePixelRatio || 1, 1.5);

  function ensureBg() {
    if (!bg.parentNode) {
      if (document.body.firstChild) document.body.insertBefore(bg, document.body.firstChild);
      else document.body.appendChild(bg);
    }
  }

  // ---------- WebGL organism ----------
  const VSHADER = [
    'attribute vec2 a_pos;',
    'void main() {',
    '  gl_Position = vec4(a_pos, 0.0, 1.0);',
    '}'
  ].join('\n');

  const FSHADER = [
    'precision highp float;',
    'uniform vec2 u_resolution;',
    'uniform float u_time;',
    'uniform float u_seed;',
    'float hash(vec2 p) {',
    '  vec3 p3 = fract(vec3(p.xyx) * 0.1031);',
    '  p3 += dot(p3, p3.yzx + 33.33);',
    '  return fract((p3.x + p3.y) * p3.z);',
    '}',
    'float noise(vec2 p) {',
    '  vec2 i = floor(p);',
    '  vec2 f = fract(p);',
    '  f = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),',
    '             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);',
    '}',
    'float fbm(vec2 p, int oct) {',
    '  float v = 0.0; float a = 0.55;',
    '  for (int i = 0; i < 6; i++) {',
    '    if (i >= oct) break;',
    '    v += a * noise(p);',
    '    p = p * 2.0 + vec2(1.7, 0.9);',
    '    a *= 0.52;',
    '  }',
    '  return v;',
    '}',
    'void main() {',
    '  vec2 uv = gl_FragCoord.xy / u_resolution.xy;',
    '  uv.x *= u_resolution.x / u_resolution.y;',
    '  vec2 p = (uv - 0.5) * 1.7;',
    '  vec2 m = vec2(u_time * 0.05, u_time * 0.035) + u_seed * 5.0;',
    '  float n1 = fbm(p * 1.1 + m, 5);',
    '  float n2 = fbm(p * 2.6 + m * 1.6, 4);',
    '  float n = n1 + 0.5 * n2;',
    '  float r = length(p);',
    '  float vig = 1.0 - smoothstep(0.55, 1.5, r);',
    '  float pulse = sin(u_time * 0.7 + n * 8.0 + u_seed * 3.0) * 0.5 + 0.5;',
    '  vec3 base = vec3(0.043, 0.024, 0.125);',
    '  vec3 magenta = vec3(0.95, 0.25, 0.75);',
    '  vec3 teal = vec3(0.15, 0.85, 0.95);',
    '  vec3 violet = vec3(0.7, 0.45, 1.0);',
    '  vec3 col = base;',
    '  col += vig * 0.7 * mix(magenta, teal, n1) * (pulse * pulse);',
    '  col += vig * 0.35 * violet * fbm(p * 1.8 + m * 2.0, 3);',
    '  col += vig * 0.2 * teal * pow(pulse, 3.0) * exp(-r * 1.2);',
    '  col *= 0.95 + 0.05 * noise(p * 40.0 + m);',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  function compileShader(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.warn(gl.getShaderInfoLog(s));
      gl.deleteShader(s);
      return null;
    }
    return s;
  }

  let drawWebGL = null;
  let resizeFn = null;
  function initWebGL() {
    ensureBg();
    const gl = bg.getContext('webgl', { alpha: false, antialias: false })
      || bg.getContext('experimental-webgl', { alpha: false, antialias: false });
    if (!gl) return false;

    const prog = gl.createProgram();
    const vs = compileShader(gl, gl.VERTEX_SHADER, VSHADER);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FSHADER);
    if (!vs || !fs) {
      gl.deleteProgram(prog);
      return false;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn(gl.getProgramInfoLog(prog));
      gl.deleteProgram(prog);
      return false;
    }
    const locPos = gl.getAttribLocation(prog, 'a_pos');
    const locRes = gl.getUniformLocation(prog, 'u_resolution');
    const locTime = gl.getUniformLocation(prog, 'u_time');
    const locSeed = gl.getUniformLocation(prog, 'u_seed');
    if (locPos < 0 || locRes === null || locTime === null || locSeed === null) {
      console.warn('webgl: missing attrib/uniform location');
      gl.deleteProgram(prog);
      return false;
    }

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    let resUniform = [0, 0];
    function resize() {
      const w = bg.clientWidth, h = bg.clientHeight;
      bg.width = w * DPR; bg.height = h * DPR;
      gl.viewport(0, 0, bg.width, bg.height);
      resUniform = [bg.width, bg.height];
    }
    if (resizeFn) window.removeEventListener('resize', resizeFn);
    window.addEventListener('resize', resize);
    resizeFn = resize;
    resize();

    gl.useProgram(prog);
    gl.enableVertexAttribArray(locPos);
    gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1f(locSeed, seed);

    drawWebGL = function (t) {
      gl.uniform2fv(locRes, resUniform);
      gl.uniform1f(locTime, t * 0.001);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    return true;
  }

  // ---------- fallback: animated 2D canvas (single shared RAF) ----------
  let drawCanvas2D = null;
  function initCanvas2D() {
    ensureBg();
    const ctx = bg.getContext('2d');
    if (!ctx) return false;
    drawCanvas2D = function (t) {
      if (document.hidden) return;
      const w = bg.clientWidth, h = bg.clientHeight;
      bg.width = w * DPR; bg.height = h * DPR;
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.min(w, h));
      g.addColorStop(0, '#140a33');
      g.addColorStop(1, BASE_COLOR);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(150, 60, 220, 0.10)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 120 + 60 * Math.sin(t * 0.001), 0, Math.PI * 2);
      ctx.stroke();
    };
    return true;
  }

  // ---------- fallback: static gradient ----------
  function staticGradient() {
    if (bg.parentNode) bg.parentNode.removeChild(bg);
    document.body.style.background =
      'linear-gradient(180deg, #0b0620 0%, #1a0b33 45%, #240a46 100%)';
  }

  let bgDraw = null;
  try {
    if (initWebGL()) { bgDraw = drawWebGL; }
    else if (initCanvas2D()) { bgDraw = drawCanvas2D; }
    else { staticGradient(); }
  } catch (e) {
    console.warn('bg init failed', e);
    try { staticGradient(); } catch (_) { /* give up silently */ }
  }

  // ---------- WebGL context-loss resilience ----------
  function onContextLost(e) {
    e.preventDefault();
    if (resizeFn) { window.removeEventListener('resize', resizeFn); resizeFn = null; }
    drawWebGL = null;
    bgDraw = null;
    if (raf) { cancelAnimationFrame(raf); raf = null; }
    if (!reducedMotion) {
      if (initCanvas2D()) { bgDraw = drawCanvas2D; raf = requestAnimationFrame(frame); }
      else { staticGradient(); }
    }
  }
  function onContextRestored() {
    if (reducedMotion) return;
    if (initWebGL()) { bgDraw = drawWebGL; raf = requestAnimationFrame(frame); }
    else if (initCanvas2D()) { bgDraw = drawCanvas2D; raf = requestAnimationFrame(frame); }
    else { staticGradient(); }
  }
  bg.addEventListener('webglcontextlost', onContextLost, false);
  bg.addEventListener('webglcontextrestored', onContextRestored, false);

  // ---------- HUD overlay canvas ----------
  const hud = document.createElement('canvas');
  hud.id = 'mx-hud';
  Object.assign(hud.style, {
    position: 'fixed', inset: '0', width: '100%', height: '100%',
    zIndex: '20', display: 'block', pointerEvents: 'auto'
  });
  document.body.appendChild(hud);
  const hctx = hud.getContext('2d');

  // ---------- DOM text overlays ----------
  function $el(tag, cls, css) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (css) Object.assign(e.style, css);
    return e;
  }

  const back = $el('a', 'mx-back', {
    position: 'fixed', left: '14px', top: '14px', zIndex: '40',
    color: '#8a78c8', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    fontSize: '16px', lineHeight: '1', textDecoration: 'none', opacity: '0.7',
    padding: '6px', borderRadius: '6px', border: '1px solid rgba(138,120,200,0.25)'
  });
  back.textContent = '\u2190';
  back.href = 'index.html';
  back.title = 'Back';
  document.body.appendChild(back);

  const sync = $el('div', 'mx-sync', {
    position: 'fixed', right: '14px', top: '14px', zIndex: '40',
    color: '#6b60a0', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    fontSize: '11px', letterSpacing: '0.18em', opacity: '0.8'
  });
  document.body.appendChild(sync);

  const title = $el('div', 'mx-title', {
    position: 'fixed', left: '50%', top: '26px', zIndex: '40',
    transform: 'translateX(-50%)', color: '#c9b6f5',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    fontSize: '14px', letterSpacing: '0.5em', textTransform: 'uppercase',
    opacity: '0.9'
  });
  title.textContent = 'MX DECK';
  document.body.appendChild(title);

  const readout = $el('div', 'mx-readout', {
    position: 'fixed', zIndex: '45', display: 'none',
    color: '#fff', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    fontSize: '11px', letterSpacing: '0.15em', background: 'rgba(11, 6, 32, 0.85)',
    border: '1px solid rgba(138,120,200,0.35)', padding: '4px 8px', borderRadius: '6px',
    pointerEvents: 'none', whiteSpace: 'nowrap'
  });
  document.body.appendChild(readout);

  const sim = $el('div', 'mx-sim', {
    position: 'fixed', right: '14px', bottom: '14px', zIndex: '40',
    color: '#6b60a0', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    fontSize: '10px', letterSpacing: '0.35em', opacity: '0.45', textTransform: 'uppercase'
  });
  sim.textContent = 'sim';
  document.body.appendChild(sim);

  const legend = $el('div', 'mx-legend', {
    position: 'fixed', left: '50%', bottom: '16px', zIndex: '40',
    transform: 'translateX(-50%)', display: 'flex', gap: '14px',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    fontSize: '10px', letterSpacing: '0.25em', textTransform: 'uppercase',
    opacity: '0.6'
  });
  Object.entries(STATUS_COLORS).forEach(([status, color]) => {
    const row = $el('span', 'mx-legend-item', { display: 'flex', alignItems: 'center', gap: '6px' });
    const dot = $el('span', 'mx-legend-dot', {
      display: 'inline-block', width: '8px', height: '8px', background: color,
      borderRadius: '50%', boxShadow: '0 0 10px ' + color
    });
    row.appendChild(dot);
    row.appendChild(document.createTextNode(STATUS_LABELS[status]));
    legend.appendChild(row);
  });
  document.body.appendChild(legend);

  // ---------- data ----------
  let nodes = [];
  let updated = '';
  let demo = false;

  function startDemo() {
    demo = true;
    sim.style.display = 'block';
    const statuses = ['ok', 'warn', 'down', 'away'];
    const notes = ['core', 'edge', 'standby'];
    let d = 0;
    setInterval(() => {
      d = (d + 1) % 4;
      nodes = [
        { id: 'N-01', status: statuses[(d + 0) % 4], pulse: clampPulse(55 + 35 * Math.sin(d * 1.3)), note: notes[0] },
        { id: 'N-02', status: statuses[(d + 1) % 4], pulse: clampPulse(40 + 25 * Math.sin(d * 1.1 + 1)), note: notes[1] },
        { id: 'N-03', status: statuses[(d + 2) % 4], pulse: clampPulse(15 + 20 * Math.sin(d * 0.9 + 2)), note: notes[2] }
      ];
    }, 1400);
  }

  function fetchStatus() {
    fetch('./status.json', { cache: 'no-cache' })
      .then(function (r) {
        if (!r.ok) throw new Error('bad response');
        return r.json();
      })
      .then(function (d) {
        updated = String(d.updated || '');
        sync.textContent = 'last sync  ' + (updated || '\u2014');
        nodes = Array.isArray(d.nodes) ? d.nodes.map(normalizeNode) : [];
        if (nodes.length === 0) throw new Error('empty nodes');
      })
      .catch(function () {
        demo = true;
        sim.style.display = 'block';
        sync.textContent = 'last sync  \u2014';
        startDemo();
      });
  }

  fetchStatus();

  // ---------- hover / interaction ----------
  let hoverIdx = -1;
  function updateHover(px, py) {
    hoverIdx = -1;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (!n || n._x == null || n._y == null || n._r == null) continue;
      const dx = px - n._x, dy = py - n._y;
      if (dx * dx + dy * dy <= n._r * n._r) { hoverIdx = i; break; }
    }
    const n = nodes[hoverIdx];
    if (n) {
      readout.textContent = n.id + '  \u00b7  ' + n.note;
      readout.style.left = (n._x + 16) + 'px';
      readout.style.top = (n._y + 16) + 'px';
      readout.style.display = 'block';
    } else {
      readout.style.display = 'none';
    }
  }

  function addPointer(el) {
    el.addEventListener('mousemove', function (e) { updateHover(e.clientX, e.clientY); });
    el.addEventListener('mouseleave', function () { hoverIdx = -1; readout.style.display = 'none'; });
    el.addEventListener('touchmove', function (e) {
      const t = e.touches && e.touches[0];
      if (!t) return;
      e.preventDefault();
      updateHover(t.clientX, t.clientY);
    }, { passive: false });
    el.addEventListener('touchstart', function (e) {
      const t = e.touches && e.touches[0];
      if (!t) return;
      updateHover(t.clientX, t.clientY);
    });
    el.addEventListener('touchend', function () { hoverIdx = -1; readout.style.display = 'none'; });
  }
  addPointer(hud);

  // ---------- title flicker (~every 7s) ----------
  let lastFlicker = 0, flickerUntil = 0;
  function updateFlicker(t) {
    if (t > flickerUntil && t - lastFlicker > 7000) {
      lastFlicker = t;
      flickerUntil = t + 110;
    }
    title.style.opacity = t < flickerUntil ? '0.3' : '0.9';
  }

  sync.textContent = 'last sync  ' + (updated || '\u2014');

  // ---------- hex helper ----------
  function hexRgba(hex, a) {
    const c = hex.replace('#', '');
    const r = parseInt(c.slice(0, 2), 16);
    const g = parseInt(c.slice(2, 4), 16);
    const b = parseInt(c.slice(4, 6), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
  }

  // ---------- HUD draw ----------
  function drawHUD(t) {
    const w = hud.clientWidth, h = hud.clientHeight;
    if (!w || !h) return;
    hud.width = w * DPR; hud.height = h * DPR;
    if (!hctx) return;
    hctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    hctx.clearRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.44;
    const R = Math.min(w, h) * 0.28;
    const n = nodes.length;

    // orbital ring (static in reduced motion: angle frozen at t)
    const ringAngle = reducedMotion ? 0 : (t * 0.00012) % (Math.PI * 2);

    hctx.beginPath();
    hctx.arc(cx, cy, R, 0, Math.PI * 2);
    hctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    hctx.lineWidth = 1;
    hctx.stroke();

    // radar sweep (skipped in reduced motion)
    if (!reducedMotion) {
      const sweep = (t * 0.00045) % (Math.PI * 2);
      const span = 0.45;
      hctx.save();
      hctx.translate(cx, cy);
      hctx.rotate(sweep);
      hctx.beginPath();
      hctx.arc(0, 0, R, -span / 2, span / 2);
      hctx.strokeStyle = 'rgba(120, 170, 255, 0.10)';
      hctx.lineWidth = 2;
      hctx.stroke();
      hctx.restore();
    }

    // nodes / orbs
    for (let i = 0; i < n; i++) {
      const node = nodes[i];
      if (!node) continue;
      const a = ringAngle + i * (n ? (Math.PI * 2 / n) : 0);
      const x = cx + R * Math.cos(a);
      const y = cy + R * Math.sin(a);
      const p = node.pulse / 100;
      const breath = reducedMotion ? 1 : (1 + 0.18 * Math.sin(t * 0.0018 + i * 2.1) * p);
      const rBase = 5 + p * 11;
      const color = STATUS_COLORS[node.status] || STATUS_COLORS.ok;
      const hovered = i === hoverIdx;

      // outer glow
      const glowRad = rBase * 3.2 * breath;
      const grad = hctx.createRadialGradient(x, y, 0, x, y, glowRad);
      grad.addColorStop(0, hexRgba(color, hovered ? 0.5 : 0.3));
      grad.addColorStop(1, hexRgba(color, 0));
      hctx.fillStyle = grad;
      hctx.beginPath();
      hctx.arc(x, y, glowRad, 0, Math.PI * 2);
      hctx.fill();

      // core orb
      hctx.fillStyle = hovered ? '#ffffff' : color;
      hctx.beginPath();
      hctx.arc(x, y, rBase * breath, 0, Math.PI * 2);
      hctx.fill();

      if (hovered) {
        hctx.strokeStyle = '#ffffff';
        hctx.lineWidth = 1.5;
        hctx.beginPath();
        hctx.arc(x, y, rBase * breath + 3, 0, Math.PI * 2);
        hctx.stroke();
      }

      node._x = x;
      node._y = y;
      node._r = (rBase + 10) * breath;
    }
  }

  // ---------- master render loop (guarded) ----------
  let raf = null;
  function frame(t) {
    try {
      if (document.hidden) { raf = requestAnimationFrame(frame); return; }
      if (bgDraw) bgDraw(t);
      drawHUD(t);
      updateFlicker(t);
    } catch (err) {
      console.warn('mx deck frame error', err);
    }
    raf = requestAnimationFrame(frame);
  }

  function renderStatic() {
    try {
      if (bgDraw) bgDraw(0);
      drawHUD(0);
    } catch (err) {
      console.warn('mx deck static render error', err);
    }
  }

  // boot
  if (reducedMotion) {
    renderStatic();
  } else {
    raf = requestAnimationFrame(frame);
  }

  const skeleton = document.getElementById('mx-skeleton');
  if (skeleton) skeleton.style.display = 'none';
})();

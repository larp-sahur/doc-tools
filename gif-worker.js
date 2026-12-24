// Codificador de GIF: paleta adaptada às cenas, pontilhado estável e
// só os pontos que mudaram de um quadro para o outro.
let W, H, opt, out, len, first, cur, lut, pal, idxT, shown, base, gpal;
const grow = n => { if (len + n > out.length) { const o = new Uint8Array(Math.max(out.length * 2, len + n)); o.set(out.subarray(0, len)); out = o; } };
const byte = b => { grow(1); out[len++] = b; }, word = v => { byte(v & 255); byte(v >> 8 & 255); };
const text = s => { for (const c of s) byte(c.charCodeAt(0)); };
const BAYER = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21].map(v => (v + .5) / 64 - .5);

function palette(px, n) { // corte mediano em histograma 5-5-5 e refinamento
  const cnt = new Uint32Array(32768), R = new Float64Array(32768), G = new Float64Array(32768), B = new Float64Array(32768), st = Math.max(1, Math.floor(px.length / 4 / 160000));
  for (let i = 0; i < px.length; i += 4 * st) { const r = px[i], g = px[i + 1], b = px[i + 2], k = r >> 3 << 10 | g >> 3 << 5 | b >> 3; cnt[k]++; R[k] += r; G[k] += g; B[k] += b; }
  const pts = []; for (let k = 0; k < 32768; k++) if (cnt[k]) pts.push([R[k] / cnt[k], G[k] / cnt[k], B[k] / cnt[k], Math.sqrt(cnt[k])]);
  const WT = [.9, 1.2, .7], box = p => { let sw = 0; const m = [0, 0, 0], v = [0, 0, 0]; for (const q of p) { sw += q[3]; for (let c = 0; c < 3; c++) m[c] += q[c] * q[3]; } for (let c = 0; c < 3; c++) m[c] /= sw; for (const q of p) for (let c = 0; c < 3; c++) v[c] += (q[c] - m[c]) ** 2 * q[3] * WT[c]; const a = v.indexOf(Math.max(...v)); return { p, m, a, s: p.length > 1 ? v[a] : 0 }; };
  const bx = [box(pts)];
  while (bx.length < n) { let j = 0; for (let i = 1; i < bx.length; i++) if (bx[i].s > bx[j].s) j = i; const b = bx[j]; if (!b.s) break; const cut = b.m[b.a], l = b.p.filter(q => q[b.a] <= cut), r = b.p.filter(q => q[b.a] > cut); if (!l.length || !r.length) { b.s = 0; continue; } bx[j] = box(l); bx.push(box(r)); }
  let c = bx.map(b => b.m);
  for (let t = 0; t < 3; t++) { const s = c.map(() => [0, 0, 0, 0]); for (const q of pts) { let bi = 0, bd = 1e9; for (let i = 0; i < c.length; i++) { const d = WT[0] * (q[0] - c[i][0]) ** 2 + WT[1] * (q[1] - c[i][1]) ** 2 + WT[2] * (q[2] - c[i][2]) ** 2; if (d < bd) { bd = d; bi = i; } } const z = s[bi]; z[0] += q[0] * q[3]; z[1] += q[1] * q[3]; z[2] += q[2] * q[3]; z[3] += q[3]; } c = c.map((o, i) => s[i][3] ? s[i].slice(0, 3).map(v => v / s[i][3]) : o); }
  return c.map(q => q.map(Math.round));
}
const near = k => { // cor mais próxima, guardada em tabela 5-6-5
  let v = lut[k]; if (v) return v - 1; const r = (k >> 11) * 8 + 4, g = (k >> 5 & 63) * 4 + 2, b = (k & 31) * 8 + 4; let bd = 1e9;
  for (let i = 0; i < pal.length; i++) { const p = pal[i], d = .9 * (r - p[0]) ** 2 + 1.2 * (g - p[1]) ** 2 + .7 * (b - p[2]) ** 2; if (d < bd) { bd = d; v = i; } }
  lut[k] = v + 1; return v;
};
const usePal = p => { pal = p; lut = new Uint16Array(65536); idxT = p.length; };
const err = px => { let e = 0, n = 0; for (let i = 0; i < px.length; i += 4 * 97) { const p = pal[near(px[i] >> 3 << 11 | px[i + 1] >> 2 << 5 | px[i + 2] >> 3)]; e += Math.abs(px[i] - p[0]) + Math.abs(px[i + 1] - p[1]) + Math.abs(px[i + 2] - p[2]); n++; } return e / n; };
const bitsOf = n => { let b = 2; while (1 << b < n) b++; return b; };
const table = (p, b) => { for (let i = 0; i < 1 << b; i++) { const c = p[i] || [0, 0, 0]; byte(c[0]); byte(c[1]); byte(c[2]); } };
function lzw(ix, n, bits) {
  byte(bits); const clear = 1 << bits, HS = 16381, keys = new Int32Array(HS), codes = new Uint16Array(HS); let size = bits + 1, next = clear + 2, acc = 0, nb = 0, blk = len, cnt = 0; grow(1); len++; keys.fill(-1);
  const put = c => { acc |= c << nb; nb += size; while (nb >= 8) { if (cnt === 255) { out[blk] = 255; grow(1); blk = len++; cnt = 0; } grow(1); out[len++] = acc & 255; cnt++; acc >>>= 8; nb -= 8; } };
  put(clear); let pre = ix[0];
  for (let i = 1; i < n; i++) {
    const k = ix[i], key = pre << 8 | k; let h = (key * 2654435761 >>> 0) % HS;
    while (keys[h] !== -1 && keys[h] !== key) h = h + 1 === HS ? 0 : h + 1;
    if (keys[h] === key) { pre = codes[h]; continue; }
    put(pre); if (next < 4096) { keys[h] = key; codes[h] = next; if (next === 1 << size && size < 12) size++; next++; } else { put(clear); keys.fill(-1); size = bits + 1; next = clear + 2; } pre = k;
  }
  put(pre); put(clear + 1); while (nb > 0) { if (cnt === 255) { out[blk] = 255; grow(1); blk = len++; cnt = 0; } grow(1); out[len++] = acc & 255; cnt++; acc >>>= 8; nb -= 8; } out[blk] = cnt; byte(0);
}
function frame(px, delay) {
  if (first) {
    usePal(palette(px, opt.colors - 1)); gpal = pal; base = err(px); const b = bitsOf(pal.length + 1);
    text('GIF89a'); word(W); word(H); byte(0x80 | 7 << 4 | b - 1); byte(0); byte(0); table(pal, b);
    if (opt.loop) { byte(0x21); byte(0xFF); byte(11); text('NETSCAPE2.0'); byte(3); byte(1); word(0); byte(0); }
    shown = new Uint8Array(W * H * 4); cur = new Uint8Array(W * H);
  } else if (err(px) > base * 1.35 + 1.5) { usePal(palette(px, opt.colors - 1)); base = err(px); }
  // região que mudou
  const tol = opt.tol, D = opt.dither; let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
    const j = i * 4; if (!first && Math.abs(px[j] - shown[j]) <= tol && Math.abs(px[j + 1] - shown[j + 1]) <= tol && Math.abs(px[j + 2] - shown[j + 2]) <= tol) { cur[i] = idxT; continue; }
    const d = D ? BAYER[(y & 7) << 3 | x & 7] * D : 0, r = Math.max(0, Math.min(255, px[j] + d)), g = Math.max(0, Math.min(255, px[j + 1] + d)), b = Math.max(0, Math.min(255, px[j + 2] + d));
    cur[i] = near(r >> 3 << 11 | g >> 2 << 5 | b >> 3); shown[j] = px[j]; shown[j + 1] = px[j + 1]; shown[j + 2] = px[j + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y;
  }
  if (x1 < 0) { x0 = y0 = x1 = y1 = 0; }
  const w = x1 - x0 + 1, h = y1 - y0 + 1, sub = new Uint8Array(w * h); for (let y = 0; y < h; y++) sub.set(cur.subarray((y0 + y) * W + x0, (y0 + y) * W + x1 + 1), y * w);
  const bits = bitsOf(pal.length + 1), local = pal !== gpal;
  byte(0x21); byte(0xF9); byte(4); byte(1 << 2 | (first ? 0 : 1)); word(delay); byte(idxT); byte(0);
  byte(0x2C); word(x0); word(y0); word(w); word(h); byte(local ? 0x80 | bits - 1 : 0); if (local) table(pal, bits);
  lzw(sub, w * h, bits); first = false;
}
onmessage = ({ data: m }) => {
  try {
    if (m.start) { ({ W, H } = m.start); opt = m.start; out = new Uint8Array(1 << 20); len = 0; first = true; }
    else if (m.px) { frame(new Uint8Array(m.px), m.delay); postMessage({ ok: true, size: len }); }
    else if (m.end) { byte(0x3B); const d = out.slice(0, len); postMessage({ done: d }, [d.buffer]); }
  } catch (e) { postMessage({ error: String(e.message || e) }); }
};

// PDF -> Word: lê texto, cores, linhas e imagens do PDF e remonta parágrafos,
// títulos, listas, tabelas e colunas num .docx editável.
self.pdfToDocx = (() => {
  const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  const ap = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const hex = a => [...a].slice(0, 3).map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
  const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
  const over = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0);
  const tw = v => Math.round(v * 20);

  const NAT = { Calibri: 1.22, Aptos: 1.28, Cambria: 1.172, Arial: 1.15, 'Times New Roman': 1.15, 'Courier New': 1.133, 'Segoe UI': 1.33, Verdana: 1.215 };
  const nat = i => NAT[i.f] || 1.17;

  // ---- operadores gráficos ----
  async function graphics(page, vp) {
    const O = pdfjsLib.OPS, list = await page.getOperatorList(), { fnArray: F, argsArray: A } = list;
    let s = { m: [...vp.transform], fill: '000000', stroke: '000000', fa: 1, lw: 1, font: null, size: 1, cs: 0, ws: 0, hs: 1, lead: 0, rise: 0, mode: 0 };
    const st = []; let tm = [1, 0, 0, 1, 0, 0], tl = tm, path = null;
    const out = { text: [], rects: [], h: [], v: [], paths: [], imgs: [], objs: [], raw: [], hidden: 0, shown: 0 }; let op = 0, own = null;
    const move = (x, y) => { tl = mul(tl, [1, 0, 0, 1, x, y]); tm = tl; };
    const seg = (x0, y0, x1, y1, w, c) => {
      if (Math.abs(y0 - y1) < 1 && Math.abs(x1 - x0) > 3) out.h.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), y: (y0 + y1) / 2, w, c, o: own });
      else if (Math.abs(x0 - x1) < 1 && Math.abs(y1 - y0) > 3) out.v.push({ y0: Math.min(y0, y1), y1: Math.max(y0, y1), x: (x0 + x1) / 2, w, c, o: own });
    };
    const paint = (stroke, fill) => {
      if (!path) return;
      const sc = Math.hypot(s.m[0], s.m[1]) || 1;
      own = null; // figura fechada: contorno e preenchimento da mesma forma contam como um objeto só
      if (path.subs === 1 && path.closed && path.box[2] - path.box[0] > 3 && path.box[3] - path.box[1] > 3 && (s.fa > .05 || stroke)) {
        const b = path.box, l = out.objs.at(-1);
        if (l && !fill && !l.stroke && l.pts.length === path.pts.length && l.b.every((v, i) => Math.abs(v - b[i]) < .6)) own = l;
        else { own = { b: [...b], pts: path.pts, curves: path.curves, odd: path.odd, i: op, fill: null, a: s.fa }; out.objs.push(own); }
        if (fill) own.fill = s.fill; if (stroke) { own.stroke = s.stroke; own.lw = s.lw * sc; }
      }
      for (const r of path.rects) {
        const w = r[2] - r[0], h = r[3] - r[1];
        if (fill && s.fa > .05) { if (h < 2.2 && w > 3) out.h.push({ x0: r[0], x1: r[2], y: (r[1] + r[3]) / 2, w: Math.max(h, .25), c: s.fill, o: own }); else if (w < 2.2 && h > 3) out.v.push({ y0: r[1], y1: r[3], x: (r[0] + r[2]) / 2, w: Math.max(w, .25), c: s.fill, o: own }); else if (w > 3 && h > 3) out.rects.push({ b: r, c: s.fill, o: own }); }
        if (stroke) { const k = s.lw * sc; seg(r[0], r[1], r[2], r[1], k, s.stroke); seg(r[0], r[3], r[2], r[3], k, s.stroke); seg(r[0], r[1], r[0], r[3], k, s.stroke); seg(r[2], r[1], r[2], r[3], k, s.stroke); }
      }
      if (stroke) for (const l of path.lines) seg(...l, s.lw * sc, s.stroke);
      if (path.odd && path.box[2] > path.box[0]) out.paths.push({ b: path.box, n: path.odd, o: own });
      path = null;
    };
    const addPath = ([ops, c]) => {
      path ||= { rects: [], lines: [], odd: 0, pts: [], curves: 0, subs: 0, closed: false, box: [1e9, 1e9, -1e9, -1e9] };
      let i = 0, cur = null, start = null, sub = [];
      const pt = (x, y) => { const p = ap(s.m, x, y), b = path.box; b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); return p; };
      const flush = () => { // quatro lados retos = retângulo
        if (sub.length >= 3 && sub.every(l => Math.abs(l[0] - l[2]) < .6 || Math.abs(l[1] - l[3]) < .6) && sub.length <= 5) {
          const xs = sub.flatMap(l => [l[0], l[2]]), ys = sub.flatMap(l => [l[1], l[3]]); path.rects.push([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
        } else for (const l of sub) { if (Math.abs(l[0] - l[2]) > 1 && Math.abs(l[1] - l[3]) > 1) path.odd++; else path.lines.push(l); }
        sub = [];
      };
      for (const o of ops) {
        if (o === O.rectangle) { const [x, y, w, h] = c.slice(i, i += 4), a = pt(x, y), b = pt(x + w, y + h); path.rects.push([Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]); path.subs++; path.closed = true; path.pts.push(a, pt(x + w, y), b, pt(x, y + h)); }
        else if (o === O.moveTo) { flush(); cur = start = pt(c[i], c[i + 1]); i += 2; path.subs++; path.pts.push(cur); }
        else if (o === O.lineTo) { const p = pt(c[i], c[i + 1]); i += 2; if (cur) sub.push([...cur, ...p]); cur = p; path.pts.push(p); }
        else if (o === O.curveTo) { pt(c[i], c[i + 1]); cur = pt(c[i + 4], c[i + 5]); i += 6; path.odd++; path.curves++; path.pts.push(cur); }
        else if (o === O.curveTo2 || o === O.curveTo3) { cur = pt(c[i + 2], c[i + 3]); i += 4; path.odd++; path.curves++; path.pts.push(cur); }
        else if (o === O.closePath && (path.closed = true) && cur && start && Math.hypot(cur[0] - start[0], cur[1] - start[1]) > .5) { sub.push([...cur, ...start]); cur = start; }
      }
      flush(); if (path.pts.length > 2 && Math.hypot(path.pts[0][0] - path.pts.at(-1)[0], path.pts[0][1] - path.pts.at(-1)[1]) < .5) path.closed = true;
    };
    const img = (a, inline) => out.imgs.push({ i: op, m: s.m, id: inline ? null : a[0], data: inline ? a[0] : null });
    for (let i = 0; i < F.length; i++) {
      const a = A[i]; op = i;
      switch (F[i]) {
        case O.save: st.push({ ...s }); break;
        case O.restore: if (st.length) s = st.pop(); break;
        case O.transform: s.m = mul(s.m, a); break;
        case O.paintFormXObjectBegin: st.push({ ...s }); if (a[0]) s.m = mul(s.m, a[0]); break;
        case O.paintFormXObjectEnd: if (st.length) s = st.pop(); break;
        case O.setLineWidth: s.lw = a[0]; break;
        case O.setFillRGBColor: s.fill = hex(a); break;
        case O.setStrokeRGBColor: s.stroke = hex(a); break;
        case O.setGState: for (const [k, v] of a[0]) { if (k === 'ca') s.fa = v; if (k === 'LW') s.lw = v; if (k === 'Font') { s.font = v[0]; s.size = v[1]; } } break;
        case O.beginText: tm = tl = [1, 0, 0, 1, 0, 0]; break;
        case O.setTextMatrix: tm = tl = a.length === 6 ? [...a] : [...a[0]]; break;
        case O.moveText: move(a[0], a[1]); break;
        case O.setLeadingMoveText: s.lead = -a[1]; move(a[0], a[1]); break;
        case O.nextLine: move(0, -s.lead); break;
        case O.setLeading: s.lead = a[0]; break;
        case O.setFont: s.font = a[0]; s.size = a[1]; break;
        case O.setCharSpacing: s.cs = a[0]; break;
        case O.setWordSpacing: s.ws = a[0]; break;
        case O.setHScale: s.hs = a[0] / 100; break;
        case O.setTextRise: s.rise = a[0]; break;
        case O.setTextRenderingMode: s.mode = a[0]; break;
        case O.showText: {
          const p = ap(mul(s.m, tm), 0, s.rise); let w = 0;
          let t = '';
          for (const g of a[0]) if (g && typeof g === 'object') t += g.unicode || '';
          for (const g of a[0]) w += typeof g === 'number' ? -g * s.size / 1000 : g ? (g.width || 0) * s.size / 1000 + s.cs + (g.isSpace ? s.ws : 0) : 0;
          { // cada trecho como foi desenhado, sem juntar vizinhos
            const M = mul(s.m, tm), size = Math.hypot(M[2], M[3]) * Math.abs(s.size), pt = v => ap(M, v * s.hs, s.rise); let pen = 0, cur = null;
            const close = () => { if (cur && cur.t.trim()) { const a = pt(cur.a), b = pt(cur.b); out.raw.push({ t: cur.t, x: a[0], y: a[1], w: b[0] - a[0], size, font: s.font, c: s.mode === 1 ? s.stroke : s.fill, i: op, skew: Math.abs(M[1]) > Math.abs(M[0]) * .1 }); } cur = null; };
            for (const g of a[0]) {
              if (typeof g === 'number') { const v = -g * s.size / 1000; if (cur && v > Math.abs(s.size) * 1.2) close(); else if (cur && v > Math.abs(s.size) * .2 && !/ $/.test(cur.t)) cur.t += ' '; pen += v; }
              else if (g) { const v = (g.width || 0) * s.size / 1000 + s.cs + (g.isSpace ? s.ws : 0), u = (g.unicode || '').replace(/[\uFB00-\uFB06]/g, q => q.normalize('NFKC')); if (u.trim()) { cur ||= { t: '', a: pen }; cur.t += u; cur.b = pen + v; } else if (cur) cur.t += ' '; pen += v; }
            }
            close();
          }
          if (s.mode === 3) out.hidden += a[0].length; else out.shown += a[0].length;
          tm = mul(tm, [1, 0, 0, 1, w * s.hs, 0]);
          const e = ap(mul(s.m, tm), 0, s.rise);
          out.text.push({ i: op, t: t.normalize('NFKC').replace(/\s/g, ''), x: p[0], x1: e[0], y: p[1], c: s.mode === 1 ? s.stroke : s.fill });
          break;
        }
        case O.constructPath: addPath(a); break;
        case O.stroke: case O.closeStroke: paint(true, false); break;
        case O.fill: case O.eoFill: paint(false, true); break;
        case O.fillStroke: case O.eoFillStroke: case O.closeFillStroke: case O.closeEOFillStroke: paint(true, true); break;
        case O.endPath: path = null; break;
        case O.paintImageXObject: img(a); break;
        case O.paintInlineImageXObject: img(a, true); break;
      }
    }
    return out;
  }

  async function picture(page, im) {
    let d = im.data;
    if (im.id) d = await Promise.race([new Promise(r => (im.id.startsWith('g_') ? page.commonObjs : page.objs).get(im.id, r)), new Promise(r => setTimeout(r, 8000, null))]);
    if (!d) return null;
    const c = document.createElement('canvas'), W = c.width = d.width, H = c.height = d.height, g = c.getContext('2d');
    let clear = false;
    if (d.bitmap) g.drawImage(d.bitmap, 0, 0);
    else {
      const o = g.createImageData(W, H), p = o.data, s = d.data, n = W * H;
      if (d.kind === 3) p.set(s.subarray(0, n * 4));
      else if (d.kind === 2) for (let i = 0; i < n; i++) { p[i * 4] = s[i * 3]; p[i * 4 + 1] = s[i * 3 + 1]; p[i * 4 + 2] = s[i * 3 + 2]; p[i * 4 + 3] = 255; }
      else { const rb = (W + 7) >> 3; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = s[y * rb + (x >> 3)] >> (7 - (x & 7)) & 1 ? 255 : 0, i = (y * W + x) * 4; p[i] = p[i + 1] = p[i + 2] = v; p[i + 3] = 255; } }
      g.putImageData(o, 0, 0);
    }
    // aplica rotação/espelhamento da página
    const [a, b, cc, dd] = im.m, side = Math.abs(b) > Math.abs(a), R = document.createElement('canvas');
    let src = c;
    if (side || a < 0 || dd > 0) {
      R.width = side ? H : W; R.height = side ? W : H; const q = R.getContext('2d');
      if (side) q.setTransform(0, Math.sign(b), -Math.sign(cc), 0, cc > 0 ? 0 + (Math.sign(cc) > 0 ? R.width : 0) : 0, b > 0 ? 0 : R.height);
      else q.setTransform(Math.sign(a), 0, 0, -Math.sign(dd), a < 0 ? W : 0, dd > 0 ? H : 0);
      q.drawImage(c, 0, 0); src = R;
    }
    const t = document.createElement('canvas'); t.width = t.height = 40; const tg = t.getContext('2d'); tg.drawImage(src, 0, 0, 40, 40);
    const px = tg.getImageData(0, 0, 40, 40).data; for (let i = 3; i < px.length; i += 4) if (px[i] < 250) { clear = true; break; }
    return pack(src, !clear && W * H > 60000);
  }
  const pack = async (c, jpg) => ({ ext: jpg ? 'jpeg' : 'png', bytes: new Uint8Array(await (await new Promise(r => c.toBlob(r, jpg ? 'image/jpeg' : 'image/png', .92))).arrayBuffer()) });
  async function render(page, scale) {
    const vp = page.getViewport({ scale }), c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp, background: '#fff' }).promise; return c;
  }

  // ---- fontes ----
  const ALIAS = [[/^(arial|helvetica|liberation ?sans|nimbus ?sans|arimo)(?!.*narrow)/i, 'Arial'], [/^(times|liberation ?serif|nimbus ?rom|tinos|termes|cmr|cmbx|cmti|sfrm|latin ?modern|lmroman)/i, 'Times New Roman'], [/^(carlito|calibri)/i, 'Calibri'], [/^(caladea|cambria)/i, 'Cambria'], [/^(courier|liberation ?mono|cousine|nimbus ?mono|cmtt|lmmono)/i, 'Courier New'], [/^aptos/i, 'Aptos'], [/^segoe ?ui/i, 'Segoe UI'], [/^dejavu ?sans/i, 'Verdana']];
  function fontOf(raw, fallback) {
    let n = (raw || '').replace(/^[A-Z]{6}\+/, '');
    const b = /bold|black|heavy|semibold|demi|cmbx|,b\b/i.test(n), i = /italic|oblique|cmti/i.test(n);
    n = n.replace(/[-,](bold|italic|oblique|regular|roman|medium|light|semi|demi|black|book|thin|extra|mt|it|bd).*$/i, '').replace(/(PS)?MT$/, '').replace(/PS$/, '').replace(/_/g, ' ');
    for (const [re, k] of ALIAS) if (re.test(n)) return { name: k, b, i };
    n = n.replace(/(bold|italic|oblique|regular)+$/i, '').replace(/([a-z])([A-Z])/g, '$1 $2').trim();
    if (!n || /^(g_|f\d|t\d|c\d)/i.test(n)) n = fallback === 'serif' ? 'Times New Roman' : fallback === 'monospace' ? 'Courier New' : 'Arial';
    return { name: n, b, i };
  }

  // ---- formas soltas sobre a página ----
  function figures(g, items, W, H) {
    const near = (a, b, t = .9) => Math.abs(a - b) < t, out = [];
    const isRect = o => !o.curves && o.pts.every(p => (near(p[0], o.b[0]) || near(p[0], o.b[2]) || near(p[1], o.b[1]) || near(p[1], o.b[3]))) && o.pts.some(p => near(p[0], o.b[0]) && near(p[1], o.b[1])) && o.pts.some(p => near(p[0], o.b[2]) && near(p[1], o.b[3])) && o.pts.some(p => near(p[0], o.b[0]) && near(p[1], o.b[3])) && o.pts.some(p => near(p[0], o.b[2]) && near(p[1], o.b[1]));
    for (const o of g.objs) {
      const w = o.b[2] - o.b[0], h = o.b[3] - o.b[1]; if (w * h > W * H * .8 || w < 4 || h < 4) continue;
      if (isRect(o)) {
        if (!o.stroke) continue; // fundo sem contorno: célula
        const [x0, y0, x1, y1] = o.b, hs = g.h.filter(l => l.o !== o), vs = g.v.filter(l => l.o !== o);
        const side = [x0, x1].some(x => vs.some(l => near(l.x, x) && over(l.y0, l.y1, y0, y1) > h * .5)) || [y0, y1].some(y => hs.some(l => near(l.y, y) && over(l.x0, l.x1, x0, x1) > w * .5));
        const cut = hs.some(l => l.y > y0 + 1 && l.y < y1 - 1 && over(l.x0, l.x1, x0, x1) > Math.max(w * .6, (l.x1 - l.x0) * .8)) || vs.some(l => l.x > x0 + 1 && l.x < x1 - 1 && over(l.y0, l.y1, y0, y1) > Math.max(h * .6, (l.y1 - l.y0) * .8));
        if (cut || (side && !items.some(i => i.z > o.i && i.z < o.i + 400 && h > i.size * 3.2 && i.x > x0 && i.x + i.w < x1 + 1 && i.y > y0 && i.y < y1))) continue;
        o.kind = 'rect';
      } else if (o.curves === 4 && o.pts.length <= 10) o.kind = o.odd - o.curves + o.pts.length > 5 ? 'roundRect' : 'ellipse';
      else if (!o.curves && o.pts.length <= 13) o.kind = 'poly'; else continue;
      if (!o.fill && !o.stroke) continue;
      out.push({ ...o, src: o, items: [] });
    }
    // muitos polígonos miúdos fazem parte de um desenho, não de um formulário
    const S = new Set(out.map(o => o.src)), mine = l => l.o && S.has(l.o);
    g.h = g.h.filter(l => !mine(l)); g.v = g.v.filter(l => !mine(l)); g.rects = g.rects.filter(l => !mine(l)); g.paths = g.paths.filter(l => !mine(l));
    const inPoly = (p, x, y) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
    for (const it of items) { // o texto pertence à forma desenhada logo antes dele
      const x = it.x + it.w / 2, y = it.y - it.size * .32; let best = null;
      for (const o of out) if (o.i < it.z && x > o.b[0] - 1 && x < o.b[2] + 1 && y > o.b[1] - 1 && y < o.b[3] + 1 && (o.kind !== 'poly' || inPoly(o.pts, x, y) || inPoly(o.pts, it.x + it.w * .85, it.y)) && (!best || o.i > best.i)) best = o;
      if (!best) continue;
      const twin = best.items.findIndex(q => q.t.trim() === it.t.trim() && Math.abs(q.x - it.x) < q.size * .8 && Math.abs(q.y - it.y) < q.size * .8); // cópias empilhadas
      if (twin >= 0) { it.dup = true; best.dups = [...best.dups || [], best.items[twin]]; best.items.splice(twin, 1); } best.items.push(it);
    }
    return out;
  }

  // ---- tabelas com linhas ----
  const cluster = (vals, tol) => { const o = []; for (const v of [...vals].sort((a, b) => a - b)) { const l = o.at(-1); if (l && v - l.at(-1) <= tol) l.push(v); else o.push([v]); } return o.map(g => g.reduce((a, b) => a + b) / g.length); };
  function tables(g, W, H, items) {
    // fundos de célula encostados também definem a grade
    const hs = [...g.h], vs = [...g.v], hit = 2.5;
    for (const { b, c } of g.rects) if (c !== 'FFFFFF' && (b[2] - b[0]) * (b[3] - b[1]) < W * H * .3 && b[3] - b[1] > 6 && b[2] - b[0] > 8) {
      hs.push({ x0: b[0], x1: b[2], y: b[1], g: 1 }, { x0: b[0], x1: b[2], y: b[3], g: 1 }); vs.push({ y0: b[1], y1: b[3], x: b[0], g: 1 }, { y0: b[1], y1: b[3], x: b[2], g: 1 });
    }
    const nodes = [...hs.map(h => ({ h: 1, l: h, b: [h.x0, h.y, h.x1, h.y] })), ...vs.map(v => ({ l: v, b: [v.x, v.y0, v.x, v.y1] }))];
    const par = nodes.map((_, i) => i), find = i => par[i] === i ? i : par[i] = find(par[i]);
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) { const a = nodes[i].b, b = nodes[j].b; if (over(a[0], a[2], b[0], b[2]) >= -hit && over(a[1], a[3], b[1], b[3]) >= -hit) par[find(i)] = find(j); }
    const groups = {}; nodes.forEach((n, i) => (groups[find(i)] ||= []).push(n));
    const out = [];
    for (const G of Object.values(groups)) {
      const h = G.filter(n => n.h).map(n => n.l), v = G.filter(n => !n.h).map(n => n.l);
      if (h.length < 2) continue;
      const xs = cluster([...v.map(l => l.x), ...h.flatMap(l => v.length > 2 ? [] : [l.x0, l.x1])], 3), ys = cluster(h.map(l => l.y), 3);
      if (xs.length < 2 || ys.length < 2) continue;
      const R = ys.length - 1, Cn = xs.length - 1;
      const box = R * Cn === 1 && h.some(l => l.g) && items.some(i => i.x > xs[0] - 1 && i.x + i.w < xs[1] + 2 && i.y > ys[0] && i.y < ys[1] + 1);
      if ((R * Cn < 2 && !box) || v.length < 2) continue;
      if (R * Cn > 4000) continue;
      const real = a => a.find(l => !l.g) || a[0];
      const hasV = (c, r) => real(v.filter(l => Math.abs(l.x - xs[c]) < 3 && over(l.y0, l.y1, ys[r], ys[r + 1]) > (ys[r + 1] - ys[r]) * .6)) || gapAt(c, r);
      const hasH = (r, c) => real(h.filter(l => Math.abs(l.y - ys[r]) < 3 && over(l.x0, l.x1, xs[c], xs[c + 1]) > (xs[c + 1] - xs[c]) * .6));
      function gapAt(c, r) { // coluna sem linha, mas com o texto alinhado a ela
        const m = items.filter(i => i.t.trim() && i.y > ys[r] && i.y < ys[r + 1] + 1 && i.x > xs[0] - 2 && i.x < xs[Cn]);
        if (m.some(i => i.x < xs[c] - 1 && i.x + i.w > xs[c] + 1)) return null;
        return m.some(i => i.x < xs[c]) && m.some(i => i.x >= xs[c] - 1 && i.x < xs[c + 1]) ? { g: 1 } : null;
      }
      const used = Array.from({ length: R }, () => Array(Cn).fill(null)), cells = [];
      for (let r = 0; r < R; r++) for (let c = 0; c < Cn; c++) {
        if (used[r][c]) continue;
        let cs = 1, rs = 1;
        while (c + cs < Cn && !used[r][c + cs] && !hasV(c + cs, r)) cs++;
        while (r + rs < R && !hasH(r + rs, c) && Array.from({ length: cs }, (_, k) => !used[r + rs][c + k] && !(k && hasV(c + k, r + rs))).every(Boolean)) rs++;
        const cell = { r, c, cs, rs, b: [xs[c], ys[r], xs[c + cs], ys[r + rs]], bd: { top: hasH(r, c), bottom: hasH(r + rs, c), left: hasV(c, r), right: hasV(c + cs, r) }, items: [] };
        for (let i = 0; i < rs; i++) for (let j = 0; j < cs; j++) used[r + i][c + j] = cell;
        cells.push(cell);
      }
      if (cells.length < 2 && !box) continue;
      out.push({ b: [xs[0], ys[0], xs[Cn], ys[R]], xs, ys, used, cells });
    }
    return out.filter(t => !out.some(o => o !== t && o.b[0] - 2 <= t.b[0] && o.b[1] - 2 <= t.b[1] && o.b[2] + 2 >= t.b[2] && o.b[3] + 2 >= t.b[3] && o.cells.length > t.cells.length));
  }

  // ---- linhas e parágrafos ----
  function rows(items) {
    const out = [];
    for (const it of [...items].sort((a, b) => a.y - b.y || a.x - b.x)) {
      let r = null;
      for (let k = out.length - 1; k >= 0 && k > out.length - 4; k--) { const q = out[k]; if (Math.abs(it.y - q.y) < Math.max(it.size, q.size) * (Math.min(it.size, q.size) / Math.max(it.size, q.size) < .8 ? .55 : .3)) { r = q; break; } }
      if (r) { r.items.push(it); if (it.size > r.size) { r.size = it.size; r.y = it.y; } } else out.push({ y: it.y, size: it.size, items: [it] });
    }
    for (const r of out) {
      r.items.sort((a, b) => a.x - b.x);
      r.segs = [];
      for (const it of r.items) {
        const s = r.segs.at(-1), l = s?.at(-1);
        if (l && it.x - (l.x + l.w) < Math.max(r.size * 1.7, 9)) { if (it.x - (l.x + l.w) > r.size * .13 && !/\s$/.test(l.t) && !/^\s/.test(it.t)) l.t += ' '; s.push(it); } else r.segs.push([it]);
      }
      r.size = r.items.reduce((a, b) => b.t.trim().length > a.t.trim().length ? b : a).size;
      r.x0 = r.items[0].x; r.x1 = Math.max(...r.items.map(i => i.x + i.w));
      r.nat = nat(r.items[0]); r.top = r.y - r.size * r.nat * .78; r.bot = r.y + r.size * r.nat * .22;
    }
    return out.sort((a, b) => a.y - b.y);
  }
  const text = r => r.items.map(i => i.t).join('');
  const BUL = /^\s*([•▪●○◦‣■□➢►✓❖·\uF0B7\uF0A7\uF0D8\uF076\uF0FC]|[-–—o*](?=\s))\s*/, NUM = /^\s*(\(?\d{1,3}(\.\d{1,3})*[.)º]|\(?[a-zA-Z][.)]|\(?[ivxIVX]{1,5}[.)])\s+(?=\S)/;
  const bold = r => r.items.filter(i => i.t.trim()).every(i => i.b);
  function paragraphs(rs, L, R, ctx) {
    const pitches = []; for (let i = 1; i < rs.length; i++) { const k = (rs[i].y - rs[i - 1].y) / rs[i].size; if (k > .9 && k < 2.4) pitches.push(k); }
    pitches.sort((a, b) => a - b); const pitch = pitches.length > 2 ? pitches[Math.floor(pitches.length * .35)] : 1.25;
    const out = []; let p = null;
    for (const r of rs) {
      const t = text(r), prev = p?.rows.at(-1);
      let join = false;
      if (prev && r.segs.length === 1 && prev.segs.length === 1) {
        const gap = (r.y - prev.y) / r.size, first = r.items[0], fw = first.w * Math.min(1, ((/^\s*\S+/.exec(first.t) || [''])[0].length + .3) / Math.max(1, first.t.length));
        const fits = R - prev.x1 > fw + r.size * .45;
        join = Math.abs(r.size / prev.size - 1) < .1 && gap > .8 && gap < Math.max(pitch * 1.2, 1.25) && bold(r) === bold(prev) && !BUL.test(t) && !(NUM.test(t) && (fits || r.x0 <= p.x + 2)) && !fits;
        if (join && p.rows.length > 1 && Math.abs(r.x0 - p.rows[1].x0) > r.size * .7) join = false;
        if (join && p.rows.length === 1 && r.x0 > (p.tx ?? prev.x0) + r.size * .8) join = false;
      }
      if (join) p.rows.push(r);
      else {
        p = { rows: [r], x: r.x0 }; out.push(p);
        if (r.segs.length === 1 || (r.segs.length === 2 && (BUL.test(t) || NUM.test(t)) && r.segs[0].map(i => i.t).join('').trim().length < 6)) {
          const m = BUL.exec(t), n = !m && NUM.exec(t);
          if (m || n) {
            let left = (m || n)[0].length, its = [...r.items], label = '';
            while (its.length && left > 0) { const i = its[0]; if (i.t.length <= left) { left -= i.t.length; label += i.t; its.shift(); } else { const k = left / i.t.length; label += i.t.slice(0, left); its[0] = { ...i, t: i.t.slice(left), x: i.x + i.w * k, w: i.w * (1 - k) }; left = 0; } }
            while (its.length && !its[0].t.trim()) its.shift();
            if (its.length) { p.tx = its[0].x; p.label = { bullet: !!m, t: label.trim(), it: r.items[0] }; r.items = its; r.segs = [its]; }
          }
        }
      }
    }
    for (const q of out) {
      const f = q.rows[0], l = q.rows.at(-1), n = q.rows.length; q.top = f.top; q.bot = l.bot; q.size = f.size; q.nat = f.nat;
      q.pitch = n > 1 ? (l.y - f.y) / (n - 1) : 0;
      q.tabs = f.segs.length > 1;
      const x0 = Math.min(...q.rows.map(r => r.x0)), sl = f.x0 - L, sr = R - f.x1;
      const flushR = q.rows.slice(0, -1).every(r => R - r.x1 < 2.5), body = q.rows.slice(1).map(r => r.x0);
      q.align = 'left';
      if (!q.label && !q.tabs) {
        if (q.rows.every(r => Math.abs((r.x0 - L) - (R - r.x1)) < 5) && (sl > 8 || q.rows.some(r => r.x0 - L > 8))) q.align = 'center';
        else if (sl > (R - L) * .2 && q.rows.every(r => Math.abs(R - r.x1) < 3)) q.align = 'right';
        else if (n > 2 && flushR) q.align = 'both';
        else if (n === 2 && flushR && ctx.just) q.align = 'both';
      } else if (n > 2 && flushR) q.align = 'both';
      if (q.align === 'both') ctx.just = true;
      q.left = q.align === 'center' || q.align === 'right' ? 0 : q.label ? q.tx - L : body.length ? median(body) - L : sl;
      q.first = q.label ? q.x - q.tx : q.align === 'center' || q.align === 'right' ? 0 : f.x0 - L - q.left;
      if (Math.abs(q.left) < 1.5) q.left = 0; if (Math.abs(q.first) < 1.5) q.first = 0;
    }
    return out;
  }
  function columns(rs, L, R) { // procura uma calha vertical livre
    const W = R - L; let best = null;
    if (rs.length < 8) return [{ rows: rs }];
    for (let x = L + W * .3; x <= L + W * .7; x += 3) {
      let run = [];
      const close = () => {
        const l = run.filter(r => r.segs.some(s => s[0].x < x)), q = run.filter(r => r.segs.some(s => s[0].x >= x));
        const wide = (a, side) => median(a.map(r => { const s = r.items.filter(i => (i.x < x) === side); return Math.max(...s.map(i => i.x + i.w)) - Math.min(...s.map(i => i.x)); }));
        if (l.length >= 4 && q.length >= 4 && wide(l, true) > W * .28 && wide(q, false) > W * .28 && (!best || run.length > best.run.length)) best = { x, run };
        run = [];
      };
      for (const r of rs) { if (r.segs.some(s => s[0].x < x + 2 && s.at(-1).x + s.at(-1).w > x - 2)) close(); else run.push(r); }
      close();
    }
    if (!best) return [{ rows: rs }];
    const i = rs.indexOf(best.run[0]), j = i + best.run.length, its = best.run.flatMap(r => r.items);
    const A = rows(its.filter(t => t.x < best.x)), B = rows(its.filter(t => t.x >= best.x));
    return [...(i ? columns(rs.slice(0, i), L, R) : []), { cols: [A, B] }, ...(j < rs.length ? columns(rs.slice(j), L, R) : [])];
  }

  // ---- análise de uma página ----
  async function analyse(page, opt, state, onStep) {
    const vp = page.getViewport({ scale: 1 }), W = vp.width, H = vp.height, warn = state.warn;
    const g = await graphics(page, vp), tc = await page.getTextContent();
    let items = [];
    for (const it of tc.items) {
      if (!it.str || (!it.str.trim() && !it.width)) continue;
      const m = mul(vp.transform, it.transform), size = Math.hypot(m[2], m[3]);
      if (!it.str.trim() && it.width < size * .1) continue;
      if (Math.abs(m[1]) > Math.abs(m[0]) * .1) { if (it.str.trim()) warn.add('Textos girados (na vertical ou inclinados) não foram convertidos.'); continue; }
      let raw = ''; try { raw = page.commonObjs.get(it.fontName)?.name; } catch {}
      const f = fontOf(raw, tc.styles[it.fontName]?.fontFamily);
      items.push({ t: it.str.replace(/[\u0000-\u0008\u000B-\u001F\uFFFE\uFFFF]/g, ''), x: m[4], y: m[5], w: it.width, size: Math.round(size * 2) / 2 || 1, f: f.name, b: f.b, i: f.i });
    }
    items = items.filter(i => i.t.trim() || i.w < i.size * 1.2);
    const links = (await page.getAnnotations()).filter(a => a.subtype === 'Link' && /^(https?:|mailto:)/i.test(a.url || '')).map(a => { const p = ap(vp.transform, a.rect[0], a.rect[1]), q = ap(vp.transform, a.rect[2], a.rect[3]); return { u: a.url, b: [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])] }; });
    const linkAt = (x, y) => links.find(l => x >= l.b[0] - 1 && x <= l.b[2] + 1 && y >= l.b[1] - 1 && y <= l.b[3] + 1)?.u;
    items = items.flatMap(it => { // um trecho pode ter várias cores ou um link no meio
      const near = g.text.filter(s => Math.abs(s.y - it.y) < 1.2 && s.x1 >= it.x - 1.5 && s.x <= it.x + it.w + 1.5 && s.t).sort((a, b) => a.x - b.x);
      const own = near.filter(s => s.x >= it.x - 1.5 && s.x < it.x + it.w - .2), look = s => s.c + '|' + (linkAt((s.x + s.x1) / 2, it.y - it.size * .25) || '');
      const z0 = near.find(s => s.x <= it.x + 1.5 && s.x1 > it.x)?.i ?? near[0]?.i ?? 1e9, plain = () => [{ ...it, z: z0, c: (near.filter(s => s.x <= it.x + 1.5).at(-1) || near[0])?.c || '000000', a: linkAt(it.x + it.w / 2, it.y - it.size * .25) }];
      if (own.length < 2 || own.every(s => look(s) === look(own[0])) || own.map(s => s.t).join('') !== it.t.normalize('NFKC').replace(/\s/g, '')) return plain();
      const out = []; let pos = 0;
      for (const s of own) {
        let n = s.t.length, end = pos; while (end < it.t.length && (n > 0 || /\s/.test(it.t[end]))) { if (!/\s/.test(it.t[end])) n -= it.t[end].normalize('NFKC').length; end++; }
        const l = out.at(-1), k = look(s); if (l && l.k === k) { l.t += it.t.slice(pos, end); l.w = s.x1 - l.x; } else out.push({ ...it, k, z: s.i, t: it.t.slice(pos, end), x: s.x, w: s.x1 - s.x, c: s.c, a: linkAt((s.x + s.x1) / 2, it.y - it.size * .25) });
        pos = end;
      }
      return out;
    });
    if (opt.sheet) items = g.raw.filter(q => { if (q.skew) warn.add('Textos girados (na vertical ou inclinados) não foram convertidos.'); return !q.skew; }).map(q => {
      let raw = ''; try { raw = page.commonObjs.get(q.font)?.name; } catch {} const f = fontOf(raw, tc.styles[q.font]?.fontFamily), t = q.t.replace(/[\u0000-\u0008\u000B-\u001F\uFFFE\uFFFF]/g, '');
      return { t, x: q.x, y: q.y, w: q.w, size: Math.round(q.size * 2) / 2 || 1, f: f.name, b: f.b, i: f.i, c: q.c, z: q.i, a: linkAt(q.x + q.w / 2, q.y - q.size * .25) };
    });
    items = items.filter(i => i.x < W && i.x + i.w > 0 && i.y > 0 && i.y < H + 4);
    const chars = items.reduce((n, i) => n + i.t.trim().length, 0);
    let pics = g.imgs.map(im => { const p = [[0, 0], [1, 0], [0, 1], [1, 1]].map(q => ap(im.m, ...q)), xs = p.map(q => q[0]), ys = p.map(q => q[1]); return { im, b: [Math.max(0, Math.min(...xs)), Math.max(0, Math.min(...ys)), Math.min(W, Math.max(...xs)), Math.min(H, Math.max(...ys))] }; }).filter(p => p.b[2] - p.b[0] > 4 && p.b[3] - p.b[1] > 4);
    const area = b => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]) / (W * H), cover = pics.reduce((n, p) => n + area(p.b), 0);
    let ocr = false;
    if (chars < 20 && cover > .3) {
      if (opt.ocr) {
        onStep('lendo a página digitalizada'); const got = await readScan(page, state, onStep);
        if (got.items.length) { items = got.items; pics = []; ocr = true; g.h = got.h; g.v = got.v; g.rects = []; g.paths = []; state.ocr++; }
      } else warn.add('Há páginas digitalizadas. Elas foram incluídas como imagem; ligue "Reconhecer texto" para torná-las editáveis.');
    } else if (cover > .6 && g.hidden > g.shown) pics = []; // digitalização que já tinha texto por baixo

    // na planilha, triângulos, quadros e caixas continuam sendo formas editáveis
    const shapes = opt.sheet && !ocr ? figures(g, items, W, H) : [];
    if (shapes.length) { const S = new Set(shapes.flatMap(s => [...s.items, ...s.dups || []])); items = items.filter(i => !S.has(i)); }
    // desenhos vetoriais (gráficos, logotipos) viram imagem
    let boxes = g.paths.filter(p => area(p.b) < .6).map(p => ({ b: [...p.b], n: p.n }));
    for (let moved = true; moved;) { moved = false; for (let i = 0; i < boxes.length; i++) for (let j = boxes.length - 1; j > i; j--) { const a = boxes[i].b, b = boxes[j].b; if (over(a[0], a[2], b[0], b[2]) > -8 && over(a[1], a[3], b[1], b[3]) > -8) { boxes[i] = { b: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])], n: boxes[i].n + boxes[j].n }; boxes.splice(j, 1); moved = true; } } }
    boxes = boxes.filter(b => b.n >= 4 && b.b[2] - b.b[0] > 14 && b.b[3] - b.b[1] > 14 && area(b.b) < .7);
    const inside = (b, x, y, t = 1) => x >= b[0] - t && x <= b[2] + t && y >= b[1] - t && y <= b[3] + t;
    if (boxes.length) {
      const k = 2.5, c = await render(page, k);
      for (const { b } of boxes) {
        for (const it of items) if (inside(b, it.x + it.w / 2, it.y - it.size * .3, 14) && it.size < 14 && it.w < (b[2] - b[0]) * .7) { b[0] = Math.min(b[0], it.x - 1); b[2] = Math.max(b[2], it.x + it.w + 1); b[1] = Math.min(b[1], it.y - it.size); b[3] = Math.max(b[3], it.y + it.size * .3); }
        const words = items.filter(it => inside(b, it.x + it.w / 2, it.y - it.size * .3)); if (words.reduce((n, i) => n + i.t.length, 0) > 400) continue;
        items = items.filter(it => !words.includes(it)); pics = pics.filter(p => !(inside(b, p.b[0], p.b[1]) && inside(b, p.b[2], p.b[3])));
        const inb = l => over(l.x0 ?? l.x, l.x1 ?? l.x, b[0], b[2]) >= 0 && over(l.y0 ?? l.y, l.y1 ?? l.y, b[1], b[3]) >= 0; g.h = g.h.filter(l => !inb(l)); g.v = g.v.filter(l => !inb(l)); g.rects = g.rects.filter(r => !inside(b, (r.b[0] + r.b[2]) / 2, (r.b[1] + r.b[3]) / 2));
        const o = document.createElement('canvas'); o.width = Math.ceil((b[2] - b[0] + 2) * k); o.height = Math.ceil((b[3] - b[1] + 2) * k); const og = o.getContext('2d'); og.drawImage(c, -(b[0] - 1) * k, -(b[1] - 1) * k); og.fillStyle = '#fff';
        for (const it of items) if (over(it.x, it.x + it.w, b[0], b[2]) > 0 && over(it.y - it.size, it.y + it.size * .3, b[1], b[3]) > 0) og.clearRect((it.x - b[0]) * k, (it.y - it.size * .85 - b[1]) * k, (it.w + 2) * k, it.size * 1.2 * k);
        pics.push({ b, pic: await pack(o, false) });
      }
    }
    // links e sublinhados
    for (const l of [...g.h]) { const u = items.filter(it => l.y - it.y > -.5 && l.y - it.y < it.size * .28 && over(l.x0, l.x1, it.x, it.x + it.w) > it.w * .7 && l.x1 - l.x0 < it.w * 40); const w = u.reduce((n, i) => n + i.w, 0); if (u.length && w > (l.x1 - l.x0) * .75) { u.forEach(i => i.u = true); g.h.splice(g.h.indexOf(l), 1); } }
    const T = tables(g, W, H, items);
    for (const t of T) { for (const c of t.cells) { c.items = items.filter(i => inside(c.b, i.x + Math.min(i.w / 2, c.b[2] - c.b[0]), i.y - i.size * .3, 0)); const r = g.rects.filter(q => q.c !== 'FFFFFF' && inside(q.b, (c.b[0] + c.b[2]) / 2, (c.b[1] + c.b[3]) / 2) && area(q.b) < .5).at(-1); c.fill = r?.c; } const S = new Set(t.cells.flatMap(c => c.items)); items = items.filter(i => !S.has(i));
      for (let c = 0; c < t.xs.length - 1; c++) { // alinhamento comum à coluna
        const cs = t.cells.filter(q => q.c === c && q.cs === 1 && q.items.some(i => i.t.trim())).map(q => { const k = q.items.filter(i => i.t.trim()); return { q, a: Math.min(...k.map(i => i.x)), b: Math.max(...k.map(i => i.x + i.w)) }; });
        if (cs.length < 2) continue; const sp = f => { const v = cs.map(f); return Math.max(...v) - Math.min(...v); };
        const al = sp(k => k.a) < 2 ? 'left' : sp(k => k.b) < 2 ? 'right' : sp(k => k.a + k.b) < 4 ? 'center' : null; if (al) cs.forEach(k => k.q.al = al);
      }
    }
    for (const it of items) if (/^([E-F][0-9A-F]){3}$/.test(it.c) && !pics.some(p => inside(p.b, it.x + 1, it.y - 2))) it.c = '404040'; // texto claro cujo fundo não foi mantido
    while (items.length && !items.some(i => i.t.trim())) items = [];
    const rs = rows(items.filter(i => i.t.trim() || i.w < 30)).filter(r => text(r).trim());
    const edges = rs.length ? rs.map(r => [r.x0, r.x1]) : T.map(t => [t.b[0], t.b[2]]);
    let L = edges.length ? Math.max(18, Math.min(...edges.map(e => e[0]))) : 56, R = edges.length ? Math.min(W - 18, Math.max(...edges.map(e => e[1]))) : W - 56;
    const ends = cluster(rs.map(r => r.x1), 1.2).map(x => [x, rs.filter(r => Math.abs(r.x1 - x) < 2).length]).filter(e => e[1] >= Math.max(4, rs.length * .12) && e[0] > W * .6); if (ends.length) R = Math.min(R, ends.at(-1)[0]);
    else if (W - R > L) R = Math.max(R, Math.min(W - L, W - 18)); if (R - L < 100) R = W - L;
    for (const p of pics) p.pic ||= await picture(page, p.im);
    return { shapes, W, H, L, R, rs, T, pics: pics.filter(p => p.pic), rules: g.h.filter(l => l.x1 - l.x0 > (R - L) * .25 && !T.some(t => inside(t.b, l.x0 + 3, l.y, 3))), rects: g.rects, ocr };
  }

  // ---- reconhecimento de texto ----
  async function readScan(page, state, onStep) {
    if (!state.worker) {
      onStep('preparando o reconhecimento de texto (só na primeira vez)');
      const cdn = 'https://cdn.jsdelivr.net/npm/';
      if (!self.Tesseract) await docxToPdf.loadScript(cdn + 'tesseract.js@5.1.1/dist/tesseract.min.js');
      if (!self.OCR_POR) await docxToPdf.loadScript('ocr-por.js');
      // o modelo de português vem junto com o aplicativo; o worker o recebe no lugar de um download
      const boot = `const M=${JSON.stringify(self.OCR_POR)},F=self.fetch;self.fetch=(u,o)=>String(u).includes('traineddata')?Promise.resolve(new Response(Uint8Array.from(atob(M),c=>c.charCodeAt(0)))):F(u,o);importScripts('${cdn}tesseract.js@5.1.1/dist/worker.min.js');`;
      const url = URL.createObjectURL(new Blob([boot], { type: 'text/javascript' }));
      state.worker = await new Promise((ok, no) => {
        const fail = () => no(new Error('Não foi possível iniciar o reconhecimento de texto. Desmarque essa opção para converter sem ele.')), t = setTimeout(fail, 90000);
        Tesseract.createWorker('por', 1, { workerPath: url, workerBlobURL: false, langPath: 'https://local', corePath: cdn + 'tesseract.js-core@5.1.1/tesseract-core-simd-lstm.wasm.js', cacheMethod: 'none', errorHandler: fail, logger: m => m.status === 'recognizing text' && state.tick?.(m.progress) }).then(w => { clearTimeout(t); ok(w); }, fail);
      });
    }
    const v = page.getViewport({ scale: 1 }), k = Math.min(300 / 72, 3600 / Math.max(v.width, v.height));
    state.tick = p => onStep(`reconhecendo o texto, ${Math.round(p * 100)}%`);
    const c = await render(page, k), lines = rulings(c, k), { data } = (await state.worker.setParameters({ tessedit_pageseg_mode: '3' }), await state.worker.recognize(c)), out = [];
    for (const l of data.lines || []) {
      const ws = l.words.map(w => ({ ...w, text: w.text.replace(/^[|\[\]¦]+(?=.)|[|¦]+$/g, '') })).filter(w => w.text.trim() && (w.confidence > 60 || !/^[|\[\]¦_~=—-]+$/.test(w.text)) && (w.confidence > 15 || /\p{L}{3}/u.test(w.text) && w.confidence > 0)); if (!ws.length) continue;
      const b0 = l.baseline, base = x => b0.x1 === b0.x0 ? l.bbox.y1 : b0.y0 + (b0.y1 - b0.y0) * (x - b0.x0) / (b0.x1 - b0.x0);
      const up = median(ws.map(w => (base(w.bbox.x0) - w.bbox.y0) / (/[A-ZÀ-Ü0-9bdfhklt]/.test(w.text) ? .72 : .52)).filter(v => v > 4)) || l.bbox.y1 - l.bbox.y0;
      for (const w of ws) out.push({ t: w.text, x: w.bbox.x0 / k, w: (w.bbox.x1 - w.bbox.x0) / k, y: base((w.bbox.x0 + w.bbox.x1) / 2) / k, size: up / k, f: 'Arial', b: false, i: false, c: '000000' });
    }
    if (!out.length) return { items: out, h: [], v: [] };
    const body = median(out.map(o => o.size));
    for (const o of out) o.size = o.size / body < 1.25 ? Math.round(body * 2) / 2 : Math.round(o.size);
    // escolhe a fonte cuja largura mais se aproxima da original
    const g = document.createElement('canvas').getContext('2d'); let real = 0, arial = 0;
    for (const o of out) { g.font = `${o.size}px Arial, "Liberation Sans", Helvetica, sans-serif`; real += o.w; arial += g.measureText(o.t).width; }
    if (real / arial < .94) out.forEach(o => o.f = real / arial < .92 ? 'Calibri' : 'Times New Roman');
    return { items: out, h: lines.h, v: lines.v };
  }
  // acha as linhas retas de tabelas na imagem e as apaga, para não atrapalhar a leitura das letras
  function rulings(c, k) {
    const g = c.getContext('2d', { willReadFrequently: true }), W = c.width, H = c.height, im = g.getImageData(0, 0, W, H), d = im.data, dark = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) dark[i] = d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11 < 165 ? 1 : 0;
    const scan = (n, m, at, min) => { // n faixas, m pontos em cada
      const segs = [];
      for (let a = 0; a < n; a++) for (let b = 0, s = -1, gap = 0; b <= m; b++) {
        if (b < m && at(a, b)) { if (s < 0) s = b; gap = 0; } else if (s >= 0 && (++gap > 3 || b === m)) { if (b - gap - s + 1 >= min) segs.push([a, s, b - gap + 1]); s = -1; }
      }
      const out = [];
      for (const [a, s, e] of segs) { const l = out.findLast(q => a - q.a1 <= 2 && Math.min(e, q.e) - Math.max(s, q.s) > 0); if (l) { l.a1 = a; l.s = Math.min(l.s, s); l.e = Math.max(l.e, e); } else out.push({ a0: a, a1: a, s, e }); }
      return out.filter(l => l.a1 - l.a0 < 2.6 * k);
    };
    const hs = scan(H, W, (y, x) => dark[y * W + x], 40 * k), vs = scan(W, H, (x, y) => dark[y * W + x], 13 * k).filter(v => hs.some(h => h.s - 6 <= v.a1 && h.e + 6 >= v.a0 && (Math.abs(h.a0 - v.s) < 8 || Math.abs(h.a0 - v.e) < 8 || (h.a0 > v.s && h.a0 < v.e))));
    g.fillStyle = '#fff'; for (const l of hs) g.fillRect(l.s - 1, l.a0 - 2, l.e - l.s + 2, l.a1 - l.a0 + 5); for (const l of vs) g.fillRect(l.a0 - 2, l.s - 1, l.a1 - l.a0 + 5, l.e - l.s + 2);
    return { h: hs.map(l => ({ x0: l.s / k, x1: l.e / k, y: (l.a0 + l.a1) / 2 / k, w: Math.min(1, (l.a1 - l.a0 + 1) / k), c: '000000' })), v: vs.map(l => ({ y0: l.s / k, y1: l.e / k, x: (l.a0 + l.a1) / 2 / k, w: Math.min(1, (l.a1 - l.a0 + 1) / k), c: '000000' })) };
  }

  // ---- escrita do DOCX ----
  const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]).replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '');
  function writer(body, head) {
    const zip = new JSZip(), rels = [], media = []; let id = 1;
    const rel = (type, target, ext) => { const k = rels.findIndex(r => r[1] === target); if (k >= 0) return 'rId' + (k + 10); rels.push([type, target, ext]); return 'rId' + (rels.length + 9); };
    const rpr = i => `<w:rPr><w:rFonts w:ascii="${esc(i.f)}" w:hAnsi="${esc(i.f)}" w:cs="${esc(i.f)}"/>${i.b ? '<w:b/>' : '<w:b w:val="0"/>'}${i.i ? '<w:i/>' : '<w:i w:val="0"/>'}<w:color w:val="${i.c}"/><w:sz w:val="${Math.max(4, Math.round(i.size * 2))}"/><w:szCs w:val="${Math.max(4, Math.round(i.size * 2))}"/>${i.u ? '<w:u w:val="single"/>' : ''}${i.va ? `<w:vertAlign w:val="${i.va}"/>` : ''}</w:rPr>`;
    const run = (i, t) => t.includes('\uE001') ? t.split('\uE001').map(k => k ? run(i, k) : '').join(['begin', 0, 'end'].map(k => `<w:r>${rpr(i)}${k ? `<w:fldChar w:fldCharType="${k}"/>` : '<w:instrText xml:space="preserve"> PAGE </w:instrText>'}</w:r>`).join('')) : `<w:r>${rpr(i)}${t.split('\t').map(s => s ? `<w:t xml:space="preserve">${esc(s)}</w:t>` : '').join('<w:tab/>')}</w:r>`;
    const draw = (pic, w, h, anchor) => {
      const name = `media/img${media.length + 1}.${pic.ext}`; media.push(name); zip.file('word/' + name, pic.bytes);
      const r = rel('image', name), n = id++, E = v => Math.round(v * 12700);
      const gr = `<wp:docPr id="${n}" name="Imagem ${n}"/><wp:cNvGraphicFramePr/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${n}" name="Imagem ${n}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${r}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${E(w)}" cy="${E(h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>`;
      return anchor ? `<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="${n}" behindDoc="${anchor.behind ? 1 : 0}" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>${E(anchor.x)}</wp:posOffset></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>${E(anchor.y)}</wp:posOffset></wp:positionV><wp:extent cx="${E(w)}" cy="${E(h)}"/><wp:wrapNone/>${gr}</wp:anchor></w:drawing></w:r>`
        : `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${E(w)}" cy="${E(h)}"/>${gr}</wp:inline></w:drawing></w:r>`;
    };
    const para = (q, { before = 0, level = 0, brk = false, pre = '', L = 0, hyph, cell, rule } = {}) => {
      const f = q.rows[0], line = q.pitch ? Math.max(.75, Math.min(3, q.pitch / (q.size * q.nat))) : 1;
      let tabs = '';
      if (q.tabs) tabs = f.segs.slice(1).map(s => `<w:tab w:val="left" w:pos="${tw(s[0].x - L)}"/>`).join('');
      const runs = []; // junta trechos com o mesmo estilo
      const add = (i, t) => { const l = runs.at(-1); if (l && ['f', 'b', 'i', 'c', 'size', 'u', 'a', 'va'].every(k => l.s[k] === i[k])) l.t += t; else runs.push({ s: { ...i }, t }); };
      q.rows.forEach((r, n) => {
        r.segs.forEach((s, k) => { if (k) add(s[0], '\t'); for (const i of s) { const small = i.size < r.size * .8 && i.t.trim(), dy = r.y - i.y; add(small && Math.abs(dy) > r.size * .08 ? { ...i, size: r.size, va: dy > 0 ? 'superscript' : 'subscript' } : i, i.t); } });
        const l = runs.at(-1), nx = q.rows[n + 1];
        if (nx) { l.t = l.t.replace(/\s+$/, ''); if (/\u00AD$/.test(l.t)) l.t = l.t.slice(0, -1); else if (/\p{L}-$/u.test(l.t) && /^\s*\p{Ll}/u.test(text(nx))) { if (hyph) l.t = l.t.slice(0, -1); } else l.t += ' '; } else l.t = l.t.replace(/\s+$/, '');
      });
      const xs = runs.map(r => { const x = run(r.s, r.t); return r.s.a ? `<w:hyperlink r:id="${rel('hyperlink', r.s.a, true)}">${x}</w:hyperlink>` : x; }).join('');
      const lab = q.label && !q.label.bullet ? run(q.label.it, q.label.t + '\t') : '';
      const bul = q.label?.bullet;
      return `<w:p><w:pPr>${level ? `<w:pStyle w:val="Heading${level}"/>` : bul ? '<w:pStyle w:val="ListBullet"/>' : ''}${brk ? '<w:pageBreakBefore/>' : ''}${bul ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' : ''}${rule ? `<w:pBdr><w:bottom w:val="single" w:sz="${Math.max(2, Math.min(24, Math.round(rule.w * 8)))}" w:space="${Math.max(0, Math.min(20, Math.round(rule.y - q.bot)))}" w:color="${rule.c}"/></w:pBdr>` : ''}${tabs ? `<w:tabs>${tabs}</w:tabs>` : ''}<w:spacing w:before="${Math.max(0, tw(before))}" w:after="0" w:line="${Math.round(line * 240)}" w:lineRule="auto"/><w:ind w:left="${Math.max(0, tw(q.left))}"${q.right ? ` w:right="${tw(q.right)}"` : ''} ${q.first < 0 ? `w:hanging="${tw(Math.min(-q.first, cell ? 1e4 : q.left + 200))}"` : `w:firstLine="${tw(q.first)}"`}/><w:jc w:val="${q.align}"/></w:pPr>${pre}${lab}${xs}</w:p>`;
    };
    const blank = (h = 1, extra = '', pre = '', brk) => `<w:p><w:pPr>${brk ? '<w:pageBreakBefore/>' : ''}<w:spacing w:before="0" w:after="0" w:line="${Math.max(20, tw(h))}" w:lineRule="exact"/>${extra}</w:pPr>${pre}</w:p>`;
    const table = (t, L, ctx) => {
      const b = l => l && !l.g ? `w:val="single" w:sz="${Math.max(2, Math.min(48, Math.round((l.w || .5) * 8)))}" w:space="0" w:color="${l.c}"` : 'w:val="nil"';
      let x = `<w:tbl><w:tblPr><w:tblW w:w="${tw(t.b[2] - t.b[0])}" w:type="dxa"/><w:tblInd w:w="${tw(t.b[0] - L)}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="60" w:type="dxa"/><w:right w:w="60" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${t.xs.slice(1).map((v, i) => `<w:gridCol w:w="${tw(v - t.xs[i])}"/>`).join('')}</w:tblGrid>`;
      for (let r = 0; r < t.ys.length - 1; r++) {
        x += `<w:tr><w:trPr><w:trHeight w:val="${tw(t.ys[r + 1] - t.ys[r])}" w:hRule="atLeast"/></w:trPr>`;
        for (let c = 0; c < t.xs.length - 1;) {
          const q = t.used[r][c], start = q.r === r, w = q.b[2] - q.b[0];
          let inner = '', va = 'top';
          if (start && q.items.length) {
            const rs = rows(q.items).filter(k => text(k).trim());
            if (rs.length) {
              const up = rs[0].top - q.b[1], dn = q.b[3] - rs.at(-1).bot; va = Math.abs(up - dn) < Math.max(4, (up + dn) * .25) ? 'center' : dn < up ? 'bottom' : 'top';
              const cl = q.b[0] + 3, cr = q.b[2] - 3; let y = null;
              inner = paragraphs(rs, cl, cr, { just: false }).map(p => { if (q.al && !p.label && !p.tabs) { p.align = q.al; p.first = 0; p.left = q.al === 'left' ? Math.max(0, p.rows[0].x0 - cl) : 0; if (q.al === 'right') p.right = Math.max(0, cr - Math.max(...p.rows.map(k => k.x1))); } const s = para(p, { L: cl, before: y == null ? 0 : Math.max(0, p.top - y), hyph: ctx.hyph, cell: true }); y = p.bot; return s; }).join('');
            }
          }
          x += `<w:tc><w:tcPr><w:tcW w:w="${tw(w)}" w:type="dxa"/>${q.cs > 1 ? `<w:gridSpan w:val="${q.cs}"/>` : ''}${q.rs > 1 ? `<w:vMerge${start ? ' w:val="restart"' : ''}/>` : ''}<w:tcBorders><w:top ${b(start && q.bd.top)}/><w:left ${b(q.bd.left)}/><w:bottom ${b(r === q.r + q.rs - 1 && q.bd.bottom)}/><w:right ${b(q.bd.right)}/></w:tcBorders>${q.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${q.fill}"/>` : ''}<w:vAlign w:val="${va}"/></w:tcPr>${inner || blank(4)}</w:tc>`;
          c += q.cs;
        }
        x += '</w:tr>';
      }
      return x + '</w:tbl>';
    };
    const parts = [];
    const part = (kind, xml) => { let k = parts.findIndex(p => p.kind === kind && p.xml === xml); if (k < 0) k = parts.push({ kind, xml, name: `${kind}${parts.length + 1}.xml` }) - 1; return rel(kind, parts[k].name); };
    const save = async (xml, title) => {
      const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"', X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', T = 'http://schemas.openxmlformats.org/', D = T + 'officeDocument/2006/relationships/', P = T + 'package/2006/';
      for (const p of parts) { const t = p.kind === 'header' ? 'hdr' : 'ftr'; zip.file('word/' + p.name, `${X}<w:${t} ${NS}>${p.xml || '<w:p/>'}</w:${t}>`); }
      zip.file('[Content_Types].xml', `${X}<Types xmlns="${P}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>${[['document', 'document.main'], ['styles', 'styles'], ['numbering', 'numbering']].map(([f, t]) => `<Override PartName="/word/${f}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${t}+xml"/>`).join('')}${parts.map(p => `<Override PartName="/word/${p.name}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${p.kind}+xml"/>`).join('')}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`);
      zip.file('_rels/.rels', `${X}<Relationships xmlns="${P}relationships"><Relationship Id="rId1" Type="${D}officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="${P}relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`);
      zip.file('docProps/core.xml', `${X}<cp:coreProperties xmlns:cp="${P}metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(title)}</dc:title></cp:coreProperties>`);
      zip.file('word/_rels/document.xml.rels', `${X}<Relationships xmlns="${P}relationships"><Relationship Id="rId1" Type="${D}styles" Target="styles.xml"/><Relationship Id="rId2" Type="${D}numbering" Target="numbering.xml"/>${rels.map(([t, g, e], i) => `<Relationship Id="rId${i + 10}" Type="${D}${t}" Target="${esc(g)}"${e ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`);
      zip.file('word/numbering.xml', `${X}<w:numbering ${NS}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/></w:rPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`);
      zip.file('word/styles.xml', `${X}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${esc(body.f)}" w:hAnsi="${esc(body.f)}" w:cs="${esc(body.f)}"/><w:sz w:val="${Math.round(body.size * 2)}"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault><w:pPrDefault/></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>${[1, 2, 3].map(n => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:sz w:val="${Math.round((head[n - 1] || body.size + 2) * 2)}"/></w:rPr></w:style>`).join('')}<w:style w:type="paragraph" w:styleId="ListBullet"><w:name w:val="List Bullet"/><w:basedOn w:val="Normal"/></w:style></w:styles>`);
      zip.file('word/document.xml', `${X}<w:document ${NS}><w:body>${xml}</w:body></w:document>`);
      return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
    };
    return { para, blank, table, draw, part, save };
  }

  async function convert(buf, name, opt, onStep = () => {}) {
    const state = { warn: new Set(), ocr: 0 }; let pdf;
    pdf = await open(buf, opt);
    const pages = [];
    try {
      for (let n = 1; n <= pdf.numPages; n++) {
        const lab = s => onStep(`Página ${n} de ${pdf.numPages}${s ? ': ' + s : ''}`); lab();
        const page = await pdf.getPage(n); pages.push(await analyse(page, opt, state, lab)); page.cleanup();
        await new Promise(r => setTimeout(r));
      }
    } finally { await state.worker?.terminate(); await pdf.destroy(); }
    onStep('Montando o documento');
    const weight = {}; for (const p of pages) for (const i of [...p.rs.flatMap(r => r.items), ...p.T.flatMap(t => t.cells.flatMap(c => c.items))]) { const k = i.f + '|' + i.size; weight[k] = (weight[k] || 0) + i.t.length; }
    const top = Object.entries(weight).sort((a, b) => b[1] - a[1])[0]?.[0].split('|') || ['Arial', 11], body = { f: top[0], size: +top[1] };
    const allRows = pages.flatMap(p => p.rs), hy = allRows.filter(r => /\p{Ll}-\s*$/u.test(text(r))).length, ctx = { hyph: hy > 3 && hy / allRows.length > .04, just: false };
    const sizes = {}; for (const r of allRows) if (r.size >= body.size * 1.12 && r.size > body.size + .9 && text(r).trim().length < 160) sizes[r.size] = 1;
    const head = Object.keys(sizes).map(Number).sort((a, b) => b - a), level = s => { const i = head.indexOf(s); return i < 0 ? 0 : Math.min(3, i + 1); };
    const w = writer(body, head); let xml = '', nT = 0, nP = 0, nI = 0;
    // linhas que se repetem no topo ou no pé das páginas viram cabeçalho e rodapé de verdade
    const norm = r => text(r).replace(/\d+/g, '#').replace(/\s+/g, ' ').trim(), seen = {};
    const zone = (p, r) => r.bot < p.H * .13 ? 'h' : r.top > p.H * .86 ? 'f' : null;
    for (const p of pages) for (const k of new Set(p.rs.map(r => zone(p, r) && zone(p, r) + norm(r)))) if (k) seen[k] = (seen[k] || 0) + 1;
    pages.forEach((p, i) => {
      const rep = r => { const z = zone(p, r); return z && seen[z + norm(r)] > 1 ? z : null; };
      p.hr = []; p.fr = [];
      const cut = (list, z) => { // só vale se houver um respiro entre essas linhas e o corpo
        for (let k = 1; k <= 3 && k <= list.length; k++) {
          const e = list[k - 1], n = list[k]; if (rep(e) !== z) return 0;
          if (p.T.some(t => z === 'h' ? t.b[1] < e.y : t.b[3] > e.y)) return 0;
          if (!n || (z === 'h' ? n.top - e.bot : e.top - n.bot) > e.size * .7) return k;
        }
        return 0;
      };
      p.hr = p.rs.splice(0, cut(p.rs, 'h')); const nf = cut([...p.rs].reverse(), 'f'); if (nf) p.fr = p.rs.splice(-nf);
      for (const L of [p.hr, p.fr]) { let done = false; for (const r of L) for (const it of r.items) { delete it.a; if (!done) it.t = it.t.replace(new RegExp(`(^|\\D)${i + 1}(?!\\d)`), (_, a) => (done = true, a + '\uE001')); } }
      const flow = [...p.rs.map(r => [r.top, r.bot]), ...p.T.map(t => [t.b[1], t.b[3]]), ...p.pics.map(q => [q.b[1], q.b[3]])];
      p.y0 = flow.length ? Math.max(0, Math.min(...flow.map(f => f[0]))) : 72; p.y1 = flow.length ? Math.max(...flow.map(f => f[1])) : p.H / 2;
    });
    const G = {}; // páginas do mesmo formato dividem as margens
    for (const p of pages) {
      const k = Math.round(p.W) + 'x' + Math.round(p.H), g = G[k] ||= { L: 1e9, R: 0, t: 1e9, b: 0, h: 1e9, f: 1e9, hd: 0, fd: 0 }; p.g = g;
      if (p.rs.length || p.T.length) { g.L = Math.min(g.L, p.L); g.R = Math.max(g.R, p.R); }
      g.t = Math.min(g.t, p.y0); g.b = Math.max(g.b, p.y1);
      if (p.hr.length) g.h = Math.min(g.h, p.hr[0].top); if (p.fr.length) { g.f = Math.min(g.f, p.fr[0].top); g.fd = Math.max(g.fd, p.fr.at(-1).bot); }
    }
    for (const p of pages) { const g = p.g; if (!g.R) { g.L = 56; g.R = p.W - 56; } if (g.t > p.H * .3) g.t = 72; p.L = g.L; p.R = g.R; }
    let last = null;
    pages.forEach((p, pi) => {
      const { L, R, W, H, g } = p;
      const txt = p.rs, hits = b => txt.some(r => over(r.top, r.bot, b[1], b[3]) > 3 && over(r.x0, r.x1, b[0] - 200, b[2] + 200) > 0) || p.T.some(t => over(t.b[1], t.b[3], b[1], b[3]) > 3);
      const flow = [...p.T.map(t => ({ y: t.b[1], t })), ...p.pics.filter(q => !hits(q.b)).map(q => ({ y: q.b[1], q }))].sort((a, b) => a.y - b.y);
      let float = p.pics.filter(q => hits(q.b)).map(q => w.draw(q.pic, q.b[2] - q.b[0], q.b[3] - q.b[1], { x: q.b[0], y: q.b[1], behind: true })).join('');
      nI += p.pics.length; nT += p.T.length;
      const seq = []; let rest = [...txt];
      for (const f of flow) { const a = rest.filter(r => r.y < f.y + 2); rest = rest.filter(r => !a.includes(r)); if (a.length) seq.push(...columns(a, L, R)); seq.push(f); }
      if (rest.length) seq.push(...columns(rest, L, R));
      let rules = [...p.rules];
      const hf = rs => { let y = null; return paragraphs(rs, L, R, { just: false }).map(q => { const i = rules.findIndex(k => Math.abs(k.y - q.bot) < 9), rule = i >= 0 ? rules.splice(i, 1)[0] : null, x = w.para(q, { L, before: y == null ? 0 : q.top - y, rule }); y = q.bot; return x; }).join(''); };
      const hx = p.hr.length ? hf(p.hr) : '', fx = p.fr.length ? hf(p.fr) : '';
      const mt = g.t, mb = g.f < 1e9 ? Math.max(12, H - g.f + 1) : Math.max(10, Math.min(72, (H - g.b) * .5));
      const refs = `<w:headerReference w:type="default" r:id="${w.part('header', hx)}"/><w:footerReference w:type="default" r:id="${w.part('footer', fx)}"/>`;
      const sect = (type, cols) => `<w:sectPr>${refs}<w:type w:val="${type}"/><w:pgSz w:w="${tw(W)}" w:h="${tw(H)}"${W > H ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${tw(mt)}" w:right="${tw(Math.max(0, W - R - .8))}" w:bottom="${tw(mb)}" w:left="${tw(L)}" w:header="${g.h < 1e9 ? tw(Math.max(0, g.h)) : 0}" w:footer="${g.fd ? tw(Math.max(0, H - g.fd)) : 0}" w:gutter="0"/>${cols || '<w:cols w:space="720"/>'}</w:sectPr>`;
      const cols = seq.some(s => s.cols), key = [W, H, hx, fx].join('|'), same = last && last.key === key && !last.cols && !cols;
      if (last && !same) { xml += w.blank(1, last.end); }
      let y = mt, out = '', type = 'nextPage', brk = !!same;
      const put = () => { const b = brk; brk = false; return b; };
      const emit = (rs, l, r) => { for (const q of paragraphs(rs, l, r, ctx)) {
        const far = Math.max(...q.rows.map(k => k.x1)); if (far > r + 2.5) q.right = r + 2 - far - 3;
        const rule = rules.find(k => k.y > q.bot - q.size * .3 && k.y - q.bot < 14 && over(k.x0, k.x1, l, r) > (r - l) * .25); if (rule) rules = rules.filter(k => k !== rule);
        const lv = level(q.size), before = Math.max(0, Math.min(q.top - y, H * .8));
        out += w.para(q, { L: l, before, brk: put(), level: lv && q.rows.length < 4 && !q.label?.bullet && !q.tabs ? lv : 0, pre: float, hyph: ctx.hyph, rule }); float = ''; y += before + (q.pitch ? q.rows.length * q.pitch : q.size * q.nat); nP++; } };
      let tail = false;
      for (const s of seq) {
        if (s.rows) { emit(s.rows, L, R); tail = false; }
        else if (s.cols) {
          const [A, B] = s.cols, a1 = Math.max(...A.map(r => r.x1)), b0 = Math.min(...B.map(r => r.x0)), b1 = Math.max(...B.map(r => r.x1)), slack = Math.min(1, (b0 - a1) / 3);
          if (out) { out += w.blank(1, sect(type)); type = 'continuous'; y += 1; }
          const base = y; emit(A, L, a1); const ya = y; y = base + 1;
          out += '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr><w:r><w:br w:type="column"/></w:r></w:p>'; emit(B, b0, b1); y = Math.max(ya, y);
          out += w.blank(1, sect(type, `<w:cols w:num="2" w:equalWidth="0"><w:col w:w="${tw(a1 - L + slack)}" w:space="${tw(b0 - a1 - slack)}"/><w:col w:w="${tw(Math.max(R, b1) - b0 + .8)}"/></w:cols>`)); type = 'continuous'; tail = false;
        } else if (s.t) {
          const gap = Math.max(0, s.t.b[1] - y); if (tail || gap > 2 || float || brk) { out += w.blank(Math.max(1, gap), '', float, put()); float = ''; y += Math.max(1, gap); }
          out += w.table(s.t, L, ctx); y += s.t.b[3] - s.t.b[1]; tail = true;
        } else {
          const b = s.q.b, ww = b[2] - b[0], c = Math.abs((b[0] - L) - (R - b[2])) < 6, before = Math.max(0, b[1] - y);
          out += `<w:p><w:pPr>${put() ? '<w:pageBreakBefore/>' : ''}<w:spacing w:before="${tw(before)}" w:after="0" w:line="240" w:lineRule="auto"/><w:ind w:left="${c ? 0 : Math.max(0, tw(b[0] - L))}"/><w:jc w:val="${c ? 'center' : 'left'}"/></w:pPr>${float}${w.draw(s.q.pic, ww, b[3] - b[1])}</w:p>`; float = ''; y += before + b[3] - b[1] + 3; tail = false;
        }
      }
      if (float || brk || (tail && pi === pages.length - 1) || !out) out += w.blank(1, '', float, put());
      xml += out; last = { key, cols, end: sect(type) };
    });
    xml += last.end;
    if (state.ocr) state.warn.add('O texto das páginas digitalizadas foi reconhecido automaticamente: revise nomes, números e acentos. Fotos e carimbos dessas páginas não entram no Word.');
    return { data: await w.save(xml, name), pages: pages.length, warn: [...state.warn], stats: { tables: nT, images: nI, paras: nP, ocr: state.ocr } };
  }
  async function open(buf, opt) {
    try { return await pdfjsLib.getDocument({ data: buf, password: opt.password || undefined, isEvalSupported: false, verbosity: 0 }).promise; }
    catch (e) { if (e.name === 'PasswordException') { const x = new Error(e.code === 2 ? 'Senha incorreta. Tente de novo.' : 'Este PDF tem senha de abertura.'); x.password = true; throw x; } throw new Error('Não consegui ler este PDF. O arquivo pode estar danificado.'); }
  }
  return { convert, open, analyse, rows, paragraphs, text, cluster, over, median, nat };
})();

// Excel -> PDF: lê células, estilos, formas, imagens e gráficos do .xlsx e
// desenha cada página impressa no PDF, com texto de verdade.
self.xlsxToPdf = (() => {
  const { familyOf, loadFamily, loadScript } = docxToPdf;
  const EMU = 12700, xmlOf = t => new DOMParser().parseFromString(t.replace(/^\uFEFF/, ''), 'application/xml');
  // mc:AlternateContent: fica só a primeira alternativa
  const kids = (n, t) => n ? [...n.children].flatMap(c => c.localName === 'AlternateContent' ? [...(c.children[0]?.children || [])] : [c]).filter(c => !t || c.localName === t) : [];
  const kid = (n, t) => t.split('/').reduce((a, k) => a && kids(a, k)[0], n);
  const all = (n, t) => n ? [...n.getElementsByTagNameNS('*', t)] : [];
  const at = (n, a) => n?.getAttribute(a) ?? null, num = (n, a, d = 0) => { const v = at(n, a); return v == null || v === '' ? d : +v; }, on = (n, a, d = false) => { const v = at(n, a); return v == null ? d : v === '1' || v === 'true'; };
  const rid = (n, k = 'id') => n && [...n.attributes].find(a => a.localName === k && /relationships/.test(a.namespaceURI || ''))?.value;
  const cref = s => { const m = /^\$?([A-Z]+)\$?(\d+)$/i.exec(s || ''); if (!m) return null; let c = 0; for (const q of m[1].toUpperCase()) c = c * 26 + q.charCodeAt(0) - 64; return [+m[2] - 1, c - 1]; };
  const range = s => { const [a, b] = s.replace(/^.*!/, '').split(':'), p = cref(a), q = cref(b || a); return p && q ? [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])] : null; };

  // ---- cores ----
  const PAL = '000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF 000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF 800000 008000 000080 808000 800080 008080 C0C0C0 808080 9999FF 993366 FFFFCC CCFFFF 660066 FF8080 0066CC CCCCFF 000080 FF00FF FFFF00 00FFFF 800080 800000 008080 0000FF 00CCFF CCFFFF CCFFCC FFFF99 99CCFF FF99CC CC99FF FFCC99 3366FF 33CCCC 99CC00 FFCC00 FF9900 FF6600 666699 969696 003366 339966 003300 333300 993300 993366 333399 333333'.split(' ');
  const rgb = h => [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)), hx = a => a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
  const hsl = ([r, g, b]) => { r /= 255; g /= 255; b /= 255; const M = Math.max(r, g, b), m = Math.min(r, g, b), l = (M + m) / 2, d = M - m; if (!d) return [0, 0, l]; const s = d / (1 - Math.abs(2 * l - 1)), h = M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h, s, l]; };
  const unhsl = ([h, s, l]) => { const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(h % 2 - 1)), m = l - c / 2; return [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(h) % 6].map(v => (v + m) * 255); };
  const lum = (h, f) => { const c = hsl(rgb(h)); c[2] = Math.max(0, Math.min(1, f(c[2]))); return hx(unhsl(c)); };
  const tint = (h, t) => t ? lum(h, l => t < 0 ? l * (1 + t) : l * (1 - t) + t) : h;
  const mix = (a, b, t) => { a = rgb(a); b = rgb(b); return hx(a.map((v, i) => v + (b[i] - v) * t)); };

  // ---- medida de texto ----
  const cv = document.createElement('canvas').getContext('2d'); cv.fontKerning = 'none';
  const memo = new Map(), wid = (t, f) => { const k = f.f + (f.b ? 'b' : '') + (f.i ? 'i' : ''); let m = memo.get(k); if (!m) memo.set(k, m = new Map()); let w = m.get(t); if (w == null) { cv.font = `${f.i ? 'italic ' : ''}${f.b ? 700 : 400} 100px "cv-${f.f}", sans-serif`; w = cv.measureText(t).width / 100; m.set(t, w); } return w * f.s; };
  const nl = f => (self.FONTS[f.f]?.Regular.nl || 1.17) * f.s, asc = f => nl(f) * .785;
  // quebra parágrafos [[{t,f}]] em linhas da largura dada
  function lay(paras, W, wrap, whole) {
    const out = [];
    for (const p of paras) {
      const w0 = p.w0 || 0, rest = p.w1 || 0; let line = { r: [], w: 0, p, first: true }, max = W - w0; const push = last => { while (line.r.length && !line.r.at(-1).t.trim() && (!last || wrap)) line.w -= line.r.pop().w; line.last = last; line.h = Math.max(...(line.r.length ? line.r : [{ f: p.f || p[0]?.f || { f: 'sans', s: 11 } }]).map(r => nl(r.f))); line.a = Math.max(...(line.r.length ? line.r : [{ f: p.f || p[0]?.f || { f: 'sans', s: 11 } }]).map(r => asc(r.f))); out.push(line); line = { r: [], w: 0, p }; max = W - rest; };
      const toks = p.flatMap(r => (r.t.match(/\s+|[^\s]+/g) || []).map(t => ({ t: t.replace(/\t/g, '    '), f: r.f })));
      for (let i = 0; i < toks.length; i++) {
        const k = toks[i]; k.w = wid(k.t, k.f); let word = k.w; if (k.t.trim()) for (let j = i + 1; j < toks.length && toks[j].t.trim(); j++) word += wid(toks[j].t, toks[j].f); // palavra com dois estilos
        if (wrap && k.t.trim() && line.w + word > max + .4 && line.r.some(r => r.t.trim()) && !line.r.at(-1).t.trim()) push(false);
        if (wrap && k.w > max && k.t.length > (whole ? 14 : 1)) { let s = ''; for (const c of k.t) { if (line.w + wid(s + c, k.f) > max && (s || line.r.length)) { if (s) { line.r.push({ t: s, f: k.f, w: wid(s, k.f) }); line.w += wid(s, k.f); } push(false); s = ''; } s += c; } if (s) { const w = wid(s, k.f); line.r.push({ t: s, f: k.f, w }); line.w += w; } continue; }
        line.r.push(k); line.w += k.w;
      }
      push(true);
    }
    return out;
  }

  // ---- pasta de trabalho ----
  async function load(buf) {
    let zip; try { zip = await JSZip.loadAsync(buf); } catch { throw new Error('Este arquivo não abre como XLSX. Se for um .xls antigo ou tiver senha, salve-o de novo como .xlsx no Excel.'); }
    const cache = {}, read = async p => p in cache ? cache[p] : cache[p] = zip.file(p) ? xmlOf(await zip.file(p).async('string')).documentElement : null;
    const relsOf = async p => { const d = p.replace(/[^/]*$/, ''), x = await read(d + '_rels/' + p.slice(d.length) + '.rels'), o = {}; for (const r of kids(x)) { let t = at(r, 'Target') || ''; if (at(r, 'TargetMode') !== 'External') { const s = (t[0] === '/' ? t.slice(1) : d + t).split('/'), q = []; for (const k of s) k === '..' ? q.pop() : k !== '.' && q.push(k); t = q.join('/'); } o[at(r, 'Id')] = { t, type: (at(r, 'Type') || '').replace(/.*\//, '') }; } return o; };
    const root = await relsOf(''), wbPath = Object.values(root).find(r => r.type === 'officeDocument')?.t || 'xl/workbook.xml', wb = await read(wbPath);
    if (!wb || wb.localName !== 'workbook') throw new Error('Este arquivo não é uma planilha do Excel (.xlsx).');
    const wr = await relsOf(wbPath), part = t => Object.values(wr).find(r => r.type === t)?.t;
    const th = part('theme') && await read(part('theme')), T = {}; for (const c of kids(all(th, 'clrScheme')[0])) { const k = c.children[0]; T[c.localName] = (at(k, 'lastClr') || at(k, 'val') || '000000').toUpperCase(); }
    const theme = { dk1: '000000', lt1: 'FFFFFF', dk2: '1F497D', lt2: 'EEECE1', accent1: '4F81BD', accent2: 'C0504D', accent3: '9BBB59', accent4: '8064A2', accent5: '4BACC6', accent6: 'F79646', hlink: '0000FF', folHlink: '800080', ...T };
    const minor = at(all(all(th, 'minorFont')[0], 'latin')[0], 'typeface') || 'Calibri', major = at(all(all(th, 'majorFont')[0], 'latin')[0], 'typeface') || 'Calibri';
    const ORD = ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'];
    const st = part('styles') && await read(part('styles')), pal = all(kid(st, 'colors/indexedColors'), 'rgbColor').map(c => at(c, 'rgb').slice(-6)), P = PAL.map((c, i) => pal[i] || c);
    const color = (n, d = null) => { if (!n) return d; const t = num(n, 'tint'); if (at(n, 'rgb')) return tint(at(n, 'rgb').slice(-6).toUpperCase(), t); if (at(n, 'theme') != null) return tint(theme[ORD[num(n, 'theme')]] || '000000', t); const i = at(n, 'indexed'); if (i != null) return +i === 64 ? '000000' : +i === 65 ? 'FFFFFF' : P[+i] || d; return d; };
    const val = (n, t) => at(kid(n, t), 'val'), flag = (n, t) => { const k = kid(n, t); return !!k && at(k, 'val') !== '0' && at(k, 'val') !== 'false' && at(k, 'val') !== 'none'; };
    const font = n => ({ n: val(n, 'name') || val(n, 'rFont') || minor, s: +(val(n, 'sz') || 11), b: flag(n, 'b'), i: flag(n, 'i'), u: flag(n, 'u'), k: flag(n, 'strike'), c: color(kid(n, 'color'), '000000'), va: val(n, 'vertAlign'), auto: !kid(n, 'color') || at(kid(n, 'color'), 'theme') === '1' });
    const fillOf = n => { const p = kid(n, 'patternFill'), g = kid(n, 'gradientFill'); if (g) return color(all(g, 'color')[0]); const k = at(p, 'patternType'); if (!p || k === 'none') return null; const fg = color(kid(p, 'fgColor')), bg = color(kid(p, 'bgColor')); return !k ? bg || fg : k === 'solid' ? fg || bg : mix(bg || 'FFFFFF', fg || '000000', { gray125: .125, gray0625: .06, lightGray: .25, darkGray: .75 }[k] || .5); };
    const side = n => n && at(n, 'style') && at(n, 'style') !== 'none' ? { s: at(n, 'style'), c: color(kid(n, 'color'), '000000') } : null;
    const border = n => n ? { L: side(kid(n, 'left') || kid(n, 'start')), R: side(kid(n, 'right') || kid(n, 'end')), T: side(kid(n, 'top')), B: side(kid(n, 'bottom')), D: side(kid(n, 'diagonal')), up: on(n, 'diagonalUp'), dn: on(n, 'diagonalDown') } : {};
    const F = kids(kid(st, 'fonts')).map(font), Fi = kids(kid(st, 'fills')).map(fillOf), Bo = kids(kid(st, 'borders')).map(border), nf = {}; for (const n of kids(kid(st, 'numFmts'))) nf[at(n, 'numFmtId')] = at(n, 'formatCode');
    const xf = kids(kid(st, 'cellXfs')).map(x => { const a = kid(x, 'alignment'); return { font: F[num(x, 'fontId')] || { n: minor, s: 11, c: '000000', auto: true }, fill: Fi[num(x, 'fillId')], bd: Bo[num(x, 'borderId')] || {}, fmt: num(x, 'numFmtId'), code: nf[at(x, 'numFmtId')], h: at(a, 'horizontal') || 'general', v: at(a, 'vertical') || 'bottom', wrap: on(a, 'wrapText'), rot: num(a, 'textRotation'), ind: num(a, 'indent'), shrink: on(a, 'shrinkToFit') }; });
    if (!xf.length) xf.push({ font: { n: minor, s: 11, c: '000000', auto: true }, bd: {}, fmt: 0, h: 'general', v: 'bottom', rot: 0, ind: 0 });
    const dxf = kids(kid(st, 'dxfs')).map(d => { const f = kid(d, 'font'); return { fill: fillOf(kid(d, 'fill')), bd: kid(d, 'border') && border(kid(d, 'border')), font: f && { ...(kid(f, 'color') ? { c: color(kid(f, 'color')), auto: false } : {}), ...(kid(f, 'b') ? { b: flag(f, 'b') } : {}), ...(kid(f, 'i') ? { i: flag(f, 'i') } : {}), ...(kid(f, 'strike') ? { k: flag(f, 'strike') } : {}) } }; });
    const rich = (n, base) => { const rs = kids(n, 'r'); return rs.length ? rs.map(r => ({ t: kid(r, 't')?.textContent || '', font: kid(r, 'rPr') ? font(kid(r, 'rPr')) : base })) : kid(n, 't')?.textContent ?? ''; };
    const ss = part('sharedStrings') ? kids(await read(part('sharedStrings')), 'si').map(s => rich(s)) : [];
    const names = kids(kid(wb, 'definedNames')).map(d => ({ n: at(d, 'name'), i: at(d, 'localSheetId'), v: d.textContent }));
    const sheets = kids(kid(wb, 'sheets')).map((s, i) => ({ name: at(s, 'name'), i, path: wr[rid(s)]?.t, type: wr[rid(s)]?.type, hidden: (at(s, 'state') || 'visible') !== 'visible' }));
    return { normal: F[num(kids(kid(st, 'cellStyleXfs'))[0], 'fontId')] || { n: minor, s: 11 }, zip, read, relsOf, theme, minor, major, color, xf, dxf, ss, rich, names, sheets, d1904: on(kid(wb, 'workbookPr'), 'date1904') };
  }

  // ---- números no padrão brasileiro ----
  const MES = { January: 'janeiro', February: 'fevereiro', March: 'março', April: 'abril', May: 'maio', June: 'junho', July: 'julho', August: 'agosto', September: 'setembro', October: 'outubro', November: 'novembro', December: 'dezembro', Jan: 'jan', Feb: 'fev', Mar: 'mar', Apr: 'abr', Jun: 'jun', Jul: 'jul', Aug: 'ago', Sep: 'set', Oct: 'out', Nov: 'nov', Dec: 'dez', Sunday: 'domingo', Monday: 'segunda-feira', Tuesday: 'terça-feira', Wednesday: 'quarta-feira', Thursday: 'quinta-feira', Friday: 'sexta-feira', Saturday: 'sábado', Sun: 'dom', Mon: 'seg', Tue: 'ter', Wed: 'qua', Thu: 'qui', Fri: 'sex', Sat: 'sáb' };
  const PTF = { 14: 'dd/mm/yyyy', 22: 'dd/mm/yyyy hh:mm', 5: '"R$" #,##0;-"R$" #,##0', 6: '"R$" #,##0;[Red]-"R$" #,##0', 7: '"R$" #,##0.00;-"R$" #,##0.00', 8: '"R$" #,##0.00;[Red]-"R$" #,##0.00', 42: '"R$" #,##0;-"R$" #,##0;"R$" -', 44: '"R$" #,##0.00;-"R$" #,##0.00;"R$" -' };
  function show(v, x, d1904, cell) {
    let code = PTF[x.fmt] || x.code || null, bare = (code || '').replace(/"[^"]*"|\\.|\[[^\]]*\]/g, ''), date = x.fmt >= 14 && x.fmt <= 22 || x.fmt >= 45 && x.fmt <= 47 || /[dmyhs]/i.test(bare) && !/[#0?]/.test(bare.replace(/\.0+/, '')), c = null;
    const secs = (code || '').split(';'), sec = typeof v === 'number' ? v < 0 && secs[1] ? secs[1] : v === 0 && secs[2] ? secs[2] : secs[0] : ''; const m = /\[(red|vermelho|blue|azul|green|verde)\]/i.exec(sec); if (m) c = { r: 'FF0000', v: /verde/i.test(m[1]) ? '00B050' : 'FF0000', b: '0000FF', a: '0000FF', g: '00B050' }[m[1][0].toLowerCase()];
    let t; try { t = SSF.format(code ? code.replace(/\*./g, '"\u0001"').replace(/\[(vermelho|azul|verde|preto)\]/gi, '').replace(/\[\$-[^\]]*\]/g, '').replace(/;@$/, date ? '' : ';@') : x.fmt, v, { date1904: d1904 }); } catch { t = String(v); }
    if (date) t = t.replace(/[A-Z][a-z]{2,}/g, w => MES[w] || w).replace(/-(?=[a-z]{3}\b)|(?<=\b[a-z]{3})-/g, '/'); else if (typeof v === 'number') t = t.replace(/[.,]/g, q => q === '.' ? ',' : '.');
    if (!cell) t = t.replace(/\u0001/g, ' ').replace(/\s+/g, ' ').trim();
    return { t, c };
  }

  // ---- cores e geometria das formas ----
  const PRST = { black: '000000', white: 'FFFFFF', red: 'FF0000', green: '008000', blue: '0000FF', yellow: 'FFFF00', gray: '808080', orange: 'FFA500' };
  function dml(n, B, ph) { // cor DrawingML -> {c, a}
    if (!n) return null; let c = n.localName === 'srgbClr' ? at(n, 'val') : n.localName === 'sysClr' ? at(n, 'lastClr') || '000000' : n.localName === 'scrgbClr' ? hx(['r', 'g', 'b'].map(k => Math.pow(num(n, k) / 1e5, 1 / 2.2) * 255)) : n.localName === 'prstClr' ? PRST[at(n, 'val')] || '808080' : null, a = 1;
    if (n.localName === 'schemeClr') { const k = at(n, 'val'); if (k === 'phClr') { if (!ph) return null; c = ph.c; a = ph.a; } else c = B.theme[{ bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' }[k] || k] || '000000'; }
    if (!c) return null; c = c.toUpperCase();
    for (const m of kids(n)) { const v = num(m, 'val') / 1e5; if (m.localName === 'lumMod') c = lum(c, l => l * v); else if (m.localName === 'lumOff') c = lum(c, l => l + v); else if (m.localName === 'tint') c = mix('FFFFFF', c, v); else if (m.localName === 'shade') c = mix('000000', c, v); else if (m.localName === 'alpha') a = v; }
    return { c, a };
  }
  function paint(n, B, ph, grp) { // preenchimento: undefined = não informado
    for (const f of kids(n)) { if (f.localName === 'noFill') return null; if (f.localName === 'solidFill') return dml(f.children[0], B, ph); if (f.localName === 'gradFill') { const g = all(f, 'gs'); return dml(g[g.length >> 1]?.children[0], B, ph); } if (f.localName === 'pattFill') return dml(kid(f, 'fgClr')?.children[0], B, ph); if (f.localName === 'grpFill') return grp; }
    return undefined;
  }
  const arc = (cx, cy, rx, ry, a, b, n = 12) => Array.from({ length: n + 1 }, (_, i) => { const t = (a + (b - a) * i / n) * Math.PI / 180; return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)]; });
  function outline(sp, w, h) {
    const p = kid(sp, 'prstGeom'), g = at(p, 'prst'), adj = all(p, 'gd').map(d => +(/-?\d+$/.exec(at(d, 'fmla') || '') || [0])[0] / 1e5), a = (i, d) => adj[i] ?? d, m = Math.min(w, h), R = (...q) => q.map(([x, y]) => [x * w, y * h]);
    const cg = kid(sp, 'custGeom');
    if (cg) return kids(kid(cg, 'pathLst'), 'path').map(q => { const W = num(q, 'w') || w * EMU, H = num(q, 'h') || h * EMU, o = []; let c = [0, 0]; for (const k of kids(q)) { const ps = all(k, 'pt').map(z => [num(z, 'x') / W * w, num(z, 'y') / H * h]); if (/moveTo|lnTo/.test(k.localName)) o.push(c = ps[0]); else if (k.localName === 'cubicBezTo' && ps.length === 3) { const [A, C, D] = ps, S = c; for (let i = 1; i <= 12; i++) { const t = i / 12, u = 1 - t; o.push([0, 1].map(z => u * u * u * S[z] + 3 * u * u * t * A[z] + 3 * u * t * t * C[z] + t * t * t * D[z])); } c = D; } } return o.filter(z => z.every(Number.isFinite)); }).filter(o => o.length > 1);
    switch (g) {
      case 'ellipse': case 'flowChartConnector': return [arc(w / 2, h / 2, w / 2, h / 2, 0, 360, 48)];
      case 'roundRect': case 'flowChartAlternateProcess': { const r = m * Math.min(.5, a(0, .16667)); return [[...arc(r, r, r, r, 180, 270), ...arc(w - r, r, r, r, 270, 360), ...arc(w - r, h - r, r, r, 0, 90), ...arc(r, h - r, r, r, 90, 180)]]; }
      case 'rtTriangle': return [R([0, 0], [0, 1], [1, 1])]; case 'triangle': return [R([0, 1], [a(0, .5), 0], [1, 1])]; case 'diamond': case 'flowChartDecision': return [R([.5, 0], [1, .5], [.5, 1], [0, .5])];
      case 'parallelogram': { const d = a(0, .25) * m; return [[[d, 0], [w, 0], [w - d, h], [0, h]]]; } case 'hexagon': { const d = a(0, .25) * m; return [[[d, 0], [w - d, 0], [w, h / 2], [w - d, h], [d, h], [0, h / 2]]]; }
      case 'homePlate': { const d = a(0, .5) * m; return [[[0, 0], [w - d, 0], [w, h / 2], [w - d, h], [0, h]]]; } case 'chevron': { const d = a(0, .5) * m; return [[[0, 0], [w - d, 0], [w, h / 2], [w - d, h], [0, h], [d, h / 2]]]; }
      case 'rightArrow': case 'leftArrow': { const t = (1 - a(0, .5)) / 2 * h, d = a(1, .5) * m, q = [[0, t], [w - d, t], [w - d, 0], [w, h / 2], [w - d, h], [w - d, h - t], [0, h - t]]; return [g[0] === 'l' ? q.map(([x, y]) => [w - x, y]) : q]; }
      case 'downArrow': case 'upArrow': { const t = (1 - a(0, .5)) / 2 * w, d = a(1, .5) * m, q = [[t, 0], [t, h - d], [0, h - d], [w / 2, h], [w, h - d], [w - t, h - d], [w - t, 0]]; return [g[0] === 'u' ? q.map(([x, y]) => [x, h - y]) : q]; }
      case 'star5': return [Array.from({ length: 10 }, (_, i) => { const t = (i * 36 - 90) * Math.PI / 180, r = i % 2 ? .191 : .5; return [w * (.5 + r * Math.cos(t)), h * (.52 + r * Math.sin(t))]; })];
      case 'line': case 'straightConnector1': { const o = [[0, 0], [w, h]]; o.open = true; return [o]; } case 'bentConnector3': { const o = [[0, 0], [w * a(0, .5), 0], [w * a(0, .5), h], [w, h]]; o.open = true; return [o]; }
      default: return [R([0, 0], [1, 0], [1, 1], [0, 1])];
    }
  }
  const spin = (p, r) => { if (!r) return p; const t = r.a * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), x = p[0] - r.x, y = p[1] - r.y; return [r.x + x * c - y * s, r.y + x * s + y * c]; };

  // imagem EMF que só embrulha um bitmap (comum em brasões e logotipos colados do Word)
  function emf(b) {
    const v = new DataView(b.buffer, b.byteOffset, b.length); let o = 0;
    while (o + 8 <= b.length) {
      const t = v.getUint32(o, true), n = v.getUint32(o + 4, true); if (n < 8) break;
      if (t === 81 || t === 80 || t === 76) {
        const k = t === 81 || t === 80 ? 48 : 84, bi = v.getUint32(o + k, true), bs = v.getUint32(o + k + 8, true), H = o + bi, W = v.getInt32(H + 4, true), h = v.getInt32(H + 8, true), bpp = v.getUint16(H + 14, true);
        if (bi && W > 0 && (bpp === 24 || bpp === 32) && v.getUint32(H + 16, true) === 0) { const c = document.createElement('canvas'), A = Math.abs(h), st = (W * bpp / 8 + 3) & ~3; c.width = W; c.height = A; const g = c.getContext('2d'), im = g.createImageData(W, A); for (let y = 0; y < A; y++) for (let x = 0; x < W; x++) { const s = o + bs + (h > 0 ? A - 1 - y : y) * st + x * bpp / 8, d = (y * W + x) * 4; im.data[d] = b[s + 2]; im.data[d + 1] = b[s + 1]; im.data[d + 2] = b[s]; im.data[d + 3] = 255; } g.putImageData(im, 0, 0); return c; }
      }
      o += n; if (t === 14) break;
    }
    return null;
  }

  // ---- uma aba: tudo em pontos, medido a partir de A1 ----
  async function sheet(B, S, warn, fams) {
    fams.add(familyOf(B.normal.n)); await loadFamily(familyOf(B.normal.n)); const x = await B.read(S.path), rels = await B.relsOf(S.path), use = f => { const k = familyOf(f.n); fams.add(k); return { f: k, s: f.va ? f.s * .65 : f.s, b: f.b, i: f.i, c: f.c, u: f.u, k: f.k, va: f.va }; };
    const fp = kid(x, 'sheetFormatPr'), dw = num(fp, 'defaultColWidth', 0) || num(fp, 'baseColWidth', 8) + .71, dh = num(fp, 'defaultRowHeight', 15), nf0 = B.normal, pxw = w => w * wid('0', { f: familyOf(nf0.n), s: nf0.s }), cols = [], cst = [];
    for (const c of all(kid(x, 'cols'), 'col')) for (let i = num(c, 'min') - 1; i < Math.min(num(c, 'max'), 16384); i++) { cols[i] = on(c, 'hidden') ? 0 : pxw(num(c, 'width', dw)); cst[i] = num(c, 'style'); }
    const cw = i => cols[i] ?? pxw(dw), rows = [], ht = [], cells = [], merges = all(kid(x, 'mergeCells'), 'mergeCell').map(m => range(at(m, 'ref'))).filter(Boolean), mAt = new Map(); let maxR = -1, maxC = -1, blank = 0;
    for (const m of merges) for (let r = m[0]; r <= Math.min(m[2], m[0] + 3000); r++) for (let c = m[1]; c <= Math.min(m[3], m[1] + 500); c++) mAt.set(r + ',' + c, m);
    let ri = -1;
    for (const r of kids(kid(x, 'sheetData'), 'row')) {
      ri = at(r, 'r') ? num(r, 'r') - 1 : ri + 1; if (on(r, 'hidden')) ht[ri] = 0; else if (at(r, 'ht')) ht[ri] = num(r, 'ht'); const row = cells[ri] = []; let ci = -1;
      for (const c of kids(r, 'c')) {
        ci = cref(at(c, 'r'))?.[1] ?? ci + 1; const s = B.xf[num(c, 's')] || B.xf[0], t = at(c, 't') || 'n', v = kid(c, 'v')?.textContent, o = { s, r: ri, c: ci }; row[ci] = o;
        if (t === 's') o.v = B.ss[+v] ?? ''; else if (t === 'inlineStr') o.v = B.rich(kid(c, 'is'), s.font); else if (t === 'str') o.v = v ?? ''; else if (t === 'b') { o.v = v === '1' ? 'VERDADEIRO' : 'FALSO'; o.mid = true; } else if (t === 'e') { o.v = v || ''; o.mid = true; } else if (v != null && v !== '') { o.n = +v; } else if (kid(c, 'f')) blank++;
      }
    }
    if (blank) warn.add('Há fórmulas sem resultado gravado. Abra a planilha no Excel, salve e converta de novo para que os valores apareçam.');
    // tabelas do Excel (Formatar como tabela)
    for (const tp of all(kid(x, 'tableParts'), 'tablePart')) {
      const t = await B.read(rels[rid(tp)]?.t || ''), a = t && range(at(t, 'ref')), si = kid(t, 'tableStyleInfo'), m = /TableStyle(Light|Medium|Dark)(\d+)/.exec(at(si, 'name') || ''); if (!a || !m) continue;
      const k = (m[2] - 1) % 7, acc = k ? B.theme['accent' + k] : B.theme.dk1, solid = m[1] !== 'Light' || (m[2] > 7 && m[2] < 15), hd = num(t, 'headerRowCount', 1), tot = num(t, 'totalsRowCount');
      for (let r = a[0]; r <= a[2]; r++) for (let c = a[1]; c <= a[3]; c++) { const o = (cells[r] ||= [])[c] ||= { s: B.xf[0], r, c }, H = hd && r === a[0], Z = tot && r === a[2], odd = (r - a[0] - hd) % 2 === 0, bd = { s: 'thin', c: tint(acc, .4) };
        o.x = { fill: H && solid ? acc : !H && !Z && on(si, 'showRowStripes') && odd ? tint(acc, k ? .8 : .85) : null, font: H ? { b: true, ...(solid ? { c: B.theme.lt1 } : {}) } : Z ? { b: true } : null, bd: { T: r === a[0] || Z ? bd : m[1] === 'Medium' && m[2] < 8 ? bd : null, B: r === a[2] || (H && !solid) ? bd : null, L: c === a[1] && m[1] === 'Medium' ? bd : null, R: c === a[3] && m[1] === 'Medium' ? bd : null } }; }
    }
    // formatação condicional mais comum
    const plain = o => o?.n ?? (typeof o?.v === 'string' ? o.v : o?.v?.map(r => r.t).join('')), done = new Set();
    for (const cf of kids(x, 'conditionalFormatting')) {
      const cs = (at(cf, 'sqref') || '').split(' ').map(range).filter(Boolean).flatMap(a => { const o = []; for (let r = a[0]; r <= Math.min(a[2], cells.length - 1); r++) for (let c = a[1]; c <= Math.min(a[3], a[1] + 500); c++) if (cells[r]?.[c]) o.push(cells[r][c]); return o; });
      for (const u of kids(cf, 'cfRule').sort((a, b) => num(a, 'priority') - num(b, 'priority'))) {
        const ty = at(u, 'type'), D = B.dxf[num(u, 'dxfId', -1)], lit = kids(u, 'formula').map(f => { const q = f.textContent.trim(); if (/^-?[\d.]+$/.test(q)) return +q; if (/^".*"$/.test(q)) return q.slice(1, -1); const z = cref(q); return z ? plain(cells[z[0]]?.[z[1]]) ?? 0 : undefined; }), low = v => typeof v === 'string' ? v.toLowerCase() : v;
        if (ty === 'colorScale') { const ns = cs.map(c => c.n).filter(Number.isFinite), k = kids(kid(u, 'colorScale')), vo = k.filter(q => q.localName === 'cfvo'), co = k.filter(q => q.localName === 'color').map(q => B.color(q)); if (!ns.length) continue; const lo = Math.min(...ns), hi = Math.max(...ns), so = [...ns].sort((a, b) => a - b), pt = vo.map(q => ({ min: lo, max: hi, num: num(q, 'val'), percent: lo + (hi - lo) * num(q, 'val') / 100, percentile: so[Math.round((so.length - 1) * num(q, 'val') / 100)] })[at(q, 'type')] ?? lo);
          for (const c of cs) if (Number.isFinite(c.n)) { let i = 0; while (i < pt.length - 2 && c.n > pt[i + 1]) i++; c.cf = { ...c.cf, fill: mix(co[i], co[i + 1], Math.max(0, Math.min(1, (c.n - pt[i]) / ((pt[i + 1] - pt[i]) || 1)))) }; } continue; }
        let test = null; const [p, q] = lit.map(low);
        if (ty === 'cellIs' && p !== undefined) test = v => v !== undefined && ({ greaterThan: v > p, lessThan: v < p, equal: v === p, notEqual: v !== p, greaterThanOrEqual: v >= p, lessThanOrEqual: v <= p, between: v >= p && v <= q, notBetween: v < p || v > q })[at(u, 'operator')] && (typeof v === typeof p || /qual/.test(at(u, 'operator')));
        else if (/^(containsText|beginsWith|endsWith|notContainsText)$/.test(ty)) { const w = low(at(u, 'text') || ''); test = v => { const s = String(v ?? '').toLowerCase(); return ty === 'containsText' ? s.includes(w) : ty === 'beginsWith' ? s.startsWith(w) : ty === 'endsWith' ? s.endsWith(w) : !s.includes(w); }; }
        else if (ty === 'duplicateValues' || ty === 'uniqueValues') { const n = {}; cs.forEach(c => { const v = low(plain(c)); if (v !== undefined) n[v] = (n[v] || 0) + 1; }); test = v => v !== undefined && (n[v] > 1) === (ty[0] === 'd'); }
        if (!test || !D) { if (cs.length) warn.add('Algumas regras de formatação condicional não foram aplicadas. Confira as cores.'); continue; }
        for (const c of cs) if (!done.has(c) && test(low(plain(c)))) { c.cf = { ...D, ...c.cf }; if (on(u, 'stopIfTrue')) done.add(c); }
      }
    }
    // alturas que o Excel ainda não gravou
    const RH = r => ht[r] ?? dh, need = [];
    for (const row of cells) if (row) for (const o of row) if (o) {
      o.font = { ...o.s.font, ...(o.s.font.auto || !o.x?.font?.c ? o.x?.font : { ...o.x.font, c: o.s.font.c }), ...o.cf?.font }; o.fill = o.cf?.fill || o.s.fill || o.x?.fill; o.bd = { ...o.x?.bd, ...Object.fromEntries(Object.entries(o.s.bd).filter(e => e[1])), ...Object.fromEntries(Object.entries(o.cf?.bd || {}).filter(e => e[1])) };
      if (o.n != null) { const q = show(o.n, o.s, B.d1904, true); o.t = q.t; if (q.c) o.font = { ...o.font, c: q.c }; } else if (typeof o.v === 'string') o.t = o.s.code && /@/.test(o.s.code) && o.s.code !== '@' ? show(o.v, o.s, 0, true).t.replace(/\u0001/g, '') : o.v;
      o.runs = o.t != null ? (o.t === '' ? null : [{ t: o.t, f: use(o.font) }]) : o.v?.some?.(r => r.t) ? o.v.map(r => ({ t: r.t, f: use(r.font || o.font) })) : null;
      const vis = o.runs || o.fill && o.fill !== 'FFFFFF' || ['L', 'R', 'T', 'B', 'D'].some(k => o.bd[k]); if (vis) { maxR = Math.max(maxR, o.r); maxC = Math.max(maxC, o.c); }
      if (o.runs && ht[o.r] == null) need.push(o);
    }
    return { x, rels, cells, cw, RH, ht, dh, need, merges, mAt, maxR, maxC, use, S };
  }
  const parasOf = runs => { const o = [[]]; for (const r of runs) r.t.replace(/\r/g, '').split('\n').forEach((t, i) => { if (i) { o.push([]); } o.at(-1).f = r.f; if (t) o.at(-1).push({ t, f: r.f }); }); return o; };

  // ---- formas, imagens e gráficos ----
  async function drawings(B, Z, geo, warn, prims) {
    const { x, rels, use } = Z, { X, Y } = geo, pt = n => num(n, 'x') / EMU, val = (n, k) => +(kid(n, k)?.textContent || 0), pos = n => { const c = val(n, 'col'), r = val(n, 'row'); return [Math.min(X(c) + val(n, 'colOff') / EMU, X(c + 1)), Math.min(Y(r) + val(n, 'rowOff') / EMU, Y(r + 1))]; };
    const box = a => { if (a.localName === 'absoluteAnchor') { const p = kid(a, 'pos'), e = kid(a, 'ext'); return [num(p, 'x') / EMU, num(p, 'y') / EMU, num(e, 'cx') / EMU, num(e, 'cy') / EMU]; } const p = pos(kid(a, 'from')); if (a.localName === 'oneCellAnchor') { const e = kid(a, 'ext'); return [...p, num(e, 'cx') / EMU, num(e, 'cy') / EMU]; } const q = pos(kid(a, 'to')); return [...p, Math.max(0, q[0] - p[0]), Math.max(0, q[1] - p[1])]; };
    const image = async (path, crop) => {
      const f = B.zip.file(path || ''); if (!f) return null; const b = await f.async('uint8array'), ext = path.split('.').pop().toLowerCase(); let c = null;
      if (ext === 'emf') c = emf(b); else if (/png|jpe?g|gif|bmp|webp|svg/.test(ext)) { if (!crop && b[0] === 0xFF && b[1] === 0xD8) return { jpg: b }; if (!crop && b[0] === 0x89) return { png: b }; const u = URL.createObjectURL(new Blob([b], { type: ext === 'svg' ? 'image/svg+xml' : 'image/' + (ext === 'jpg' ? 'jpeg' : ext) })), im = new Image(); im.src = u; try { await im.decode(); const [l, t, r, d] = crop || [0, 0, 0, 0], W = im.naturalWidth || 600, H = im.naturalHeight || 600; c = document.createElement('canvas'); c.width = Math.max(1, W * (1 - l - r)); c.height = Math.max(1, H * (1 - t - d)); c.getContext('2d').drawImage(im, -W * l, -H * t, W, H); } catch {} URL.revokeObjectURL(u); }
      if (!c) { warn.add('Uma imagem está num formato que não consigo ler (WMF ou EMF com desenho) e ficou de fora.'); return null; }
      return { png: new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/png'))).arrayBuffer()) };
    };
    const place = (n, map, b0, outer) => { // caixa sem rotação + giro
      const xf = kid(n, 'xfrm'), rot = num(xf, 'rot') / 60000 % 360, fh = on(xf, 'flipH'), fv = on(xf, 'flipV'); let b;
      if (b0) { b = [...b0]; const q = ((rot % 180) + 180) % 180; if (q >= 45 && q < 135) b = [b[0] + (b[2] - b[3]) / 2, b[1] + (b[3] - b[2]) / 2, b[3], b[2]]; } else { const o = kid(xf, 'off'), e = kid(xf, 'ext'); const g = [num(o, 'x') / EMU, num(o, 'y') / EMU, num(e, 'cx') / EMU, num(e, 'cy') / EMU], q = ((rot % 180) + 180) % 180, tn = z => [z[0] + (z[2] - z[3]) / 2, z[1] + (z[3] - z[2]) / 2, z[3], z[2]]; b = q >= 45 && q < 135 ? tn(map(...tn(g))) : map(...g); } // deitada: a escala do grupo vale para a caixa já girada
      return { b, fh, fv, r: [rot ? { a: rot, x: b[0] + b[2] / 2, y: b[1] + b[3] / 2 } : null, ...(outer || [])].filter(Boolean) };
    };
    const go = (p, rs) => rs.reduce((q, r) => spin(q, r), p);
    async function node(n, map, b0, rl, outer, gf) {
      const k = n.localName;
      if (at(kids(kids(n)[0])[0], 'hidden') === '1') return;
      if (k === 'grpSp') { const g = kid(n, 'grpSpPr'), P = place(g, map, b0, outer), xf = kid(g, 'xfrm'), co = kid(xf, 'chOff'), ce = kid(xf, 'chExt'), cx = num(co, 'x') / EMU, cy = num(co, 'y') / EMU, sx = P.b[2] / (num(ce, 'cx') / EMU || 1), sy = P.b[3] / (num(ce, 'cy') / EMU || 1), F = paint(g, B, null, gf); const m = (a, b, c, d) => [(P.fh ? P.b[0] + P.b[2] - (a - cx) * sx - c * sx : P.b[0] + (a - cx) * sx), (P.fv ? P.b[1] + P.b[3] - (b - cy) * sy - d * sy : P.b[1] + (b - cy) * sy), c * sx, d * sy]; for (const c of kids(n)) if (/^(sp|pic|cxnSp|grpSp)$/.test(c.localName)) await node(c, m, null, rl, P.r, F === undefined ? gf : F); return; }
      if (k === 'graphicFrame') { const c = all(n, 'chart')[0], p = rl[rid(c)]?.t; if (p && b0) { const had = prims.length; try { chart(await B.read(p), b0); } catch (e) { prims.length = had; warn.add('Um gráfico não pôde ser desenhado e ficou de fora.'); } } else warn.add('Um objeto especial (SmartArt, segmentação ou gráfico novo) ficou de fora.'); return; }
      if (!/^(sp|pic|cxnSp)$/.test(k)) return;
      const sp = kid(n, 'spPr'), P = place(sp, map, b0, outer), [bx, by, w, h] = P.b, sty = kid(n, 'style'), ref = t => { const q = kid(sty, t); return q && num(q, 'idx') > 0 ? dml(q.children[0], B) : null; };
      let fill = paint(sp, B, null, gf); if (fill === undefined) fill = k === 'sp' ? ref('fillRef') : null;
      const ln = kid(sp, 'ln'); let stroke = ln && paint(ln, B); if (stroke === undefined || !ln) stroke = ref('lnRef'); const lw = num(ln, 'w', 9525) / EMU, dash = at(kid(ln, 'prstDash'), 'val');
      const blip = all(n, 'blip')[0]; if (blip && (k === 'pic' || kid(sp, 'blipFill'))) { const s = all(n, 'srcRect')[0], cr = s && ['l', 't', 'r', 'b'].map(q => num(s, q) / 1e5), im = await image(rl[rid(blip, 'embed')]?.t, cr?.some(v => v > 0) ? cr : null); if (im) prims.push({ k: 'im', im, b: P.b, r: P.r }); }
      const shape = outline(sp, w, h).map(o => { const q = o.map(([a, b]) => go([bx + (P.fh ? w - a : a), by + (P.fv ? h - b : b)], P.r)); q.open = o.open; return q; });
      if (fill || stroke) for (const s of shape) prims.push({ k: 'pg', p: s, open: s.open, fill: s.open ? null : fill, stroke, lw, dash: dash && dash !== 'solid' ? /dot/i.test(dash) && !/dash/i.test(dash) ? [lw, lw * 2] : [lw * 4, lw * 3] : null });
      for (const [e, i, j] of [['tailEnd', -1, -2], ['headEnd', 0, 1]]) if (stroke && shape[0]?.open && !/none/.test(at(kid(ln, e), 'type') || 'none')) { const A = shape[0].at(i), C = shape[0].at(j), t = Math.atan2(A[1] - C[1], A[0] - C[0]), z = Math.max(5, lw * 4); prims.push({ k: 'pg', p: [A, [A[0] - z * Math.cos(t - .4), A[1] - z * Math.sin(t - .4)], [A[0] - z * Math.cos(t + .4), A[1] - z * Math.sin(t + .4)]], fill: stroke }); }
      const tb = kid(n, 'txBody'); if (!tb || !all(tb, 't').some(t => t.textContent.trim())) return;
      const bp = kid(tb, 'bodyPr'), I = (a, d) => num(bp, a, d) / EMU, L = I('lIns', 91440), Tt = I('tIns', 45720), Rr = I('rIns', 91440), Bb = I('bIns', 45720), sc = num(kid(bp, 'normAutofit'), 'fontScale', 1e5) / 1e5, fr = dml(kid(sty, 'fontRef')?.children[0], B)?.c || B.theme.dk1, cnt = {};
      const vert = at(bp, 'vert'), side = /^vert(270)?$/.test(vert || ''), W = side ? h : w, H = side ? w : h, turn = side ? [{ a: vert === 'vert270' ? 270 : 90, x: bx + w / 2, y: by + h / 2 }, ...P.r] : P.r, ox = bx + (w - W) / 2, oy = by + (h - H) / 2;
      const fo = (rp, dp) => { const g = a => at(rp, a) ?? at(dp, a), lt = kid(rp, 'latin') || kid(dp, 'latin'), n = at(lt, 'typeface') || '+mn-lt', c = paint(rp, B) || paint(dp, B); return use({ n: n === '+mj-lt' ? B.major : n[0] === '+' ? B.minor : n, s: +(g('sz') || 1100) / 100 * sc, b: g('b') === '1' || g('b') === 'true', i: g('i') === '1' || g('i') === 'true', u: g('u') && g('u') !== 'none', k: /^(sng|dbl)Strike$/.test(g('strike') || ''), va: +(g('baseline') || 0) > 0 ? 'superscript' : +(g('baseline') || 0) < 0 ? 'subscript' : null, c: c?.c || fr }); };
      const ps = []; for (const p of kids(tb, 'p')) {
        const pp = kid(p, 'pPr'), lv = kid(tb, 'lstStyle/lvl' + (num(pp, 'lvl') + 1) + 'pPr'), dp = kid(lv, 'defRPr'), g = (a, d) => num(pp, a, num(lv, a, d)), sps = t => { const q = kid(pp, t) || kid(lv, t); return kid(q, 'spcPts') ? { pt: num(kid(q, 'spcPts'), 'val') / 100 } : kid(q, 'spcPct') ? { k: num(kid(q, 'spcPct'), 'val') / 1e5 } : null; };
        const meta = () => Object.assign([], { al: at(pp, 'algn') || at(lv, 'algn') || 'l', ml: g('marL', 0) / EMU, ind: g('indent', 0) / EMU, ls: sps('lnSpc') }); let q = meta(); const first = q; q.bef = sps('spcBef'); q.f = fo(kid(p, 'endParaRPr'), dp);
        for (const r of kids(p)) { if (r.localName === 'br') { ps.push(q); q = meta(); q.f = fo(kid(r, 'rPr'), dp); } else if (r.localName === 'r' || r.localName === 'fld') { const f = fo(kid(r, 'rPr'), dp); q.push({ t: kid(r, 't')?.textContent || '', f }); q.f = f; } }
        const bu = kid(pp, 'buChar'), an = kid(pp, 'buAutoNum'); if ((bu || an) && first.length) { cnt[0] = an ? (cnt[0] || 0) + 1 : 0; const c = bu && at(bu, 'char'); first.unshift({ t: (an ? cnt[0] + '.' : /[§ü\uF0A7]/.test(c) ? '▪' : c === '·' ? '•' : c) + '  ', f: { ...first[0].f, u: false } }); } q.aft = sps('spcAft'); ps.push(q);
      }
      ps.forEach(p => { p.w0 = p.ml + p.ind; p.w1 = p.ml; if (p.w0 < 0) p.w0 = 0; });
      prims.push({ k: 'late', run: () => {
        const nowrap = at(bp, 'wrap') === 'none', ls = lay(ps, W - L - Rr, !nowrap, true); let y = 0, prev = null; for (const l of ls) { const p = l.p, k = p.ls, n = Math.max(l.h, 0), sz = n; if (p !== prev) { if (prev && prev.aft) y += prev.aft.pt ?? prev.aft.k * sz; if (prev && p.bef) y += p.bef.pt ?? p.bef.k * sz; prev = p; } const lh = k?.pt ?? n * (k?.k ?? 1); l.y = y + (lh - n) * (k?.pt ? .8 : 1) * (y || lh < n ? 1 : 0); y += lh; }
        const an = at(bp, 'anchor') || 't', y0 = oy + (an === 'ctr' ? Math.max(Tt, (H - y + Tt - Bb) / 2) : an === 'b' ? H - Bb - y : Tt), out = [];
        for (const l of ls) { const p = l.p, room = W - L - Rr, st = l.first ? p.w0 : p.w1, al = p.al; let tx = ox + L + (al === 'ctr' ? (nowrap ? (room - l.w) / 2 : st + (room - st - l.w) / 2) : al === 'r' ? room - l.w : st); const gaps = l.r.filter(r => !r.t.trim()).length, ex = al === 'just' && !l.last && gaps && !nowrap ? (room - st - l.w) / gaps : 0; for (const r of l.r) { if (r.t.trim() || r.f.u) out.push({ k: 'tx', t: r.t, f: r.f, x: tx, y: y0 + l.y + l.a, w: r.w, r: turn }); tx += r.w + (r.t.trim() ? 0 : ex); } }
        return out;
      } });
    }

    // gráficos: barras, linhas, áreas, pizza e dispersão, a partir dos valores guardados
    function chart(c, [bx, by, w, h]) {
      const ca = all(c, 'chart')[0], pa = kid(ca, 'plotArea'), F = (s, b, c = '595959') => use({ n: B.minor, s, b, c }), acc = i => B.theme['accent' + (i % 6 + 1)], T = (t, x, y, f, al = 'l') => prims.push({ k: 'late', run: () => { const W = wid(t, f); return [{ k: 'tx', t, f, x: x - (al === 'c' ? W / 2 : al === 'r' ? W : 0), y, w: W, r: [] }]; } }), poly = (p, fill, stroke, lw = 1, open) => prims.push({ k: 'pg', p, open, fill: fill && { c: fill, a: 1 }, stroke: stroke && { c: stroke, a: 1 }, lw });
      const cs = all(c, 'chartSpace')[0] || c, bg = paint(kids(cs, 'spPr')[0], B), bl = kid(kids(cs, 'spPr')[0], 'ln'); poly([[bx, by], [bx + w, by], [bx + w, by + h], [bx, by + h]], bg === null ? null : bg?.c || 'FFFFFF', bl && paint(bl, B) === null ? null : 'D9D9D9', .75);
      const groups = kids(pa).filter(k => /Chart$/.test(k.localName)), pts = n => { if (n && !all(n, 'pt').length && all(n, 'f')[0]) { const f = all(n, 'f')[0].textContent, nm = f.replace(/!.*$/, '').replace(/^'|'$/g, ''), a = range(f), o = []; if (a && nm === Z.S.name) for (let r = a[0]; r <= a[2]; r++) for (let c = a[1]; c <= a[3]; c++) { const q = Z.cells[r]?.[c]; o.push(q?.t != null && n.localName === 'cat' ? q.t : q?.n ?? (typeof q?.v === 'string' ? q.v : undefined)); } return o; } const o = [], q = all(n, 'ptCount')[0]; for (const p of all(n, 'pt')) o[num(p, 'idx')] = kid(p, 'v')?.textContent; o.length = Math.max(o.length, num(q, 'val')); return Array.from(o); };
      const ser = groups.flatMap((g, gi) => kids(g, 'ser').map(s => { const sp = kid(s, 'spPr'), i = num(kid(s, 'idx'), 'val'); return { g: g.localName.replace(/3?D?Chart$/, ''), el: g, gi, i, name: pts(kid(s, 'tx')).join(' ') || kid(s, 'tx/v')?.textContent || `Série${i + 1}`, cat: pts(kid(s, 'cat') || kid(s, 'xVal')).map((v, q) => { const fc = all(kid(s, 'cat'), 'formatCode')[0]?.textContent; return fc && fc !== 'General' && Number.isFinite(+v) ? show(+v, { code: fc, fmt: 164 }).t : v ?? ''; }), v: pts(kid(s, 'val') || kid(s, 'yVal')).map(v => v == null || v === '' ? null : +v), fc: all(kid(s, 'val'), 'formatCode')[0]?.textContent, c: (paint(sp, B) || paint(kid(sp, 'ln'), B))?.c || acc(i), dp: Object.fromEntries(kids(s, 'dPt').map(d => [num(kid(d, 'idx'), 'val'), paint(kid(d, 'spPr'), B)?.c])), lab: kids(kid(s, 'dLbls') || kid(g, 'dLbls')).some(d => /show(Val|Percent)/.test(d.localName) && on(d, 'val')) , pct: on(kid(kid(s, 'dLbls') || kid(g, 'dLbls'), 'showPercent'), 'val') }; }));
      if (!ser.some(s => s.v.some(Number.isFinite))) throw new Error('gráfico sem dados');
      if (groups.some(g => /surface|stock|radar|bubble/i.test(g.localName))) warn.add('Um gráfico usa um tipo especial e foi desenhado de forma simplificada.');
      let y0 = by + 8, y1 = by + h - 8, x0 = bx + 10, x1 = bx + w - 10; const ti = kid(ca, 'title'), tt = all(ti, 't').map(t => t.textContent).join('') || (ti && !on(kid(ca, 'autoTitleDeleted'), 'val') && ser.length === 1 ? ser[0].name : ''); if (tt) { T(tt, bx + w / 2, y0 + 12, F(14, false), 'c'); y0 += 24; }
      const pie = /pie|doughnut/i.test(ser[0].g), lg = kid(ca, 'legend'), pos = at(kid(lg, 'legendPos'), 'val') || 'r', ent = pie ? ser[0].cat.map((n, i) => [n, ser[0].dp[i] || acc(i)]) : ser.map(s => [s.name, s.c]), f9 = F(9);
      if (lg) prims.push(...[]);
      const est = t => String(t).length * 4.7 + 18;
      if (lg && ent.length) { if (/^[tb]$/.test(pos)) { const tot = ent.reduce((a, e) => a + est(e[0]), 0); let lx = Math.max(x0, bx + (w - tot) / 2), ly = pos === 'b' ? y1 - 3 : y0 + 6; for (const [n, c] of ent) { if (lx + est(n) > x1 + 4) break; poly([[lx, ly - 6], [lx + 6, ly - 6], [lx + 6, ly], [lx, ly]], c); T(String(n), lx + 9, ly, f9); lx += est(n); } if (pos === 'b') y1 -= 18; else y0 += 16; } else { const W = Math.min(w * .35, Math.max(...ent.map(e => est(e[0])))); let ly = Math.max(y0 + 8, by + h / 2 - ent.length * 7); const lx = pos === 'l' ? x0 : x1 - W; for (const [n, c] of ent) { if (ly > y1) break; poly([[lx, ly - 6], [lx + 6, ly - 6], [lx + 6, ly], [lx, ly]], c); T(String(n), lx + 9, ly, f9); ly += 14; } if (pos === 'l') x0 += W + 6; else x1 -= W + 6; } }
      if (pie) { const s = ser[0], tot = s.v.reduce((a, b) => a + Math.abs(b || 0), 0) || 1, R = Math.min(x1 - x0, y1 - y0) / 2 - 4, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, ho = /dough/i.test(s.g) ? num(kid(s.el, 'holeSize'), 'val', 50) / 100 * R : 0; let a = num(kid(s.el, 'firstSliceAng'), 'val') - 90; s.v.forEach((v, i) => { const b = a + Math.abs(v || 0) / tot * 360, n = Math.max(2, Math.ceil((b - a) / 6)); if (v) { poly([...arc(cx, cy, R, R, a, b, n), ...(ho ? arc(cx, cy, ho, ho, b, a, n) : [[cx, cy]])], s.dp[i] || acc(i), 'FFFFFF', 1); if (s.lab) { const m = (a + b) / 2 * Math.PI / 180, r = ho ? (R + ho) / 2 : R * .65; T(s.pct ? Math.round(Math.abs(v) / tot * 100) + '%' : show(v, { code: s.fc === 'General' ? null : s.fc, fmt: 0 }).t, cx + r * Math.cos(m), cy + r * Math.sin(m) + 3, F(9, true, 'FFFFFF'), 'c'); } } a = b; }); return; }
      const horiz = at(kid(groups[0], 'barDir'), 'val') === 'bar', gp = g => at(kid(g, 'grouping'), 'val') || 'clustered', n = Math.max(...ser.map(s => Math.max(s.v.length, s.cat.length))), cat = ser.find(s => s.cat.length)?.cat || [], stack = s => /tacked/.test(gp(s.el)), sum = (s, i, sg) => ser.filter(q => q.gi === s.gi && q.i <= s.i || q.gi === s.gi && ser.indexOf(q) <= ser.indexOf(s)).reduce((a, q) => a + (Math.sign(q.v[i] || 0) === sg ? q.v[i] : 0), 0), tot = (s, i) => ser.filter(q => q.gi === s.gi).reduce((a, q) => a + Math.abs(q.v[i] || 0), 0) || 1, P = s => gp(s.el) === 'percentStacked';
      const vals = ser.flatMap(s => s.v.map((v, i) => v == null ? null : stack(s) ? P(s) ? sum(s, i, Math.sign(v) || 1) / tot(s, i) : sum(s, i, Math.sign(v) || 1) : v)).filter(v => v != null), sc = kids(pa, 'valAx').at(-1), mn = at(kid(sc, 'scaling/min'), 'val'), mx = at(kid(sc, 'scaling/max'), 'val'); let lo = mn != null ? +mn : Math.min(0, ...vals), hi = mx != null ? +mx : Math.max(...vals, lo + 1e-9); const lineOnly = ser.every(s => /line|scatter/.test(s.g)); if (lineOnly && mn == null && lo === 0 && Math.min(...vals) > hi * .84) lo = Math.min(...vals) - (hi - Math.min(...vals)) * .3;
      const raw = (hi - lo) / 5 || 1, mg = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].map(k => k * mg).find(k => k >= raw); if (mn == null) lo = Math.floor(lo / step + 1e-9) * step; if (mx == null) hi = Math.ceil((hi + (hi - lo) * .02) / step) * step;
      const vf = all(sc, 'numFmt')[0], code = vf && !on(vf, 'sourceLinked') ? at(vf, 'formatCode') : ser[0].fc, lab = v => ser.some(P) ? Math.round(v * 100) + '%' : show(+v.toPrecision(12), code && code !== 'General' ? { code, fmt: 164 } : { fmt: 0 }).t, ticks = []; for (let v = lo; v <= hi + step * .01; v += step) ticks.push(v);
      const vx = !on(kid(sc, 'delete'), 'val'), cwid = t => String(t).length * 4.6; if (horiz) { x0 += Math.min(w * .3, Math.max(...cat.map(cwid), 10)) + 4; if (vx) y1 -= 14; } else { if (vx) x0 += Math.max(...ticks.map(t => cwid(lab(t)))) + 4; y1 -= 14; y0 += 4; }
      const vp = v => horiz ? x0 + (v - lo) / (hi - lo) * (x1 - x0) : y1 - (v - lo) / (hi - lo) * (y1 - y0), zero = vp(Math.max(lo, Math.min(hi, 0)));
      for (const t of ticks) { const q = vp(t); if (kid(sc, 'majorGridlines')) poly(horiz ? [[q, y0], [q, y1]] : [[x0, q], [x1, q]], null, 'E0E0E0', .6, true); if (vx) horiz ? T(lab(t), q, y1 + 11, f9, 'c') : T(lab(t), x0 - 4, q + 3, f9, 'r'); }
      const span = (horiz ? y1 - y0 : x1 - x0) / n, bars = ser.filter(s => /bar/.test(s.g)), grp = bars.filter(s => !stack(s)), gap = num(kid(bars[0]?.el, 'gapWidth'), 'val', 150) / 100, nb = grp.length || 1, bw = span / (nb + gap), rev = horiz, ev = Math.max(1, Math.ceil(n * (horiz ? 12 : Math.max(...cat.map(cwid), 1) + 4) / (horiz ? y1 - y0 : x1 - x0)));
      const cp = i => (horiz ? y1 - (i + .5) * span : x0 + (i + .5) * span), xy = ser.some(s => /scatter/.test(s.g)); if (!xy) cat.forEach((c, i) => { if (i % ev) return; horiz ? T(String(c).slice(0, 28), x0 - 4, cp(i) + 3, f9, 'r') : T(String(c), cp(i), y1 + 11, f9, 'c'); });
      for (const s of ser) {
        const vl = (v, x, y) => s.lab && T(show(v, s.fc && s.fc !== 'General' ? { code: s.fc, fmt: 164 } : { fmt: 0 }).t, x, y, f9, 'c');
        if (/bar/.test(s.g)) s.v.forEach((v, i) => { if (v == null) return; let a = 0, b = v, o = -bw / 2; if (stack(s)) { b = sum(s, i, Math.sign(v) || 1); a = b - v; if (P(s)) { a /= tot(s, i); b /= tot(s, i); } } else o = (grp.indexOf(s) - nb / 2) * bw * (rev ? -1 : 1) - (rev ? bw : 0); const p = cp(i) + o, A = stack(s) ? vp(a) : zero, C = vp(b); poly(horiz ? [[A, p], [C, p], [C, p + bw], [A, p + bw]] : [[p, A], [p + bw, A], [p + bw, C], [p, C]], s.dp[i] || s.c); horiz ? vl(v, C + 12, p + bw / 2 + 3) : vl(v, p + bw / 2, C - 3); });
        else { const xs = xy ? s.cat.map(Number) : null, xl = xy ? Math.min(...ser.flatMap(q => q.cat.map(Number))) : 0, xh = xy ? Math.max(...ser.flatMap(q => q.cat.map(Number))) : 1, p = s.v.map((v, i) => v == null ? null : [xy ? x0 + (xs[i] - xl) / ((xh - xl) || 1) * (x1 - x0) : cp(i), vp(stack(s) ? P(s) ? sum(s, i, 1) / tot(s, i) : sum(s, i, 1) : v), v]).filter(Boolean); if (/area/.test(s.g)) poly([[p[0][0], zero], ...p.map(q => [q[0], q[1]]), [p.at(-1)[0], zero]], s.c); else { if (!xy || at(kid(s.el, 'scatterStyle'), 'val') !== 'lineMarker' || kid(s.el, 'ser/spPr/ln/solidFill')) poly(p.map(q => [q[0], q[1]]), null, s.c, 2, true); if (xy || on(kid(s.el, 'marker'), 'val')) for (const q of p) poly(arc(q[0], q[1], 2.6, 2.6, 0, 360, 12), s.c); } p.forEach(q => vl(q[2], q[0], q[1] - 5)); }
      }
      poly(horiz ? [[zero, y0], [zero, y1]] : [[x0, zero], [x1, zero]], null, 'BFBFBF', .75, true);
    }

    const dr = rels[rid(kid(x, 'drawing'))]?.t, bounds = [];
    if (dr) { const d = await B.read(dr), rl = await B.relsOf(dr); for (const a of kids(d)) if (/Anchor$/.test(a.localName)) { const b = box(a); let had = prims.length; for (const n of kids(a)) if (/^(sp|pic|cxnSp|grpSp|graphicFrame)$/.test(n.localName)) await node(n, null, b, rl); if (prims.length > had) bounds.push(b); } }
    for (const o of all(x, 'objectPr')) { const a = kid(o, 'anchor'); if (!a || !kid(a, 'to')) continue; const p = pos(kid(a, 'from')), q = pos(kid(a, 'to')), b = [...p, q[0] - p[0], q[1] - p[1]], im = await image(rels[rid(o)]?.t); if (im) { prims.push({ k: 'im', im, b, r: [] }); bounds.push(b); } }
    return bounds;
  }

  // ---- conversão ----
  const PAPER = { 1: [612, 792], 5: [612, 1008], 8: [841.89, 1190.55], 9: [595.28, 841.89], 11: [419.53, 595.28], 3: [792, 1224] };
  async function convert(buf, name, opt, onStep = () => {}) {
    const { PDFDocument, rgb: RGB, degrees, pushGraphicsState, popGraphicsState, moveTo, lineTo, closePath, clip, endPath } = PDFLib, warn = new Set(), fams = new Set(['carlito']);
    onStep('Lendo a planilha'); const B = await load(buf), todo = B.sheets.filter(s => !s.hidden && s.type === 'worksheet'); if (B.sheets.some(s => !s.hidden && s.type === 'chartsheet')) warn.add('Abas que são só um gráfico ficaram de fora.');
    const pdf = await PDFDocument.create(); pdf.registerFontkit(fontkit); pdf.setTitle(name); pdf.setLanguage('pt-BR'); pdf.setCreator('Doc tools');
    const jobs = []; let nImg = 0;
    for (const S of todo) {
      onStep(`Aba "${S.name}"`); await new Promise(r => setTimeout(r));
      const Z = await sheet(B, S, warn, fams); for (const f of fams) await loadFamily(f);
      for (const o of Z.need) { if (Z.mAt.has(o.r + ',' + o.c)) continue; const h = lay(parasOf(o.runs), Z.cw(o.c) - 4, o.s.wrap).reduce((a, l) => a + l.h, 0) + 1; if (h > Z.dh) Z.ht[o.r] = Math.max(Z.ht[o.r] || 0, Math.min(409, h)); }
      const cx = [0], ry = [0], X = c => { while (cx.length <= c) cx.push(cx.at(-1) + Z.cw(cx.length - 1)); return cx[c]; }, Y = r => { while (ry.length <= r) ry.push(ry.at(-1) + Z.RH(ry.length - 1)); return ry[r]; };
      const colAt = v => { let c = 0; while (X(c + 1) < v - .01 && c < 16383) c++; return c; }, rowAt = v => { let r = 0; while (Y(r + 1) < v - .01 && r < 1048575) r++; return r; };
      const objs = [], bounds = await drawings(B, Z, { X, Y }, warn, objs); for (const f of fams) await loadFamily(f);
      let { maxR, maxC } = Z; for (const b of bounds) { maxC = Math.max(maxC, colAt(b[0] + b[2])); maxR = Math.max(maxR, rowAt(b[1] + b[3])); } if (maxR < 0) continue;
      for (const m of Z.merges) if (Z.cells[m[0]]?.[m[1]]?.runs) { maxR = Math.max(maxR, m[2]); maxC = Math.max(maxC, m[3]); }
      // células -> primitivas
      const cellsP = [], fills = [], lines = [], txt = [], LW = { hair: .25, thin: .6, dotted: .6, dashed: .6, dashDot: .6, dashDotDot: .6, medium: 1.4, mediumDashed: 1.4, mediumDashDot: 1.4, mediumDashDotDot: 1.4, slantDashDot: 1.4, thick: 2.2, double: .6 };
      const edge = (d, x1, y1, x2, y2) => { if (!d) return; const w = LW[d.s] || .6, da = /dotted|hair/.test(d.s) ? [w, w * 1.6] : /dash/i.test(d.s) ? [w * 4, w * 2.5] : null; if (d.s === 'double') { const v = x1 === x2; for (const q of [-.9, .9]) lines.push({ k: 'ln', x1: x1 + (v ? q : 0), y1: y1 + (v ? 0 : q), x2: x2 + (v ? q : 0), y2: y2 + (v ? 0 : q), w: .5, c: d.c }); } else lines.push({ k: 'ln', x1, y1, x2, y2, w, c: d.c, da }); };
      for (const row of Z.cells) if (row) for (const o of row) if (o) {
        const m = Z.mAt.get(o.r + ',' + o.c), head = !m || (m[0] === o.r && m[1] === o.c), a = X(o.c), b = Y(o.r), a2 = X(o.c + 1), b2 = Y(o.r + 1), L = o.bd;
        const inner = m ? { T: o.r > m[0], B: o.r < m[2], L: o.c > m[1], R: o.c < m[3] } : {}; if (a2 > a && b2 > b) { if (!inner.T) edge(L.T, a, b, a2, b); if (!inner.B) edge(L.B, a, b2, a2, b2); if (!inner.L) edge(L.L, a, b, a, b2); if (!inner.R) edge(L.R, a2, b, a2, b2); if (L.D && head) { const e = m ? [X(m[3] + 1), Y(m[2] + 1)] : [a2, b2]; if (L.dn) edge(L.D, a, b, ...e); if (L.up) edge(L.D, a, e[1], e[0], b); } }
        if (!head) continue; const x2 = m ? X(m[3] + 1) : a2, y2 = m ? Y(m[2] + 1) : b2; if (x2 <= a || y2 <= b) continue;
        if (o.fill) fills.push({ k: 'bg', x: a, y: b, w: x2 - a, h: y2 - b, c: o.fill }); if (!o.runs) continue;
        const s = o.s, W = x2 - a, H = y2 - b, h = s.h === 'general' ? (o.n != null ? 'right' : o.mid ? 'center' : 'left') : s.h, ind = s.ind * 6.75, pad = 2, wrap = s.wrap || /justify|distributed/.test(h) || s.v === 'justify', rot = s.rot === 255 ? 255 : s.rot > 90 ? 90 - s.rot : s.rot; let runs = o.runs;
        const span = (h === 'centerContinuous') ? (() => { let c = o.c + 1; while (Z.cells[o.r]?.[c]?.s.h === 'centerContinuous' && !Z.cells[o.r][c].runs) c++; return X(c) - a; })() : W;
        if (o.n != null && /\u0001/.test(runs[0].t)) { // formato contábil: símbolo à esquerda, valor à direita
          let [l, q] = runs[0].t.split('\u0001'), f = runs[0].f; l = l.trim(); q = q.replace(/\s+$/, z => z.slice(0, 1)); const need = wid(l + ' ' + q, f) + 5; if (need > W) f = { ...f, s: f.s * Math.max(.3, W / need) }; const y = (s.v === 'top' ? b + 1 : s.v === 'center' ? b + (H - nl(f)) / 2 : y2 - nl(f) - .8) + asc(f); if (l) txt.push({ k: 'tx', t: l, f, x: a + 3, y, w: wid(l, f), r: [] }); txt.push({ k: 'tx', t: q, f, x: x2 - pad - wid(q, f), y, w: wid(q, f), r: [] }); continue;
        }
        if (rot === 255) { const cs = [...runs.map(r => r.t).join('')], f = runs[0].f, tot = cs.length * nl(f); cs.forEach((c, i) => { const w = wid(c, f); txt.push({ k: 'tx', t: c, f, x: a + (W - w) / 2, y: b + Math.max(0, (H - tot) / 2) + i * nl(f) + asc(f), w, r: [], cl: [a, b, W, H] }); }); continue; }
        let ls = lay(parasOf(runs), rot ? H - 4 : span - pad * 2 - ind, wrap && !rot), tw = Math.max(...ls.map(l => l.w));
        if ((s.shrink || o.n != null) && !wrap && !rot && tw > W - 2 && W > 6) { const k = Math.max(.3, (W - 3) / tw); runs = runs.map(r => ({ t: r.t, f: { ...r.f, s: r.f.s * k } })); ls = lay(parasOf(runs), W, false); tw = Math.max(...ls.map(l => l.w)); }
        const th = ls.reduce((q, l) => q + l.h, 0);
        if (rot) { const t = -rot, cxx = a + W / 2, cyy = s.v === 'center' || Math.abs(rot) === 90 && h ? (s.v === 'top' ? b + 2 + Math.abs(tw * Math.sin(rot * Math.PI / 180)) / 2 : s.v === 'center' ? b + H / 2 : y2 - 2 - Math.abs(tw * Math.sin(rot * Math.PI / 180)) / 2 - (Math.abs(rot) < 90 ? th / 3 : 0)) : y2 - 2 - (Math.abs(tw * Math.sin(rot * Math.PI / 180)) + th * Math.cos(rot * Math.PI / 180)) / 2, lx = h === 'left' && Math.abs(rot) === 90 ? a + th / 2 + 1 : h === 'right' && Math.abs(rot) === 90 ? x2 - th / 2 - 1 : cxx, tr = [{ a: t, x: lx, y: cyy }]; let yy = cyy - th / 2; for (const l of ls) { let q = lx - l.w / 2; for (const r of l.r) { txt.push({ k: 'tx', t: r.t, f: r.f, x: q, y: yy + l.a, w: r.w, r: tr }); q += r.w; } yy += l.h; } continue; }
        // texto comprido avança sobre as células vazias vizinhas
        let cl0 = a, cl1 = a + span; if (!m && !wrap && o.n == null && tw > W - pad * 2 - ind) { const free = c => c >= 0 && c < 16384 && !Z.cells[o.r]?.[c]?.runs && !Z.mAt.has(o.r + ',' + c), over = tw - W + pad * 2 + ind; if (h !== 'right') { const n = h === 'center' ? over / 2 : over; for (let c = o.c + 1; cl1 - a - span < n && free(c); c++) cl1 = X(c + 1); } if (h !== 'left') { const n = h === 'center' ? over / 2 : over; for (let c = o.c - 1; a - cl0 < n && free(c); c--) cl0 = X(c); } }
        let y = s.v === 'top' || s.v === 'justify' ? b + 1 : s.v === 'center' || s.v === 'distributed' ? b + (H - th) / 2 : y2 - th - .8; if (y < b && s.v !== 'bottom') y = b; const cut = tw > cl1 - cl0 - 1 || th > H + 1, up = th > H + 1 && ls.length === 1 && !Z.cells[o.r - 1]?.[o.c]?.runs ? th - H + 1 : 0; if (up) y = y2 - th; // linha baixa demais: não corta o título
        for (const l of ls) { const room = span - pad * 2 - ind; let q = h === 'right' ? a + span - pad - ind - l.w : /center|distributed/.test(h) ? a + (span - l.w) / 2 : a + pad + ind; const gp = l.r.filter(r => !r.t.trim()).length, ex = h === 'justify' && !l.last && gp ? (room - l.w) / gp : 0; for (const r of l.r) { if (r.t.trim() || r.f.u) txt.push({ k: 'tx', t: r.t, f: r.f, x: q, y: y + l.a - (r.f.va === 'superscript' ? r.f.s * .45 : r.f.va ? -r.f.s * .15 : 0), w: r.w, r: [], cl: cut ? [cl0, b - up, cl1 - cl0, H + up] : null }); q += r.w + (r.t.trim() ? 0 : ex); } y += l.h; }
        for (let c = colAt(cl1 - .5); c > maxC && cl1 > a + span; ) { maxC = c; break; }
      }
      const po = kid(Z.x, 'printOptions'), late = objs.flatMap(p => p.k === 'late' ? p.run() : [p]);
      // configuração da página
      const ps = kid(Z.x, 'pageSetup'), pm = kid(Z.x, 'pageMargins'), fit = on(kid(Z.x, 'sheetPr/pageSetUpPr'), 'fitToPage'), nm = n => B.names.find(d => d.n === '_xlnm.' + n && +d.i === S.i)?.v, area = nm('Print_Area'), brk = t => all(kid(Z.x, t), 'brk').filter(b => at(b, 'man') !== '0').map(b => num(b, 'id'));
      const areas = area ? area.split(',').map(range).filter(Boolean) : [[0, 0, maxR, maxC]], own = opt.fit === 'excel' || fit || area || num(ps, 'scale', 100) !== 100 || brk('colBreaks').length; if (!area) { let r0 = 0, c0 = 0; areas[0][0] = r0; areas[0][1] = c0; }
      let [W, H] = PAPER[num(ps, 'paperSize', 9)] || PAPER[9]; const mg = k => num(pm, k, { left: .7, right: .7, top: .75, bottom: .75, header: .3, footer: .3 }[k]) * 72; let land = at(ps, 'orientation') === 'landscape';
      const tl = nm('Print_Titles')?.split(',').map(t => /\$?(\d+):\$?(\d+)$/.exec(t.replace(/^.*!/, ''))).find(Boolean), tr = tl && /^\$?\d/.test(tl[0]) ? [+tl[1] - 1, +tl[2] - 1] : null;
      for (const [r0, c0, r1, c1] of areas) {
        const tw = X(c1 + 1) - X(c0), th = Y(r1 + 1) - Y(r0), wide = !own && !at(ps, 'orientation') && opt.fit !== 'pagina' && tw > (W - mg('left') - mg('right')) * 1.35 && tw > 500; if (wide) land = true; const [pw, ph] = land ? [Math.max(W, H), Math.min(W, H)] : [Math.min(W, H), Math.max(W, H)], iw = pw - mg('left') - mg('right'), ih = ph - mg('top') - mg('bottom');
        let k = num(ps, 'scale', 100) / 100, fw = 0, fh = 0; if (opt.fit === 'pagina') fw = fh = 1; else if (opt.fit === 'largura' || !own) fw = 1; else if (fit) { fw = num(ps, 'fitToWidth', 1); fh = num(ps, 'fitToHeight', 1); }
        if (fw || fh) k = Math.min(1, fw ? iw * fw / tw : 9, fh ? ih * fh / th : 9); k = Math.max(.1, k) * .9995;
        const cutUp = (P, a, b, lim, man) => { const o = []; let s = a; for (let i = a; i <= b; i++) if (i > s && (P(i + 1) - P(s) > lim + .6 || man.includes(i))) { o.push([s, i - 1]); s = i; } o.push([s, b]); return o.filter(q => P(q[1] + 1) > P(q[0])); };
        const thd = tr && tr[1] < r1 ? Y(tr[1] + 1) - Y(tr[0]) : 0, C = cutUp(X, c0, c1, fw === 1 ? 1e9 : iw / k, fw ? [] : brk('colBreaks')), R = cutUp(Y, r0, r1, fh === 1 ? 1e9 : ih / k - thd, fh ? [] : brk('rowBreaks')), prims = [...fills.map(f => f), ...(on(po, 'gridLines') ? [{ k: 'grid' }] : []), ...lines, ...txt, ...late];
        const vis = R.length * C.length > 1 ? (r, c) => { const b = [X(c[0]), Y(r[0]), X(c[1] + 1), Y(r[1] + 1)]; return prims.some(p => { const q = bb(p); return q && q[0] < b[2] - 1 && q[2] > b[0] + 1 && q[1] < b[3] - 1 && q[3] > b[1] + 1; }); } : () => true;
        for (const c of C) for (const r of R) if (vis(r, c)) jobs.push({ S, Z, prims, c, r, k, pw, ph, X, Y, mg, po, thd: tr && r[0] > tr[1] ? tr : null, hf: kid(Z.x, 'headerFooter') });
      }
    }
    if (!jobs.length) throw new Error('A planilha está vazia.');
    // desenho
    const fonts = {}, chars = {}, col = c => RGB(...rgb(c).map(v => v / 255)), ims = new Map(), need = async f => { const k = f.f + (f.b ? 'B' : '') + (f.i ? 'I' : ''); if (!fonts[k]) { const s = (f.b ? 'Bold' : '') + (f.i ? 'Italic' : '') || 'Regular'; fonts[k] = await pdf.embedFont((await loadFamily(f.f))[s].bytes, { subset: false }); chars[k] = new Set(fonts[k].getCharacterSet()); } return [fonts[k], chars[k]]; };
    const glyph = async (t, f) => { const s = 6, c = document.createElement('canvas'), w = wid(t, f); c.width = Math.ceil((w + 2) * s); c.height = Math.ceil(f.s * 1.5 * s); const g = c.getContext('2d'); g.scale(s, s); g.fillStyle = '#' + f.c; g.font = `${f.i ? 'italic ' : ''}${f.b ? 700 : 400} ${f.s}px "cv-${f.f}", "Segoe UI Symbol", sans-serif`; g.fillText(t, 1, f.s * 1.1); return [await pdf.embedPng(c.toDataURL('image/png')), c.width / s, c.height / s]; };
    for (let j = 0; j < jobs.length; j++) {
      const J = jobs[j], { k, pw, ph, X, Y } = J; onStep(`Página ${j + 1} de ${jobs.length}`); if (j % 3 === 0) await new Promise(r => setTimeout(r));
      const page = pdf.addPage([pw, ph]), w = (X(J.c[1] + 1) - X(J.c[0])) * k, h = (Y(J.r[1] + 1) - Y(J.r[0])) * k; let ox = J.mg('left'), oy = J.mg('top'); if (on(J.po, 'horizontalCentered')) ox += (pw - ox - J.mg('right') - w) / 2; if (on(J.po, 'verticalCentered')) oy += (ph - oy - J.mg('bottom') - h) / 2;
      const band = async (r, top) => {
        const bx = [X(J.c[0]), Y(r[0]), X(J.c[1] + 1), Y(r[1] + 1)], PX = x => ox + (x - bx[0]) * k, PY = y => ph - (top + (y - bx[1]) * k), box = (x, y, w, h) => page.pushOperators(pushGraphicsState(), moveTo(PX(x), PY(y)), lineTo(PX(x + w), PY(y)), lineTo(PX(x + w), PY(y + h)), lineTo(PX(x), PY(y + h)), closePath(), clip(), endPath()), un = () => page.pushOperators(popGraphicsState());
        box(bx[0] - 1.2, bx[1] - 1.2, bx[2] - bx[0] + 2.4, bx[3] - bx[1] + 2.4);
        for (const p of J.prims) {
          if (p.k === 'grid') { for (let c = J.c[0]; c <= J.c[1] + 1; c++) page.drawLine({ start: { x: PX(X(c)), y: PY(bx[1]) }, end: { x: PX(X(c)), y: PY(bx[3]) }, thickness: .3, color: col('BFBFBF') }); for (let q = r[0]; q <= r[1] + 1; q++) page.drawLine({ start: { x: PX(bx[0]), y: PY(Y(q)) }, end: { x: PX(bx[2]), y: PY(Y(q)) }, thickness: .3, color: col('BFBFBF') }); continue; }
          const q = bb(p); if (!q || q[0] > bx[2] + 1 || q[2] < bx[0] - 1 || q[1] > bx[3] + 1 || q[3] < bx[1] - 1) continue;
          if (p.k === 'bg') page.drawRectangle({ x: PX(p.x), y: PY(p.y + p.h), width: p.w * k, height: p.h * k, color: col(p.c) });
          else if (p.k === 'ln') page.drawLine({ start: { x: PX(p.x1), y: PY(p.y1) }, end: { x: PX(p.x2), y: PY(p.y2) }, thickness: Math.max(.12, p.w * k), color: col(p.c), ...(p.da ? { dashArray: p.da.map(v => v * k) } : {}) });
          else if (p.k === 'pg') { if (p.p.length < 2) continue; page.drawSvgPath(p.p.map((z, i) => `${i ? 'L' : 'M'}${PX(z[0]).toFixed(3)} ${(ph - PY(z[1])).toFixed(3)}`).join(' ') + (p.open ? '' : ' Z'), { x: 0, y: ph, ...(p.fill ? { color: col(p.fill.c), opacity: p.fill.a } : {}), ...(p.stroke ? { borderColor: col(p.stroke.c), borderWidth: Math.max(.12, p.lw * k), borderOpacity: p.stroke.a, ...(p.dash ? { borderDashArray: p.dash.map(v => v * k) } : {}) } : {}) }); }
          else if (p.k === 'im') { let im = ims.get(p.im); if (!im) try { ims.set(p.im, im = p.im.jpg ? await pdf.embedJpg(p.im.jpg) : await pdf.embedPng(p.im.png)); nImg++; } catch { warn.add('Uma imagem não pôde ser incluída.'); continue; } const a = p.r.reduce((s, z) => s + z.a, 0), c = p.r.reduce((q, z) => spin(q, z), [p.b[0] + p.b[2] / 2, p.b[1] + p.b[3] / 2]), t = a * Math.PI / 180, W2 = p.b[2] / 2, H2 = p.b[3] / 2, bl = [c[0] - W2 * Math.cos(t) - H2 * Math.sin(t), c[1] - W2 * Math.sin(t) + H2 * Math.cos(t)]; page.drawImage(im, { x: PX(bl[0]), y: PY(bl[1]), width: p.b[2] * k, height: p.b[3] * k, rotate: degrees(-a) }); }
          else if (p.k === 'tx') {
            const [f, set] = await need(p.f), a = p.r.reduce((s, z) => s + z.a, 0), at0 = (x, y) => { const z = p.r.reduce((q, z) => spin(q, z), [x, y]); return { x: PX(z[0]), y: PY(z[1]) }; }; if (p.cl) box(...p.cl);
            if (p.t.trim()) { if ([...p.t].every(c => set.has(c.codePointAt(0)))) page.drawText(p.t, { ...at0(p.x, p.y), size: p.f.s * k, font: f, color: col(p.f.c), rotate: degrees(-a) }); else { const [im, gw, gh] = await glyph(p.t, p.f); page.drawImage(im, { ...at0(p.x - 1, p.y + gh - p.f.s * 1.1), width: gw * k, height: gh * k, rotate: degrees(-a) }); } }
            for (const [z, d] of [[p.f.u, .12], [p.f.k, -.28]]) if (z) page.drawLine({ start: at0(p.x, p.y + p.f.s * d), end: at0(p.x + p.w, p.y + p.f.s * d), thickness: Math.max(.15, p.f.s / 16 * k), color: col(p.f.c) });
            if (p.cl) un();
          }
        }
        un();
      };
      if (J.thd) { await band(J.thd, oy); await band(J.r, oy + (Y(J.thd[1] + 1) - Y(J.thd[0])) * k); } else await band(J.r, oy);
      for (const [tag, bot] of [['oddHeader', 0], ['oddFooter', 1]]) { const t = kid(J.hf, tag)?.textContent; if (!t) continue; const now = new Date();
        for (const m of t.matchAll(/&([LCR])((?:(?!&[LCR])[\s\S])*)/g)) { const b = /&B/.test(m[2]), s = +(/&(\d{1,2})/.exec(m[2])?.[1] || 10), v = m[2].replace(/&"[^"]*"/g, '').replace(/&K[0-9A-F]{6}/gi, '').replace(/&[BIUESXYG]/g, '').replace(/&\d{1,2}/g, '').replace(/&P/g, j + 1).replace(/&N/g, jobs.length).replace(/&D/g, now.toLocaleDateString('pt-BR')).replace(/&T/g, now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })).replace(/&A/g, J.S.name).replace(/&F/g, name).replace(/&Z/g, '').replace(/&&/g, '&'), f = { f: 'carlito', s, b, c: '000000' }, [pf, set] = await need(f), ls = v.split('\n').map(q => [...q].filter(c => set.has(c.codePointAt(0))).join('')); ls.forEach((q, i) => { if (!q.trim()) return; const w = wid(q, f), x = m[1] === 'L' ? J.mg('left') : m[1] === 'R' ? pw - J.mg('right') - w : (pw - w) / 2; page.drawText(q, { x, y: bot ? J.mg('footer') + (ls.length - i - .8) * nl(f) : ph - J.mg('header') - asc(f) - i * nl(f), size: s, font: pf }); }); } }
    }
    onStep('Gravando o PDF');
    return { data: await pdf.save(), pages: jobs.length, warn: [...warn], stats: { tables: 0, images: nImg, sheets: new Set(jobs.map(j => j.S)).size } };
  }
  function bb(p) { if (p.k === 'bg') return [p.x, p.y, p.x + p.w, p.y + p.h]; if (p.k === 'ln') return [Math.min(p.x1, p.x2), Math.min(p.y1, p.y2), Math.max(p.x1, p.x2), Math.max(p.y1, p.y2)]; if (p.k === 'pg') { const x = p.p.map(q => q[0]), y = p.p.map(q => q[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; } if (p.k === 'im' || p.k === 'tx') { const b = p.k === 'im' ? p.b : [p.x, p.y - p.f.s, p.w, p.f.s * 1.3]; if (!p.r.length) return [b[0], b[1], b[0] + b[2], b[1] + b[3]]; const c = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) => p.r.reduce((q, z) => spin(q, z), [b[0] + b[2] * i, b[1] + b[3] * j])); return [Math.min(...c.map(q => q[0])), Math.min(...c.map(q => q[1])), Math.max(...c.map(q => q[0])), Math.max(...c.map(q => q[1]))]; } return null; }
  return { convert };
})();

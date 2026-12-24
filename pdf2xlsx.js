// PDF -> Excel: tabelas viram células (com cores, bordas e mesclas), quadros e
// desenhos simples viram formas editáveis e números viram números de verdade.
self.pdfToXlsx = (() => {
  const { open, analyse, rows, paragraphs, text, cluster, over, median } = pdfToDocx;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]).replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '');
  const colName = n => { let s = ''; for (n++; n; n = (n - 1) / 26 | 0) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
  const sym = t => t.replace(/[\uF0B7\uF09F]/g, '•').replace(/\uF0A7/g, '▪').replace(/\uF0FC/g, '✓').replace(/[\uF020-\uF0FF]/g, '•');
  const E = v => Math.round(v * 12700);

  // ---- valores ----
  function value(t) {
    t = t.replace(/\u00A0/g, ' ').trim(); let m;
    if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})$/.exec(t))) {
      const y = m[3].length === 2 ? 2000 + +m[3] : +m[3], d = new Date(Date.UTC(y, m[2] - 1, +m[1]));
      if (y > 1900 && d.getUTCMonth() === m[2] - 1 && d.getUTCDate() === +m[1]) return { v: d / 864e5 + 25569, f: m[3].length === 2 ? 'dd/mm/yy' : 'dd/mm/yyyy' };
      return null;
    }
    m = /^(\()?\s*(-|−|–)?\s*(R\$|US\$|\$|€)?\s*(-|−)?\s*(\d[\d.,]*)\s*(%)?\s*(-)?(\))?$/.exec(t); if (!m || !!m[1] !== !!m[8]) return null;
    const n = m[5]; let dec = 0, x;
    if (/^0\d/.test(n) || n.replace(/\D/g, '').length > 15) return null; // códigos, telefones, documentos
    if (/^\d+$/.test(n)) x = +n;
    else if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(n) || /^\d+,\d+$/.test(n)) { dec = (n.split(',')[1] || '').length; x = +n.replace(/\./g, '').replace(',', '.'); }
    else if (/^\d{1,3}(,\d{3})+\.\d+$/.test(n) || /^\d+\.\d{1,2}$/.test(n)) { dec = n.split('.')[1].length; x = +n.replace(/,/g, ''); }
    else return null;
    if (m[1] || m[2] || m[4] || m[7]) x = -x;
    const g = /^\d{1,3}[.,]\d{3}/.test(n) || m[3] ? '#,##0' : '0', f = g + (dec ? '.' + '0'.repeat(dec) : '');
    if (m[6]) return { v: +(x / 100).toFixed(dec + 4), f: f + '%' };
    return { v: x, f: m[3] ? `"${m[3]}"\\ ${f}` : f === '0' ? 'General' : f };
  }

  // ---- estilos ----
  function styles() {
    const uniq = first => { const a = [...first]; return { a, id: x => { let i = a.indexOf(x); if (i < 0) i = a.push(x) - 1; return i; } }; };
    const fonts = uniq(['<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>']), fills = uniq(['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>']), borders = uniq(['<border><left/><right/><top/><bottom/><diagonal/></border>']), xfs = uniq(['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>']), nf = uniq([]);
    const fontXml = (i, sz) => `${i.b ? '<b/>' : ''}${i.i ? '<i/>' : ''}${i.u ? '<u/>' : ''}<sz val="${sz}"/><color rgb="FF${i.c}"/>`;
    return {
      fontXml,
      id({ font, sz, fill, bd, fmt, h, v, wrap, indent }) {
        const F = font ? fonts.id(`<font>${fontXml(font, sz)}<name val="${esc(font.f)}"/></font>`) : 0, L = fill ? fills.id(`<fill><patternFill patternType="solid"><fgColor rgb="FF${fill}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
        const B = bd ? borders.id(`<border>${['left', 'right', 'top', 'bottom'].map(k => bd[k] ? `<${k} style="${bd[k][0]}"><color rgb="FF${bd[k][1]}"/></${k}>` : `<${k}/>`).join('')}<diagonal/></border>`) : 0;
        const N = !fmt || fmt === 'General' ? 0 : 164 + nf.id(fmt);
        return xfs.id(`<xf numFmtId="${N}" fontId="${F}" fillId="${L}" borderId="${B}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${h || 'general'}" vertical="${v || 'bottom'}"${wrap ? ' wrapText="1"' : ''}${indent ? ` indent="${indent}"` : ''}/></xf>`);
      },
      xml: () => `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${nf.a.length ? `<numFmts count="${nf.a.length}">${nf.a.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${esc(f)}"/>`).join('')}</numFmts>` : ''}<fonts count="${fonts.a.length}">${fonts.a.join('')}</fonts><fills count="${fills.a.length}">${fills.a.join('')}</fills><borders count="${borders.a.length}">${borders.a.join('')}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.a.length}">${xfs.a.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    };
  }

  // ---- uma aba ----
  function sheet(pages, st, opt, stats, k) {
    // várias páginas numa aba: empilha tudo numa folha comprida
    let off = 0; const T = [], loose = [], shapes = [], pics = [], rules = [], breaks = [];
    for (const p of pages) {
      const d = off - (pages.length > 1 ? p.cut[0] : 0), mv = b => [b[0], b[1] + d, b[2], b[3] + d];
      for (const t of p.T) T.push({ ...t, ys: t.ys.map(y => y + d), b: mv(t.b), cells: t.cells.map(c => ({ ...c, b: mv(c.b), dy: d })) });
      for (const r of p.rs) loose.push({ ...r, y: r.y + d, top: r.top + d, bot: r.bot + d });
      for (const s of p.shapes) shapes.push({ ...s, b: mv(s.b), d }); for (const q of p.pics) pics.push({ ...q, b: mv(q.b) }); for (const l of p.rules) rules.push({ ...l, y: l.y + d });
      off = d + p.cut[1] + 10; breaks.push(off - 5);
    }
    // tabela de uma ou duas caixas com texto corrido vira caixa de texto
    for (const t of [...T]) if (t.cells.length <= 2 && t.cells.every(c => rows(c.items).length > 2 || t.cells.length === 1)) {
      T.splice(T.indexOf(t), 1);
      for (const c of t.cells) { const l = Object.values(c.bd).find(x => x && !x.g); shapes.push({ kind: 'rect', b: c.b, fill: c.fill, stroke: l?.c, lw: l?.w || .5, a: 1, i: -1, items: c.items, d: c.dy }); }
    }
    const all = [...T.map(t => t.b), ...loose.map(r => [r.x0, r.top, r.x1, r.bot]), ...shapes.map(s => s.b), ...pics.map(p => p.b)];
    if (!all.length) all.push([0, 0, 100, 20]);
    const X0 = Math.min(...all.map(b => b[0])), Y0 = Math.min(...all.map(b => b[1])), X1 = Math.max(...all.map(b => b[2])), Y1 = Math.max(...all.map(b => b[3]));

    // colunas e linhas da grade
    const inT = y => T.some(t => y > t.b[1] - 1 && y < t.b[3] + 1);
    let xs = cluster(T.flatMap(t => t.xs), 2.2), ys = cluster(T.flatMap(t => t.ys), 1.8);
    const free = loose.filter(r => !inT((r.top + r.bot) / 2)), groups = [];
    for (const r of free) { const g = groups.at(-1); if (g && r.segs.length > 1 && r.top - g.at(-1).bot < r.size * 1.6 && g.at(-1).segs.length > 1) g.push(r); else groups.push([r]); }
    const add = (a, v, t) => { if (!a.some(q => Math.abs(q - v) < t)) { a.push(v); a.sort((p, q) => p - q); } };
    for (const g of groups) if (g.length > 1) { // tabela sem linhas: as colunas são os espaços vazios
      const spans = g.flatMap(r => r.segs.map(s => [s[0].x, s.at(-1).x + s.at(-1).w])).sort((a, b) => a[0] - b[0]), bl = [];
      for (const s of spans) { const l = bl.at(-1); if (l && s[0] <= l[1] + 3) l[1] = Math.max(l[1], s[1]); else bl.push([...s]); }
      if (bl.length > 1) bl.forEach((b, i) => add(xs, i ? Math.max(bl[i - 1][1] + 1, Math.min(b[0] - 2, (bl[i - 1][1] + b[0]) / 2)) : b[0] - 2, 5)); 
    }
    if (!xs.length || X0 < xs[0] - 4) xs.unshift(X0 - 1); if (X1 > xs.at(-1) + 4 || xs.length < 2) xs.push(X1 + 2);
    free.forEach((r, i) => { const p = free[i - 1]; if (p && r.top - p.bot > 5) add(ys, p.bot + .5, 3); add(ys, r.top, 3); if (i === free.length - 1) add(ys, r.bot + .5, 3); });
    if (!ys.length || Y0 < ys[0] - 3) ys.unshift(Y0 - .5); if (Y1 > ys.at(-1) + 3 || ys.length < 2) ys.push(Y1 + 1);
    const used = (a, b, x) => x ? T.some(t => t.cells.some(c => over(c.b[0], c.b[2], a, b) > 3 && c.cs === 1)) || (!shapes.length && !pics.length) : inT((a + b) / 2) || free.some(r => over(r.top, r.bot, a, b) > 3);
    const fillGaps = (a, step, x) => a.flatMap((v, i) => { const n = a[i + 1]; if (n == null || (n - v) * k < step * 1.9 || used(v, n, x)) return [v]; const c = Math.round((n - v) * k / step); return Array.from({ length: c }, (_, j) => v + (n - v) * j / c); });
    xs = fillGaps(xs, 48, true); ys = fillGaps(ys, 18, false);
    const nC = xs.length - 1, nR = ys.length - 1, find = (a, v) => { let i = 0; while (i < a.length - 2 && v >= a[i + 1]) i++; return i; }, snap = (a, v) => a.reduce((b, q, i) => Math.abs(q - v) < Math.abs(a[b] - v) ? i : b, 0);

    // células
    const grid = Array.from({ length: nR }, () => Array(nC).fill(null)), merges = [];
    const bs = l => l && !l.g ? [l.w * k < 1.15 ? 'thin' : l.w * k < 2.4 ? 'medium' : 'thick', l.c] : null, sz = i => Math.max(4, Math.floor(i.size * k * 2 + .3) / 2);
    const fillCell = (its, ps) => { // texto com vários estilos na mesma célula
      const runs = []; ps.forEach((p, n) => { if (n) runs.length ? runs.at(-1).t += '\n' : 0; if (p.label) runs.push({ i: p.label.it, t: sym(p.label.t) + ' ' }); p.rows.forEach((r, j) => { r.segs.forEach((s, q) => { if (q) runs.at(-1).t += '   '; s.forEach(i => runs.push({ i, t: sym(i.t) })); }); if (j < p.rows.length - 1 && !/\s$/.test(runs.at(-1).t)) runs.at(-1).t += ' '; }); if (runs.length) runs.at(-1).t = runs.at(-1).t.replace(/ +$/, ''); });
      const out = []; for (const r of runs) { const l = out.at(-1); if (l && ['f', 'b', 'i', 'c', 'size', 'u'].every(q => l.i[q] === r.i[q])) l.t += r.t; else if (l && !r.t.trim()) l.t += r.t; else out.push({ ...r }); }
      return out;
    };
    for (const t of T) for (const c of t.cells) {
      const c0 = Math.min(nC - 1, snap(xs, c.b[0])); let c1 = Math.max(c0 + 1, snap(xs, c.b[2])), r0 = Math.min(nR - 1, snap(ys, c.b[1])), r1 = Math.max(r0 + 1, snap(ys, c.b[3])); if (grid[r0]?.[c0]) continue;
      for (let r = r0; r < r1; r++) for (let q = c0; q < c1; q++) if (grid[r][q]) { if (r === r0) c1 = q; else r1 = r; } // mesclas nunca se sobrepõem
      const cell = { fill: c.fill, bd: {}, w: c.b[2] - c.b[0] }, pale = i => /^([E-F][0-9A-F]){3}$/.test(i.c), seen = !c.fill && c.items.some(i => i.t.trim() && !pale(i)) ? c.items.filter(i => !pale(i)) : c.items, rs = rows(seen).filter(r => text(r).trim()); // texto branco em fundo branco não aparece no PDF
      if (rs.length) {
        const cl = c.b[0] + 1, cr = c.b[2] - 1, ps = paragraphs(rs, cl, cr, { just: false }); cell.runs = fillCell(c.items, ps);
        const a = Math.min(...rs.map(r => r.x0)) - c.b[0], b = c.b[2] - Math.max(...rs.map(r => r.x1)), up = rs[0].top + c.dy - c.b[1], dn = c.b[3] - rs.at(-1).bot - c.dy;
        cell.h = ps.length === 1 && c.al ? c.al : rs.every(r => Math.abs((r.x0 - c.b[0]) - (c.b[2] - r.x1)) < Math.max(2.5, cell.w * .05)) ? 'center' : b < 5 && a > b * 2 + 3 ? 'right' : 'left';
        if (cell.h !== 'center' && Math.abs(a - b) < 1.6 && cell.w < 60) cell.h = 'center';
        if (cell.h === 'left') cell.indent = Math.max(0, Math.round((a - 2) * k / 7)); if (cell.h === 'right') cell.indent = Math.max(0, Math.round((b - 2) * k / 7));
        cell.v = Math.abs(up - dn) < Math.max(3, (up + dn) * .3) ? 'center' : dn < up ? 'bottom' : 'top'; cell.wrap = rs.length > 1;
      }
      for (let r = r0; r < r1; r++) for (let q = c0; q < c1; q++) if (grid[r] && q < nC) grid[r][q] = r === r0 && q === c0 ? cell : { fill: c.fill, bd: {}, part: cell };
      for (let r = r0; r < r1; r++) for (const [q, side] of [[c0, 'left'], [c1 - 1, 'right']]) { const l = bs(c.bd[side]); if (l) grid[r][q].bd[side] = l; }
      for (let q = c0; q < c1; q++) for (const [r, side] of [[r0, 'top'], [r1 - 1, 'bottom']]) { const l = bs(c.bd[side]); if (l) grid[r][q].bd[side] = l; }
      if (r1 - r0 > 1 || c1 - c0 > 1) merges.push(`${colName(c0)}${r0 + 1}:${colName(c1 - 1)}${r1}`);
    }
    for (const r of loose) {
      const ri = find(ys, (r.top + r.bot) / 2), alone = !inT((r.top + r.bot) / 2) && r.segs.length === 1, mid = (r.x0 + r.x1) / 2;
      if (alone && nC > 1 && Math.abs(mid - (X0 + X1) / 2) < 5 && r.x0 - X0 > 12 && grid[ri].every(q => !q)) { grid[ri][0] = { bd: {}, runs: fillCell(0, [{ rows: [r] }]), h: 'center', v: 'center' }; merges.push(`A${ri + 1}:${colName(nC - 1)}${ri + 1}`); for (let q = 1; q < nC; q++) grid[ri][q] = { bd: {}, part: 1 }; continue; }
      for (const s of r.segs) {
        const x = s[0].x, e = s.at(-1).x + s.at(-1).w; let c = find(xs, x + 1.5); if (c < nC - 1 && xs[c + 1] - x < 3) c++;
        const wide = e <= xs[c + 1] + 1, right = wide && xs[c + 1] - e < 5 && x - xs[c] > (xs[c + 1] - e) * 2 + 4;
        const n = { bd: {}, runs: fillCell(0, [{ rows: [{ segs: [s] }] }]), h: right ? 'right' : 'left', v: 'center', w: xs[c + 1] - xs[c], indent: right ? 0 : Math.max(0, Math.floor((x - xs[c] - 3) * k / 7 + .1)) }, o = grid[ri][c];
        if (!o) grid[ri][c] = n; else if (o.runs) { o.runs.at(-1).t += '\n'; o.runs.push(...n.runs); o.wrap = true; } else if (!o.part) Object.assign(o, { ...n, bd: o.bd });
      }
    }
    // valores numéricos e somas
    const V = grid.map(r => r.map(c => { if (!c?.runs) return null; const t = c.runs.map(q => q.t).join(''); if (opt.values && c.runs.length === 1) { const v = value(t); if (v) { c.val = v.v; c.fmt = v.f; return v.v; } } return null; }));
    if (opt.values) for (let r = 2; r < nR; r++) if (grid[r].some(c => c?.runs && /^\s*(sub)?total\b|^\s*soma\b/i.test(c.runs[0].t))) for (let c = 0; c < nC; c++) {
      const v = V[r][c]; if (v == null || /dd/.test(grid[r][c].fmt)) continue; let a = r - 1, sum = 0, n = 0;
      while (a >= 0 && V[a][c] != null && !grid[a][c].f) { sum += V[a][c]; n++; a--; if (n > 1 && Math.abs(sum - v) < 1e-6 && (a < 0 || V[a][c] == null)) { grid[r][c].f = `SUM(${colName(c)}${a + 2}:${colName(c)}${r})`; stats.sums++; break; } }
    }
    let xml = '';
    grid.forEach((row, r) => {
      const h = Math.min(409, (ys[r + 1] - ys[r]) * k);
      xml += `<row r="${r + 1}" ht="${h.toFixed(2)}" customHeight="1">`;
      row.forEach((c, q) => {
        if (!c) return; const ref = colName(q) + (r + 1), i = c.runs?.[0].i, S = { font: i, sz: i && sz(i), fill: c.fill, bd: Object.keys(c.bd).length ? c.bd : null, fmt: c.fmt, h: c.h, v: c.v, wrap: c.wrap, indent: Math.min(15, c.indent || 0) }, s = st.id(S);
        if (c.val != null) xml += `<c r="${ref}" s="${s}">${c.f ? `<f>${c.f}</f>` : ''}<v>${c.val}</v></c>`;
        else if (c.runs) { stats.cells++; xml += `<c r="${ref}" s="${s}" t="inlineStr"><is>${c.runs.length === 1 ? `<t xml:space="preserve">${esc(c.runs[0].t)}</t>` : c.runs.map(q => `<r><rPr>${st.fontXml(q.i, sz(q.i))}<rFont val="${esc(q.i.f)}"/></rPr><t xml:space="preserve">${esc(q.t)}</t></r>`).join('')}</is></c>`; }
        else xml += `<c r="${ref}" s="${s}"/>`;
      });
      xml += '</row>';
    });

    // formas e imagens, presas à célula onde começam
    const px = xs.slice(1).map((x, i) => Math.max(2, Math.round((x - xs[i]) * k * 96 / 72))), media = []; let dr = '', id = 1;
    const at = (x, y) => { const c = Math.max(0, find(xs, x)), r = Math.max(0, find(ys, y)); return `<xdr:from><xdr:col>${c}</xdr:col><xdr:colOff>${Math.max(0, E((x - xs[c]) / (xs[c + 1] - xs[c]) * px[c] * .75))}</xdr:colOff><xdr:row>${r}</xdr:row><xdr:rowOff>${Math.max(0, E((y - ys[r]) * k))}</xdr:rowOff></xdr:from>`; };
    const objs = [...shapes, ...pics.map(p => ({ ...p, pic: p.pic, i: p.im?.i ?? 1e8 })), ...rules.filter(l => !inT(l.y)).map(l => ({ kind: 'line', b: [l.x0, l.y, l.x1, l.y], stroke: l.c, lw: l.w, i: 0, items: [] }))].sort((a, b) => a.i - b.i);
    for (const o of objs) {
      const [x0, y0, x1, y1] = o.b, w = (x1 - x0) * k, h = (y1 - y0) * k, n = ++id, ext = `cx="${E(w)}" cy="${E(h)}"`, xf = `<a:xfrm><a:off x="0" y="0"/><a:ext ${ext}/></a:xfrm>`;
      dr += `<xdr:oneCellAnchor>${at(x0, y0)}<xdr:ext ${ext}/>`;
      if (o.pic) { media.push(o.pic); stats.images++; dr += `<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${n}" name="Imagem ${n}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId${media.length}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr>${xf}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic>`; }
      else {
        stats.shapes++; const P = v => Math.round(v * 1000), pts = o.kind === 'poly' ? o.pts.filter((p, i, a) => !i || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > .3).map(p => [P((p[0] - x0) * k), P((p[1] + (o.d || 0) - y0) * k)]) : null;
        const geom = pts ? `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="${P(w)}" h="${P(h)}">${pts.map((p, i) => `<a:${i ? 'lnTo' : 'moveTo'}><a:pt x="${p[0]}" y="${p[1]}"/></a:${i ? 'lnTo' : 'moveTo'}>`).join('')}<a:close/></a:path></a:pathLst></a:custGeom>` : `<a:prstGeom prst="${o.kind}"><a:avLst/></a:prstGeom>`;
        const fill = o.fill ? `<a:solidFill><a:srgbClr val="${o.fill}">${o.a < .99 ? `<a:alpha val="${Math.round(o.a * 100000)}"/>` : ''}</a:srgbClr></a:solidFill>` : '<a:noFill/>', ln = o.stroke ? `<a:ln w="${E(Math.max(.5, o.lw * k))}"><a:solidFill><a:srgbClr val="${o.stroke}"/></a:solidFill></a:ln>` : '<a:ln><a:noFill/></a:ln>';
        dr += `<xdr:sp macro="" textlink=""><xdr:nvSpPr><xdr:cNvPr id="${n}" name="${o.items.length ? 'Caixa' : 'Forma'} ${n}"/><xdr:cNvSpPr/></xdr:nvSpPr><xdr:spPr>${xf}${geom}${fill}${ln}</xdr:spPr>${body(o, k, sz)}</xdr:sp>`;
      }
      dr += '<xdr:clientData/></xdr:oneCellAnchor>';
    }
    const W = pages[0].W, H = pages[0].H, brk = breaks.slice(0, -1).map(y => find(ys, y) + 1).filter((v, i, a) => v > 0 && a.indexOf(v) === i);
    const inch = v => Math.max(.1, Math.min(2, v / 72)).toFixed(2), paper = Math.abs(Math.max(W, H) - 792) < 4 ? 1 : Math.abs(Math.max(W, H) - 1008) < 4 ? 5 : Math.abs(Math.max(W, H) - 1191) < 6 ? 8 : 9;
    return {
      media, drawing: dr,
      xml: `<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" workbookViewId="0" zoomScale="${xs.at(-1) * k > 1500 ? 60 : 85}"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${px.map((p, i) => `<col min="${i + 1}" max="${i + 1}" width="${(p / 7).toFixed(4)}" customWidth="1"/>`).join('')}</cols><sheetData>${xml}</sheetData>${merges.length ? `<mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}<pageMargins left="${inch(X0)}" right="${inch(W - X1)}" top="${inch(pages[0].cut[0])}" bottom="${inch(H - pages[0].cut[1])}" header="0" footer="0"/><pageSetup paperSize="${paper}" orientation="${W > H ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="${pages.length > 1 ? 0 : 1}"/>${brk.length ? `<rowBreaks count="${brk.length}" manualBreakCount="${brk.length}">${brk.map(b => `<brk id="${b}" max="16383" man="1"/>`).join('')}</rowBreaks>` : ''}`,
    };
  }

  // texto dentro de uma forma, na posição original
  function body(o, k, sz) {
    const d = o.d || 0, y0 = o.b[1] - d, rs = rows(o.items).filter(r => text(r).trim());
    if (!rs.length) return '<xdr:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="pt-BR"/></a:p></xdr:txBody>';
    const tiny = o.kind === 'poly', L = Math.min(...rs.map(r => r.x0)), R = o.b[2] - Math.min(3, Math.max(0, L - o.b[0]));
    const ps = paragraphs(rs, L, Math.max(R, L + 5), { just: false }); let y = null;
    const run = (i, t) => (t = sym(t)) ? `<a:r><a:rPr lang="pt-BR" sz="${Math.round(sz(i) * 100)}" b="${i.b ? 1 : 0}" i="${i.i ? 1 : 0}"${i.u ? ' u="sng"' : ''}><a:solidFill><a:srgbClr val="${i.c}"/></a:solidFill><a:latin typeface="${esc(i.f)}"/><a:cs typeface="${esc(i.f)}"/></a:rPr><a:t>${esc(t)}</a:t></a:r>` : '';
    const xml = ps.map(p => {
      const bef = y == null ? 0 : Math.max(0, p.top - y); y = p.top + (p.pitch ? p.rows.length * p.pitch : p.size * p.nat);
      let s = p.label ? run(p.label.it, sym(p.label.t) + ' ') : '';
      p.rows.forEach((r, n) => { r.segs.forEach((g, q) => { if (q) { const z = r.segs[q - 1].at(-1); s += run(z, ' '.repeat(Math.max(2, Math.round((g[0].x - z.x - z.w) / (z.size * .23))))); } g.forEach((i, w) => s += run(i, n < p.rows.length - 1 && q === r.segs.length - 1 && w === g.length - 1 ? i.t.replace(/\s+$/, '') + ' ' : i.t)); }); });
      const al = { center: 'ctr', right: 'r', both: 'just' }[p.align] || 'l', pc = p.pitch ? Math.round(Math.max(.7, Math.min(2.5, p.pitch / (p.size * p.nat))) * 100000) : 100000;
      return `<a:p><a:pPr algn="${tiny ? 'l' : al}"${al === 'l' && p.left > 1.5 && !p.label ? ` marL="${E(p.left * k)}"` : ''}><a:lnSpc><a:spcPct val="${pc}"/></a:lnSpc><a:spcBef><a:spcPts val="${Math.min(158400, Math.round(bef * k * 100))}"/></a:spcBef></a:pPr>${s}</a:p>`;
    }).join('');
    return `<xdr:txBody><a:bodyPr wrap="${tiny || (rs.length === 1 && ps[0].align !== 'center') ? 'none' : 'square'}" lIns="${E(Math.max(0, L - o.b[0]) * k)}" tIns="${E(Math.max(0, rs[0].top - y0) * k)}" rIns="${tiny ? 0 : E(Math.max(0, o.b[2] - R - 1) * k)}" bIns="0" anchor="t" vertOverflow="overflow" horzOverflow="overflow"/><a:lstStyle/>${xml}</xdr:txBody>`;
  }

  async function convert(buf, name, opt, onStep = () => {}) {
    const state = { warn: new Set(), ocr: 0 }, pdf = await open(buf, opt), pages = [];
    try {
      for (let n = 1; n <= pdf.numPages; n++) {
        const lab = s => onStep(`Página ${n} de ${pdf.numPages}${s ? ': ' + s : ''}`); lab();
        const page = await pdf.getPage(n), p = await analyse(page, { ...opt, sheet: true }, state, lab); page.cleanup();
        const b = [...p.T.map(t => t.b), ...p.rs.map(r => [r.x0, r.top, r.x1, r.bot]), ...p.shapes.map(s => s.b), ...p.pics.map(q => q.b)];
        p.cut = b.length ? [Math.min(...b.map(q => q[1])), Math.max(...b.map(q => q[3]))] : [0, 20]; pages.push(p); await new Promise(r => setTimeout(r));
      }
    } finally { await state.worker?.terminate(); await pdf.destroy(); }
    onStep('Montando a planilha');
    const sizes = pages.flatMap(p => [...p.rs.flatMap(r => r.items), ...p.T.flatMap(t => t.cells.flatMap(c => c.items)), ...p.shapes.flatMap(s => s.items)]).filter(i => i.t.trim()).map(i => i.size);
    if (!sizes.length && !pages.some(p => p.pics.length)) throw new Error('Não encontrei texto nem tabelas neste PDF.');
    const k = Math.max(1, Math.min(2.2, 11 / (median(sizes) || 11))), st = styles(), stats = { cells: 0, tables: pages.reduce((n, p) => n + p.T.filter(t => t.cells.length > 2).length, 0), shapes: 0, images: 0, sums: 0, ocr: state.ocr, sheets: 0 };
    const groups = opt.one ? [pages] : pages.map(p => [p]), S = groups.map(g => sheet(g, st, opt, stats, k)); stats.sheets = S.length;
    const zip = new JSZip(), X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', T = 'http://schemas.openxmlformats.org/', D = T + 'officeDocument/2006/relationships', PK = T + 'package/2006/', M = T + 'spreadsheetml/2006/main', CT = 'application/vnd.openxmlformats-officedocument.'; let pic = 0;
    S.forEach((s, i) => {
      const n = i + 1; zip.file(`xl/worksheets/sheet${n}.xml`, `${X}<worksheet xmlns="${M}" xmlns:r="${D}">${s.xml}${s.drawing ? '<drawing r:id="rId1"/>' : ''}</worksheet>`);
      if (!s.drawing) return;
      zip.file(`xl/worksheets/_rels/sheet${n}.xml.rels`, `${X}<Relationships xmlns="${PK}relationships"><Relationship Id="rId1" Type="${D}/drawing" Target="../drawings/drawing${n}.xml"/></Relationships>`);
      zip.file(`xl/drawings/drawing${n}.xml`, `${X}<xdr:wsDr xmlns:xdr="${T}drawingml/2006/spreadsheetDrawing" xmlns:a="${T}drawingml/2006/main" xmlns:r="${D}">${s.drawing}</xdr:wsDr>`);
      if (s.media.length) zip.file(`xl/drawings/_rels/drawing${n}.xml.rels`, `${X}<Relationships xmlns="${PK}relationships">${s.media.map((m, j) => { const f = `image${++pic}.${m.ext}`; zip.file('xl/media/' + f, m.bytes); return `<Relationship Id="rId${j + 1}" Type="${D}/image" Target="../media/${f}"/>`; }).join('')}</Relationships>`);
    });
    zip.file('xl/styles.xml', X + st.xml());
    zip.file('xl/workbook.xml', `${X}<workbook xmlns="${M}" xmlns:r="${D}"><sheets>${S.map((_, i) => `<sheet name="${opt.one ? 'Planilha' : 'Página ' + (i + 1)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`);
    zip.file('xl/_rels/workbook.xml.rels', `${X}<Relationships xmlns="${PK}relationships">${S.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${D}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${S.length + 1}" Type="${D}/styles" Target="styles.xml"/></Relationships>`);
    zip.file('_rels/.rels', `${X}<Relationships xmlns="${PK}relationships"><Relationship Id="rId1" Type="${D}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
    zip.file('[Content_Types].xml', `${X}<Types xmlns="${PK}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/xl/workbook.xml" ContentType="${CT}spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${CT}spreadsheetml.styles+xml"/>${S.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${CT}spreadsheetml.worksheet+xml"/>${s.drawing ? `<Override PartName="/xl/drawings/drawing${i + 1}.xml" ContentType="${CT}drawing+xml"/>` : ''}`).join('')}</Types>`);
    if (state.ocr) state.warn.add('O texto das páginas digitalizadas foi reconhecido automaticamente: confira os números um a um.');
    if (!stats.tables) state.warn.add('Não encontrei tabelas com linhas neste PDF. O texto foi distribuído nas células pela posição.');
    if (stats.sums) state.warn.add(stats.sums === 1 ? 'O total bate com a soma da coluna, então foi recriado como fórmula.' : `${stats.sums} totais batem com a soma da coluna, então foram recriados como fórmulas.`);
    return { data: await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }), pages: pages.length, warn: [...state.warn], stats };
  }
  return { convert };
})();

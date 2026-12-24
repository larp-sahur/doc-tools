// Word -> PDF: docx-preview monta o documento na página, e cada trecho de texto,
// borda e imagem é redesenhado no PDF na mesma posição (texto real, não foto).
self.docxToPdf = (() => {
  const PT = 0.75; // px -> pt
  const FAMILY = [
    [/calibri|carlito|aptos|candara|corbel|segoe|lato|open sans/i, 'carlito'],
    [/cambria|caladea/i, 'caladea'],
    [/courier|consolas|mono|menlo|lucida console/i, 'mono'],
    [/sans/i, 'sans'],
    [/times|georgia|garamond|book antiqua|palatino|serif|century|baskerville|minion/i, 'serif'],
  ];
  const familyOf = css => {
    const first = (css || '').split(',')[0];
    for (const [re, k] of FAMILY) if (re.test(first)) return k;
    return 'sans';
  };
  const loadScript = src => new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => no(new Error('Não foi possível carregar ' + src));
    document.head.append(s);
  });
  const STYLE = { Regular: ['400', 'normal'], Bold: ['700', 'normal'], Italic: ['400', 'italic'], BoldItalic: ['700', 'italic'] };
  const bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const loaded = {};
  const loadFamily = k => loaded[k] ??= (async () => {
    await loadScript(`font-${k}.js`);
    const fam = self.FONTS[k];
    for (const [s, [weight, style]] of Object.entries(STYLE)) {
      fam[s].bytes = bytes(fam[s].b64);
      const face = new FontFace('cv-' + k, fam[s].bytes.buffer.slice(0), { weight, style });
      await face.load(); document.fonts.add(face);
    }
    return fam;
  })();

  // ---- ajustes no XML antes de montar o documento ----
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const all = (n, t) => [...n.getElementsByTagNameNS(W, t)];
  const att = (n, a) => n?.getAttributeNS(W, a) ?? null;
  async function prepare(buf) {
    let zip;
    try { zip = await JSZip.loadAsync(buf); } catch { throw new Error('Este arquivo não abre como DOCX. Se for um .doc antigo ou tiver senha, salve-o de novo como .docx no Word.'); }
    if (!zip.file('word/document.xml')) throw new Error('Este arquivo não é um documento do Word (.docx).');
    const edit = async (path, fn) => {
      const f = zip.file(path); if (!f) return;
      const doc = new DOMParser().parseFromString(await f.async('string'), 'application/xml');
      fn(doc); zip.file(path, new XMLSerializer().serializeToString(doc));
    };
    const mk = (d, t, attrs = {}, text) => {
      const e = d.createElementNS(W, 'w:' + t);
      for (const k in attrs) e.setAttributeNS(W, 'w:' + k, attrs[k]);
      if (text != null) e.textContent = text;
      return e;
    };
    const unwrapSimple = d => all(d, 'fldSimple').forEach(f => {
      const tok = token(att(f, 'instr'));
      if (tok) { const t = all(f, 't'); if (t[0]) { t.forEach(x => x.textContent = ''); t[0].textContent = tok; } else { const r = mk(d, 'r'); r.append(mk(d, 't', {}, tok)); f.append(r); } }
      while (f.firstChild) f.parentNode.insertBefore(f.firstChild, f);
      f.remove();
    });
    const token = s => /^\s*PAGE\b/i.test(s || '') ? '\uE001' : /^\s*(NUMPAGES|SECTIONPAGES)\b/i.test(s || '') ? '\uE002' : null;
    let title = false, normal = null;
    const kids = (n, t) => [...n.children].filter(c => c.localName === t);
    const prOf = (d, n, t) => kids(n, t)[0] || (n.prepend(mk(d, t)), n.firstElementChild);
    const styled = d => { // o que o Word deduz sozinho passa a estar escrito no XML
      if (normal) for (const p of all(d, 'p')) { const pr = prOf(d, p, 'pPr'); if (!kids(pr, 'pStyle')[0]) pr.prepend(mk(d, 'pStyle', { val: normal })); }
      for (const t of all(d, 'tbl')) {
        const look = all(kids(t, 'tblPr')[0] || t, 'tblLook')[0]; if (!look) continue;
        const v = parseInt(att(look, 'val') || '0', 16), on = (a, bit) => { const x = att(look, a); return x !== null && x !== '' ? x === '1' || x === 'true' : !!(v & bit); };
        const fr = on('firstRow', 32), lr = on('lastRow', 64), fc = on('firstColumn', 128), lc = on('lastColumn', 256), nh = on('noHBand', 512), nv = on('noVBand', 1024);
        const trs = kids(t, 'tr');
        trs.forEach((tr, i) => {
          const F = fr && !i, Z = lr && i === trs.length - 1 && i > 0, band = !F && !Z && !nh, odd = (i - (fr ? 1 : 0)) % 2 === 0, b = x => x ? '1' : '0';
          const pr = prOf(d, tr, 'trPr'); if (!kids(pr, 'cnfStyle')[0]) pr.append(mk(d, 'cnfStyle', { val: b(F) + b(Z) + '0000' + b(band && odd) + b(band && !odd) + '0000' }));
          const tcs = kids(tr, 'tc');
          tcs.forEach((tc, j) => { const A = fc && !j, B = lc && j === tcs.length - 1, vb = !A && !B && !nv, o = (j - (fc ? 1 : 0)) % 2 === 0, q = prOf(d, tc, 'tcPr'); if (!kids(q, 'cnfStyle')[0]) q.append(mk(d, 'cnfStyle', { val: '00' + b(A) + b(B) + b(vb && o) + b(vb && !o) + '000000' })); });
        });
      }
    };
    await edit('word/styles.xml', d => { normal = att(all(d, 'style').find(x => att(x, 'type') === 'paragraph' && ['1', 'true'].includes(att(x, 'default'))), 'styleId'); });
    await edit('word/document.xml', d => {
      all(d, 'lastRenderedPageBreak').forEach(e => e.remove());
      unwrapSimple(d); styled(d);
      const secs = all(d, 'sectPr').filter(s => s.parentNode.localName !== 'sectPrChange');
      const refs = {}; // seção sem cabeçalho próprio herda o da anterior
      for (const s of secs) for (const t of ['headerReference', 'footerReference']) for (const k of ['default', 'first']) {
        const own = kids(s, t).find(x => att(x, 'type') === k);
        if (own) refs[t + k] = own; else if (refs[t + k]) s.prepend(refs[t + k].cloneNode(true));
      }
      secs.forEach((s, i) => {
        if (all(s, 'titlePg').some(t => !['0', 'false'].includes(att(t, 'val')))) title = true;
        [...all(s, 'headerReference'), ...all(s, 'footerReference')].forEach(r => att(r, 'type') === 'even' && r.remove());
        const next = secs[i + 1];
        if (next && s.parentNode.localName === 'pPr' && att(all(next, 'type')[0], 'val') !== 'continuous') {
          const p = s.parentNode.parentNode, r = mk(d, 'r');
          if (!all(p, 'br').some(b => att(b, 'type') === 'page')) { r.append(mk(d, 'br', { type: 'page' })); p.append(r); }
        }
      });
    });
    for (const path of Object.keys(zip.files).filter(p => /^word\/(header|footer)\d*\.xml$/.test(p))) await edit(path, d => {
      unwrapSimple(d); styled(d);
      for (const p of all(d, 'p')) {
        let instr = '', state = 0, done = false, last = null;
        for (const r of all(p, 'r')) {
          const fc = all(r, 'fldChar')[0], type = att(fc, 'fldCharType');
          if (type === 'begin') { instr = ''; state = 1; done = false; }
          else if (type === 'separate') state = 2;
          else if (type === 'end') {
            const tok = token(instr);
            if (tok && !done) { const n = mk(d, 'r'); const pr = all(last || r, 'rPr')[0]; if (pr) n.append(pr.cloneNode(true)); n.append(mk(d, 't', {}, tok)); r.after(n); }
            state = 0;
          } else if (state === 1) { instr += all(r, 'instrText').map(x => x.textContent).join(''); last = r; }
          else if (state === 2) { const tok = token(instr); if (tok) all(r, 't').forEach(t => { t.textContent = done ? '' : tok; done = true; }); }
        }
      }
    });
    // estilos com "não adicionar espaço entre parágrafos do mesmo estilo"
    const ctx = new Set();
    await edit('word/styles.xml', d => {
      const by = {}; all(d, 'style').forEach(s => by[att(s, 'styleId')] = s);
      const has = (id, n = 0) => { const s = by[id]; if (!s || n > 12) return false; const c = all(s, 'contextualSpacing')[0]; return c ? !['0', 'false'].includes(att(c, 'val')) : has(att(all(s, 'basedOn')[0], 'val'), n + 1); };
      for (const id in by) if (has(id)) ctx.add(id);
    });
    const first = await zip.generateAsync({ type: 'uint8array' });
    let second = null;
    if (title) { // cabeçalho das páginas seguintes, quando a primeira é diferente
      await edit('word/document.xml', d => all(d, 'titlePg').forEach(t => t.remove()));
      second = await zip.generateAsync({ type: 'uint8array' });
    }
    return { first, second, ctx };
  }

  // ---- montagem fora da tela ----
  const SYM = { 0xB7: '•', 0xA7: '▪', 0xA8: '□', 0x6E: '■', 0x6C: '●', 0x71: '□', 0xD8: '►', 0xFC: '✓', 0x76: '◆', 0x75: '◆', 0xE0: '→', 0x2D: '–', 0x9F: '•' };
  const fixSym = t => t.replace(/[\uF020-\uF0FF]/g, c => SYM[c.charCodeAt(0) & 255] || '•');
  const roman = n => { let r = ''; for (const [v, s] of [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]) while (n >= v) { r += s; n -= v; } return r; };
  const alpha = n => String.fromCharCode(97 + (n - 1) % 26).repeat(Math.ceil(n / 26));
  const count = (n, f) => f === 'lower-alpha' ? alpha(n) : f === 'upper-alpha' ? alpha(n).toUpperCase() : f === 'lower-roman' ? roman(n) : f === 'upper-roman' ? roman(n).toUpperCase() : f === 'decimal-leading-zero' ? String(n).padStart(2, '0') : f === 'none' ? '' : String(n);
  const wait = ms => new Promise(r => setTimeout(r, ms));

  async function mount(data, ctx) {
    const host = document.createElement('div');
    host.className = 'cv-host'; host.lang = 'pt-BR';
    const css = document.createElement('div'), body = document.createElement('div');
    host.append(css, body); document.body.append(host);
    await docx.renderAsync(data, body, css, { ignoreLastRenderedPageBreak: false, experimental: true, useBase64URL: true, ignoreFonts: true, renderAltChunks: false });
    // entrelinha do Word = múltiplo da altura natural da fonte
    const fixLine = st => {
      const v = st.lineHeight; let m;
      if (/^[\d.]+$/.test(v)) st.lineHeight = `calc(${v} * var(--nl, 1.2))`;
      else if ((m = /calc\(100% \+ ([\d.]+)pt\)/.exec(v))) st.lineHeight = `max(calc(1em * var(--nl, 1.2)), ${m[1]}pt)`;
    };
    for (const s of css.querySelectorAll('style')) for (const r of s.sheet?.cssRules || []) if (r.style?.lineHeight) fixLine(r.style);
    body.querySelectorAll('[style*="line-height"]').forEach(e => fixLine(e.style));
    // fontes: lê tudo antes, grava depois
    const els = [...body.querySelectorAll('*')].filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.data));
    const plan = els.map(e => [e, familyOf(getComputedStyle(e).fontFamily)]);
    const fams = new Set(['sans', ...plan.map(p => p[1])]);
    const ps = [...body.querySelectorAll('p')].map(p => [p, familyOf(getComputedStyle(p.querySelector('span') || p).fontFamily)]);
    ps.forEach(p => fams.add(p[1]));
    for (const f of fams) await loadFamily(f);
    const nl = f => self.FONTS[f].Regular.nl;
    const set = (e, f) => { e.dataset.f = f; e.style.setProperty('font-family', `"cv-${f}"`, 'important'); };
    ps.forEach(([p, f]) => { set(p, f); p.style.setProperty('--nl', nl(f)); });
    for (const [e, f] of plan) { if (e.dataset.f && e.tagName === 'P') continue; set(e, f); }
    for (const [e] of plan) {
      for (const n of e.childNodes) if (n.nodeType === 3) { const t = fixSym(n.data); if (t !== n.data) n.data = t; }
      if (getComputedStyle(e).fontVariantCaps === 'small-caps') { e.style.fontVariant = 'normal'; e.style.textTransform = 'uppercase'; e.style.fontSize = '.82em'; }
    }
    // marcadores e numeração viram texto de verdade
    const C = {}, bump = (s, add) => { const t = (s || '').split(/\s+/); if (t[0] === 'none') return; for (let i = 0; i + 1 < t.length; i += 2) C[t[i]] = add ? (C[t[i]] || 0) + +t[i + 1] : +t[i + 1]; };
    const wrap = body.firstElementChild; if (wrap) bump(getComputedStyle(wrap).counterReset);
    for (const p of body.querySelectorAll('p[class*="docx-num-"]')) {
      const b = getComputedStyle(p, '::before'), cs = getComputedStyle(p);
      bump(cs.counterSet); bump(b.counterIncrement, true);
      let text = '';
      for (const m of b.content.matchAll(/"((?:[^"\\]|\\.)*)"|counter\(([^,)]+)(?:,\s*([\w-]+))?\)/g))
        text += m[2] ? count(C[m[2].trim()] || 0, m[3] || 'decimal') : m[1].replace(/\\([0-9a-f]{1,6}) ?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/\\(.)/g, '$1');
      if (!text) { if (b.content !== 'none' && b.content !== 'normal') text = '•\t'; else continue; }
      const sp = document.createElement('span'), tab = /\t$/.test(text);
      const raw = text.replace(/\t$/, '');
      sp.textContent = /symbol|wingding|webding/i.test(b.fontFamily) ? [...raw].map(c => SYM[c.charCodeAt(0) & 255] || (c.charCodeAt(0) >= 0xF000 ? '•' : c)).join('') : fixSym(raw);
      const f = familyOf(b.fontFamily); await loadFamily(f); set(sp, f);
      Object.assign(sp.style, { color: b.color, fontWeight: b.fontWeight, fontStyle: b.fontStyle, fontSize: b.fontSize, whiteSpace: 'pre', textIndent: '0' });
      const hang = -parseFloat(cs.textIndent);
      if (tab) { sp.style.display = 'inline-block'; if (hang > 0) { sp.style.minWidth = hang + 'px'; } sp.style.paddingRight = hang > 0 ? '0' : '.6em'; }
      p.prepend(sp); p.classList.add('cv-num');
    }
    body.querySelectorAll('section>ol').forEach(ol => [...ol.children].forEach((li, i) => {
      const p = li.querySelector('p'); if (!p) return;
      const s = document.createElement('sup'); s.textContent = i + 1 + ' '; set(s, p.dataset.f || 'sans'); p.prepend(s);
    }));
    if (ctx.size) for (const p of body.querySelectorAll('p')) {
      const c = [...p.classList].find(x => x.startsWith('docx_')), n = p.nextElementSibling;
      if (c && n?.tagName === 'P' && n.classList.contains(c) && [...ctx].some(id => c === 'docx_' + id || c === 'docx_' + id.toLowerCase().replace(/[ .]+/g, '-'))) { p.style.marginBottom = '0'; n.style.marginTop = '0'; }
    }
    await Promise.all([...body.querySelectorAll('img')].map(i => i.decode?.().catch(() => {})));
    if (body.querySelector('.docx-tab-stop')) { // a biblioteca calcula as tabulações 500 ms depois
      await wait(620);
      body.querySelectorAll('.docx-tab-stop').forEach(t => { const w = parseFloat(t.style.wordSpacing); if (w > 1) t.style.wordSpacing = w - .7 + 'pt'; });
      // tabulação além da margem direita: o Word não quebra a linha
      for (const p of new Set([...body.querySelectorAll('.docx-tab-stop')].map(t => t.closest('p')))) {
        const h = p.offsetHeight, sp = [...p.querySelectorAll('span')], keep = sp.map(x => x.style.whiteSpace);
        sp.forEach(x => x.style.whiteSpace = 'pre'); p.style.whiteSpace = 'pre';
        if (p.offsetHeight >= h || p.scrollWidth > p.clientWidth + 60) { sp.forEach((x, i) => x.style.whiteSpace = keep[i]); p.style.whiteSpace = ''; }
      }
    }
    return host;
  }

  // ---- leitura da página montada ----
  const rgba = c => { const m = /rgba?\(([^)]+)\)/.exec(c || ''); if (!m) return null; const v = m[1].split(/[ ,/]+/).map(Number); return v[3] === 0 ? null : v; };
  const meas = document.createElement('canvas').getContext('2d');
  const asc = {};
  const ascent = (f, b, i) => asc[f + b + i] ??= (meas.font = `${i ? 'italic ' : ''}${b ? 700 : 400} 100px "cv-${f}"`, meas.measureText('x').fontBoundingBoxAscent / 100);

  function collect(root, ox, oy, warn) {
    const out = [], borders = [];
    const deco = e => { let u = null, s = null; for (let n = e; n && n !== root.parentNode && n.nodeType === 1; n = n.parentNode) { const c = getComputedStyle(n); if (c.textDecorationLine.includes('underline')) u ||= { c: c.textDecorationColor, st: c.textDecorationStyle }; if (c.textDecorationLine.includes('line-through')) s ||= { c: c.textDecorationColor }; if (/^(P|TD|TABLE)$/.test(n.tagName)) break; } return [u, s]; };
    const range = document.createRange();
    const walk = e => {
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden') return;
      const inline = cs.display === 'inline';
      const bg = rgba(cs.backgroundColor);
      if (bg && e !== root) for (const r of inline ? e.getClientRects() : [e.getBoundingClientRect()]) if (r.width > .5 && r.height > .5) out.push({ k: 'bg', x: r.left - ox, y: r.top - oy, w: r.width, h: r.height, c: bg });
      if (!inline && e !== root) {
        const r = e.getBoundingClientRect(), col = /^(TD|TR|TABLE)$/.test(e.tagName);
        for (const [side, x1, y1, x2, y2] of [['Top', r.left, r.top, r.right, r.top], ['Bottom', r.left, r.bottom, r.right, r.bottom], ['Left', r.left, r.top, r.left, r.bottom], ['Right', r.right, r.top, r.right, r.bottom]]) {
          const w = parseFloat(cs[`border${side}Width`]), st = cs[`border${side}Style`], c = rgba(cs[`border${side}Color`]);
          if (!w || !c || st === 'none' || st === 'hidden') continue;
          const o = col ? 0 : w / 2, dx = side === 'Left' ? o : side === 'Right' ? -o : 0, dy = side === 'Top' ? o : side === 'Bottom' ? -o : 0;
          borders.push({ k: 'ln', x1: x1 + dx - ox, y1: y1 + dy - oy, x2: x2 + dx - ox, y2: y2 + dy - oy, w, c, dash: /dash|dot/.test(st) });
        }
      }
      if (e.tagName === 'IMG') {
        const r = e.getBoundingClientRect();
        if (e.naturalWidth && r.width > 1) out.push({ k: 'img', x: r.left - ox, y: r.top - oy, w: r.width, h: r.height, el: e });
        else if (!e.naturalWidth) warn.add('Uma imagem do documento está num formato que o navegador não lê (EMF/WMF) e ficou de fora.');
        return;
      }
      if (e.tagName === 'svg') { if (e.querySelector('image,path,rect,ellipse,line,polyline')) warn.add('Formas e desenhos do Word (setas, caixas, WordArt) podem não aparecer no PDF.'); }
      if (e.tagName === 'math') warn.add('O documento tem equações: confira se saíram completas.');
      if (e.tagName === 'mfrac' && e.children[1]) { const a = e.getBoundingClientRect(), b = e.children[1].getBoundingClientRect(); borders.push({ k: 'ln', x1: a.left - ox, x2: a.right - ox, y1: b.top - 1 - oy, y2: b.top - 1 - oy, w: 1, c: rgba(cs.color) || [0, 0, 0] }); }
      let info;
      for (const n of e.childNodes) {
        if (n.nodeType === 1) walk(n);
        else if (n.nodeType === 3 && n.data) {
          if (!info) { const f = e.closest('[data-f]')?.dataset.f || 'sans', [u, s] = deco(e); info = { f, b: +cs.fontWeight >= 600, i: cs.fontStyle !== 'normal', size: parseFloat(cs.fontSize), c: rgba(cs.color) || [0, 0, 0], ls: parseFloat(cs.letterSpacing) || 0, up: cs.textTransform === 'uppercase', u, s, a: e.closest('a')?.getAttribute('href') }; }
          text(n, info);
        }
      }
    };
    const text = (n, info) => {
      const put = (from, to) => {
        range.setStart(n, from); range.setEnd(n, to);
        const rs = [...range.getClientRects()].filter(r => r.width > .01); if (!rs.length) return;
        const r0 = rs[0];
        if (rs.length > 1 && rs.some(r => Math.abs(r.top - r0.top) > 2) && to - from > 1) { // palavra quebrada em duas linhas
          let a = from, top = null;
          for (let i = from; i < to; i++) { range.setStart(n, i); range.setEnd(n, i + 1); const r = range.getClientRects()[0]; if (!r) continue; if (top !== null && Math.abs(r.top - top) > 2) { put(a, i); a = i; } top = r.top; }
          if (a > from) put(a, to); return;
        }
        let t = n.data.slice(from, to).replace(/[\u00AD\u200B-\u200D\uFEFF]/g, ''); if (info.up) t = t.toUpperCase();
        const right = Math.max(...rs.map(r => r.right));
        if (!t) return;
        out.push({ k: 'tx', t, x: r0.left - ox, y: r0.top - oy, w: right - r0.left, h: r0.height, sp: /\s/.test(n.data[to] || ''), base: r0.top - oy + ascent(info.f, info.b, info.i) * info.size, ...info });
      };
      if (info.u || info.s) { // sublinhado também cobre os espaços
        range.selectNodeContents(n);
        for (const r of range.getClientRects()) if (r.width > .3) for (const [d, pos] of [[info.u, .12], [info.s, -.28]]) if (d) {
          const y = r.top - oy + (ascent(info.f, info.b, info.i) + pos) * info.size;
          out.push({ k: 'ln', x1: r.left - ox, x2: r.right - ox, y1: y, y2: y, w: Math.max(.7, info.size / 16), c: rgba(d.c) || info.c, dash: /dot|dash/.test(d.st || ''), dot: d.st === 'dotted' });
        }
      }
      for (const m of n.data.matchAll(/[^\s\u00A0\u2003]+/g)) put(m.index, m.index + m[0].length);
    };
    walk(root);
    return out.concat(borders);
  }

  // ---- paginação ----
  function paginate(sec) {
    const S = sec.getBoundingClientRect(), cs = getComputedStyle(sec);
    const pw = S.width, ph = parseFloat(cs.minHeight) || 1123;
    const head = sec.querySelector(':scope>header'), foot = sec.querySelector(':scope>footer');
    const flow = [...sec.children].filter(c => c !== head && c !== foot);
    if (!flow.some(a => a.childNodes.length)) return null;
    const top = flow[0].getBoundingClientRect().top - S.top;
    const footTop = foot ? S.bottom - foot.getBoundingClientRect().top : 0;
    const H = Math.max(120, ph - top - Math.max(parseFloat(cs.paddingBottom) || 0, footTop));
    return { sec, S, pw, ph, head, foot, flow, top, H };
  }
  function slice(P, warn) {
    const { S, H } = P, ox = S.left, oy = S.top + P.top;
    const items = []; const forced = []; const atoms = [];
    // colunas que começam no meio da página: preenche o resto dela antes de seguir
    for (const a of [...P.flow]) {
      if (!(+getComputedStyle(a).columnCount > 1)) continue;
      const box = a.getBoundingClientRect(), rem = H - (box.top - oy) % H;
      if (box.top - oy < 5 || rem < 120 || box.height <= rem) continue;
      const b = a.cloneNode(false), old = a.style.cssText; a.style.height = rem + 'px'; a.style.columnFill = 'auto'; a.style.flex = 'none';
      const lim = a.getBoundingClientRect().right + 2, stay = [];
      for (const c of a.children) { const rs = [...c.getClientRects()]; if (rs.some(q => q.right > lim)) break; stay.push(c); }
      a.style.cssText = old; if (!stay.length) continue;
      b.append(...stay); b.style.height = rem + 'px'; b.style.columnFill = 'auto'; b.style.flex = 'none'; b.style.marginBottom = '0';
      a.before(b); P.flow.splice(P.flow.indexOf(a), 0, b); b.cvFixed = true;
      forced.push(a.getBoundingClientRect().top - oy);
    }
    for (const a of P.flow) {
      const n = a.cvFixed ? 1 : +getComputedStyle(a).columnCount || 1;
      let col = null;
      if (n > 1 && (a.getBoundingClientRect().height > H - 4 || a.previousElementSibling?.cvFixed)) {
        a.style.height = H + 'px'; a.style.columnFill = 'auto'; a.style.flex = 'none';
        const r = a.getBoundingClientRect(), gap = parseFloat(getComputedStyle(a).columnGap) || 0;
        col = { l: r.left - ox, y: r.top - oy, step: r.width + gap };
        const pages = Math.max(1, Math.round((a.scrollWidth + gap) / col.step));
        a.style.marginBottom = (pages - 1) * H + 'px'; col.pages = pages;
        for (let i = 0; i <= pages; i++) forced.push(col.y + i * H);
      }
      const got = collect(a, ox, oy, warn);
      if (col) for (const it of got) {
        const p = Math.max(0, Math.floor(((it.x ?? it.x1) - col.l + 1) / col.step));
        if (it.k === 'ln') { it.x1 -= p * col.step; it.x2 -= p * col.step; it.y1 += p * H; it.y2 += p * H; } else { it.x -= p * col.step; it.y += p * H; if (it.base) it.base += p * H; }
      }
      items.push(...got);
      if (col) continue;
      const box = (e, extra) => { const r = e.getBoundingClientRect(); if (r.height && r.height < H * .6) atoms.push([r.top - oy, (extra ?? r.bottom) - oy]); };
      a.querySelectorAll('tr').forEach(e => box(e));
      a.querySelectorAll('p').forEach(p => {
        if (p.closest('tr')) return;
        const r = document.createRange(); r.selectNodeContents(p);
        const ls = []; for (const c of r.getClientRects()) { if (c.width < .3) continue; const l = ls.find(q => c.top < q[1] - 2 && c.bottom > q[0] + 2); if (l) { l[0] = Math.min(l[0], c.top); l[1] = Math.max(l[1], c.bottom); } else ls.push([c.top, c.bottom]); }
        ls.sort((x, y) => x[0] - y[0]);
        if (ls.length > 1) { atoms.push([ls[0][0] - oy, ls[1][1] - oy], [ls.at(-2)[0] - oy, ls.at(-1)[1] - oy]); }
        // título não fica sozinho no fim da página
        let nx = p.nextElementSibling;
        if (ls.length && /docx_(heading|ttulo|title|título)/i.test(p.className) && nx) { const q = nx.querySelector('tr') || nx, nr = q.getBoundingClientRect(); const lh = parseFloat(getComputedStyle(q).lineHeight) || 20; if (nr.height) atoms.push([ls[0][0] - oy, Math.min(nr.bottom, nr.top + 2 * lh) - oy]); }
      });
    }
    for (const it of items) if (it.k === 'tx' || (it.k === 'img' && it.h < H)) atoms.push([it.y, it.y + it.h]);
    atoms.sort((a, b) => a[0] - b[0]);
    const end = Math.max(0, ...atoms.map(a => a[1]), ...items.filter(i => i.k !== 'tx').map(i => i.k === 'ln' ? Math.max(i.y1, i.y2) : i.y + i.h));
    const cuts = []; let s = 0, guard = 0;
    while (guard++ < 3000) {
      let lim = s + H; const f = forced.find(y => y > s + 2 && y < lim + .5); if (f != null) lim = f;
      if (end <= lim + 1 && f == null) { cuts.push([s, Math.max(end, s) + 2]); break; }
      for (let moved = true, k = 0; moved && k < 60; k++) { moved = false; for (const [t, b] of atoms) if (t > s + 1 && t < lim - .5 && b > lim + .8) { lim = t; moved = true; } }
      if (lim <= s + 4) lim = s + H;
      cuts.push([s, lim]);
      const nxt = atoms.find(a => a[0] >= lim - .5);
      s = forced.some(y => Math.abs(y - lim) < 1) ? lim : nxt ? Math.max(lim, nxt[0] - .5) : lim;
      if (s >= end - 1) break;
    }
    return { items, cuts };
  }

  // ---- escrita no PDF ----
  async function convert(buf, name, onStep = () => {}) {
    const { PDFDocument, rgb, setCharacterSpacing, PDFName, PDFString } = PDFLib;
    const warn = new Set();
    onStep('Lendo o documento');
    const prep = await prepare(buf);
    const host = await mount(prep.first, prep.ctx), host2 = prep.second ? await mount(prep.second, prep.ctx) : null;
    try {
      onStep('Dividindo em páginas'); await wait(0);
      const alt = host2 ? [...host2.querySelectorAll('section')] : [];
      const plan = [];
      [...host.querySelectorAll('section.docx')].forEach((sec, i) => { const P = paginate(sec); if (!P) return; plan.push({ P, ...slice(P, warn), alt: alt[i] }); });
      if (!plan.length) throw new Error('O documento está vazio.');
      const total = plan.reduce((n, p) => n + p.cuts.length, 0);
      const pdf = await PDFDocument.create(); pdf.registerFontkit(fontkit);
      pdf.setTitle(name); pdf.setLanguage('pt-BR'); pdf.setCreator('Doc tools');
      const fonts = {}, chars = {};
      const font = async (f, b, i) => { const k = f + (b ? 'B' : '') + (i ? 'I' : ''); if (!fonts[k]) { const s = (b ? 'Bold' : '') + (i ? 'Italic' : '') || 'Regular'; fonts[k] = await pdf.embedFont((await loadFamily(f))[s].bytes, { subset: false }); chars[k] = new Set(fonts[k].getCharacterSet()); } return [fonts[k], chars[k]]; };
      const col = c => rgb(c[0] / 255, c[1] / 255, c[2] / 255), alphaOf = c => c[3] ?? 1;
      const imgs = new Map();
      const image = async el => {
        if (imgs.has(el.src)) return imgs.get(el.src);
        let r = null;
        try {
          const m = /^data:([^;,]*)[^,]*,(.*)$/s.exec(el.src), b = m && bytes(m[2]);
          if (b && b[0] === 0xFF && b[1] === 0xD8) r = await pdf.embedJpg(b);
          else if (b && b[0] === 0x89 && b[1] === 0x50) r = await pdf.embedPng(b);
        } catch {}
        if (!r) { const c = document.createElement('canvas'); c.width = el.naturalWidth; c.height = el.naturalHeight; c.getContext('2d').drawImage(el, 0, 0); r = await pdf.embedPng(c.toDataURL('image/png')); }
        imgs.set(el.src, r); return r;
      };
      const glyph = async it => { // caractere que a fonte não tem: vira desenho nítido
        const k = 4, c = document.createElement('canvas'); c.width = Math.ceil((it.w + 4) * k); c.height = Math.ceil(it.h * 1.3 * k);
        const g = c.getContext('2d'); g.scale(k, k); g.fillStyle = `rgb(${it.c.slice(0, 3)})`; g.font = `${it.i ? 'italic ' : ''}${it.b ? 700 : 400} ${it.size}px "cv-${it.f}", sans-serif`;
        g.fillText(it.t, 2, it.base - it.y + it.h * .15); return pdf.embedPng(c.toDataURL('image/png'));
      };
      const draw = async (page, items, dx, dy, y0, y1, ph) => { // y0..y1: faixa visível, em px do fluxo
        const Y = y => (ph - (y + dy)) * PT, X = x => (x + dx) * PT;
        for (const it of items) {
          if (it.k === 'ln') {
            let { x1, x2, y1: a, y2: b } = it;
            if (a === b) { if (a < y0 - 1.5 || a > y1 + 1.5) continue; } else { a = Math.max(a, y0); b = Math.min(b, y1); if (b <= a) continue; }
            page.drawLine({ start: { x: X(x1), y: Y(a) }, end: { x: X(x2), y: Y(b) }, thickness: it.w * PT, color: col(it.c), opacity: alphaOf(it.c), ...(it.dash ? { dashArray: it.dot ? [it.w * PT, it.w * PT * 2.2] : [it.w * 2.5, it.w * 2] } : {}) });
          } else if (it.k === 'bg') {
            const a = Math.max(it.y, y0), b = Math.min(it.y + it.h, y1); if (b - a < .3) continue;
            page.drawRectangle({ x: X(it.x), y: Y(b), width: it.w * PT, height: (b - a) * PT, color: col(it.c), opacity: alphaOf(it.c) });
          } else {
            const mid = it.y + Math.min(it.h, 40) / 2; if (mid < y0 - 1 || mid >= y1 + 1) continue;
            if (it.k === 'img') { const im = await image(it.el); page.drawImage(im, { x: X(it.x), y: Y(it.y + it.h), width: it.w * PT, height: it.h * PT }); continue; }
            const [f, set] = await font(it.f, it.b, it.i);
            if ([...it.t].every(ch => set.has(ch.codePointAt(0)))) {
              if (it.ls) page.pushOperators(setCharacterSpacing(it.ls * PT));
              page.drawText(it.t + (it.sp && set.has(32) ? ' ' : ''), { x: X(it.x), y: Y(it.base), size: it.size * PT, font: f, color: col(it.c), opacity: alphaOf(it.c) });
              if (it.ls) page.pushOperators(setCharacterSpacing(0));
            } else page.drawImage(await glyph(it), { x: X(it.x - 2), y: Y(it.y + it.h * 1.15), width: (Math.ceil((it.w + 4) * 4) / 4) * PT, height: (Math.ceil(it.h * 1.3 * 4) / 4) * PT });
            if (it.a && /^(https?:|mailto:)/i.test(it.a)) {
              const ref = pdf.context.register(pdf.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [X(it.x), Y(it.y + it.h), X(it.x + it.w), Y(it.y)], Border: [0, 0, 0], A: { Type: 'Action', S: 'URI', URI: PDFString.of(encodeURI(decodeURI(it.a))) } }));
              page.node.addAnnot(ref);
            }
          }
        }
      };
      const fill = (root, a, b) => { // números de página
        const w = document.createTreeWalker(root, 4); let n; const ns = []; while ((n = w.nextNode())) ns.push(n);
        for (const t of ns) { t.cvRaw ??= t.data; if (/[\uE001\uE002]/.test(t.cvRaw)) t.data = t.cvRaw.replace(/\uE001/g, a).replace(/\uE002/g, b); }
      };
      let no = 0;
      for (const { P, items, cuts, alt } of plan) for (let c = 0; c < cuts.length; c++) {
        no++; onStep(`Página ${no} de ${total}`); if (no % 4 === 0) await wait(0);
        const page = pdf.addPage([P.pw * PT, P.ph * PT]);
        const src = c && alt ? alt : P.sec, R = src.getBoundingClientRect();
        for (const [tag, bottom] of [['header', false], ['footer', true]]) {
          const el = src.querySelector(':scope>' + tag); if (!el) continue;
          fill(el, no, total);
          const got = collect(el, R.left, R.top, warn), last = bottom && el.lastElementChild, shift = bottom ? P.ph - R.height + Math.max(0, el.getBoundingClientRect().bottom - (last ? last.getBoundingClientRect().bottom : 1e9)) : 0;
          await draw(page, got, 0, shift, -1e5, 1e6, P.ph);
        }
        await draw(page, items, 0, P.top - cuts[c][0], cuts[c][0], cuts[c][1], P.ph);
      }
      onStep('Gravando o PDF');
      return { data: await pdf.save(), pages: total, warn: [...warn] };
    } finally { host.remove(); host2?.remove(); }
  }
  return { convert, loadScript, bytes, familyOf, loadFamily };
})();

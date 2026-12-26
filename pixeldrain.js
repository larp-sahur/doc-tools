// Buscador no Pixeldrain: lista os vídeos de um álbum (/l/), arquivo (/u/) ou
// pasta (/d/) e baixa todos. Roda dentro da página do Pixeldrain, pelo botão de
// favoritos, então a função precisa ser completa em si mesma.
self.DocTools.pixeldrain = function () {
  const old = document.getElementById('doc-tools-busca'); if (old) { if (old.dataset.run) return; old.remove(); }
  const VID = /\.(mp4|m4v|webm|mov|ogv|mkv|avi|mpe?g|3gp|wmv|flv|ts|m2ts)$/i, AT_ONCE = 3, BLOB_MAX = 1.5e9;
  const make = (tag, css, text) => { const e = document.createElement(tag); e.style.cssText = css || ''; if (text) e.textContent = text; return e; };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const size = b => b < 1048576 ? Math.max(1, Math.round(b / 1024)) + ' KB' : b < 1073741824 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : (b / 1073741824).toFixed(2).replace('.', ',') + ' GB';
  const items = new Map(), others = new Set(); let run = null, problems = [], reading = false;

  // ---- tela ----
  const button = 'display:block;width:100%;min-height:44px;margin:4px 0 10px;background:#f2b632;color:#14100a;border:0;font:inherit;font-weight:bold;cursor:pointer';
  const box = make('div', 'position:fixed;z-index:2147483647;top:12px;right:12px;width:min(440px,calc(100vw - 24px));max-height:85vh;overflow:auto;box-sizing:border-box;background:#1b2422;color:#eceff1;border:2px solid #f2b632;padding:14px;font:15px/1.4 system-ui,sans-serif;text-align:left'); box.id = 'doc-tools-busca';
  const head = make('div', 'color:#f2b632;margin-bottom:8px;padding-right:28px'), close = make('button', 'position:absolute;top:6px;right:6px;width:32px;height:32px;margin:0;padding:0;background:none;border:0;color:#fff;font-size:22px;cursor:pointer', '×'), all = make('button', button), msg = make('div', 'margin:0 0 8px;color:#9aa3a8;font-size:13px'), list = make('div');
  close.setAttribute('aria-label', 'Fechar'); msg.setAttribute('role', 'status');
  const more = make('details', 'margin-top:8px;border-top:1px solid #ffffff22;padding-top:8px'), area = make('textarea', 'display:block;box-sizing:border-box;width:100%;height:90px;margin:8px 0;background:#0b0f10;color:#eceff1;border:1px solid #ffffff44;font:13px/1.4 monospace'), addBtn = make('button', button, 'Adicionar à lista');
  area.setAttribute('aria-label', 'Links do Pixeldrain'); area.placeholder = 'https://pixeldrain.com/l/...'; more.append(make('summary', 'cursor:pointer;color:#7ce6ff', 'Adicionar outros links do Pixeldrain'), area, addBtn);
  box.append(head, close, all, msg, list, more);
  for (const k of ['keydown', 'keyup', 'keypress', 'paste']) box.addEventListener(k, e => e.stopPropagation()); // a página tem atalhos de teclado
  close.onclick = () => { run?.abort(); box.remove(); };

  const mark = (f, st, t) => { f.st = st; f.note.textContent = t; f.note.style.color = st === 'ok' ? '#9be08a' : st === 'no' ? '#ff8a80' : '#9aa3a8'; };
  const left = () => [...items.values()].filter(f => f.st !== 'ok');
  function draw() {
    const n = items.size, k = left(), sum = k.reduce((s, f) => s + f.size, 0);
    head.textContent = 'Pixeldrain: ' + (reading ? 'lendo a lista...' : n ? n + (n > 1 ? ' vídeos' : ' vídeo') : 'nenhum vídeo nesta página');
    all.style.display = n ? 'block' : 'none'; all.disabled = !run && (!k.length || reading); addBtn.disabled = !!run || reading; for (const b of [all, addBtn]) b.style.opacity = b.disabled ? '.5' : '1';
    all.textContent = run ? 'Parar' : !k.length ? 'Todos baixados' : `${k.length === n ? 'Baixar todos' : 'Baixar os que faltam'} (${k.length}, ${size(sum)})`;
    if (!run) msg.textContent = [...problems, others.size ? `${others.size} ${others.size > 1 ? 'arquivos que não são vídeo ficaram' : 'arquivo que não é vídeo ficou'} de fora.` : '', n ? '' : 'Abra um álbum, arquivo ou pasta, ou cole links abaixo.'].filter(Boolean).join(' ');
    if (run) box.dataset.run = '1'; else delete box.dataset.run;
  }
  function put(key, f) {
    if (items.has(key)) return;
    if (!/^video\//.test(f.type || '') && !VID.test(f.name)) { others.add(key); return; }
    const row = make('div', 'padding:8px 0;border-top:1px solid #ffffff22;overflow-wrap:anywhere'), a = make('a', 'color:#7ce6ff', f.name); a.href = f.page; a.target = '_blank'; a.rel = 'noopener';
    f.note = make('div', 'font-size:13px'); row.append(a, f.note); list.append(row); items.set(key, f); mark(f, '', size(f.size));
  }

  // ---- leitura dos links ----
  const why = (code, status) => ({
    not_found: 'Não existe mais no Pixeldrain.',
    max_concurrent_downloads: 'Há downloads demais ao mesmo tempo.',
    transfer_limit_exceeded: 'Você chegou ao limite de download do Pixeldrain. Tente de novo mais tarde.',
    download_limit_exceeded: 'Você chegou ao limite de download do Pixeldrain. Tente de novo mais tarde.',
    unavailable_for_legal_reasons: 'Removido por denúncia.',
  })[code] || (/captcha|hotlink/.test(code) ? 'O Pixeldrain pede uma verificação. Clique no nome e baixe por lá.' : `O Pixeldrain respondeu com erro ${status || code}.`);
  async function api(path) {
    const r = await fetch('/api/' + path), d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(why(d.value, r.status)), { say: true }); return d;
  }
  const file = i => put(i.id, { name: i.name, size: i.size, type: i.mime_type, page: '/u/' + i.id, url: `/api/file/${i.id}?download`, stop: i.availability || '' });
  const enc = p => p.split('/').map(encodeURIComponent).join('/');
  async function folder(path) {
    const d = await api('filesystem' + enc(path) + '?stat'), me = d.path[d.base_index];
    const node = n => put(n.path, { name: n.name, size: n.file_size, type: n.file_type, page: '/d' + enc(n.path), url: `/api/filesystem${enc(n.path)}?attach`, stop: '' });
    if (me.type !== 'dir') return node(me);
    for (const c of d.children) if (c.type === 'dir') await folder(c.path); else if (c.name !== '.search_index.gz') node(c);
  }
  async function read(text) {
    const found = [...text.matchAll(/pixeldra(?:in\.[a-z]+|\.in)\/(?:api\/)?(u|l|d|file|list|filesystem)\/([^\s?#"'<>]+)/gi)];
    reading = true; problems = []; draw(); let bad = 0;
    for (const [, kind, rest] of found) try {
      const id = rest.split('/')[0];
      if (/^(d|filesystem)$/i.test(kind)) await folder('/' + decodeURIComponent(rest).replace(/\/+$/, ''));
      else if (!/^[\w,-]+$/.test(id)) bad++;
      else if (/^l/i.test(kind)) (await api('list/' + id)).files.forEach(file);
      else { const ids = id.split(',').filter(Boolean); for (let i = 0; i < ids.length; i += 100) [await api(`file/${ids.slice(i, i + 100)}/info`)].flat().forEach(file); }
    } catch (e) { if (!e.say) console.error(e); bad++; }
    if (bad) problems.push(bad > 1 ? `${bad} links não puderam ser lidos.` : 'Um link não pôde ser lido. Ele pode ter sido apagado.');
    reading = false; draw(); return found.length;
  }
  addBtn.onclick = async () => { const n = await read(area.value); if (n) area.value = ''; else { problems = ['Não encontrei links do Pixeldrain nesse texto.']; draw(); } };

  // ---- download ----
  // nomes já usados na pasta atual; valem também para uma nova tentativa nela
  let last = null; const used = new Set(), clean = n => n.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^[. ]+|[. ]+$/g, '') || 'video';
  const saveBlob = (blob, name) => { const a = make('a'), u = URL.createObjectURL(blob); a.href = u; a.download = name; box.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); };
  // escolhe um nome livre na pasta; se o mesmo vídeo já está lá inteiro, devolve null
  async function target(dir, f) {
    const m = /^(.*?)(\.[^.]*)?$/.exec(clean(f.name));
    for (let i = 1; ; i++) {
      const name = i === 1 ? m[0] : `${m[1]} (${i})${m[2] || ''}`, low = name.toLowerCase(); if (used.has(low)) continue; used.add(low);
      if (!dir) return { name };
      let has = null; try { has = await (await dir.getFileHandle(name)).getFile(); } catch (e) { if (e.name === 'TypeMismatchError') continue; if (e.name !== 'NotFoundError') throw e; }
      if (has && has.size === f.size && f.size) return null;
      if (!has || !has.size) return { name, handle: await dir.getFileHandle(name, { create: true }) };
    }
  }
  async function get(f, dir, c) {
    if (f.stop) return mark(f, 'no', why(f.stop));
    if (!dir && f.size > BLOB_MAX) return mark(f, 'no', 'Grande demais para este navegador baixar junto. Clique no nome, ou use o Chrome ou o Edge.');
    let to, sink, ok = false; mark(f, 'run', 'Na fila do Pixeldrain');
    try {
      let r; for (let i = 0; ; i++) {
        r = await fetch(f.url, { signal: c.signal }); if (r.ok) break;
        const d = await r.json().catch(() => ({}));
        if (d.value === 'max_concurrent_downloads' && i < 20) { await wait(5000); c.signal.throwIfAborted(); continue; }
        mark(f, 'no', why(d.value, r.status)); if (/^(transfer|download)_limit|^ip_download/.test(d.value)) { problems = [why(d.value, r.status)]; c.abort(); } return;
      }
      to = await target(dir, f); if (!to) { r.body.cancel(); ok = true; return mark(f, 'ok', 'Já estava na pasta'); }
      const rd = r.body.getReader(), parts = []; if (to.handle) sink = await to.handle.createWritable();
      let got = 0, seen = 0, q;
      while (!(q = await rd.read()).done) { if (sink) await sink.write(q.value); else parts.push(q.value); got += q.value.length; if (Date.now() - seen > 300) { seen = Date.now(); mark(f, 'run', `Baixando, ${size(got)} de ${size(f.size)}`); } }
      if (got !== f.size) throw new Error(`veio ${got} de ${f.size}`);
      if (sink) await sink.close(); else saveBlob(new Blob(parts, { type: f.type }), to.name);
      ok = true; mark(f, 'ok', 'Baixado, ' + size(got));
    } catch (e) {
      if (c.signal.aborted) mark(f, '', 'Cancelado');
      else { console.error(e); mark(f, 'no', e.name === 'QuotaExceededError' ? 'Falta espaço no disco.' : 'O download parou no meio. Tente de novo.'); }
    } finally {
      if (!ok && to) { try { await sink?.abort(); } catch {} try { if (to.handle) await dir.removeEntry(to.name); } catch {} used.delete(to.name.toLowerCase()); }
    }
  }
  const stay = e => { e.preventDefault(); e.returnValue = ''; };
  all.onclick = async () => {
    if (run) return run.abort();
    let dir = null;
    if (window.showDirectoryPicker) try { dir = await showDirectoryPicker({ id: 'doc-tools', mode: 'readwrite', startIn: 'downloads' }); } catch (e) { if (e.name === 'AbortError') return; console.error(e); }
    if (run) return;
    const c = run = new AbortController(), queue = left(); if (!dir || !last || !await dir.isSameEntry(last)) used.clear(); last = dir; problems = []; draw(); addEventListener('beforeunload', stay);
    msg.textContent = dir ? `Salvando na pasta ${dir.name}. Deixe esta página aberta.` : 'Deixe esta página aberta. Se o navegador perguntar, permita baixar vários arquivos.';
    for (const f of queue) mark(f, '', size(f.size) + ', esperando a vez');
    await Promise.all(Array.from({ length: dir ? AT_ONCE : 1 }, async () => { let f; while (!c.signal.aborted && (f = queue.shift())) await get(f, dir, c); }));
    for (const f of queue) mark(f, '', size(f.size));
    run = null; removeEventListener('beforeunload', stay); draw();
  };
  document.body.append(box); draw(); read(location.href);
};

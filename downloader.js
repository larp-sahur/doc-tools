// Downloader tools: procura vídeos em um link e converte mídia para MP4 ou MP3.
// O navegador só deixa ler sites que autorizam outros sites (CORS); para os
// demais existe o botão de favoritos, que roda dentro da própria página.
(() => {
  const { el, result, plural, kb, $ } = self.DocTools, CORE = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd/ffmpeg-core.js';
  const SITE = 'https://larp-sahur.github.io/doc-tools/#downloader', inside = !!self.claude || /claudeusercontent|claude\.ai/.test(location.hostname);
  const VID = /\.(mp4|m4v|webm|mov|ogv|mkv|avi|mpe?g|3gp|wmv|flv)(?=$|[?#])/i, AUD = /\.(mp3|m4a|ogg|oga|opus|wav|flac|aac)(?=$|[?#])/i;
  const YT = /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com|googlevideo\.com)$/i;
  let busy = false, stopNow = null;
  const fail = (msg, code) => Object.assign(new Error(msg), { say: true, code });
  const nameOf = u => { try { const p = decodeURIComponent(new URL(u).pathname.split('/').filter(Boolean).pop() || 'video'); return p.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'video'; } catch { return 'video'; } };
  const extOf = n => (/\.([a-z0-9]{2,4})$/i.exec(n) || [, ''])[1].toLowerCase();

  // ---- procura ----
  const abs = (u, b) => { try { const x = new URL(u.replace(/\\u002F|\\\//g, '/').replace(/&amp;/g, '&'), b); return /^https?:$/.test(x.protocol) && !YT.test(x.hostname) ? x.href : null; } catch { return null; } };
  function scanHtml(html, base) {
    const d = new DOMParser().parseFromString(html, 'text/html'), out = new Map(), b = abs(d.querySelector('base[href]')?.getAttribute('href') || '', base) || base;
    const add = (u, sure) => { const x = u && abs(u, b); if (x && (sure || VID.test(x) || AUD.test(x)) && !/\.m3u8|\.mpd/i.test(x)) out.set(x, { url: x, name: nameOf(x) }); };
    d.querySelectorAll('video[src],audio[src],video source[src],audio source[src]').forEach(e => add(e.getAttribute('src'), true));
    d.querySelectorAll('meta[property^="og:video"],meta[property^="og:audio"],meta[name="twitter:player:stream"]').forEach(e => add(e.content));
    d.querySelectorAll('a[href]').forEach(e => add(e.getAttribute('href')));
    for (const m of html.matchAll(/https?:(?:\\?\/){2}[^\s"'<>]+?\.(?:mp4|webm|m4v|mov|ogv|mp3|m4a)(?:\?[^\s"'<>\\]*)?/gi)) add(m[0]);
    return { list: [...out.values()], stream: /\.m3u8|\.mpd/i.test(html), yt: /youtube(-nocookie)?\.com\/embed/i.test(html) };
  }
  const json = async u => { const r = await fetch(u); if (!r.ok) throw new Error(r.status); return r.json(); };
  async function known(u) { // sites com consulta aberta
    let m;
    if (/(^|\.)archive\.org$/.test(u.hostname) && (m = /^\/(?:details|embed|download)\/([^/]+)/.exec(u.pathname))) {
      const d = await json(`https://archive.org/metadata/${m[1]}`);
      return (d.files || []).filter(f => VID.test(f.name) || AUD.test(f.name)).map(f => ({ url: `https://archive.org/download/${m[1]}/${f.name.split('/').map(encodeURIComponent).join('/')}`, name: f.name.split('/').pop(), size: +f.size || 0 }));
    }
    if (/\.(wikipedia|wikimedia)\.org$/.test(u.hostname) && (m = /\/wiki\/([^/]+:.+)$/.exec(u.pathname)) && VID.test(m[1] + '')) {
      const d = await json(`https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&prop=videoinfo&viprop=url|size|derivatives&titles=File:${encodeURIComponent(decodeURIComponent(m[1]).replace(/^[^:]+:/, ''))}`), i = Object.values(d.query?.pages || {})[0]?.videoinfo?.[0];
      if (i) return [{ url: i.url, name: nameOf(i.url), size: i.size }, ...(i.derivatives || []).filter(x => x.src !== i.url && VID.test(x.src)).map(x => ({ url: x.src, name: nameOf(x.src), note: x.shorttitle }))];
    }
    if ((m = /^\/(?:w|videos\/watch|videos\/embed)\/([\w-]{8,})/.exec(u.pathname))) { // PeerTube
      const d = await json(`${u.origin}/api/v1/videos/${m[1]}`).catch(() => null);
      if (d?.name) return [...(d.files || []), ...(d.streamingPlaylists || []).flatMap(p => p.files || [])].map(f => ({ url: f.fileDownloadUrl || f.fileUrl, name: `${d.name}.${extOf(nameOf(f.fileUrl)) || 'mp4'}`, size: f.size, note: f.resolution?.label })).filter(f => f.url);
    }
    return null;
  }
  const plays = u => new Promise(ok => { const v = document.createElement('video'), end = r => { clearTimeout(t); v.removeAttribute('src'); v.load(); ok(r); }, t = setTimeout(() => end(false), 12000); v.preload = 'metadata'; v.muted = true; v.onloadedmetadata = () => end(true); v.onerror = () => end(false); v.src = u; });
  async function search(text) {
    let u; try { u = new URL(/^[a-z]+:\/\//i.test(text) ? text : 'https://' + text); } catch { throw fail('Isso não parece um link. Copie o endereço completo da página ou do vídeo.'); }
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) throw fail('Isso não parece um link. Copie o endereço completo da página ou do vídeo.');
    if (YT.test(u.hostname)) throw fail('O YouTube não permite baixar vídeos por outros sites. Se o vídeo é seu, baixe em MP4 no YouTube Studio (Conteúdo, menu de três pontos, Fazer download) e use o conversor abaixo para gerar o MP3.', 'yt');
    if (inside) throw fail('O Claude não deixa este aplicativo acessar outros sites. Abra a versão do GitHub para procurar vídeos em links.', 'inside');
    if (/(^|\.)dropbox\.com$/.test(u.hostname)) { u.hostname = 'dl.dropboxusercontent.com'; u.searchParams.delete('dl'); }
    const k = await known(u).catch(() => null); if (k?.length) return { list: k };
    const c = new AbortController(), t = setTimeout(() => c.abort(), 25000); let r;
    try { r = await fetch(u.href, { signal: c.signal, credentials: 'omit' }); }
    catch { if (location.protocol === 'https:' && u.protocol === 'http:') u.protocol = 'https:'; if ((VID.test(u.pathname) || AUD.test(u.pathname)) && await plays(u.href)) return { list: [{ url: u.href, name: nameOf(u.href), only: true }] }; throw fail('Este site não deixa outras páginas lerem o conteúdo dele. Use o botão de favoritos abaixo: ele procura os vídeos dentro da própria página.', 'cors'); }
    finally { clearTimeout(t); }
    if (!r.ok) { c.abort(); throw fail(`O site respondeu com erro ${r.status}. Confira se o link abre no navegador e se não exige login.`); }
    const ct = r.headers.get('content-type') || '';
    if (/^(video|audio)\//.test(ct) || ((VID.test(u.pathname) || AUD.test(u.pathname)) && !/html/.test(ct))) { const size = +r.headers.get('content-length') || 0; c.abort(); let n = nameOf(u.href); if (!extOf(n)) n += '.' + (/webm/.test(ct) ? 'webm' : /mpeg/.test(ct) && /audio/.test(ct) ? 'mp3' : 'mp4'); return { list: [{ url: u.href, name: n, size }] }; }
    if (!/html|xml|text/.test(ct)) { c.abort(); throw fail('O link não leva a um vídeo nem a uma página.'); }
    return scanHtml(await r.text(), r.url || u.href);
  }

  // ---- download e conversão ----
  async function grab(it, on) {
    const c = new AbortController(); stopNow = () => c.abort(); let r;
    try { r = await fetch(it.url, { signal: c.signal, credentials: 'omit' }); } catch (e) { if (c.signal.aborted) throw fail('Cancelado.', 'stop'); throw fail('O site deixa ver, mas não deixa este aplicativo baixar. Clique em "Abrir" e, no vídeo, use o menu de três pontos, Fazer download.', 'open'); }
    if (!r.ok) throw fail(`O site respondeu com erro ${r.status}.`);
    const tot = +r.headers.get('content-length') || it.size || 0, rd = r.body.getReader(), parts = []; let n = 0;
    try { for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; if (n > 1.5e9) { c.abort(); throw fail('O arquivo passa de 1,5 GB, grande demais para baixar por aqui.'); } on(`Baixando, ${kb(n)}${tot ? ' de ' + kb(tot) : ''}`, tot ? Math.min(1, n / tot) : null); } }
    catch (e) { if (e.say) throw e; throw fail(c.signal.aborted ? 'Cancelado.' : 'A conexão caiu no meio do download. Tente de novo.', 'stop'); }
    return new Blob(parts);
  }
  function convert(file, to, rate, on) {
    return new Promise((ok, no) => {
      const w = new Worker('video-worker.js'), end = (f, v) => { w.terminate(); stopNow = null; f(v); }; stopNow = () => end(no, fail('Cancelado.', 'stop'));
      on('Preparando o conversor (cerca de 14 MB na primeira vez)', null);
      w.onerror = e => { e.preventDefault?.(); end(no, fail('Não foi possível iniciar o conversor. Verifique a internet e tente de novo.')); };
      w.onmessage = ({ data: m }) => { if (m.error) { console.error(m.error); end(no, fail(/sem áudio/.test(m.error) ? 'Este vídeo não tem som, então não dá para gerar MP3.' : /sem vídeo/.test(m.error) ? 'Não encontrei vídeo neste arquivo.' : 'Não consegui converter este arquivo. Ele pode estar danificado ou ser grande demais.')); } else if (m.info) { on('Convertendo', 0); w.postMessage({ to, rate }); } else if (m.progress != null) on(`Convertendo, ${Math.round(m.progress * 100)}%`, m.progress); else if (m.media) end(ok, m.media); };
      w.postMessage({ file, core: CORE, any: true });
    });
  }
  const say = (t, bad) => { $('dst').textContent = t; $('dst').classList.toggle('err', !!bad); };
  const bar = p => { $('dbar').hidden = p === undefined; $('dbar').firstElementChild.style.width = (p || 0) * 100 + '%'; };
  function lock(b) { busy = b; document.querySelectorAll('#down button:not(#dstop),#down input,#down select').forEach(e => e.disabled = b); $('dstop').hidden = !b; if (!b) { bar(); stopNow = null; } }
  async function job(fn) { if (busy) return; lock(true); try { await fn((t, p) => { say(t); if (p !== undefined) bar(p); }); } catch (e) { if (!e.say) console.error(e); say(e.say ? e.message : 'Algo deu errado. Tente de novo.', e.code !== 'stop'); } finally { lock(false); } }
  const base = n => n.replace(/\.[^.]+$/, '');
  const out = (n, d) => { result(n, { data: d, media: true, warn: [] }); say('Pronto. Salve o resultado abaixo.'); $('out').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
  const near = () => $('mgo').after($('dwork')), make = (get, name, to) => job(async on => { const f = await get(on), e = extOf(name); if (to === e || !to) return out(name, f); out(`${base(name)}.${to}`, await convert(f, to, $('rate').value, on)); });

  function list(r) {
    const L = (r.list || []).slice(0, 60); $('found').replaceChildren(...L.map(it => {
      const aud = AUD.test(it.name), e = extOf(it.name), btn = (t, to, cls = '') => el('button', { type: 'button', className: 'btn ' + cls, textContent: t, onclick: () => { $('dform').after($('dwork')); make(on => grab(it, on), it.name, to); } }), open = el('a', { className: 'btn', href: it.url, target: '_blank', rel: 'noopener', textContent: 'Abrir' });
      const bt = it.only ? [open] : [aud ? null : btn('MP4', 'mp4', 'go'), btn('MP3', 'mp3', aud ? 'go' : ''), e && e !== 'mp4' && e !== 'mp3' ? btn(`Original (${e.toUpperCase()})`, '') : null, open].filter(Boolean);
      return el('li', {}, el('div', { className: 'nm' }, it.name, el('small', { textContent: [new URL(it.url).hostname, it.note, it.size ? kb(it.size) : ''].filter(Boolean).join(', ') }), ...(it.only ? [el('small', { textContent: 'O site não deixa baixar por aqui. Abra e, no vídeo, use o menu de três pontos, Fazer download.' })] : [])), el('div', { className: 'bts' }, ...bt));
    }));
    if (L.length) return say(`${plural(L.length, 'arquivo encontrado', 'arquivos encontrados')}. Escolha o formato.`);
    say(r.yt ? 'O vídeo desta página vem do YouTube, que não permite baixar por outros sites.' : r.stream ? 'O vídeo desta página é transmitido em pedaços, sem um arquivo único para baixar.' : 'Não encontrei vídeos no código desta página. Se o vídeo só aparece depois de carregar, use o botão de favoritos abaixo.', true);
  }
  $('dform').onsubmit = e => { e.preventDefault(); $('dform').after($('dwork')); const v = $('durl').value.trim(); $('found').replaceChildren(); if (!v) return say('Cole um link primeiro.', true); job(async on => { on('Procurando vídeos', null); list(await search(v)); }); };
  $('dstop').onclick = () => stopNow?.();
  // arquivo do aparelho
  $('mpick').onclick = () => $('mfile').click();
  const local = f => { if (!f || busy) return; self.DocTools.local = f; $('mname').textContent = `${f.name}, ${kb(f.size)}`; $('mgo').hidden = false; };
  $('mfile').onchange = e => { local(e.target.files[0]); e.target.value = ''; };
  $('m4').onclick = () => { near(); make(async () => self.DocTools.local, self.DocTools.local.name, 'mp4'); }; $('m3').onclick = () => { near(); make(async () => self.DocTools.local, self.DocTools.local.name, 'mp3'); };
  self.DocTools.dropMedia = fs => local([...fs].find(f => /^(video|audio)\//.test(f.type) || VID.test(f.name) || AUD.test(f.name)));

  // ---- botão de favoritos: roda dentro da página visitada ----
  function finder() {
    if (/(^|\.)(youtube\.com|youtu\.be)$/i.test(location.hostname)) { alert('O YouTube não permite baixar vídeos por outras ferramentas.'); return; }
    var id = 'doc-tools-busca', old = document.getElementById(id); if (old) old.remove();
    var re = /\.(mp4|m4v|webm|mov|ogv|mp3|m4a|ogg)(?=$|[?#])/i, S = {}, add = function (u, sure) { try { u = new URL(u, document.baseURI).href; } catch (e) { return; } if (/^https?:/.test(u) && (sure || re.test(u)) && !/\.m3u8|\.mpd|\.ts(?=$|\?)/i.test(u)) S[u] = 1; };
    var see = function (d) { d.querySelectorAll('video,audio').forEach(function (v) { if (v.currentSrc || v.src) add(v.currentSrc || v.src, true); }); d.querySelectorAll('video source,audio source').forEach(function (v) { if (v.src) add(v.src, true); }); d.querySelectorAll('a[href]').forEach(function (a) { add(a.href); }); d.querySelectorAll('meta[property^="og:video"]').forEach(function (m) { add(m.content); }); d.querySelectorAll('iframe').forEach(function (f) { try { if (f.contentDocument) see(f.contentDocument); } catch (e) {} }); };
    see(document); performance.getEntriesByType('resource').forEach(function (r) { add(r.name); });
    var L = Object.keys(S), box = document.createElement('div'); box.id = id; box.style.cssText = 'position:fixed;z-index:2147483647;top:12px;right:12px;width:min(420px,calc(100vw - 24px));max-height:80vh;overflow:auto;background:#1b2422;color:#eceff1;border:2px solid #f2b632;padding:14px;font:15px/1.4 system-ui,sans-serif;text-align:left';
    var h = document.createElement('div'); h.textContent = L.length ? 'Doc tools: ' + L.length + (L.length > 1 ? ' vídeos ou áudios' : ' vídeo ou áudio') : 'Doc tools: nenhum arquivo de vídeo nesta página. Dê play no vídeo e clique de novo.'; h.style.cssText = 'color:#f2b632;margin-bottom:8px;padding-right:28px'; box.appendChild(h);
    var x = document.createElement('button'); x.textContent = '×'; x.setAttribute('aria-label', 'Fechar'); x.style.cssText = 'position:absolute;top:6px;right:6px;width:32px;height:32px;background:none;border:0;color:#fff;font-size:22px;cursor:pointer'; x.onclick = function () { box.remove(); }; box.appendChild(x);
    L.forEach(function (u) { var a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener'; a.download = ''; var n = u.split(/[?#]/)[0].split('/').pop(); try { n = decodeURIComponent(n); } catch (e) {} a.textContent = n || u; a.style.cssText = 'display:block;color:#7ce6ff;padding:8px 0;border-top:1px solid #ffffff22;overflow-wrap:anywhere'; box.appendChild(a); });
    if (L.length) { var p = document.createElement('div'); p.textContent = 'Clique para baixar ou abrir. Se abrir, use o menu de três pontos do vídeo, Fazer download.'; p.style.cssText = 'margin-top:8px;color:#9aa3a8;font-size:13px'; box.appendChild(p); }
    document.body.appendChild(box);
  }
  $('fav').href = 'javascript:' + encodeURIComponent(`(${finder})()`); $('fav').onclick = e => { e.preventDefault(); $('fav').after($('dwork')); say('Arraste este botão para a barra de favoritos. Depois, abra a página do vídeo e clique nele lá.'); };
  if (inside) { $('dinside').hidden = false; $('dgit').href = SITE; $('favbox').hidden = true; }
  self.DocTools.finder = finder;
})();

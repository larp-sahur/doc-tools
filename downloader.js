// Downloader tools: botão de favoritos que lista os vídeos da página visitada
// em tempo real, e conversor de mídia do aparelho para MP4 ou MP3.
(() => {
  const { result, kb, $ } = self.DocTools, CORE = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd/ffmpeg-core.js';
  const inside = !!self.claude || /claudeusercontent|claude\.ai/.test(location.hostname);
  const VID = /\.(mp4|m4v|webm|mov|ogv|mkv|avi|mpe?g|3gp|wmv|flv)(?=$|[?#])/i, AUD = /\.(mp3|m4a|ogg|oga|opus|wav|flac|aac)(?=$|[?#])/i;
  let busy = false, stopNow = null;
  const fail = (msg, code) => Object.assign(new Error(msg), { say: true, code });
  const extOf = n => (/\.([a-z0-9]{2,4})$/i.exec(n) || [, ''])[1].toLowerCase();

  // ---- conversão ----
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
  function lock(b) { busy = b; document.querySelectorAll('#conv button:not(#dstop),#conv input,#conv select').forEach(e => e.disabled = b); $('dstop').hidden = !b; if (!b) { bar(); stopNow = null; } }
  async function job(fn) { if (busy) return; lock(true); try { await fn((t, p) => { say(t); if (p !== undefined) bar(p); }); } catch (e) { if (!e.say) console.error(e); say(e.say ? e.message : 'Algo deu errado. Tente de novo.', e.code !== 'stop'); } finally { lock(false); } }
  const base = n => n.replace(/\.[^.]+$/, '');
  const out = (n, d) => { result(n, { data: d, media: true, warn: [] }); say('Pronto. Salve o resultado abaixo.'); $('out').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
  const make = to => job(async on => { const f = self.DocTools.local; if (to === extOf(f.name)) return out(f.name, f); out(`${base(f.name)}.${to}`, await convert(f, to, $('rate').value, on)); });
  $('dstop').onclick = () => stopNow?.();
  // arquivo do aparelho
  $('mpick').onclick = () => $('mfile').click();
  const local = f => { if (!f || busy) return; self.DocTools.local = f; $('mname').textContent = `${f.name}, ${kb(f.size)}`; $('mgo').hidden = false; };
  $('mfile').onchange = e => { local(e.target.files[0]); e.target.value = ''; };
  $('m4').onclick = () => make('mp4'); $('m3').onclick = () => make('mp3');
  self.DocTools.dropMedia = fs => local([...fs].find(f => /^(video|audio)\//.test(f.type) || VID.test(f.name) || AUD.test(f.name)));

  // ---- botão de favoritos: roda dentro da página visitada ----
  function finder(app) {
    var viaApp = app + '/?link=' + encodeURIComponent(location.href) + '#downloader';
    if (/(^|\.)(youtube\.com|youtu\.be)$/i.test(location.hostname)) { if (confirm('Vídeos do YouTube são baixados pelo Doc tools do seu computador (servidor.py), que precisa estar aberto. Abrir com este link?')) window.open(viaApp, '_blank'); return; }
    var id = 'doc-tools-busca', old = document.getElementById(id); if (old) old.remove();
    var re = /\.(mp4|m4v|webm|mov|ogv|mp3|m4a|ogg)(?=$|[?#])/i, S = {}, parts = false, add = function (u, sure) { try { u = new URL(u, document.baseURI).href; } catch (e) { return; } if (/\.(m3u8|mpd|m4s)(?=$|[?#])/i.test(u) || /twimg\.com\/.*\/(vid|aud)\/(.*\/)?0\/0\//.test(u)) { parts = true; return; } if (/^https?:/.test(u) && (sure || re.test(u)) && !/\.m3u8|\.mpd|\.ts(?=$|\?)/i.test(u)) S[u] = 1; };
    var see = function (d) { d.querySelectorAll('video,audio').forEach(function (v) { if (v.currentSrc || v.src) add(v.currentSrc || v.src, true); }); d.querySelectorAll('video source,audio source').forEach(function (v) { if (v.src) add(v.src, true); }); d.querySelectorAll('a[href]').forEach(function (a) { add(a.href); }); d.querySelectorAll('meta[property^="og:video"]').forEach(function (m) { add(m.content); }); d.querySelectorAll('iframe').forEach(function (f) { try { if (f.contentDocument) see(f.contentDocument); } catch (e) {} }); };
    var box = document.createElement('div'); box.id = id; box.style.cssText = 'position:fixed;z-index:2147483647;top:12px;right:12px;width:min(420px,calc(100vw - 24px));max-height:80vh;overflow:auto;background:#1b2422;color:#eceff1;border:2px solid #f2b632;padding:14px;font:15px/1.4 system-ui,sans-serif;text-align:left';
    var h = document.createElement('div'); h.style.cssText = 'color:#f2b632;margin-bottom:8px;padding-right:28px'; box.appendChild(h);
    var x = document.createElement('button'); x.textContent = '×'; x.setAttribute('aria-label', 'Fechar'); x.style.cssText = 'position:absolute;top:6px;right:6px;width:32px;height:32px;background:none;border:0;color:#fff;font-size:22px;cursor:pointer'; x.onclick = function () { box.remove(); }; box.appendChild(x);
    var list = document.createElement('div'), p = document.createElement('div'), all = document.createElement('button'), n = -1, rows = {}, run = null, was = '';
    all.style.cssText = 'display:block;width:100%;min-height:44px;margin:4px 0 10px;background:#f2b632;color:#14100a;border:0;font:inherit;font-weight:bold;cursor:pointer'; box.appendChild(all); box.appendChild(list);
    var note = document.createElement('div'); var onX = /(^|\.)(x|twitter)\.com$/.test(location.hostname); note.textContent = onX ? 'O X transmite os vídeos em pedaços. Abra o post do vídeo e use o Doc tools do seu computador (servidor.py). ' : 'Esta página também transmite vídeo em pedaços, sem um arquivo único. Esses vídeos não entram na lista.'; note.style.cssText = 'padding:8px 0;border-top:1px solid #ffffff22;font-size:14px'; if (onX) { var go = document.createElement('a'); go.textContent = 'Abrir no Doc tools'; go.target = '_blank'; go.rel = 'noopener'; go.style.color = '#7ce6ff'; go.onclick = function () { go.href = app + '/?link=' + encodeURIComponent(location.href) + '#downloader'; }; go.href = viaApp; note.appendChild(go); } box.appendChild(note);
    var tip = 'Clique em um nome para baixar ou abrir só ele. Se abrir, use o menu de três pontos do vídeo, Fazer download.'; p.style.cssText = 'margin-top:8px;color:#9aa3a8;font-size:13px'; p.textContent = tip; box.appendChild(p);
    var nameOf = function (u) { var t = u.split(/[?#]/)[0].split('/').pop(); try { t = decodeURIComponent(t); } catch (e) {} return t || 'video'; };
    var row = function (u) { var d = document.createElement('div'), a = document.createElement('a'), s = document.createElement('div'); a.href = u; a.target = '_blank'; a.rel = 'noopener'; a.download = ''; a.textContent = nameOf(u); a.style.cssText = 'color:#7ce6ff'; s.style.cssText = 'font-size:13px;color:#9aa3a8'; d.style.cssText = 'padding:8px 0;border-top:1px solid #ffffff22;overflow-wrap:anywhere'; d.appendChild(a); d.appendChild(s); list.appendChild(d); rows[u] = { s: s, st: '' }; };
    var mark = function (u, st, t) { rows[u].st = st; rows[u].s.textContent = t; rows[u].s.style.color = st === 'ok' ? '#9be08a' : st === 'no' ? '#ff8a80' : '#9aa3a8'; };
    var left = function () { return Object.keys(rows).filter(function (u) { return rows[u].st !== 'ok'; }); };
    var label = function () { var k = left().length; all.style.display = n > 0 ? 'block' : 'none'; all.disabled = !run && !k; all.style.opacity = all.disabled ? '.5' : '1'; all.textContent = run ? 'Parar' : !k ? 'Todos baixados' : k === n ? 'Baixar todos (' + n + ')' : 'Baixar os que faltam (' + k + ')'; };
    var mb = function (b) { return (b / 1048576).toFixed(1).replace('.', ',') + ' MB'; };
    var save = function (href, name) { var a = document.createElement('a'); a.href = href; a.download = name; a.style.display = 'none'; document.body.appendChild(a); a.click(); a.remove(); };
    var get = async function (u, c) {
      var name = nameOf(u);
      if (new URL(u).origin === location.origin) { save(u, name); mark(u, 'ok', 'Enviado para os downloads'); await new Promise(function (r) { setTimeout(r, 700); }); return; }
      mark(u, 'run', 'Baixando');
      try {
        var r = await fetch(u, { signal: c.signal }); if (!r.ok) return mark(u, 'no', 'O site respondeu com erro ' + r.status);
        var type = r.headers.get('content-type') || '', tot = +r.headers.get('content-length') || 0, rd = r.body.getReader(), parts = [], got = 0, q;
        if (/html/.test(type)) { rd.cancel(); return mark(u, 'no', 'O link não leva a um vídeo'); }
        while (!(q = await rd.read()).done) { parts.push(q.value); got += q.value.length; if (got > 1.5e9 || tot > 1.5e9) { rd.cancel(); return mark(u, 'no', 'Passa de 1,5 GB. Clique no nome para abrir.'); } mark(u, 'run', 'Baixando, ' + mb(got) + (tot ? ' de ' + mb(tot) : '')); }
        if (got < 5000) return mark(u, 'no', 'É só um pedaço do vídeo, não o arquivo inteiro.');
        if (!/\.[a-z0-9]{2,4}$/i.test(name)) name += /webm/.test(type) ? '.webm' : /audio\/mpeg/.test(type) ? '.mp3' : '.mp4';
        var b = URL.createObjectURL(new Blob(parts, { type: type })); save(b, name); setTimeout(function () { URL.revokeObjectURL(b); }, 60000); mark(u, 'ok', 'Baixado, ' + mb(got));
      } catch (e) { if (c.signal.aborted) mark(u, '', 'Cancelado'); else mark(u, 'no', 'O site não deixa baixar junto. Clique no nome para abrir.'); }
    };
    all.onclick = async function () {
      if (run) return run.abort();
      var c = run = new AbortController(), done = {}, u; label(); p.textContent = 'Se o navegador perguntar, permita baixar vários arquivos.';
      while (!c.signal.aborted && (u = left().filter(function (x) { return !done[x]; })[0])) { done[u] = 1; await get(u, c); }
      run = null; label(); p.textContent = tip;
    };
    var scan = function () {
      see(document); performance.getEntriesByType('resource').forEach(function (r) { add(r.name); });
      var L = Object.keys(S), k = L.length + (parts ? 'p' : ''); if (k === was) return; was = k; L.slice(Math.max(n, 0)).forEach(row); n = L.length; p.style.display = n ? '' : 'none'; label();
      h.textContent = 'Buscador em tempo real: ' + (n ? n + (n > 1 ? ' vídeos ou áudios' : ' vídeo ou áudio') : parts ? 'nenhum arquivo para baixar' : 'nenhum vídeo ainda. Dê play no vídeo.');
      note.style.display = parts ? '' : 'none';
    };
    try { performance.setResourceTimingBufferSize(3000); } catch (e) {}
    scan(); var timer = setInterval(function () { if (box.isConnected) scan(); else { clearInterval(timer); if (run) run.abort(); } }, 1000);
    document.body.appendChild(box);
  }
  $('fav').href = 'javascript:' + encodeURIComponent(`(${finder})(${JSON.stringify(/^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? location.origin : 'http://localhost:8000')})`); $('fav').onclick = e => { e.preventDefault(); $('favmsg').textContent = 'Arraste este botão para a barra de favoritos. Depois, abra a página do vídeo e clique nele lá.'; };
  if (inside) $('dinside').hidden = false;
  self.DocTools.finder = finder;
})();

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
  function lock(b) { busy = b; document.querySelectorAll('#down button:not(#dstop),#down input,#down select').forEach(e => e.disabled = b); $('dstop').hidden = !b; if (!b) { bar(); stopNow = null; } }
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
  function finder() {
    if (/(^|\.)(youtube\.com|youtu\.be)$/i.test(location.hostname)) { alert('O YouTube não permite baixar vídeos por outras ferramentas.'); return; }
    var id = 'doc-tools-busca', old = document.getElementById(id); if (old) old.remove();
    var re = /\.(mp4|m4v|webm|mov|ogv|mp3|m4a|ogg)(?=$|[?#])/i, S = {}, add = function (u, sure) { try { u = new URL(u, document.baseURI).href; } catch (e) { return; } if (/^https?:/.test(u) && (sure || re.test(u)) && !/\.m3u8|\.mpd|\.ts(?=$|\?)/i.test(u)) S[u] = 1; };
    var see = function (d) { d.querySelectorAll('video,audio').forEach(function (v) { if (v.currentSrc || v.src) add(v.currentSrc || v.src, true); }); d.querySelectorAll('video source,audio source').forEach(function (v) { if (v.src) add(v.src, true); }); d.querySelectorAll('a[href]').forEach(function (a) { add(a.href); }); d.querySelectorAll('meta[property^="og:video"]').forEach(function (m) { add(m.content); }); d.querySelectorAll('iframe').forEach(function (f) { try { if (f.contentDocument) see(f.contentDocument); } catch (e) {} }); };
    var box = document.createElement('div'); box.id = id; box.style.cssText = 'position:fixed;z-index:2147483647;top:12px;right:12px;width:min(420px,calc(100vw - 24px));max-height:80vh;overflow:auto;background:#1b2422;color:#eceff1;border:2px solid #f2b632;padding:14px;font:15px/1.4 system-ui,sans-serif;text-align:left';
    var h = document.createElement('div'); h.style.cssText = 'color:#f2b632;margin-bottom:8px;padding-right:28px'; box.appendChild(h);
    var x = document.createElement('button'); x.textContent = '×'; x.setAttribute('aria-label', 'Fechar'); x.style.cssText = 'position:absolute;top:6px;right:6px;width:32px;height:32px;background:none;border:0;color:#fff;font-size:22px;cursor:pointer'; x.onclick = function () { box.remove(); }; box.appendChild(x);
    var list = document.createElement('div'), p = document.createElement('div'), n = -1; box.appendChild(list); p.textContent = 'Clique para baixar ou abrir. Se abrir, use o menu de três pontos do vídeo, Fazer download.'; p.style.cssText = 'margin-top:8px;color:#9aa3a8;font-size:13px'; box.appendChild(p);
    var row = function (u) { var a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener'; a.download = ''; var t = u.split(/[?#]/)[0].split('/').pop(); try { t = decodeURIComponent(t); } catch (e) {} a.textContent = t || u; a.style.cssText = 'display:block;color:#7ce6ff;padding:8px 0;border-top:1px solid #ffffff22;overflow-wrap:anywhere'; list.appendChild(a); };
    var scan = function () {
      see(document); performance.getEntriesByType('resource').forEach(function (r) { add(r.name); });
      var L = Object.keys(S); if (L.length === n) return; L.slice(Math.max(n, 0)).forEach(row); n = L.length; p.hidden = !n;
      h.textContent = 'Buscador em tempo real: ' + (n ? n + (n > 1 ? ' vídeos ou áudios' : ' vídeo ou áudio') : 'nenhum vídeo ainda. Dê play no vídeo.');
    };
    try { performance.setResourceTimingBufferSize(3000); } catch (e) {}
    scan(); var timer = setInterval(function () { if (box.isConnected) scan(); else clearInterval(timer); }, 1000);
    document.body.appendChild(box);
  }
  $('fav').href = 'javascript:' + encodeURIComponent(`(${finder})()`); $('fav').onclick = e => { e.preventDefault(); $('favmsg').textContent = 'Arraste este botão para a barra de favoritos. Depois, abra a página do vídeo e clique nele lá.'; };
  if (inside) $('dinside').hidden = false;
  self.DocTools.finder = finder;
})();

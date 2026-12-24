// Vídeo -> GIF: lê os quadros do trecho escolhido e manda para o codificador.
self.videoToGif = (() => {
  const CORE = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd/ffmpeg-core.js';
  const ask = (w, m, tr = []) => new Promise((ok, no) => { w.onmessage = e => e.data.error ? no(new Error(e.data.error)) : ok(e.data); w.onerror = e => { e.preventDefault?.(); no(new Error(e.message || 'falha')); }; w.postMessage(m, tr); });
  const once = (el, ok, ms) => new Promise((y, n) => { const t = setTimeout(() => fin(n), ms), a = () => fin(y), b = () => fin(n), fin = f => { clearTimeout(t); el.removeEventListener(ok, a); el.removeEventListener('error', b); f(new Error('tempo')); }; el.addEventListener(ok, a); el.addEventListener('error', b); });

  // abre o vídeo: primeiro com o navegador, depois com o leitor próprio
  async function open(file, url, onStep = () => {}) {
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
    try {
      if (v.readyState < 2) await once(v, 'loadeddata', 12000);
      if (!v.videoWidth) throw 0;
      if (!Number.isFinite(v.duration)) { const p = once(v, 'seeked', 8000); v.currentTime = 1e7; await p.catch(() => {}); const d = Number.isFinite(v.duration) ? v.duration : v.currentTime; const q = once(v, 'seeked', 8000); v.currentTime = 0; await q.catch(() => {}); return { v, dur: d, w: v.videoWidth, h: v.videoHeight }; }
      return { v, dur: v.duration, w: v.videoWidth, h: v.videoHeight };
    } catch {}
    v.removeAttribute('src'); v.load();
    onStep('Preparando o leitor deste formato (baixa cerca de 14 MB, só na primeira vez)');
    const k = new Worker('video-worker.js');
    try { const { info } = await ask(k, { file, core: CORE }); return { k, ...info }; }
    catch (e) { k.terminate(); console.error(e); throw new Error('Não consegui ler este arquivo como vídeo. Ele pode estar danificado ou protegido contra cópia.'); }
  }
  const size = (m, width) => { const w = Math.max(16, Math.min(+width || m.w, m.w)); return [Math.round(w), Math.max(16, Math.round(w * m.h / m.w))]; };
  const count = (len, o) => Math.max(1, Math.round(len / o.speed * o.fps));
  const QUAL = { alta: { colors: 256, dither: 12, tol: 3 }, media: { colors: 128, dither: 20, tol: 7 }, leve: { colors: 64, dither: 28, tol: 12 } };

  async function convert(m, a, b, o, onStep = () => {}, stop = () => false) {
    a = Math.max(0, Math.min(a, m.dur ? m.dur - .05 : a)); b = Math.max(a + .1, m.dur ? Math.min(b, m.dur) : b);
    const [w, h] = size(m, o.width), n = count(b - a, o), dt = (b - a) / n, g = new Worker('gif-worker.js'), q = QUAL[o.quality];
    g.postMessage({ start: { W: w, H: h, loop: o.loop, ...q } });
    let cs = 0, done = 0, bytes = 0; const add = async px => { const end = Math.round((done + 1) * 100 / o.fps), d = Math.max(2, end - cs); cs = Math.max(end, cs + d); done++; bytes = (await ask(g, { px, delay: d }, [px])).size; onStep(`Quadro ${done} de ${n}`, done / n, bytes); if (stop()) throw Object.assign(new Error('Conversão cancelada.'), { stop: true }); };
    try {
      if (m.v) {
        const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; m.v.pause();
        for (let i = 0; i < n; i++) {
          const t = Math.min(a + i * dt + .001, (m.dur || 1e9) - .001);
          if (Math.abs(m.v.currentTime - t) > .0005) { const p = once(m.v, 'seeked', 10000); m.v.currentTime = t; await p.catch(() => { throw new Error('O vídeo parou de responder. Tente um trecho menor.'); }); }
          x.drawImage(m.v, 0, 0, w, h); await add(x.getImageData(0, 0, w, h).data.buffer);
        }
      } else {
        const per = Math.max(4, Math.min(80, Math.floor(9e7 / (w * h * 4)))); let last = null;
        for (let i = 0; i < n; i += per) { const z = Math.min(per, n - i), { frames } = await ask(m.k, { t: (a + i * dt).toFixed(3), d: (z * dt + .2).toFixed(3), fps: (1 / dt).toFixed(5), n: z, w, h }); for (const f of frames) { last = f.slice(0); await add(f); } if (frames.length < z) { if (!last) throw new Error('Não consegui ler os quadros deste trecho.'); if (i + z < n && frames.length) continue; break; } }
      }
      onStep('Gravando o GIF', 1, bytes);
      const { done: data } = await ask(g, { end: 1 }); return { data, w, h, frames: done, secs: cs / 100, warn: data.length > 15e6 ? ['O GIF ficou grande. Para diminuir, escolha um trecho menor, menos largura ou menos quadros por segundo.'] : [] };
    } finally { g.terminate(); }
  }
  const close = m => { m?.k?.terminate(); if (m?.v) { m.v.removeAttribute('src'); m.v.load(); } };
  return { open, convert, close, size, count };
})();

// Leitor de vídeo para formatos que o navegador não abre (AVI, WMV, FLV, MKV...)
// e conversor de mídia para MP3 e MP4.
let core, log = [], src, info = '';
async function start(file, coreURL, anyMedia) {
  importScripts(coreURL, new URL('ffmpeg-wasm.js', self.location.href).href);
  const z = Uint8Array.from(atob(self.FFMPEG_GZ), c => c.charCodeAt(0)); self.FFMPEG_GZ = null;
  const wasmBinary = await new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  core = await createFFmpegCore({ wasmBinary, mainScriptUrlOrBlob: '#' + btoa(JSON.stringify({ wasmURL: 'x.wasm', workerURL: '' })) });
  core.setLogger(({ message }) => log.push(message));
  core.FS.mkdir('/in'); core.FS.mount(core.FS.filesystems.WORKERFS, { blobs: [{ name: 'v', data: file }] }, '/in'); src = '/in/v';
  run('-i', src); info = log.join('\n'); const d = /Duration: (\d+):(\d+):([\d.]+)/.exec(info), v = /Video: .*?, (\d{2,5})x(\d{2,5})/.exec(info);
  if (!v && !(anyMedia && /Audio: /.test(info))) throw new Error('sem vídeo');
  return { dur: d ? d[1] * 3600 + d[2] * 60 + +d[3] : 0, w: v ? +v[1] : 0, h: v ? +v[2] : 0 };
}
function run(...a) { log = []; core.setTimeout(-1); core.exec('-hide_banner', '-nostdin', ...a); const r = core.ret; core.reset(); return r; }
// saída inteira em um arquivo: MP3 (só o som) ou MP4
function media(m, dur) {
  const o = '/saida.' + m.to; let ok;
  // a leitura do tempo vem do próprio registro do FFmpeg
  core.setLogger(({ message }) => { log.push(message); const t = /time=(\d+):(\d+):([\d.]+)/.exec(message); if (t && dur) postMessage({ progress: Math.min(1, (t[1] * 3600 + t[2] * 60 + +t[3]) / dur) }); });
  if (m.to === 'mp3') {
    if (!/Audio: /.test(info)) throw new Error('sem áudio');
    ok = run('-i', src, '-vn', '-map', '0:a:0', '-c:a', 'libmp3lame', '-b:a', m.rate + 'k', '-y', o) === 0;
  } else {
    if (!/Video: /.test(info)) throw new Error('sem vídeo');
    const aac = /Audio: aac/.test(info) ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '160k'], tail = ['-map', '0:v:0', '-map', '0:a:0?', '-sn', '-movflags', '+faststart', '-y', o];
    ok = /Video: h264/.test(info) && run('-i', src, '-c:v', 'copy', ...aac, ...tail) === 0;
    if (!ok) ok = run('-i', src, '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '23', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', ...tail) === 0;
  }
  if (!ok) throw new Error(log.slice(-3).join(' '));
  const b = core.FS.readFile(o); core.FS.unlink(o); return b;
}
let dur = 0;
onmessage = async ({ data: m }) => {
  try {
    if (m.file) { const i = await start(m.file, m.core, m.any); dur = i.dur; postMessage({ info: i }); }
    else if (m.to) { const b = media(m, dur); postMessage({ media: b }, [b.buffer]); }
    else { // um pedaço do vídeo, em quadros crus
      const f = '/q.raw'; run('-ss', String(m.t), '-i', src, '-t', String(m.d), '-an', '-sn', '-vf', `fps=${m.fps},scale=${m.w}:${m.h}:flags=lanczos,setsar=1`, '-frames:v', String(m.n), '-f', 'rawvideo', '-pix_fmt', 'rgba', '-y', f);
      let b = new Uint8Array(0); try { b = core.FS.readFile(f); core.FS.unlink(f); } catch {} const s = m.w * m.h * 4, out = []; for (let i = 0; i + s <= b.length; i += s) out.push(b.slice(i, i + s).buffer); postMessage({ frames: out }, out);
    }
  } catch (e) { postMessage({ error: String(e?.message || e) }); }
};

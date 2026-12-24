// Leitor de vídeo para formatos que o navegador não abre (AVI, WMV, FLV, MKV...).
let core, log = [], src;
async function start(file, coreURL) {
  importScripts(coreURL, new URL('ffmpeg-wasm.js', self.location.href).href);
  const z = Uint8Array.from(atob(self.FFMPEG_GZ), c => c.charCodeAt(0)); self.FFMPEG_GZ = null;
  const wasmBinary = await new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  core = await createFFmpegCore({ wasmBinary, mainScriptUrlOrBlob: '#' + btoa(JSON.stringify({ wasmURL: 'x.wasm', workerURL: '' })) });
  core.setLogger(({ message }) => log.push(message));
  core.FS.mkdir('/in'); core.FS.mount(core.FS.filesystems.WORKERFS, { blobs: [{ name: 'v', data: file }] }, '/in'); src = '/in/v';
  run('-i', src); const t = log.join('\n'), d = /Duration: (\d+):(\d+):([\d.]+)/.exec(t), v = /Video: .*?, (\d{2,5})x(\d{2,5})/.exec(t);
  if (!v) throw new Error('sem vídeo'); return { dur: d ? d[1] * 3600 + d[2] * 60 + +d[3] : 0, w: +v[1], h: +v[2] };
}
function run(...a) { log = []; core.setTimeout(-1); core.exec('-hide_banner', '-nostdin', ...a); const r = core.ret; core.reset(); return r; }
onmessage = async ({ data: m }) => {
  try {
    if (m.file) postMessage({ info: await start(m.file, m.core) });
    else { // um pedaço do vídeo, em quadros crus
      const f = '/q.raw'; run('-ss', String(m.t), '-i', src, '-t', String(m.d), '-an', '-sn', '-vf', `fps=${m.fps},scale=${m.w}:${m.h}:flags=lanczos,setsar=1`, '-frames:v', String(m.n), '-f', 'rawvideo', '-pix_fmt', 'rgba', '-y', f);
      let b = new Uint8Array(0); try { b = core.FS.readFile(f); core.FS.unlink(f); } catch {} const s = m.w * m.h * 4, out = []; for (let i = 0; i + s <= b.length; i += s) out.push(b.slice(i, i + s).buffer); postMessage({ frames: out }, out);
    }
  } catch (e) { postMessage({ error: String(e?.message || e) }); }
};

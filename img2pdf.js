// Imagens -> PDF. JPG e PNG entram sem recompressão; os demais formatos passam pelo canvas.
self.imagesToPdf = (() => {
  const SIZES = { a4: [595.28, 841.89], carta: [612, 792], oficio: [612, 1008] };
  const isJpg = b => b[0] === 0xFF && b[1] === 0xD8, isPng = b => b[0] === 0x89 && b[1] === 0x50;
  function exif(b) { // orientação gravada pela câmera
    const v = new DataView(b.buffer, b.byteOffset, b.length); let o = 2;
    while (o + 10 < b.length) {
      const mk = v.getUint16(o); if (mk >> 8 !== 0xFF || mk === 0xFFDA) return 1;
      if (mk === 0xFFE1 && v.getUint32(o + 4) === 0x45786966) {
        const t = o + 10, le = v.getUint16(t) === 0x4949, d = t + v.getUint32(t + 4, le), n = v.getUint16(d, le);
        for (let i = 0; i < n; i++) if (v.getUint16(d + 2 + i * 12, le) === 0x0112) return v.getUint16(d + 10 + i * 12, le);
        return 1;
      }
      o += 2 + v.getUint16(o + 2);
    }
    return 1;
  }
  async function embed(pdf, it) {
    const b = new Uint8Array(await it.file.arrayBuffer());
    let turned = !!it.rot;
    try { if (isJpg(b) && exif(b) !== 1) turned = true; } catch {}
    if (!turned) try { if (isJpg(b)) return await pdf.embedJpg(b); if (isPng(b)) return await pdf.embedPng(b); } catch {}
    const im = new Image(); im.src = it.url;
    try { await im.decode(); } catch { throw new Error(`Não consegui abrir "${it.file.name}". Salve a imagem como JPG ou PNG e tente de novo.`); }
    const q = (it.rot || 0) % 360, side = q % 180 !== 0, w = im.naturalWidth || 1000, h = im.naturalHeight || 1000, k = Math.min(1, 6000 / Math.max(w, h));
    const c = document.createElement('canvas'); c.width = Math.round((side ? h : w) * k); c.height = Math.round((side ? w : h) * k);
    const g = c.getContext('2d'); if (isJpg(b)) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
    g.translate(c.width / 2, c.height / 2); g.rotate(q * Math.PI / 180); g.drawImage(im, -w * k / 2, -h * k / 2, w * k, h * k);
    const blob = await new Promise(r => c.toBlob(r, isJpg(b) ? 'image/jpeg' : 'image/png', .93));
    const d = new Uint8Array(await blob.arrayBuffer());
    return isJpg(b) ? pdf.embedJpg(d) : pdf.embedPng(d);
  }
  async function convert(items, opt, name, onStep = () => {}) {
    const pdf = await PDFLib.PDFDocument.create(); pdf.setTitle(name); pdf.setCreator('Doc tools');
    const m = +opt.margin;
    for (let i = 0; i < items.length; i++) {
      onStep(`Imagem ${i + 1} de ${items.length}`);
      const im = await embed(pdf, items[i]);
      let w, h;
      if (opt.size === 'imagem') { const k = Math.min(.75, 14000 / Math.max(im.width, im.height)); w = im.width * k + 2 * m; h = im.height * k + 2 * m; }
      else { [w, h] = SIZES[opt.size]; if (opt.orient === 'paisagem' || (opt.orient === 'auto' && im.width > im.height)) [w, h] = [h, w]; }
      const k = Math.min((w - 2 * m) / im.width, (h - 2 * m) / im.height), iw = im.width * k, ih = im.height * k;
      pdf.addPage([w, h]).drawImage(im, { x: (w - iw) / 2, y: (h - ih) / 2, width: iw, height: ih });
    }
    return { data: await pdf.save(), pages: items.length, warn: [] };
  }
  return { convert };
})();

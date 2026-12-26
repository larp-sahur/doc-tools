// Baixar do YouTube e do X (Twitter): conversa com servidor.py, que roda no
// computador da pessoa. Sem ele (GitHub Pages, por exemplo), mostra como abrir.
(() => {
  const { el, kb, $ } = self.DocTools;
  const say = (t, bad) => { $('yst').textContent = t; $('yst').classList.toggle('err', !!bad); };
  const fail = m => Object.assign(new Error(m), { say: true });
  async function api(path, o) {
    let r; try { r = await fetch('api/' + path, o); } catch { throw fail('O servidor do Doc tools foi fechado. Abra de novo com python3 servidor.py.'); }
    const d = await r.json(); if (!r.ok) throw fail(d.erro); return d;
  }
  let id = null;
  const lock = b => { for (const i of ['ylink', 'ytipo', 'yalt', 'ygo']) $(i).disabled = b; $('ystop').hidden = !b; $('ystop').disabled = false; $('ybar').hidden = true; };
  $('ytipo').onchange = () => { $('yaltbox').hidden = $('ytipo').value === 'mp3'; };
  $('ystop').onclick = () => { if (!id) return; $('ystop').disabled = true; say('Cancelando…'); api('trabalhos/' + id, { method: 'DELETE' }).catch(() => {}); };
  $('yform').onsubmit = async e => {
    e.preventDefault(); const body = JSON.stringify({ link: $('ylink').value, tipo: $('ytipo').value, altura: $('yalt').value });
    lock(true); say('Procurando o vídeo'); $('yout').replaceChildren();
    try {
      let t = await api('trabalhos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }); id = t.id;
      while (t.estado === 'baixando') {
        await new Promise(r => setTimeout(r, 600)); t = await api('trabalhos/' + id); const p = t.progresso;
        if (t.estado === 'baixando' && !$('ystop').disabled) { say(t.etapa + (p == null ? '' : `, ${Math.round(p * 100)}%`)); $('ybar').hidden = p == null; $('ybar').firstElementChild.style.width = (p || 0) * 100 + '%'; }
      }
      if (t.estado === 'erro') throw fail(t.erro);
      if (t.estado === 'cancelado') return say('Cancelado.');
      const links = t.arquivos.map(f => el('a', { href: f.url, download: f.nome, textContent: `${f.nome}, ${kb(f.tamanho)}` }));
      $('yout').append(...links); say('Pronto. Se o download não começar sozinho, clique no nome do arquivo.');
      for (const a of links) { a.click(); await new Promise(r => setTimeout(r, 700)); }
    } catch (x) { if (!x.say) console.error(x); say(x.say ? x.message : 'Algo deu errado. Tente de novo.', true); }
    finally { id = null; lock(false); }
  };
  $('ylink').value = new URLSearchParams(location.search).get('link') || '';
  (async () => {
    let on = false; if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) try { on = (await api('status')).docTools === true; } catch {}
    $('yform').hidden = !on; $('yoff').hidden = on;
  })();
})();

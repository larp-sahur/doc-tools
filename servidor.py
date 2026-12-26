"""Servidor local do Doc tools.

Abre o aplicativo em http://localhost:8000 e baixa vídeos do YouTube e do X
(Twitter) com o yt-dlp. Atende só este computador.
"""
import argparse
import json
import re
import shutil
import sys
import tempfile
import threading
import time
import uuid
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, quote, unquote, urlsplit

try:
    import deno
    import imageio_ffmpeg
    import yt_dlp
    from yt_dlp.utils import DownloadCancelled
except ImportError as e:
    raise SystemExit(f'Falta instalar um componente ({e.name}). Rode: python3 -m pip install -r requirements.txt')

RAIZ = Path(__file__).resolve().parent
ALTURAS = {'max', '1080', '720', '480'}
GUARDAR = 3600  # segundos que um arquivo pronto fica disponível
YOUTUBE = {'youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com'}
X = {'x.com', 'www.x.com', 'mobile.x.com', 'twitter.com', 'www.twitter.com', 'mobile.twitter.com'}


def normalizar(link):
    """Devolve o endereço limpo de um vídeo do YouTube ou post do X, ou None."""
    link = link.strip()
    if not re.match(r'https?://', link, re.I):
        link = 'https://' + link
    try:
        u = urlsplit(link)
        host = (u.hostname or '').lower()
    except ValueError:
        return None
    if host in YOUTUBE or host == 'youtu.be':
        if host == 'youtu.be':
            video = u.path.strip('/')
        elif u.path.rstrip('/') == '/watch':
            video = parse_qs(u.query).get('v', [''])[0]
        else:
            m = re.fullmatch(r'/(?:shorts|live|embed)/([^/]+)/?', u.path)
            video = m[1] if m else ''
        return f'https://www.youtube.com/watch?v={video}' if re.fullmatch(r'[\w-]{11}', video, re.A) else None
    if host in X:
        m = re.match(r'/(?:i/web|\w+)/status/(\d+)(/video/\d+)?(?:/|$)', u.path, re.A)
        return f'https://x.com/i/status/{m[1]}{m[2] or ""}' if m else None
    return None


def explicar(erro):
    """Troca a mensagem do yt-dlp por uma que diga o que fazer."""
    erro = erro.split('; please report')[0]
    for padrao, texto in (
        (r'resolve|timed out|connect|connection|network', 'Não consegui falar com o site. Verifique a internet e tente de novo.'),
        (r'not a bot|age|NSFW|log ?in|sign in|cookies|authentication|authenticated|protected',
         'O site pede login para este vídeo. Abra o servidor com --cookies e o nome do navegador em que você já entrou na conta (veja o README).'),
        (r'no video|There.s no video', 'Este post não tem vídeo.'),
        (r'private|unavailable|removed|suspended|not exist|not found|404', 'O vídeo é privado, foi removido ou não está disponível na sua região.'),
    ):
        if re.search(r'\b(?:' + padrao + r')\b', erro, re.I):
            return texto
    return 'Não consegui baixar este vídeo. O site pode ter mudado: atualize com "pip install -U -r requirements.txt" e tente de novo.'


class Trabalho:
    def __init__(self, link, tipo, altura, pasta, cookies):
        self.id = uuid.uuid4().hex
        self.link, self.tipo, self.altura, self.cookies = link, tipo, altura, cookies
        self.pasta = Path(pasta) / self.id
        self.pasta.mkdir()
        self.estado, self.etapa, self.progresso, self.erro = 'baixando', 'Procurando o vídeo', None, None
        self.arquivos, self.fim, self.parar = [], None, threading.Event()

    # o yt-dlp usa este objeto como registro; toda mensagem é uma chance de cancelar
    def debug(self, _):
        if self.parar.is_set():
            raise DownloadCancelled()

    info = warning = debug

    def error(self, msg):
        print('yt-dlp:', msg)

    def _baixando(self, d):
        self.debug('')
        if d['status'] != 'downloading':
            return
        total = d.get('total_bytes') or d.get('total_bytes_estimate')
        feito = d.get('downloaded_bytes') or 0
        so_som = (d.get('info_dict') or {}).get('vcodec') == 'none'
        self.etapa = 'Baixando o som' if so_som else 'Baixando o vídeo'
        self.progresso = min(feito / total, 1) if total else None

    def _finalizando(self, d):
        self.debug('')
        if d['status'] == 'started':
            self.etapa, self.progresso = 'Finalizando o arquivo', None

    def _filtro(self, info, *, incomplete=False):
        if info.get('is_live') or info.get('live_status') == 'is_upcoming':
            self.erro = 'Transmissões ao vivo só podem ser baixadas depois que terminam.'
            return self.erro
        return None

    def opcoes(self):
        o = {
            'outtmpl': str(self.pasta / '%(title).100B [%(id)s].%(ext)s'),
            'windowsfilenames': True,
            'noplaylist': True,
            'logger': self,
            'progress_hooks': [self._baixando],
            'postprocessor_hooks': [self._finalizando],
            'match_filter': self._filtro,
            'ffmpeg_location': imageio_ffmpeg.get_ffmpeg_exe(),
            'js_runtimes': {'deno': {'path': deno.find_deno_bin()}},
            'socket_timeout': 20,
        }
        if self.cookies:
            o['cookiesfrombrowser'] = (self.cookies,)
        if self.tipo == 'mp3':
            o['format'] = 'ba/b'
            o['postprocessors'] = [{'key': 'FFmpegExtractAudio', 'preferredcodec': 'mp3', 'preferredquality': '192'}]
        else:
            # H.264 e AAC abrem em qualquer aparelho; o tamanho escolhido vem antes
            o['format'] = 'bv*+ba/b'
            o['format_sort'] = ['res' if self.altura == 'max' else f'res:{self.altura}', 'vcodec:h264', 'acodec:aac']
            o['merge_output_format'] = 'mp4'
            o['postprocessors'] = [{'key': 'FFmpegVideoRemuxer', 'preferedformat': 'mp4'}]
        return o

    def rodar(self):
        try:
            with yt_dlp.YoutubeDL(self.opcoes()) as y:
                y.download([self.link])
            self.debug('')
            self.arquivos = sorted(p for p in self.pasta.iterdir() if p.suffix == '.' + self.tipo)
            if self.arquivos:
                self.estado = 'pronto'
            else:
                self.estado, self.erro = 'erro', self.erro or 'Este link não tem vídeo para baixar.'
        except DownloadCancelled:
            self.estado = 'cancelado'
        except Exception as e:
            self.estado, self.erro = 'erro', explicar(str(e))
        finally:
            self.fim = time.time()
            if self.estado != 'pronto':
                shutil.rmtree(self.pasta, ignore_errors=True)

    def json(self):
        return {'id': self.id, 'estado': self.estado, 'etapa': self.etapa, 'progresso': self.progresso, 'erro': self.erro,
                'arquivos': [{'nome': p.name, 'tamanho': p.stat().st_size, 'url': f'api/trabalhos/{self.id}/{i}'}
                             for i, p in enumerate(self.arquivos)]}


class Servidor(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, porta, pasta, cookies=None):
        super().__init__(('127.0.0.1', porta), partial(Pedido, directory=str(RAIZ)))
        self.pasta, self.cookies, self.trabalhos = pasta, cookies, {}
        self.hosts = {f'{h}:{self.server_port}' for h in ('localhost', '127.0.0.1')}

    def handle_error(self, request, client_address):
        if not isinstance(sys.exc_info()[1], ConnectionError):  # navegador fechou a conexão: normal
            super().handle_error(request, client_address)

    def criar(self, link, tipo, altura):
        for t in list(self.trabalhos.values()):
            if t.fim and time.time() - t.fim > GUARDAR:
                del self.trabalhos[t.id]
                shutil.rmtree(t.pasta, ignore_errors=True)
        t = Trabalho(link, tipo, altura, self.pasta, self.cookies)
        self.trabalhos[t.id] = t
        threading.Thread(target=t.rodar, daemon=True).start()
        return t


class Pedido(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript'}

    def log_message(self, *a):
        pass

    def permitido(self):
        """Só páginas deste próprio servidor podem usá-lo; outros sites, não."""
        origem = self.headers.get('Origin')
        if self.headers.get('Host') in self.server.hosts and (not origem or urlsplit(origem).netloc in self.server.hosts):
            return True
        self.responder(403, {'erro': 'Pedido recusado.'})
        return False

    def responder(self, codigo, dados):
        corpo = json.dumps(dados).encode()
        self.send_response(codigo)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(corpo)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(corpo)

    def trabalho(self):
        m = re.fullmatch(r'/api/trabalhos/(\w+)(?:/(\d+))?', urlsplit(self.path).path, re.A)
        t = m and self.server.trabalhos.get(m[1])
        if not t:
            self.responder(404, {'erro': 'Este download não existe mais. Comece de novo.'})
            return None, None
        return t, m[2]

    def do_GET(self):
        if not self.permitido():
            return
        caminho = unquote(urlsplit(self.path).path)
        if caminho == '/api/status':
            return self.responder(200, {'docTools': True})
        if caminho.startswith('/api/'):
            t, n = self.trabalho()
            if t:
                self.responder(200, t.json()) if n is None else self.enviar(t, int(n))
            return
        if '/.' in caminho.replace('\\', '/'):  # .git, .venv
            return self.send_error(404)
        super().do_GET()

    def do_HEAD(self):
        self.send_error(405)

    def enviar(self, t, n):
        if n >= len(t.arquivos):
            return self.responder(404, {'erro': 'Arquivo não encontrado.'})
        p = t.arquivos[n]
        with p.open('rb') as f:
            self.send_response(200)
            self.send_header('Content-Type', 'audio/mpeg' if p.suffix == '.mp3' else 'video/mp4')
            self.send_header('Content-Length', str(p.stat().st_size))
            self.send_header('Content-Disposition', f"attachment; filename*=UTF-8''{quote(p.name, safe='')}")
            self.end_headers()
            try:
                shutil.copyfileobj(f, self.wfile, 1 << 20)
            except ConnectionError:
                pass  # a pessoa cancelou o download no navegador

    def do_POST(self):
        if not self.permitido():
            return
        if self.path != '/api/trabalhos':
            return self.responder(404, {'erro': 'Não encontrado.'})
        try:
            if self.headers.get_content_type() != 'application/json':
                raise ValueError
            d = json.loads(self.rfile.read(min(int(self.headers.get('Content-Length', 0)), 10000)))
            link, tipo, altura = str(d['link']), d.get('tipo', 'mp4'), str(d.get('altura', '1080'))
            if tipo not in ('mp4', 'mp3') or altura not in ALTURAS:
                raise ValueError
        except (ValueError, KeyError, TypeError, AttributeError):
            return self.responder(400, {'erro': 'Pedido inválido.'})
        url = normalizar(link)
        if not url:
            return self.responder(400, {'erro': 'Use o link de um vídeo do YouTube ou de um post do X (Twitter).'})
        self.responder(201, self.server.criar(url, tipo, altura).json())

    def do_DELETE(self):
        if not self.permitido():
            return
        t, _ = self.trabalho()
        if t:
            t.parar.set()
            self.responder(200, t.json())


def main():
    a = argparse.ArgumentParser(description='Abre o Doc tools neste computador, com download do YouTube e do X.')
    a.add_argument('--porta', type=int, default=8000)
    a.add_argument('--cookies', metavar='NAVEGADOR', choices=sorted(yt_dlp.cookies.SUPPORTED_BROWSERS),
                   help='usa o login deste navegador (firefox, chrome, edge...) para vídeos que pedem conta')
    o = a.parse_args()
    with tempfile.TemporaryDirectory(prefix='doc-tools-', ignore_cleanup_errors=True) as pasta:
        try:
            s = Servidor(o.porta, pasta, o.cookies)
        except OSError as e:
            raise SystemExit(f'Não consegui abrir a porta {o.porta} ({e.strerror}). Tente --porta 8001.')
        print(f'Doc tools em http://localhost:{s.server_port}/#downloader (Ctrl+C para fechar)')
        try:
            s.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()

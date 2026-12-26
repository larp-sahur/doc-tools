# Doc tools

Ferramentas de arquivos e mídia que rodam inteiras no navegador. Os arquivos não são enviados a nenhum servidor.

Acesse em <https://larp-sahur.github.io/doc-tools/>.

## Doc tools

| Conversão | O que faz |
|---|---|
| Word para PDF | Mantém textos, tabelas, listas, imagens, cabeçalhos e numeração de páginas |
| Excel para PDF | Células, cores, bordas, formas, imagens, gráficos simples e configuração de impressão |
| Imagens para PDF | Junta, ordena e gira imagens, com escolha de página e margem |
| PDF para Word | Refaz parágrafos, títulos, listas, tabelas e colunas; lê páginas digitalizadas (OCR em português) |
| PDF para Excel | Tabelas viram células, desenhos viram formas editáveis e números viram valores |
| Vídeo para GIF | MP4, MOV, WebM, AVI, WMV, MKV, FLV e outros, com escolha do trecho |

## Downloader tools

- **Buscador em tempo real:** botão para arrastar até a barra de favoritos. Ele roda dentro da página visitada e lista os arquivos de vídeo dela, conforme são carregados. O botão "Baixar todos" baixa a lista inteira, um arquivo depois do outro.
- **Pixeldrain:** o mesmo botão, clicado em um álbum (`/l/`), arquivo (`/u/`) ou pasta (`/d/`) do Pixeldrain, lista todos os vídeos de uma vez, com as subpastas, e aceita vários links colados. "Baixar todos" salva três por vez na pasta escolhida e pula os que já estão lá. Isso vale no Chrome e no Edge; no Firefox e no Safari, baixa um por vez, até 1,5 GB cada. Valem os limites do Pixeldrain para contas gratuitas, e arquivos que pedem verificação precisam ser baixados na página deles.
- **Conversor:** transforma um vídeo ou áudio do aparelho em MP4 ou MP3.

Quem já tinha o Buscador na barra de favoritos precisa arrastá-lo de novo para usar no Pixeldrain.

Não baixa vídeos do YouTube, transmissões em pedaços (HLS, DASH) nem vídeos protegidos. Baixe só o que é seu ou o que você tem permissão para baixar.

## Como abrir

Para rodar no seu computador, o aplicativo precisa ser servido por HTTP; abrir o `index.html` com dois cliques não basta. Na pasta do projeto:

```
python3 -m http.server 8000
```

Depois, acesse <http://localhost:8000>. É preciso internet, porque parte das bibliotecas vem do jsDelivr. Não há etapa de compilação.

## Arquivos

| Arquivo | Função |
|---|---|
| `index.html` | Tela, estilos e controle das conversões |
| `docx2pdf.js` | Word para PDF |
| `xlsx2pdf.js` | Excel para PDF |
| `img2pdf.js` | Imagens para PDF |
| `pdf2docx.js` | Leitura de PDF, OCR e geração do Word |
| `pdf2xlsx.js` | PDF para Excel (usa a leitura de `pdf2docx.js`) |
| `vid2gif.js`, `gif-worker.js`, `video-worker.js` | Vídeo para GIF |
| `downloader.js` | Buscador em tempo real (favorito) e conversão para MP4 e MP3 |
| `pixeldrain.js` | Parte do Buscador que lista e baixa os vídeos do Pixeldrain |
| `font-*.js` | Fontes incorporadas aos PDFs |
| `ocr-por.js` | Modelo de português do OCR |
| `ffmpeg-wasm.js` | Leitor de vídeo para formatos que o navegador não abre |

## Limites conhecidos

- Arquivos antigos `.doc` e `.xls` precisam ser salvos como `.docx` e `.xlsx`.
- Fórmulas não ficam guardadas em PDF. Só totais que batem com a soma da coluna são recriados.
- SmartArt e algumas regras de formatação condicional não são convertidos.
- Texto reconhecido por OCR precisa de revisão.

## Componentes de terceiros

| Componente | Licença |
|---|---|
| JSZip | MIT ou GPL-3.0 |
| pdf-lib, @pdf-lib/fontkit | MIT |
| docx-preview | Apache-2.0 |
| PDF.js | Apache-2.0 |
| SheetJS SSF | Apache-2.0 |
| Tesseract.js | Apache-2.0 |
| Modelo de português do OCR (`@tesseract.js-data/por`) | MIT |
| FFmpeg (`@ffmpeg/core` 0.12.10, em `ffmpeg-wasm.js`) | GPL-2.0 ou posterior |
| Carlito, Caladea, Liberation, Jersey 10 | Licenças livres de fontes (OFL, Apache-2.0) |

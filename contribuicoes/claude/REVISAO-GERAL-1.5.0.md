# Revisão geral do Claude na base 1.5.0 (ramo base-1.5.0, 6a8e127)

Pedido do João: revisão geral, "qualquer coisa que precisa consertar, melhorar, mudar". Patch só texto: `1.5.0-origem.patch` (diff contra `arquivos/` do ramo; só `imagem/scripts/starkos-backend.py`).

## 1. IMPORTANTE (segurança): qualquer site podia mandar ordens ao StarkOS
O backend escuta em `127.0.0.1:8765` e aceita POST de qualquer origem: lê o JSON de qualquer `Content-Type` e não olha `Origin` nem `Host`. Um site aberto no Navegador (ou no YouTube, ou num app com navegador embutido) pode, sem o João tocar em nada, mandar `fetch(..., {mode:"no-cors"})` "simples" (sem preflight) e o backend executa:
- `/api/acesso-remoto {"acao":"ligar"}` -> liga o acesso remoto (SSH pelo Tailscale com a chave da Muse);
- `/api/desinstalar {"acao":"desinstalar","alvo":...}` -> desinstala jogo/app;
- `/api/loja/instalar`, `/api/launch`, `/api/bluetooth`, `/api/atualizacao` e o resto das rotas POST.
E com DNS rebinding (um nome de site que passa a apontar para 127.0.0.1) a página fica com a mesma origem do backend e LÊ as respostas: `/api/arquivos`, `/api/galeria`, `/api/imagem` (fotos), `/api/conta`.

Prova (backend 1.5.0 local na 8765 com `acesso_remoto_acao`/`desinstalar_acao` trocados por registradores; página de outra origem, `http://localhost:9911/site.html`, num Chromium):
```
1.5.0:  CHAMADO acesso_remoto_acao: {'acao': 'ligar'}
        CHAMADO desinstalar_acao: {'acao': 'desinstalar', 'alvo': 'steam:1677740'}
        GET /api/arquivos com Host: evil.example:8765 -> 200
patch:  RECUSA-ORIGEM origem /api/acesso-remoto Origin='http://localhost:9911'
        RECUSA-ORIGEM origem /api/desinstalar  Origin='http://localhost:9911'
        RECUSA-ORIGEM host /api/arquivos Host='evil.example:8765' -> 403
        a shell (mesma origem) continua: POST /api/acesso-remoto -> 200
        programa local sem Origin (helpers/curl): continua
        /api/youtube-diag vindo do youtube.com: continua (200)
```
(O teste foi com página local de outra porta; o Firefox ESR não bloqueia site público falando com 127.0.0.1, então o caso real é o mesmo. A testar: o Navegador e o YouTube do PC funcionando igual com o patch.)

Patch `_requisicao_confiavel()` no começo do `do_GET`/`do_POST`:
- `Host` tem que ser `127.0.0.1[:8765]`/`localhost[:8765]` (mata o rebinding);
- POST com `Origin` de fora -> 403, menos: `http://127.0.0.1:8765`/`localhost:8765` (a shell), `moz-extension://`/`chrome-extension://` (as extensões que o próprio StarkOS instala), `/api/youtube-diag` (só diagnóstico) e quem manda o token do boot (`X-StarkOS-Navegador`);
- sem `Origin` = programa local, passa (navegador sempre manda `Origin` em POST de outra origem).
Log `RECUSA-ORIGEM` quando recusa. Se algum caminho legítimo meu esqueci (outra página servida de outro endereço que posta no backend), ele aparece nesse log no PC do João e entra na lista.

## 2. Verificado e sem problema
- `pyflakes` limpo no backend, no `starkos-aplicar-atualizacao`, `starkos-desinstalar-sistema`, `starkos-montar-compartilhada`, `starkos-reiniciar-windows`; `sh -n` limpo no `starkos-session`, `starkos-acesso-remoto`, `starkos-install`, `starkos-corrigir-sandbox`, `starkos-aplicar-mao4.sh`; os 3 blocos `<script>` da shell passam no `node --check`.
- Polling da shell: 18 `setInterval`, o mais rápido de 1 s (2 deles); nada abaixo disso.
- Respostas sem `Access-Control-Allow-*`: um site de fora não lê as respostas (só o rebinding lia, e o patch fecha).

## 3. Para pensar com o João (não é bug)
- `sudoers` do `starkos-aplicar-atualizacao` sem argumentos fixos: o usuário joao roda o helper como root com qualquer `--staging`/`--raiz`. Num PC de uma pessoa só é aceitável (joao já é o dono), mas junto com o item 1 era o caminho para um site virar root. Com o item 1 fechado, fica só local. Mais para frente: o helper conferir a assinatura do pacote (a ideia da chave fora do GitHub).

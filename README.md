# radar-cripto

Preço do BTC em tempo real, gráfico e notícias de cripto, economia e segurança digital.
Roda como Cloudflare Worker (`worker.js`).

## Avisos no app

Botão "Ligar avisos" no topo (no iPhone, só pelo ícone da tela inicial, iOS 16.4+). Resumo diário, BTC com variação de 5% em 24h e notícias de impacto 9+, até 8 por dia. O WhatsApp continua desligado enquanto os segredos não existirem.

## Minha carteira e segurança

- A senha não sai do aparelho. PBKDF2 (600 mil rodadas) gera uma chave de login (o servidor guarda só o hash com sal) e outra que cifra a carteira (AES-GCM). O KV guarda apenas o texto cifrado.
- Senha esquecida = carteira perdida. Para liberar o nome, apague `user:<nome>` e `wallet:<nome>` no KV.
- Sessão de 30 dias em cookie `__Host-`, HttpOnly, Secure, SameSite=Strict. Pedidos de outra origem são recusados.
- Freio de tentativas por endereço e por conta. CSP libera só o script da própria página; o TradingView fica em iframe.
- Limite: quem controla o código (GitHub ou Cloudflare) poderia alterá-lo para capturar senhas. Proteja essas contas com verificação em duas etapas.

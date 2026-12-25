# radar-cripto

Preço do BTC em tempo real, gráfico e notícias de cripto, economia e segurança digital.
Roda como Cloudflare Worker (`worker.js`).

## Avisos no app

Botão "Ligar avisos" no topo (no iPhone, só pelo ícone da tela inicial, iOS 16.4+). Resumo diário, BTC com variação de 5% em 24h e notícias de impacto 9+, até 8 por dia. O WhatsApp continua desligado enquanto os segredos não existirem.

## Minha carteira

Aba com login por pessoa (até 20 contas). A senha é derivada no navegador (PBKDF2) e só o hash com sal vai para o KV. Sessão de 30 dias em cookie HttpOnly. Não há recuperação de senha; para liberar um nome, apague `user:<nome>` no KV. Os valores ficam no KV sem criptografia, visíveis para o dono da conta Cloudflare.

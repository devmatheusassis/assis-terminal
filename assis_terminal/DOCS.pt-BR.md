# Assis Terminal

[Documentation in English](https://github.com/devmatheusassis/assis-terminal/blob/main/assis_terminal/DOCS.md)

Terminal do Home Assistant e cliente SSH, com o resultado de cada comando.

**Idioma / Language:** o app abre em inglês. Para usar em português, abra **Settings → Idioma / Language → Português**.

## Começar
1. Inicie o add-on e ligue **Mostrar na barra lateral**.
2. Abra **Assis Terminal**. O terminal do Home Assistant já aparece pronto.
3. Em **Conexões**, adicione outros computadores por senha ou chave SSH.

## No celular
- **Linha de comando:** escreva, corrija e envie. As sugestões vêm do que você já usou.
- **Tela inicial:** em **Ajustes**, ligue ou desligue e escolha o símbolo e o nome desenhado ao lado dele. Em telas estreitas, um nome longo aparece em texto comum.
- **Colar:** use a tecla de colar ou segure o dedo no terminal. O texto vai para o campo de comando; confira e toque na seta para executar. Se o navegador ou o app não liberar a área de transferência, segure o dedo no campo de comando e toque em **Colar**.
- **Copiar saída:** copia só o que o último comando escreveu. Se ele ainda estiver rodando, copia o que já apareceu.
- **Rolar, beliscar, segurar:** histórico, tamanho da letra, e colar ou copiar.
- **Aa:** tamanho da letra do terminal, dos botões e das telas, guardado em cada aparelho.

## Resultado dos comandos
Funciona no terminal local e em servidores com bash ou zsh. Em outros aparelhos o terminal abre normalmente, sem o resultado.
Um comando que começa com espaço não vai para o histórico.

## Pedidos remotos
Permite que um assistente ou outra ferramenta peça a execução de um comando, sempre com a sua aprovação. Vem desligado.

1. Crie no Home Assistant um usuário administrador só para quem vai pedir.
2. Em **Ajustes → Pedidos remotos**, escolha esse usuário, o celular que recebe o aviso e ligue a função.
3. Quando chegar um pedido, leia o comando inteiro e toque em **Executar** ou **Recusar**.

Cada pedido vale uma vez e expira em 5 minutos. O comando roda por no máximo 15 minutos e fica em **Execuções**. Quem pede não consegue aprovar com o próprio usuário.
**Atenção:** um comando aprovado tem acesso às pastas e ao Supervisor. Recuse o que não entender. Um administrador do Home Assistant já consegue abrir o terminal; por isso, só dê esse acesso a quem você confia.

Para integrar, envie o evento `assis_terminal_pedido` com `id` (16 a 64 dígitos hexadecimais, novo a cada pedido), `comando`, `motivo` e `chave` (chave pública X25519 em base64). O andamento fica em `sensor.assis_terminal_pedido`, e a saída volta no atributo `saida`, cifrada para essa chave (HKDF-SHA256, ChaCha20-Poly1305 e zlib, como em `pedidos.py`).

## Segurança
- O acesso é só pelo Home Assistant e só para administradores.
- O add-on lê e grava nas pastas de configuração, add-ons, backup, mídia, share e ssl, e controla o Supervisor (nível gerente).
- Senhas e chaves salvas ficam nos dados do add-on e entram nos backups do Home Assistant. Proteja seus backups com senha, ou deixe a senha em branco para digitá-la a cada conexão.
- Na primeira conexão com um servidor, confira a identidade mostrada. O add-on avisa se ela mudar.
- As saídas dos comandos ficam guardadas por 30 dias. Mude isso em **Ajustes**.

## Autor
Desenvolvido por Matheus Henrique de Assis · [LinkedIn](https://www.linkedin.com/in/matheusdeassis)

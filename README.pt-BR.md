<p align="center"><img src="assis_terminal/logo.png" alt="Assis Terminal" width="260"></p>

<p align="center"><a href="README.md">English</a> · <b>Português</b></p>

Terminal e cliente SSH para o Home Assistant, pensado para o celular e para o computador.

- Mostra se cada comando deu certo ou qual erro deu, e quanto tempo levou.
- Guarda o histórico com a saída, para buscar, copiar e executar de novo.
- Conecta por SSH em outros computadores da rede, com senha ou chave.
- Cores no comando enquanto você digita, teclas especiais e botão de colar no celular.
- As sessões continuam rodando quando a tela apaga ou a conexão cai.
- Tamanhos ajustáveis para a letra do terminal, os botões e as telas, guardados em cada aparelho.
- Pedidos remotos: um assistente pede um comando, e você aprova ou recusa pelo celular (desligado por padrão).
- Em inglês ou português: abre em inglês, e o idioma muda em **Settings → Idioma / Language**.
- Logs do Home Assistant, do Supervisor e dos add-ons, com erros e avisos destacados.

## Instalar
Clique no botão, confirme a adição do repositório no seu Home Assistant e toque em **Instalar**:

[![Abrir o Assis Terminal no meu Home Assistant](https://my.home-assistant.io/badges/supervisor_app.svg)](https://my.home-assistant.io/redirect/supervisor_app/?app=cfd577f3_assis_terminal&repository_url=https%3A%2F%2Fgithub.com%2Fdevmatheusassis%2Fassis-terminal)

Depois inicie o app e ligue **Mostrar na barra lateral**.

<details>
<summary>O botão não abriu? Instale manualmente</summary>

1. Abra **Ajustes → Apps → Loja de apps** (em versões antigas, **Add-ons**).
2. No menu **⋮ → Repositórios**, adicione `https://github.com/devmatheusassis/assis-terminal`.
3. Procure por **Assis Terminal** e instale.

Ou use este botão, que só adiciona o repositório:

[![Adicionar o repositório ao meu Home Assistant](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Fdevmatheusassis%2Fassis-terminal)
</details>

Precisa do Home Assistant OS, em computador amd64 ou aarch64.

Uso e segurança: [documentação](assis_terminal/DOCS.pt-BR.md).

## Autor
Desenvolvido por **Matheus Henrique de Assis** · [LinkedIn](https://www.linkedin.com/in/matheusdeassis)

## Licença
[MIT](LICENSE). Os componentes de terceiros seguem as [próprias licenças](assis_terminal/web/vendor/LICENCAS.txt).

# Assis Terminal

Terminal do Home Assistant e cliente SSH, com o resultado de cada comando.

## Começar
1. Inicie o add-on e ligue **Mostrar na barra lateral**.
2. Abra **Assis Terminal**. O terminal do Home Assistant já aparece pronto.
3. Em **Conexões**, adicione outros computadores por senha ou chave SSH.

## No celular
- **Linha de comando:** escreva, corrija e envie. As sugestões vêm do que você já usou.
- **Colar:** se o navegador não liberar a área de transferência, abre um campo para colar.
- **Rolar, beliscar, segurar:** histórico, tamanho da letra e cópia do texto.

## Resultado dos comandos
Funciona no terminal local e em servidores com bash ou zsh. Em outros aparelhos o terminal abre normalmente, sem o resultado.
Um comando que começa com espaço não vai para o histórico.

## Segurança
- O acesso é só pelo Home Assistant e só para administradores.
- O add-on lê e grava nas pastas de configuração, add-ons, backup, mídia, share e ssl, e controla o Supervisor (nível gerente).
- Senhas e chaves salvas ficam nos dados do add-on e entram nos backups do Home Assistant. Proteja seus backups com senha, ou deixe a senha em branco para digitá-la a cada conexão.
- Na primeira conexão com um servidor, confira a identidade mostrada. O add-on avisa se ela mudar.
- As saídas dos comandos ficam guardadas por 30 dias. Mude isso em **Ajustes**.

## Autor
Desenvolvido por Matheus Henrique de Assis · [LinkedIn](https://www.linkedin.com/in/matheusdeassis)

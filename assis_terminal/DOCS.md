# Assis Terminal

[Documentação em português](https://github.com/devmatheusassis/assis-terminal/blob/main/assis_terminal/DOCS.pt-BR.md)

Home Assistant terminal and SSH client, with the result of every command.

**Language / Idioma:** the app opens in English. To switch to Portuguese, open **Settings → Idioma / Language → Português**.

## Getting started
1. Start the add-on and turn on **Show in sidebar**.
2. Open **Assis Terminal**. The Home Assistant terminal is ready to use.
3. In **Connections**, add other computers with a password or an SSH key.

## On the phone
- **Command line:** write, edit and send. Suggestions come from what you have used before.
- **Welcome screen:** in **Settings**, turn it on or off and choose the symbol and the name drawn next to it. On narrow screens, a long name appears as plain text.
- **Paste:** use the paste key, or press and hold the terminal. The text goes to the command field; check it and tap the arrow to run. If the browser or app does not allow clipboard access, press and hold the command field and tap **Paste**.
- **Copy output:** copies only what the last command wrote. If it is still running, copies what it has written so far.
- **Scroll, pinch, press and hold:** history, font size, and pasting or copying.
- **Aa:** size of the terminal font, the buttons and the pages, saved per device.

## Command results
Works in the local terminal and on servers with bash or zsh. On other devices the terminal opens normally, without the result.
A command that starts with a space is not saved in the history.

## Remote requests
Lets an assistant or another tool ask to run a command, always with your approval. Off by default.

1. In Home Assistant, create an administrator user only for whoever will make requests.
2. In **Settings → Remote requests**, choose that user and the phone to notify, then turn the feature on.
3. When a request arrives, read the whole command and tap **Run** or **Decline**.

Each request is valid once and expires in 5 minutes. The command runs for at most 15 minutes and is kept in **History**. Whoever makes the request cannot approve it with the same user.
**Warning:** an approved command has access to the folders and to the Supervisor. Decline anything you do not understand. A Home Assistant administrator can already open the terminal, so only give that access to people you trust.

To integrate, fire the `assis_terminal_pedido` event with `id` (16 to 64 hexadecimal digits, new for each request), `comando` (the command), `motivo` (the reason) and `chave` (an X25519 public key in base64). The status is in `sensor.assis_terminal_pedido`, and the output comes back in the `saida` attribute, encrypted for that key (HKDF-SHA256, ChaCha20-Poly1305 and zlib, as in `pedidos.py`).

## Security
- Access is only through Home Assistant and only for administrators.
- The add-on reads and writes the configuration, add-ons, backup, media, share and ssl folders, and controls the Supervisor (manager role).
- Saved passwords and keys are stored in the add-on data and are included in Home Assistant backups. Protect your backups with a password, or leave the password empty to type it on each connection.
- When you connect to a server for the first time, check the identity shown. The add-on warns you if it changes.
- Command output is kept for 30 days. Change this in **Settings**.

## Author
Developed by Matheus Henrique de Assis · [LinkedIn](https://www.linkedin.com/in/matheusdeassis)

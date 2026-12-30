<p align="center"><img src="assis_terminal/logo.png" alt="Assis Terminal" width="260"></p>

<p align="center"><b>English</b> · <a href="README.pt-BR.md">Português</a></p>

Terminal and SSH client for Home Assistant, designed for both phone and desktop.

- Shows whether each command worked or which error it returned, and how long it took.
- Keeps the history with the output, so you can search, copy and run again.
- Connects over SSH to other computers on your network, with a password or a key.
- Colors commands as you type, with special keys and a paste button on the phone.
- Sessions keep running when the screen turns off or the connection drops.
- Adjustable sizes for the terminal font, the buttons and the pages, saved per device.
- Remote requests: an assistant asks to run a command, and you approve or decline it on your phone (off by default).
- Logs from Home Assistant, the Supervisor and add-ons, with errors and warnings highlighted.
- Available in English and Portuguese. Change it in **Settings → Idioma / Language**.

## Install
Click the button, confirm adding the repository to your Home Assistant, then tap **Install**:

[![Open Assis Terminal in my Home Assistant](https://my.home-assistant.io/badges/supervisor_app.svg)](https://my.home-assistant.io/redirect/supervisor_app/?app=cfd577f3_assis_terminal&repository_url=https%3A%2F%2Fgithub.com%2Fdevmatheusassis%2Fassis-terminal)

Then start the app and turn on **Show in sidebar**.

<details>
<summary>The button did not open? Install manually</summary>

1. Open **Settings → Apps → App store** (**Add-ons** in older versions).
2. In the **⋮ → Repositories** menu, add `https://github.com/devmatheusassis/assis-terminal`.
3. Look for **Assis Terminal** and install it.

Or use this button, which only adds the repository:

[![Add the repository to my Home Assistant](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Fdevmatheusassis%2Fassis-terminal)
</details>

Requires Home Assistant OS on an amd64 or aarch64 computer.

Usage and security: [documentation](assis_terminal/DOCS.md).

## Author
Developed by **Matheus Henrique de Assis** · [LinkedIn](https://www.linkedin.com/in/matheusdeassis)

## License
[MIT](LICENSE). Third-party components follow [their own licenses](assis_terminal/web/vendor/LICENCAS.txt).

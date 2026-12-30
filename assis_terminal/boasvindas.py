"""Tela de abertura do terminal local: endereço, versões e espaço livre."""
import asyncio

from idioma import tr

HOUSE = r"""       ▄██▄
     ▄██████▄
   ▄████▀▀████▄
 ▄█████    █████▄
▄██████▄  ▄██████▄
████████  ██▀  ▀██
███▀▀███  ██   ▄██
██    ██  ▀ ▄█████
███▄▄ ▀█  ▄███████
▀█████▄   ███████▀""".split("\n")
NAME = r""" _   _
| | | | ___  _ __ ___   ___
| |_| |/ _ \| '_ ` _ \ / _ \
|  _  | (_) | | | | | |  __/
|_| |_|\___/|_| |_| |_|\___|          _
   / \   ___ ___(_)___| |_ __ _ _ __ | |_
  / _ \ / __/ __| / __| __/ _` | '_ \| __|
 / ___ \\__ \__ \ \__ \ || (_| | | | | |_
/_/   \_\___/___/_|___/\__\__,_|_| |_|\__|""".split("\n")
BLUE, DIM, BOLD, WARN, OFF = "\x1b[38;5;80m", "\x1b[38;5;245m", "\x1b[1m", "\x1b[38;5;215m", "\x1b[0m"


def clean(v):
    return "".join(c for c in str(v) if c.isprintable())


def render(info, core, net, host, cols):
    rows = []
    for i in net.get("interfaces") or []:
        ips = [clean(a).split("/")[0] for a in (i.get("ipv4") or {}).get("address") or []]
        if ips:
            rows.append((f"IP ({clean(i.get('interface'))})", ", ".join(ips)))
    name, port = clean(info.get("hostname") or "homeassistant"), core.get("port") or 8123
    scheme = "https" if core.get("ssl") else "http"
    rows.append((tr("Endereço"), f"{scheme}://{name}.local:{port}"))
    rows.append((tr("Observador"), f"http://{name}.local:4357"))
    for label, v in (("Core", info.get("homeassistant")), ("Supervisor", info.get("supervisor")), (tr("Sistema"), info.get("operating_system") or info.get("hassos"))):
        if v:
            new = label == "Core" and core.get("update_available") and core.get("version_latest")
            rows.append((label, clean(v) + (f"  {WARN}{tr('nova: {0}', clean(new))}{OFF}" if new else "")))
    if host.get("disk_total"):
        rows.append((tr("Disco"), tr("{0} GB livres de {1} GB", round(host.get("disk_free") or 0), round(host["disk_total"]))))
    out = [""]
    if cols >= 64:
        out += [f"{BLUE}{h:<20}{OFF}{BOLD}{n}{OFF}" for h, n in zip(HOUSE, NAME + [""])]
    elif cols >= 20:
        side = {4: "Home Assistant"} if cols >= 36 else {}
        out += [f"{BLUE}{h:<20}{OFF}{BOLD}{side.get(n, '')}{OFF}" for n, h in enumerate(HOUSE)]
    w = max(len(k) for k, _ in rows) + 2
    return "\n".join(out + [""] + [f"{DIM}{k:<{w}}{OFF}{v}" for k, v in rows]) + "\n\n"


async def welcome(http, url, token, cols):
    """Texto pronto, ou vazio se o Supervisor não responder logo: a sessão não fica esperando."""
    async def get(path):
        try:
            async with http.get(f"{url}/{path}", headers={"Authorization": f"Bearer {token}"}) as r:
                return (await r.json()).get("data") or {} if r.status == 200 else {}
        except Exception:
            return {}
    try:
        info, core, net, host = await asyncio.wait_for(asyncio.gather(*map(get, ("info", "core/info", "network/info", "host/info"))), 2)
        return render(info, core, net, host, cols) if info or net else ""
    except Exception:
        return ""

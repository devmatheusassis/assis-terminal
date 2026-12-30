"""Tela de abertura do terminal local: endereço, versões e espaço livre."""
import asyncio
import unicodedata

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
BLUE, DIM, BOLD, WARN, OFF = "\x1b[38;5;80m", "\x1b[38;5;245m", "\x1b[1m", "\x1b[38;5;215m", "\x1b[0m"


def clean(v):
    return "".join(c for c in str(v) if c.isprintable())


def split(name):
    """Divide o nome em até duas linhas, com larguras parecidas."""
    w = name.split()
    cuts = [(" ".join(w[:i]), " ".join(w[i:])) for i in range(1, len(w))]
    return list(min(cuts, key=lambda c: max(map(len, c)))) if cuts else w


def draw(name):
    """Nome desenhado com caracteres, linha por linha. Vazio se não der para desenhar."""
    try:
        from pyfiglet import Figlet
        fig, out = Figlet("standard", width=1000), []
        plain = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()  # a fonte não tem acentos
        if not all(ord(c) < 128 or unicodedata.decomposition(c) for c in name):
            return []
        for part in split(plain):
            rows = [r.rstrip() for r in fig.renderText(part).split("\n")]
            while rows and not rows[-1]:
                rows.pop()
            if out and rows:  # encaixa as linhas quando o topo da segunda some atrás da primeira
                up, top = out[-1], rows[0]
                if all(c == " " or (c == "_" and u in "_|/\\") for u, c in zip(up, top)):
                    out[-1] = up + top[len(up):]
                    rows = rows[1:]
            out += rows
        return out
    except Exception:
        return []


def render(info, core, net, host, cols, title=""):
    title = clean(title).strip() or "Home Assistant"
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
    art = draw(title)
    if art and cols > 20 + max(map(len, art)):
        side = [""] * ((len(HOUSE) - len(art)) // 2) + art
    else:
        side = [""] * 4 + [title] if cols > 20 + len(title) else []
    if cols >= 20:
        side += [""] * (len(HOUSE) - len(side))
        house = HOUSE + [""] * (len(side) - len(HOUSE))
        out += [f"{BLUE}{h:<20}{OFF}{BOLD}{n}{OFF}" for h, n in zip(house, side)]
    w = max(len(k) for k, _ in rows) + 2
    return "\n".join(out + [""] + [f"{DIM}{k:<{w}}{OFF}{v}" for k, v in rows]) + "\n\n"


async def welcome(http, url, token, cols, title=""):
    """Texto pronto, ou vazio se o Supervisor não responder logo: a sessão não fica esperando."""
    async def get(path):
        try:
            async with http.get(f"{url}/{path}", headers={"Authorization": f"Bearer {token}"}) as r:
                return (await r.json()).get("data") or {} if r.status == 200 else {}
        except Exception:
            return {}
    try:
        info, core, net, host = await asyncio.wait_for(asyncio.gather(*map(get, ("info", "core/info", "network/info", "host/info"))), 2)
        return render(info, core, net, host, cols, title) if info or net else ""
    except Exception:
        return ""

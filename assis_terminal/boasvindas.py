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
# Fachada do logo: cada letra é uma cor e cada linha do terminal junta duas destas.
FRONT = """.........BBBBBBB........
........B.......B.......
...........BBB..........
..........B...B.........
........................
............B..kkkkkkkkk
.kkkkkkkk...B..GGGGGGGGG
.GGGGGGGGg..B..GGGGGGGGG
gGGGGkkkkkkkBkkkkkkGGGGG
gsssLLLLLLLLBLLLLLLLLLLg
gsssLLLBBBBBBBBBBLLLLLLg
ggggggggggggggggBggggggg
gLLLLLLLLLLLLooOBOLLLLLg
gLTTTtTTTtTTTOOOBoTTTLLg
gLTTTtTTTtTTTOOOBOTTTLLg
gLDDDDDDDDDDDOooOOkDDLkg
gLdddddddddddoOOOOkddLkg
gLDDDDDDDDDDDOOOookDDLLg
gLdddddddddddOooOOkddLLg
gLDDDDDDDDDDDOOOOODDDLLg
gLTTTtTTTtTTTooOOOTTTLLg
gLTTTtTTTtTTTOOOooTTTLLg""".split("\n")
COLORS = {"B": (79, 195, 240), "k": (59, 64, 73), "G": (147, 150, 155), "g": (117, 122, 131), "s": (131, 135, 141), "L": (214, 216, 218), "T": (93, 122, 128),
          "t": (52, 68, 74), "D": (122, 107, 77), "d": (90, 78, 56), "O": (196, 96, 42), "o": (221, 134, 80)}
BLUE, DIM, BOLD, WARN, OFF = "\x1b[38;5;80m", "\x1b[38;5;245m", "\x1b[1m", "\x1b[38;5;215m", "\x1b[0m"


def clean(v):
    return "".join(c for c in str(v) if c.isprintable())


def front():
    def paint(c, k):
        return "\x1b[%d;2;%d;%d;%dm" % (k, *COLORS[c])

    def far(a, b):
        return 999 if "." in (a, b) else sum(abs(x - y) for x, y in zip(COLORS[a], COLORS[b]))
    out = []
    for n in range(0, len(FRONT), 2):
        row = ""
        for i, (x, y) in enumerate(zip(FRONT[n], FRONT[n + 1])):
            if x == y:
                row += " " if x == "." else paint(x, 48) + " " + OFF
            elif x == ".":
                row += paint(y, 38) + "▄" + OFF
            elif y == ".":
                row += paint(x, 38) + "▀" + OFF
            # O bloco pode deixar um fio da cor de fundo na borda: usa a metade em que ele não aparece.
            elif far(y, FRONT[n - 1][i] if n else ".") <= far(x, FRONT[n + 2][i] if n + 2 < len(FRONT) else "."):
                row += paint(x, 38) + paint(y, 48) + "▀" + OFF
            else:
                row += paint(y, 38) + paint(x, 48) + "▄" + OFF
        out.append(row + "  ")
    return out, len(FRONT[0]) + 2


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


def render(info, core, net, host, cols, title="", icon="ha"):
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
    pic, wide = front() if icon == "assis" else ([f"{BLUE}{h:<20}{OFF}" for h in HOUSE], 20)
    if art and cols > wide + max(map(len, art)):
        side = [""] * ((len(pic) - len(art) + (icon == "assis")) // 2) + art
    else:
        side = [""] * 4 + [title] if cols > wide + len(title) else []
    if cols >= wide:
        side += [""] * (len(pic) - len(side))
        pic += [" " * wide] * (len(side) - len(pic))
        out += [f"{p}{BOLD}{n}{OFF}" for p, n in zip(pic, side)]
    w = max(len(k) for k, _ in rows) + 2
    return "\n".join(out + [""] + [f"{DIM}{k:<{w}}{OFF}{v}" for k, v in rows]) + "\n\n"


async def welcome(http, url, token, cols, title="", icon="ha"):
    """Texto pronto, ou vazio se o Supervisor não responder logo: a sessão não fica esperando."""
    async def get(path):
        try:
            async with http.get(f"{url}/{path}", headers={"Authorization": f"Bearer {token}"}) as r:
                return (await r.json()).get("data") or {} if r.status == 200 else {}
        except Exception:
            return {}
    try:
        info, core, net, host = await asyncio.wait_for(asyncio.gather(*map(get, ("info", "core/info", "network/info", "host/info"))), 2)
        return render(info, core, net, host, cols, title, icon) if info or net else ""
    except Exception:
        return ""

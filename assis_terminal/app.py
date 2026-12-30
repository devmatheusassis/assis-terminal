"""Assis Terminal: sessões que continuam vivas, SSH e registro do que foi executado."""
import asyncio, base64, contextlib, fcntl, json, logging, os, pty, re, secrets, shutil, signal, sqlite3, struct, termios, time
from collections import deque
from pathlib import Path

import asyncssh
from aiohttp import ClientSession, ClientTimeout, UnixConnector, WSMsgType, web

import boasvindas
import idioma
import pedidos
from idioma import tr

HERE = Path(__file__).parent
DATA = Path(os.environ.get("AT_DATA", "/data"))
DEV = os.environ.get("AT_DEV") == "1"
TOKEN = os.environ.get("SUPERVISOR_TOKEN", "")
SUPERVISOR = os.environ.get("AT_SUPERVISOR", "http://supervisor")
# O Supervisor identifica o app pelo socket. A rede fica só para versões antigas, sem ele.
SOCKET = "" if "AT_SUPERVISOR" in os.environ else os.environ.get("SUPERVISOR_SOCKET", "")
LANG = os.environ.get("LANG", "C.UTF-8")
BUFFER = 600_000      # saída guardada por sessão, para mostrar de novo ao voltar
OUT_MAX = 200_000     # saída guardada por comando
QUEUE_MAX = 4_000_000 # cliente lento demais é reconectado
MAX_SESSIONS = 16
LOCAL = "local"
log = logging.getLogger("assis_terminal")
VERSION = re.search(r'version: "(.+?)"', (HERE / "config.yaml").read_text()).group(1) if (HERE / "config.yaml").exists() else "1.0.0"

DEFAULTS = {"lang": "en", "theme": "grafite", "shell": "zsh", "save_output": True, "days": 30, "idle_hours": 24, "welcome": True, "welcome_name": "", "welcome_icon": "ha", "requests": False, "req_user": "", "req_notify": ""}
SNIPPETS = [
    ("Verificar configuração", "ha core check", "Home Assistant", False),
    ("Reiniciar o Home Assistant", "ha core restart", "Home Assistant", True),
    ("Informações do sistema", "ha info", "Home Assistant", False),
    ("Listar add-ons", "ha apps --raw-json | jq -r '.data.addons[] | [.state, .version, .slug, .name] | @tsv' | column -t -s $'\\t'", "Home Assistant", False),
    ("Atualizar lista de add-ons locais", "ha store reload", "Home Assistant", False),
    ("Últimos erros do Home Assistant", "ha core logs --lines 500 | grep -E 'ERROR|WARNING' | tail -40", "Home Assistant", False),
    ("Espaço em disco", "df -h /homeassistant /backup", "Sistema", False),
    ("Maiores pastas da configuração", "du -xh -d1 /homeassistant | sort -rh | head -15", "Sistema", False),
    ("Memória e processos", "free -h && ps aux --sort=-%mem | head -12", "Sistema", False),
    ("Aparelhos na rede", "ip -brief address && ip route", "Rede", False),
]


# ---------- dados ----------
class Store:
    def __init__(self):
        DATA.mkdir(parents=True, exist_ok=True)
        (DATA / "home").mkdir(exist_ok=True)
        os.chmod(DATA / "home", 0o700)
        self.path = DATA / "terminal.json"
        self.d = {"hosts": [], "snippets": None, "settings": {}, "known": {}}
        if self.path.exists():
            self.d.update(json.loads(self.path.read_text()))
        if self.d["snippets"] is None:
            self.d["snippets"] = [{"id": secrets.token_hex(6), "name": n, "cmd": c, "group": g, "confirm": k} for n, c, g, k in SNIPPETS]
        self.d["settings"] = {**DEFAULTS, **self.d["settings"]}
        idioma.use(self.settings["lang"], self.d["snippets"], SNIPPETS)
        self.save()
        self.db = sqlite3.connect(DATA / "execucoes.db", isolation_level=None)
        os.chmod(DATA / "execucoes.db", 0o600)
        self.db.row_factory = sqlite3.Row
        self.db.executescript("""PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA secure_delete=ON;
          CREATE TABLE IF NOT EXISTS runs(id INTEGER PRIMARY KEY, sid TEXT, host TEXT, host_name TEXT, cmd TEXT, cwd TEXT,
            start REAL, end REAL, code INTEGER, state TEXT, output TEXT);
          CREATE INDEX IF NOT EXISTS runs_host ON runs(host, id);
          UPDATE runs SET state='lost', end=start WHERE state='running';""")
        self.prune()

    def save(self):
        tmp = self.path.with_suffix(".tmp")
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w") as f:
            json.dump(self.d, f, ensure_ascii=False, indent=1)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, self.path)

    def prune(self):
        self.db.execute("DELETE FROM runs WHERE state!='running' AND (start < ? OR id <= (SELECT COALESCE(MAX(id),0)-5000 FROM runs))",
                        (time.time() - 86400 * int(self.settings["days"]),))

    @property
    def settings(self):
        return self.d["settings"]

    def host(self, hid):
        return next((h for h in self.d["hosts"] if h["id"] == hid), None)


def public_host(h):
    out = {k: v for k, v in h.items() if k not in ("password", "key", "passphrase")}
    return {**out, "has_password": bool(h.get("password")), "has_key": bool(h.get("key"))}


# ---------- leitura da saída ----------
ANSI = re.compile(r"\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[PX^_].*?\x1b\\|\x1b\[[0-?]*[ -/]*[@-~]|\x1b[ -/]*[0-~]", re.S)
CTRL = re.compile(r"[\x00-\x08\x0b-\x1f\x7f]")


def plain(raw):
    """Texto como ficaria na tela: sem cores, com \\r e backspace aplicados."""
    text = ANSI.sub("", raw.decode("utf-8", "replace")).replace("\r\n", "\n")
    lines = []
    for ln in text.split("\n"):
        if "\r" in ln:
            parts = [p for p in ln.split("\r") if p]
            ln = parts[-1] if parts else ""
        while "\b" in ln:
            new = re.sub(r"[^\b]\b", "", ln, count=1)
            ln = new if new != ln else ln.replace("\b", "")
        lines.append(CTRL.sub("", ln).rstrip())
    return "\n".join(lines).strip("\n")


MODE = re.compile(rb"\x1b\[\?([0-9;]+)([hl])")
KEEP = {b"1", b"25", b"1000", b"1002", b"1003", b"1006", b"1047", b"1049", b"2004"}


class Session:
    """Um terminal aberto. Continua rodando sem ninguém olhando."""

    def __init__(self, app, host_id, name, color=None):
        self.app, self.store = app, app["store"]
        self.id, self.host_id, self.name, self.color = secrets.token_hex(8), host_id, name, color
        self.nonce = secrets.token_hex(8)
        self.osc = re.compile(rb"\x1b\]7799;" + self.nonce.encode() + rb";([BCD])(?:;([^\x07]*))?\x07")
        self.pre = b"\x1b]7799;" + self.nonce.encode()
        self.hold = b""
        self.buf, self.size = deque(), 0
        self.modes = {}
        self.clients = {}
        self.run = None
        self.last = None
        self.cwd = ""
        self.tracked = False
        self.alive = True
        self.created = self.seen = time.time()
        self.cols, self.rows = 80, 24

    def info(self):
        return {"id": self.id, "host": self.host_id, "name": self.name, "color": self.color, "created": self.created, "cwd": self.cwd,
                "tracked": self.tracked, "cols": self.cols, "rows": self.rows, "run": self.run and {k: self.run[k] for k in ("id", "cmd", "start")}, "last": self.last, "nonce": self.nonce}

    # saída
    def feed(self, data):
        for m in MODE.finditer(data):
            for n in m[1].split(b";"):
                if n in KEEP:
                    self.modes[n] = m[2]
        chunk = self.hold + data
        self.hold = b""
        i = chunk.rfind(b"\x1b")
        if i >= 0 and len(chunk) - i < 40_000:
            tail = chunk[i:]
            # marca nossa cortada no meio: espera o resto
            if tail[:len(self.pre)] == self.pre[:len(tail)] and b"\x07" not in tail:
                self.hold, chunk = tail, chunk[:i]
        pos, events = 0, []
        for m in self.osc.finditer(chunk):
            self.capture(chunk[pos:m.start()])
            pos = m.end()
            ev = self.mark(m[1], m[2] or b"")
            if ev:
                events.append(ev)
        self.capture(chunk[pos:])
        if chunk:
            self.buf.append(chunk)
            self.size += len(chunk)
            while self.size > BUFFER and len(self.buf) > 1:
                self.size -= len(self.buf.popleft())
            self.send(chunk)
        for ev in events:
            self.send(ev)

    def capture(self, data):
        r = self.run
        if not r or not data:
            return
        if b"\x1b[?1049h" in data:
            r["full"] = True
        r["out"].append(data)
        r["len"] += len(data)
        while r["len"] - len(r["out"][0]) > OUT_MAX:
            r["len"] -= len(r["out"].popleft())
            r["cut"] = True

    def mark(self, kind, arg):
        self.tracked = True
        if kind == b"C":
            try:
                cmd = base64.b64decode(arg).decode("utf-8", "replace")
            except ValueError:
                return None
            hidden = not cmd.strip() or cmd[0] == " "
            now = time.time()
            text = "" if hidden else cmd.strip()
            cur = self.store.db.execute("INSERT INTO runs(sid,host,host_name,cmd,cwd,start,state) VALUES(?,?,?,?,?,?,'running')",
                                        (self.id, self.host_id, self.name, text, self.cwd, now)) if not hidden else None
            self.run = {"id": cur.lastrowid if cur else 0, "cmd": text, "start": now, "out": deque(), "len": 0, "cut": False, "full": False}
            return {"t": "run", "id": self.run["id"], "cmd": text, "start": now}
        if kind == b"D":
            code, _, cwd = arg.partition(b";")
            with contextlib.suppress(ValueError):
                self.cwd = base64.b64decode(cwd).decode("utf-8", "replace")
            if self.run:
                return self.finish("done", int(code) if code.isdigit() else None)
            return {"t": "ready", "cwd": self.cwd}
        return None

    def finish(self, state, code=None):
        r, self.run = self.run, None
        end = time.time()
        if r["id"]:
            out = None
            if self.store.settings["save_output"]:
                out = tr("(programa de tela cheia)") if r["full"] else plain(b"".join(r["out"]))[-OUT_MAX:]
                if r["cut"]:
                    out = tr("(começo da saída descartado, era grande demais)") + "\n" + out
            self.store.db.execute("UPDATE runs SET end=?, code=?, state=?, output=? WHERE id=?", (end, code, state, out, r["id"]))
        self.last = {"id": r["id"], "cmd": r["cmd"], "code": code, "state": state, "dur": end - r["start"], "end": end}
        return {"t": "done", **self.last, "cwd": self.cwd}

    # clientes
    def send(self, item):
        n = len(item) if isinstance(item, bytes) else 0
        for ws, c in list(self.clients.items()):
            if c["n"] + n > QUEUE_MAX:
                c["slow"] = True
                c["ev"].set()
                continue
            c["q"].append(item)
            c["n"] += n
            c["ev"].set()

    def replay(self):
        data = b"".join(self.buf)
        if self.size > BUFFER * 0.8:  # começo cortado: entra numa linha inteira
            cut = data.find(b"\n", 0, 5000)
            data = data[cut + 1:] if cut >= 0 else data
            head = b"".join(b"\x1b[?" + n + v for n, v in self.modes.items() if n in (b"1049", b"1047") and v == b"h")
            data = head + b"\x1b[0m" + data
        return data + b"".join(b"\x1b[?" + n + v for n, v in self.modes.items() if n not in (b"1049", b"1047"))

    async def attach(self, ws):
        # Sem await até entrar em clients: nada se perde nem se repete.
        c = {"q": deque(), "n": 0, "ev": asyncio.Event(), "slow": False}
        c["q"].append({"t": "hello", **self.info()})
        c["q"].append(self.replay())
        c["q"].append({"t": "live"})
        c["ev"].set()
        self.clients[ws] = c

        async def pump():
            while True:
                await c["ev"].wait()
                c["ev"].clear()
                while c["q"]:
                    if c["slow"]:
                        await ws.close(code=4000, message=b"lento")
                        return
                    item = c["q"].popleft()
                    if isinstance(item, dict):
                        await ws.send_json(item)
                        continue
                    parts, size = [item], len(item)
                    while c["q"] and isinstance(c["q"][0], bytes) and size < 256_000:
                        parts.append(c["q"].popleft())
                        size += len(parts[-1])
                    await ws.send_bytes(b"".join(parts))
                    c["n"] = max(0, c["n"] - size)
                if not self.alive:
                    await ws.close(code=4001, message=b"fim")
                    return

        task = asyncio.create_task(pump())
        try:
            async for msg in ws:
                self.seen = time.time()
                if msg.type == WSMsgType.BINARY:
                    self.write(msg.data)
                elif msg.type == WSMsgType.TEXT:
                    d = json.loads(msg.data)
                    if d.get("t") == "size":
                        cols, rows = max(10, min(500, int(d["cols"]))), max(3, min(300, int(d["rows"])))
                        if (cols, rows) != (self.cols, self.rows):
                            self.resize(cols, rows)
                            for other, x in self.clients.items():
                                if other is not ws:
                                    x["q"].append({"t": "size", "cols": cols, "rows": rows})
                                    x["ev"].set()
        finally:
            self.clients.pop(ws, None)
            self.seen = time.time()
            task.cancel()

    def ended(self, why=""):
        if not self.alive:
            return
        self.alive = False
        if self.hold:
            self.hold = b""
        if self.run:
            self.send(self.finish("lost"))
        self.send({"t": "exit", "why": why})
        for c in self.clients.values():
            c["ev"].set()
        self.app["sessions"].pop(self.id, None)
        log.info(tr("Sessão encerrada: %s"), self.name)

    def write(self, data): ...
    def resize(self, cols, rows): ...
    def close(self): ...


def integration(kind, nonce):
    return (HERE / "shell" / f"integra.{kind}").read_text().replace("__N__", nonce)


class LocalSession(Session):
    async def start(self):
        home, d = DATA / "home", Path(f"/tmp/at-{self.id}")
        d.mkdir(mode=0o700)
        shell = self.store.settings["shell"] if shutil.which(self.store.settings["shell"]) else "bash"
        rc = (HERE / "shell" / f"{shell}rc").read_text().replace("/data/home", str(home)) + "\n" + integration(shell, self.nonce)
        if self.store.settings["welcome"] and (text := await boasvindas.welcome(self.app["http"], SUPERVISOR, TOKEN, self.cols, self.store.settings["welcome_name"], self.store.settings["welcome_icon"])):
            (d / "inicio").write_text(text)
            rc += f"\ncommand cat {d}/inicio\n"
        rc += f"\ncommand rm -rf {d}\n"
        env = {k: v for k, v in os.environ.items() if not k.startswith(("PYTHON", "AT_", "GPG_"))}
        env.update(TERM="xterm-256color", COLORTERM="truecolor", HOME=str(home), SHELL=shutil.which(shell), LANG=LANG)
        if shell == "zsh":
            (d / ".zshrc").write_text(rc + "ZDOTDIR=$HOME\n")
            env["ZDOTDIR"] = str(d)
            args = ["zsh", "-i"]
        else:
            (d / "rc").write_text(rc)
            args = ["bash", "--rcfile", str(d / "rc"), "-i"]
        self.fd, slave = pty.openpty()
        os.set_blocking(self.fd, False)
        self.resize(self.cols, self.rows)
        cwd = next((p for p in ("/homeassistant", str(home)) if os.path.isdir(p)), "/")

        def child():
            os.setsid()
            fcntl.ioctl(0, termios.TIOCSCTTY, 0)
        try:
            self.proc = await asyncio.create_subprocess_exec(*args, stdin=slave, stdout=slave, stderr=slave, env=env, cwd=cwd, preexec_fn=child)
        except BaseException:
            os.close(self.fd)
            raise
        finally:
            os.close(slave)
        self.out, self.writing = bytearray(), False
        self.loop = asyncio.get_running_loop()
        self.loop.add_reader(self.fd, self._read)
        self.waiter = asyncio.create_task(self._wait())

    async def _wait(self):
        await self.proc.wait()
        await asyncio.sleep(0.05)
        self._read()
        self._stop()

    def _read(self):
        if self.fd < 0:
            return
        try:
            data = os.read(self.fd, 65536)
        except BlockingIOError:
            return
        except OSError:
            data = b""
        if data:
            self.feed(data)
        else:
            self._stop()

    def _stop(self):
        if self.fd >= 0:
            self.loop.remove_reader(self.fd)
            self.loop.remove_writer(self.fd)
            os.close(self.fd)
            self.fd = -1
        self.ended()

    def write(self, data):
        self.out += data
        if not self.writing:
            self._flush()

    def _flush(self):
        if self.fd < 0:
            return
        try:
            n = os.write(self.fd, self.out[:4096]) if self.out else 0
            del self.out[:n]
        except BlockingIOError:
            pass
        except OSError:
            self.out.clear()
        if self.out and not self.writing:
            self.writing = True
            self.loop.add_writer(self.fd, self._flush)
        elif not self.out and self.writing:
            self.writing = False
            self.loop.remove_writer(self.fd)

    def resize(self, cols, rows):
        self.cols, self.rows = cols, rows
        if self.fd >= 0:
            fcntl.ioctl(self.fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))

    def close(self):
        with contextlib.suppress(ProcessLookupError):
            os.killpg(self.proc.pid, signal.SIGHUP)
        self.loop.call_later(2, self._kill)

    def _kill(self):
        if self.proc.returncode is None:
            with contextlib.suppress(ProcessLookupError):
                os.killpg(self.proc.pid, signal.SIGKILL)


# ---------- SSH ----------
class Need(Exception):
    """Falta uma resposta da pessoa para conectar."""
    def __init__(self, need, msg, **extra):
        self.body = {"need": need, "error": msg, **extra}
        super().__init__(msg)


class SSHClient(asyncssh.SSHClient):
    def __init__(self, known):
        self.known, self.got = known, None

    def validate_host_public_key(self, host, addr, port, key):
        self.got = key.get_fingerprint()
        return self.got == self.known


def remote_command(nonce):
    """Abre o shell da pessoa já com o rastreio, sem gravar nada além de uma pasta temporária que se apaga."""
    b64 = lambda s: base64.b64encode(s.encode()).decode()
    clean = 'rm -rf "$__at_d"; unset __at_d\n'
    bash = ('[ -r /etc/profile ] && . /etc/profile\n'
            'if [ -r ~/.bash_profile ]; then . ~/.bash_profile; elif [ -r ~/.bash_login ]; then . ~/.bash_login; '
            'elif [ -r ~/.profile ]; then . ~/.profile; elif [ -r ~/.bashrc ]; then . ~/.bashrc; fi\n') + integration("bash", nonce) + clean
    zsh = 'ZDOTDIR=$HOME; HISTFILE=${HISTFILE/#$__at_d/$HOME}\n[[ -r ~/.zshrc ]] && source ~/.zshrc\n' + integration("zsh", nonce) + clean
    start = f'''cat /run/motd.dynamic /etc/motd 2>/dev/null
export __at_d
case "$(basename "$SHELL")" in
bash) echo {b64(bash)} | base64 -d >"$__at_d/rc" && exec "$SHELL" --rcfile "$__at_d/rc" -i;;
zsh) echo {b64(zsh)} | base64 -d >"$__at_d/.zshrc" && for f in .zshenv .zprofile; do echo "[[ -r ~/$f ]] && source ~/$f" >"$__at_d/$f"; done && ZDOTDIR="$__at_d" exec "$SHELL" -l -i;;
esac
rm -rf "$__at_d"; exec "$SHELL" -l
'''
    return f"sh -c '__at_d=$(mktemp -d) && echo {b64(start)} | base64 -d >$__at_d/s && . $__at_d/s; exec $SHELL -l'"


class RemoteSession(Session):
    conn = jump = proc = None

    async def start(self, h, password=None):
        self.conn = await self.connect(h, password)
        try:
            command = None
            if h.get("track", True):
                with contextlib.suppress(asyncssh.Error, asyncio.TimeoutError, OSError):
                    r = await asyncio.wait_for(self.conn.run("echo assis-$((40+2)); echo $SHELL; command -v base64 mktemp", check=False), 8)
                    out = str(r.stdout or "")
                    if "assis-42" in out and "base64" in out and "mktemp" in out and re.search(r"/(ba|z)sh\s", out):
                        command = remote_command(self.nonce)
            try:
                await self.open(command)
            except asyncssh.Error:
                # aparelhos simples aceitam só um canal por conexão
                self.conn.abort()
                self.conn = await self.connect(h, password)
                await self.open(None)
        except BaseException:
            self.conn.abort()
            raise
        self.reader = asyncio.create_task(self._read())

    async def open(self, command):
        self.proc = await asyncio.wait_for(self.conn.create_process(command, term_type="xterm-256color", term_size=(self.cols, self.rows),
                                           encoding=None, stderr=asyncssh.STDOUT, env={"LANG": LANG, "COLORTERM": "truecolor"}), 15)

    async def connect(self, h, password):
        password = password or h.get("password") or None
        keys = []
        if h.get("key"):
            try:
                keys = [asyncssh.import_private_key(h["key"], h.get("passphrase") or None)]
            except (asyncssh.KeyImportError, asyncssh.KeyEncryptionError) as e:
                raise Need("edit", tr("A chave privada não pôde ser lida. Confira a chave e a senha dela.")) from e
        if not password and not keys:
            raise Need("password", tr("Digite a senha para conectar."))
        where = f"{h['address']}:{h['port']}"
        client = SSHClient(self.store.d["known"].get(where))
        try:
            conn, _ = await asyncio.wait_for(asyncssh.create_connection(
                lambda: client, h["address"], int(h["port"]), username=h["user"], password=password, client_keys=keys or None,
                known_hosts=([], [], []), agent_path=None, config=None, keepalive_interval=20, keepalive_count_max=4), 20)
            return conn
        except asyncssh.HostKeyNotVerifiable as e:
            old = self.store.d["known"].get(where)
            raise Need("hostkey", tr("A identidade deste servidor mudou.") if old else tr("Primeira conexão com este servidor."),
                       fingerprint=client.got or "", changed=bool(old)) from e
        except asyncssh.PermissionDenied as e:
            raise Need("password", tr("Usuário, senha ou chave recusados pelo servidor.")) from e
        except asyncio.TimeoutError as e:
            raise Need("fail", tr("{0} não respondeu em 20 segundos.", where)) from e
        except ConnectionRefusedError as e:
            raise Need("fail", tr("{0} recusou a conexão. O SSH está ligado nele?", where)) from e
        except OSError as e:
            raise Need("fail", tr("Não achei {0} na rede ({1}).", where, e.strerror or e)) from e
        except asyncssh.Error as e:
            raise Need("fail", tr("O servidor encerrou a negociação: {0}", e.reason)) from e

    async def _read(self):
        why = ""
        try:
            while data := await self.proc.stdout.read(65536):
                self.feed(data)
            await self.proc.wait_closed()
        except asyncssh.Error as e:
            why = e.reason
        except OSError as e:
            why = str(e)
        if self.conn.is_closed() and not why and self.proc.exit_status is None:
            why = tr("A conexão caiu.")
        self.conn.close()
        self.ended(why)

    def write(self, data):
        with contextlib.suppress(OSError, asyncssh.Error):
            self.proc.stdin.write(bytes(data))

    def resize(self, cols, rows):
        self.cols, self.rows = cols, rows
        if self.proc:
            with contextlib.suppress(OSError, asyncssh.Error):
                self.proc.change_terminal_size(cols, rows)

    def close(self):
        self.conn.abort()


# ---------- API ----------
r = web.RouteTableDef()
bad = lambda msg, status=400, **kw: web.json_response({"error": msg, **kw}, status=status)


def clean_text(d, k, limit, default=""):
    v = d.get(k, default)
    return (v if isinstance(v, str) else default).strip()[:limit]


@r.get("/api/state")
async def state(q):
    s = q.app["store"]
    return web.json_response({"version": VERSION, "hosts": [public_host(h) for h in s.d["hosts"]], "snippets": s.d["snippets"], "settings": s.settings,
                              "sessions": [x.info() for x in q.app["sessions"].values()]})


@r.post("/api/sessions")
async def open_session(q):
    d, app = await q.json(), q.app
    if len(app["sessions"]) >= MAX_SESSIONS:
        return bad(tr("Já há {0} sessões abertas. Encerre alguma.", MAX_SESSIONS))
    hid = d.get("host")
    size = (max(10, min(500, int(d.get("cols") or 80))), max(3, min(300, int(d.get("rows") or 24))))
    if hid == LOCAL:
        ses = LocalSession(app, LOCAL, "Home Assistant")
        ses.fd = -1
        ses.cols, ses.rows = size
        await ses.start()
    else:
        h = app["store"].host(hid)
        if not h:
            return bad(tr("Conexão não encontrada."), 404)
        if d.get("accept"):
            app["store"].d["known"][f"{h['address']}:{h['port']}"] = str(d["accept"])[:200]
            app["store"].save()
        ses = RemoteSession(app, hid, h["name"], h.get("color"))
        ses.cols, ses.rows = size
        try:
            await ses.start(h, d.get("password"))
        except Need as e:
            return web.json_response(e.body, status=409)
        except (asyncssh.Error, asyncio.TimeoutError, OSError) as e:
            return bad(tr("Não consegui abrir o terminal: {0}", e), 502)
    app["sessions"][ses.id] = ses
    log.info(tr("Sessão aberta: %s"), ses.name)
    return web.json_response(ses.info())


@r.delete("/api/sessions/{id}")
async def close_session(q):
    if s := q.app["sessions"].get(q.match_info["id"]):
        s.close()
    return web.json_response({})


@r.get("/ws/{id}")
async def socket(q):
    s = q.app["sessions"].get(q.match_info["id"])
    ws = web.WebSocketResponse(heartbeat=25, max_msg_size=8_000_000)
    await ws.prepare(q)
    if not s:
        await ws.close(code=4004, message=b"inexistente")
        return ws
    await s.attach(ws)
    return ws


@r.post("/api/hosts")
async def save_host(q):
    d, s = await q.json(), q.app["store"]
    old = s.host(d.get("id")) or {}
    addr, user = clean_text(d, "address", 253), clean_text(d, "user", 64)
    if not re.fullmatch(r"[A-Za-z0-9._:%-]+", addr):
        return bad(tr("Endereço inválido. Use um IP ou nome, sem http://."))
    if not user:
        return bad(tr("Falta o usuário."))
    try:
        port = int(d.get("port") or 22)
        assert 0 < port < 65536
    except (ValueError, AssertionError):
        return bad(tr("Porta inválida."))
    h = {"id": old.get("id") or secrets.token_hex(6), "name": clean_text(d, "name", 60) or addr, "address": addr, "port": port, "user": user,
         "color": clean_text(d, "color", 20), "track": bool(d.get("track", True))}
    for k in ("password", "key", "passphrase"):  # vazio mantém o que já existe; null apaga
        v = d.get(k, "")
        h[k] = "" if v is None else (v if isinstance(v, str) and v else old.get(k, ""))
    if h["key"] and h["key"] != old.get("key"):
        h["key"] = h["key"].strip() + "\n"
        try:
            asyncssh.import_private_key(h["key"], h["passphrase"] or None)
        except (asyncssh.KeyImportError, asyncssh.KeyEncryptionError):
            return bad(tr("Não consegui ler a chave privada. Se ela tem senha, preencha a senha da chave."))
    if old:
        s.d["hosts"][s.d["hosts"].index(old)] = h
    else:
        s.d["hosts"].append(h)
    s.save()
    return web.json_response(public_host(h))


@r.delete("/api/hosts/{id}")
async def del_host(q):
    s = q.app["store"]
    s.d["hosts"] = [h for h in s.d["hosts"] if h["id"] != q.match_info["id"]]
    s.save()
    return web.json_response({})


@r.post("/api/key")
async def new_key(q):
    k = asyncssh.generate_private_key("ssh-ed25519", comment="assis-terminal")
    return web.json_response({"private": k.export_private_key().decode(), "public": k.export_public_key().decode().strip()})


@r.post("/api/snippets")
async def save_snippet(q):
    d, s = await q.json(), q.app["store"]
    cmd = d.get("cmd").strip("\n")[:100_000] if isinstance(d.get("cmd"), str) else ""
    if not cmd.strip():
        return bad(tr("Escreva o comando."))
    x = {"id": d.get("id") or secrets.token_hex(6), "name": clean_text(d, "name", 80) or cmd.split("\n")[0][:60], "cmd": cmd,
         "group": clean_text(d, "group", 40) or tr("Meus comandos"), "confirm": bool(d.get("confirm"))}
    lst = s.d["snippets"]
    i = next((i for i, y in enumerate(lst) if y["id"] == x["id"]), None)
    if i is None:
        x["id"] = secrets.token_hex(6)
        lst.append(x)
    else:
        lst[i] = x
    s.save()
    return web.json_response(x)


@r.delete("/api/snippets/{id}")
async def del_snippet(q):
    s = q.app["store"]
    s.d["snippets"] = [x for x in s.d["snippets"] if x["id"] != q.match_info["id"]]
    s.save()
    return web.json_response({})


@r.post("/api/settings")
async def save_settings(q):
    d, s = await q.json(), q.app["store"]
    rules = {"lang": lambda v: v in idioma.LANGS, "theme": lambda v: v in ("grafite", "preto", "floresta", "claro"), "shell": lambda v: v in ("zsh", "bash"),
             "save_output": lambda v: isinstance(v, bool), "days": lambda v: v in (1, 7, 30, 90),
             "idle_hours": lambda v: v in (1, 6, 24, 168),
             "welcome": lambda v: isinstance(v, bool), "welcome_icon": lambda v: v in ("ha", "assis"), "welcome_name": lambda v: isinstance(v, str) and len(v) <= 24 and v.isprintable(), "requests": lambda v: isinstance(v, bool), "req_user": lambda v: isinstance(v, str) and re.fullmatch(r"[a-f0-9]{32}|", v) and (not v or v != q.headers.get("X-Remote-User-Id")),
             "req_notify": lambda v: isinstance(v, str) and re.fullmatch(r"[a-z0-9_]{0,100}", v)}
    for k, v in d.items():
        if k in rules and rules[k](v):
            s.settings[k] = v
    idioma.use(s.settings["lang"], s.d["snippets"], SNIPPETS)
    if not s.settings["req_user"]:
        s.settings["requests"] = False
    s.save()
    s.prune()
    q.app["requests"].apply()
    return web.json_response(s.settings)


@r.get("/api/runs")
async def runs(q):
    p, where, args = q.query, ["1=1"], []
    if p.get("q"):
        where.append("instr(lower(cmd), lower(?)) > 0")
        args.append(p["q"])
    for k in ("host", "sid"):
        if p.get(k):
            where.append(f"{k}=?")
            args.append(p[k])
    f = {"ok": "state='done' AND code=0", "erro": "(state='lost' OR (state='done' AND code!=0))", "rodando": "state='running'"}.get(p.get("status"))
    if f:
        where.append(f)
    if p.get("before", "").isdigit():
        where.append("id<?")
        args.append(int(p["before"]))
    rows = q.app["store"].db.execute(f"SELECT id,sid,host,host_name,cmd,cwd,start,end,code,state,length(output) size FROM runs WHERE {' AND '.join(where)} ORDER BY id DESC LIMIT 60", args)
    return web.json_response([dict(x) for x in rows])


@r.get("/api/runs/{id:\\d+}")
async def one_run(q):
    row = q.app["store"].db.execute("SELECT * FROM runs WHERE id=?", (int(q.match_info["id"]),)).fetchone()
    if not row:
        return bad(tr("Execução não encontrada."), 404)
    d = dict(row)
    if d["state"] == "running":
        cur = q.app["requests"].cur
        if cur and cur.get("run") == d["id"]:
            d["output"] = plain(bytes(cur.get("out", b"")))
        for s in q.app["sessions"].values():
            if s.run and s.run["id"] == d["id"]:
                d["output"] = tr("(programa de tela cheia)") if s.run["full"] else plain(b"".join(s.run["out"]))
    return web.json_response(d)


@r.delete("/api/runs/{id:\\d+}")
async def del_run(q):
    q.app["store"].db.execute("DELETE FROM runs WHERE id=? AND state!='running'", (int(q.match_info["id"]),))
    return web.json_response({})


@r.delete("/api/runs")
async def del_runs(q):
    q.app["store"].db.execute("DELETE FROM runs WHERE state!='running'")
    return web.json_response({})


async def supervisor(app, path, **kw):
    async with app["http"].get(SUPERVISOR + path, headers={"Authorization": f"Bearer {TOKEN}", **kw.pop("headers", {})}, **kw) as a:
        body = (await a.content.read(3_000_000)).decode("utf-8", "replace")
        return a.status, body


@r.get("/api/sources")
async def sources(q):
    out = [{"id": "core", "name": "Home Assistant"}, {"id": "supervisor", "name": "Supervisor"}, {"id": "host", "name": tr("Sistema")}]
    with contextlib.suppress(Exception):
        st, body = await supervisor(q.app, "/addons")
        if st == 200:
            out += sorted(({"id": a["slug"], "name": a["name"], "app": True} for a in json.loads(body)["data"]["addons"]), key=lambda a: a["name"].lower())
    return web.json_response(out)


@r.get("/api/syslog")
async def syslog(q):
    src = q.query.get("src", "core")
    if not re.fullmatch(r"[a-z0-9_-]+", src):
        return bad(tr("Origem inválida."))
    n = max(50, min(2000, int(q.query.get("lines", "400")) if q.query.get("lines", "400").isdigit() else 400))
    path = f"/{src}/logs" if src in ("core", "supervisor", "host") else f"/addons/{src}/logs"
    try:
        st, body = await supervisor(q.app, path, params={"lines": str(n)}, headers={"Accept": "text/plain"})
    except (OSError, asyncio.TimeoutError):
        return bad(tr("O Supervisor não respondeu."), 502)
    if st != 200:
        return bad(tr("O Supervisor respondeu com erro {0}.", st), 502)
    return web.json_response({"text": ANSI.sub("", body).replace("\r", "")})


INDEX = (HERE / "web" / "index.html").read_text().replace("__V__", VERSION + ("-" + secrets.token_hex(3) if DEV else ""))


@r.get("/")
async def index(q):
    return web.Response(text=INDEX.replace("__LANG__", "pt-BR" if idioma.current == "pt" else "en"), content_type="text/html", headers={"Cache-Control": "no-store"})


@web.middleware
async def guard(q, handler):
    # Só o ingress do Home Assistant fala com o add-on; ele já exige login de administrador.
    if not DEV and q.remote not in ("172.30.32.2", "127.0.0.1"):
        return bad(tr("Abra pelo Home Assistant."), 403)
    if q.method in ("POST", "DELETE") and q.headers.get("X-Assis") != "1":
        return bad(tr("Pedido inválido."), 403)
    try:
        return await handler(q)
    except (json.JSONDecodeError, TypeError, ValueError) as e:
        log.warning(tr("Pedido inválido em %s: %s"), q.path, type(e).__name__)
        return bad(tr("Pedido inválido."))


async def housekeeping(app):
    last = 0
    while True:
        await asyncio.sleep(60)
        limit = app["store"].settings["idle_hours"] * 3600
        for s in list(app["sessions"].values()):
            if not s.clients and not s.run and time.time() - s.seen > limit:
                log.info(tr("Sessão parada há muito tempo: %s"), s.name)
                s.close()
        if time.time() - last > 3600:
            last = time.time()
            app["store"].prune()


async def life(app):
    connector = UnixConnector(path=SOCKET) if SOCKET and os.path.exists(SOCKET) else None
    app["http"] = ClientSession(connector=connector, timeout=ClientTimeout(total=30))
    task = asyncio.create_task(housekeeping(app))
    await app["requests"].start()
    yield
    await app["requests"].stop()
    task.cancel()
    for s in list(app["sessions"].values()):
        for ws in list(s.clients):
            await ws.close(code=1001, message=b"reinicio")
        if s.run:
            s.finish("lost")
        s.close()
    await app["http"].close()


def make():
    app = web.Application(middlewares=[guard], client_max_size=2_000_000)
    app["store"], app["sessions"] = Store(), {}
    app["requests"] = pedidos.Requests(app, SUPERVISOR, TOKEN, VERSION, plain, DEV)
    pedidos.routes(app, app["requests"])
    app.add_routes(r)
    app.router.add_static("/", HERE / "web")
    app.cleanup_ctx.append(life)
    return app


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s", datefmt="%H:%M:%S")
    logging.getLogger("asyncssh").setLevel(logging.WARNING)
    log.info("Assis Terminal %s", VERSION)
    web.run_app(make(), port=int(os.environ.get("AT_PORT", "8099")), access_log=None, print=None, shutdown_timeout=3)

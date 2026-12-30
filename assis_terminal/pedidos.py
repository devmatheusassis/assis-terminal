"""Pedidos remotos: um usuário do Home Assistant pede um comando e outra pessoa decide, dentro do add-on, se ele roda.

O pedido chega como evento do Home Assistant. A decisão nunca passa por eventos nem por botões de notificação:
quem pode criar eventos conseguiria aprovar o próprio pedido.
"""
import asyncio, base64, contextlib, hashlib, logging, os, re, signal, time, unicodedata, zlib

from aiohttp import WSMsgType, web

from idioma import tr
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey, X25519PublicKey
from cryptography.hazmat.primitives.ciphers.aead import ChaCha20Poly1305
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

EVENT = "assis_terminal_pedido"
ENTITY = "sensor.assis_terminal_pedido"
EXPIRES = 300
TIMEOUT = 900
MAX_CMD = 20_000
MAX_OUT = 9_000   # o atributo de uma entidade tem limite de 16 KB no histórico
log = logging.getLogger("assis_terminal.pedidos")


def hidden_text(s):
    """Caracteres que fariam o comando mostrado ser diferente do executado."""
    return any((unicodedata.category(c) in ("Cc", "Cf", "Cs", "Co", "Cn", "Zl", "Zp") and c not in "\n\t") or (c != " " and unicodedata.category(c) == "Zs") for c in s)


def seal(public, rid, text):
    """Cifra a saída para que só quem pediu consiga ler."""
    text = text[-60_000:]
    while len(packed := zlib.compress(text.encode(), 9)) > MAX_OUT:
        text = text[len(text) // 4 + 1:]
    mine = X25519PrivateKey.generate()
    key = HKDF(hashes.SHA256(), 32, None, EVENT.encode() + rid.encode()).derive(mine.exchange(X25519PublicKey.from_public_bytes(public)))
    pub = mine.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
    return base64.b64encode(pub + ChaCha20Poly1305(key).encrypt(bytes(12), packed, None)).decode()


class Requests:
    def __init__(self, app, supervisor, token, version, plain, dev=False):
        self.app, self.store, self.url, self.token, self.version, self.plain, self.dev = app, app["store"], supervisor, token, version, plain, dev
        self.cur = None      # pedido esperando ou rodando
        self.used = []
        self.task = self.job = self.proc = None
        self.slug = ""
        self.online = False
        self.last = ("livre", {})

    @property
    def on(self):
        s = self.store.settings
        return bool(s["requests"] and s["req_user"])

    async def core(self, method, path, body=None):
        async with self.app["http"].request(method, f"{self.url}/core/api/{path}", json=body, headers={"Authorization": f"Bearer {self.token}"}) as r:
            if r.status >= 400:
                raise OSError(f"Home Assistant respondeu {r.status}")
            return await r.json(content_type=None)

    async def publish(self, state, **attrs):
        self.last = (state, attrs)
        with contextlib.suppress(OSError, asyncio.TimeoutError, ValueError):
            await self.core("POST", f"states/{ENTITY}", {"state": state, "attributes": {"friendly_name": tr("Assis Terminal: pedido"), "icon": "mdi:console-line", "versao": self.version, **attrs}})

    async def notify(self, title, message, clear=False):
        svc = self.store.settings["req_notify"]
        if not svc:
            return
        data = {"tag": EVENT}
        if not clear:
            data |= {"url": f"/{self.slug}", "clickAction": f"/{self.slug}", "ttl": 0, "priority": "high"}
        with contextlib.suppress(OSError, asyncio.TimeoutError, ValueError):
            await self.core("POST", f"services/notify/{svc}", {"message": "clear_notification", "data": data} if clear else {"title": title, "message": message, "data": data})

    # ---------- ligação com o Home Assistant ----------
    async def start(self):
        left = self.store.d.pop("request", None)
        if left:  # o add-on reiniciou no meio, por exemplo ao se atualizar
            self.store.save()
            self.last = ("interrompido", {"id": left["id"]})
        self.apply()

    def apply(self):
        """Liga ou desliga conforme os ajustes."""
        if self.on and not (self.task and not self.task.done()):
            self.task = asyncio.create_task(self.listen())
        elif not self.on:
            if self.task:
                self.task.cancel()
                self.task = None
                self.online = False
                asyncio.create_task(self.off())
            if self.cur and self.cur["status"] == "esperando":
                self.cur = None

    async def off(self):
        self.last = ("livre", {})
        with contextlib.suppress(OSError, asyncio.TimeoutError, ValueError):
            await self.core("DELETE", f"states/{ENTITY}")

    async def stop(self):
        if self.task:
            self.task.cancel()
        self.kill()

    async def listen(self):
        wait = 3
        while True:
            try:
                async with self.app["http"].get(f"{self.url}/addons/self/info", headers={"Authorization": f"Bearer {self.token}"}) as r:
                    self.slug = (await r.json())["data"]["slug"]
                async with self.app["http"].ws_connect(self.url.replace("http", "ws", 1) + "/core/websocket", heartbeat=30, timeout=None) as ws:
                    await ws.receive_json()
                    await ws.send_json({"type": "auth", "access_token": self.token})
                    if (await ws.receive_json()).get("type") != "auth_ok":
                        raise OSError("acesso recusado")
                    await ws.send_json({"id": 1, "type": "subscribe_events", "event_type": EVENT})
                    if not (await ws.receive_json()).get("success"):
                        raise OSError("eventos recusados")
                    self.online, wait = True, 3
                    await self.publish(self.last[0], **self.last[1])
                    async for m in ws:
                        if m.type != WSMsgType.TEXT:
                            break
                        d = m.json()
                        if d.get("type") == "event":
                            try:
                                await self.receive(d["event"])
                            except (KeyError, TypeError, ValueError, AttributeError) as e:
                                log.warning(tr("Pedido ignorado: formato inválido (%s)"), type(e).__name__)
            except asyncio.CancelledError:
                raise
            except Exception as e:
                log.warning(tr("Pedidos remotos sem conexão com o Home Assistant: %s"), e)
            self.online = False
            await asyncio.sleep(wait)
            wait = min(60, wait * 2)

    # ---------- pedido ----------
    async def receive(self, ev):
        d, user = ev["data"], (ev.get("context") or {}).get("user_id")
        if not self.on or not user or user != self.store.settings["req_user"]:
            log.warning(tr("Pedido ignorado: usuário não autorizado"))
            return
        rid, cmd, key = d["id"], d["comando"], base64.b64decode(d["chave"], validate=True)
        if not re.fullmatch(r"[a-f0-9]{16,64}", rid) or rid in self.used or len(key) != 32:
            log.warning(tr("Pedido ignorado: identificação inválida ou repetida"))
            return
        if self.cur:
            log.warning(tr("Pedido ignorado: já existe um em andamento"))
            return
        self.used = [*self.used[-199:], rid]
        cmd = cmd.replace("\r\n", "\n").strip("\n")
        why = " ".join(str(d.get("motivo", "")).split())[:300]
        if not cmd.strip() or len(cmd) > MAX_CMD or hidden_text(cmd) or hidden_text(why):
            return await self.publish("invalido", id=rid)
        self.cur = r = {"id": rid, "cmd": cmd, "why": why, "key": key, "user": user, "who": await self.name(user), "status": "esperando", "until": time.monotonic() + EXPIRES,
                        "sha": hashlib.sha256(cmd.encode()).hexdigest()}
        log.info(tr("Pedido recebido de %s"), r["who"])
        await self.publish("aguardando", id=rid)
        asyncio.create_task(self.expire(r))
        n = cmd.count("\n") + 1
        await self.notify(tr("Pedido de comando"), tr("{0} quer executar um comando de {1} linhas. Toque para ler e decidir." if n > 1 else "{0} quer executar um comando de {1} linha. Toque para ler e decidir.", r["who"], n))

    async def name(self, uid):
        with contextlib.suppress(Exception):
            return next(u["name"] for u in await self.users() if u["id"] == uid)
        return tr("Usuário autorizado")

    async def users(self):
        async with self.app["http"].ws_connect(self.url.replace("http", "ws", 1) + "/core/websocket", max_msg_size=0) as ws:
            await ws.receive_json()
            await ws.send_json({"type": "auth", "access_token": self.token})
            await ws.receive_json()
            await ws.send_json({"id": 1, "type": "config/auth/list"})
            r = await ws.receive_json()
        return [{"id": u["id"], "name": u.get("name") or tr("Sem nome")} for u in r["result"] if u.get("is_active") and not u.get("system_generated")]

    async def expire(self, r):
        await asyncio.sleep(EXPIRES)
        if self.cur is r and r["status"] == "esperando":
            self.cur = None
            await self.publish("expirado", id=r["id"])
            await self.notify("", "", clear=True)

    def view(self):
        r = self.cur
        return {"on": self.on, "online": self.online, "request": r and {**{k: r[k] for k in ("id", "cmd", "why", "who", "sha", "status")}, "left": max(0, int(r["until"] - time.monotonic())), "run": r.get("run")}}

    async def decide(self, q):
        d, r = await q.json(), self.cur
        who = q.headers.get("X-Remote-User-Id")
        if not r or r["id"] != q.match_info["id"] or r["status"] != "esperando" or time.monotonic() >= r["until"]:
            return web.json_response({"error": tr("Este pedido não vale mais.")}, status=409)
        if r["user"] == who or (not who and not self.dev):
            return web.json_response({"error": tr("Quem fez o pedido não pode decidir. Entre com outro usuário.")}, status=403)
        if d.get("ok") is not True:
            self.cur = None
            log.info(tr("Pedido recusado"))
            asyncio.create_task(self.finish_notice("recusado", r["id"]))
            return web.json_response({})
        if d.get("sha") != r["sha"]:
            return web.json_response({"error": tr("O comando mostrado não é o do pedido. Abra de novo.")}, status=409)
        r["status"] = "rodando"
        r["run"] = self.store.db.execute("INSERT INTO runs(sid,host,host_name,cmd,cwd,start,state) VALUES('','pedidos',?,?,?,?,'running')",
                                         (tr("Pedido de {0}", r["who"]), r["cmd"], "/homeassistant", time.time())).lastrowid
        self.store.d["request"] = {"id": r["id"]}
        self.store.save()
        self.job = asyncio.create_task(self.execute(r))
        return web.json_response({"run": r["run"]})

    async def finish_notice(self, state, rid):
        await self.publish(state, id=rid)
        await self.notify("", "", clear=True)

    async def execute(self, r):
        log.info(tr("Pedido aprovado, executando"))
        begin, code, out, note = time.time(), None, bytearray(), ""
        await self.finish_notice("executando", r["id"])
        home = str(self.store.path.parent / "home")
        env = {k: v for k, v in os.environ.items() if not k.startswith(("PYTHON", "AT_", "GPG_"))} | {"HOME": home, "TERM": "dumb"}
        try:
            self.proc = p = await asyncio.create_subprocess_exec("bash", "-c", r["cmd"], stdin=asyncio.subprocess.DEVNULL, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT,
                                                                 cwd="/homeassistant" if os.path.isdir("/homeassistant") else "/", env=env, start_new_session=True)
            r["out"] = out

            async def read():
                while chunk := await p.stdout.read(65536):
                    out.extend(chunk)
                    if len(out) > 200_000:
                        del out[:-200_000]
                await p.wait()
            try:
                await asyncio.wait_for(read(), TIMEOUT)
            except asyncio.TimeoutError:
                note = "\n" + tr("(interrompido: passou de {0} minutos)", TIMEOUT // 60)
                self.kill()
                await p.wait()
            code = p.returncode if p.returncode >= 0 else 128 - p.returncode
        except OSError as e:
            code, note = 126, tr("Não foi possível executar: {0}", e)
        text = (self.plain(bytes(out)) + note).strip()
        self.store.db.execute("UPDATE runs SET end=?, code=?, state='done', output=? WHERE id=?", (time.time(), code, text if self.store.settings["save_output"] else None, r["run"]))
        self.store.d.pop("request", None)
        self.store.save()
        self.cur = self.proc = None
        await self.publish("concluido", id=r["id"], codigo=code, duracao=round(time.time() - begin, 1), saida=seal(r["key"], r["id"], text))
        log.info(tr("Pedido concluído com código %s"), code)

    def kill(self):
        if self.proc and self.proc.returncode is None:
            with contextlib.suppress(ProcessLookupError):
                os.killpg(self.proc.pid, signal.SIGKILL)


def routes(app, req):
    async def view(q):
        return web.json_response(req.view())

    async def options(q):
        try:
            users = await req.users()
            services = next((s["services"] for s in await req.core("GET", "services") if s["domain"] == "notify"), {})
        except Exception:
            return web.json_response({"error": tr("Não consegui ler os usuários do Home Assistant.")}, status=502)
        me = q.headers.get("X-Remote-User-Id")
        return web.json_response({"users": [u for u in users if u["id"] != me], "notify": sorted((s for s in services if s not in ("send_message", "persistent_notification")), key=lambda s: (not s.startswith("mobile_app"), s))})

    async def stop(q):
        if req.cur and req.cur["id"] == q.match_info["id"]:
            req.kill()
        return web.json_response({})
    app.router.add_get("/api/request", view)
    app.router.add_get("/api/request/options", options)
    app.router.add_post("/api/request/{id}", req.decide)
    app.router.add_post("/api/request/{id}/stop", stop)

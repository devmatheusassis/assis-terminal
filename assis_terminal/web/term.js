'use strict';
const XT = {
  grafite: {background: '#0a0b0b', foreground: '#e4e2dc', cursor: '#f5a623', cursorAccent: '#1c1200', selectionBackground: '#f5a62355', black: '#2a2b2d', red: '#ff7a6b', green: '#8fd694', yellow: '#f2c14e', blue: '#a3b8c9', magenta: '#d59ae0', cyan: '#6fd0c5', white: '#d8d5cd', brightBlack: '#83817b', brightRed: '#ff9c90', brightGreen: '#aee8b2', brightYellow: '#ffd87a', brightBlue: '#c4d5e3', brightMagenta: '#e8bdf0', brightCyan: '#9ae6dd', brightWhite: '#fff'},
};
XT.preto = {...XT.grafite, background: '#000000'};
XT.floresta = {...XT.grafite, background: '#0a0f0c', foreground: '#dfe8df', cursor: '#a5cf6b', cursorAccent: '#10190a', selectionBackground: '#a5cf6b50'};
XT.claro = {background: '#fbfaf7', foreground: '#1f1e1b', cursor: '#a85f00', cursorAccent: '#ffffff', selectionBackground: '#a85f0040', black: '#1f1e1b', red: '#bf3a2b', green: '#2b7a3a', yellow: '#8a6100', blue: '#3c5a74', magenta: '#8a3a9b', cyan: '#0a7268', white: '#66635c', brightBlack: '#77746c', brightRed: '#a32a1c', brightGreen: '#1d642b', brightYellow: '#6f4e00', brightBlue: '#2a455c', brightMagenta: '#702a80', brightCyan: '#045a52', brightWhite: '#1f1e1b'};
const coarse = matchMedia('(pointer:coarse)'), narrow = matchMedia('(max-width:860px)');
const fontSize = () => local.get('font', 0) || (narrow.matches ? 10.5 : 12);
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const enc = new TextEncoder();
const look = () => { const t = XT[document.documentElement.dataset.theme] || XT.grafite; return {...t, overviewRulerBorder: '#00000000', scrollbarSliderBackground: t.foreground + '30', scrollbarSliderHoverBackground: t.foreground + '50', scrollbarSliderActiveBackground: t.foreground + '70'} };

class Term {
  constructor(info, on) {
    Object.assign(this, {info, on, id: info.id, name: info.name, run: info.run, last: info.last, state: 'conectando', muted: true, tries: 0, ready: false, wait: []});
    this.el = document.createElement('div');
    this.el.className = 'term'; this.el.hidden = true;
    $('#terms').append(this.el);
    const x = this.x = new Terminal({allowProposedApi: true, fontFamily: 'JBM, "Roboto Mono", "DejaVu Sans Mono", monospace', fontSize: fontSize(), lineHeight: 1, scrollback: 8000, cursorBlink: true, cursorStyle: 'bar', cursorWidth: 2,
      theme: look(), macOptionIsMeta: true, minimumContrastRatio: 3, overviewRuler: {width: coarse.matches ? 6 : 10}, screenReaderMode: false});
    x.loadAddon(this.fit = new FitAddon.FitAddon());
    x.loadAddon(this.search = new SearchAddon.SearchAddon());
    x.loadAddon(new Unicode11Addon.Unicode11Addon()); x.unicode.activeVersion = '11';
    x.loadAddon(new WebLinksAddon.WebLinksAddon((e, u) => { if (/^https?:/.test(u)) open(u, '_blank', 'noopener') }));
    x.onData(d => { if (!this.muted) this.send(on.data(d)) });
    x.onBinary(d => { if (!this.muted) this.raw(Uint8Array.from(d, c => c.charCodeAt(0))) });
    x.onResize(() => this.size());
    x.parser.registerOscHandler(7799, d => { this.mark(d); return true });
    x.onWriteParsed(() => this.paintSoon());
    x.buffer.onBufferChange(() => on.change(this));
    x.attachCustomKeyEventHandler(e => on.key(this, e));
    this.connect();
  }
  show(v) {
    this.el.hidden = !v;
    if (!v) return;
    if (!this.opened) {
      this.opened = true;
      this.x.open(this.el);
      for (const [k, v] of Object.entries({autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'send'})) this.x.textarea.setAttribute(k, v);
      const ta = this.x.textarea, focus = ta.focus; ta.focus = o => { if (!this.on.quiet(this)) focus.call(ta, o) };
      this.touch();
    }
    this.mine();
  }
  // A sessão tem um tamanho só. Vale o do aparelho em uso; os outros acompanham até serem tocados.
  mine() { if (this.muted && this.state != 'fim') return; this.guest = false; this.refit(); this.size() }
  follow(c, r) { this.guest = true; if (c && (c != this.x.cols || r != this.x.rows)) this.x.resize(c, r) }
  refit() { if (this.guest) return; if (this.opened && !this.el.hidden && this.el.clientHeight > 20) try { this.fit.fit() } catch {} }
  size() { if (!this.guest && this.opened && !this.el.hidden && this.ws?.readyState == 1) this.ws.send(JSON.stringify({t: 'size', cols: this.x.cols, rows: this.x.rows})) }
  raw(b) { if (this.ws?.readyState == 1) this.ws.send(b); else if (this.state != 'fim') toast(_('Sem conexão. Tentando voltar…')) }
  send(s) { if (s) this.raw(enc.encode(s)) }
  // Texto inteiro, como se fosse colado. Várias linhas viram um comando só quando o shell aceita.
  put(text, run) {
    text = text.replace(/\r\n?/g, '\n').replace(/\x1b/g, '');
    if (run) text = text.replace(/\n+$/, '');
    const br = this.x.modes.bracketedPasteMode && (text.includes('\n') || !run);
    this.send((br ? '\x1b[200~' + text.replace(/\n/g, '\r') + '\x1b[201~' : text.replace(/\n/g, '\r')) + (run ? '\r' : ''));
    this.x.scrollToBottom();
  }
  whenReady(f) { if (this.ready) f(); else { this.wait.push(f); setTimeout(() => this.go(), 5000) } }
  go() { this.ready = true; for (const f of this.wait.splice(0)) f() }

  connect() {
    const u = new URL('ws/' + this.id, location.href); u.protocol = u.protocol.replace('http', 'ws'); u.search = u.hash = '';
    const ws = this.ws = new WebSocket(u); ws.binaryType = 'arraybuffer';
    ws.onmessage = e => {
      if (typeof e.data != 'string') return this.x.write(new Uint8Array(e.data));
      const m = JSON.parse(e.data);
      if (m.t == 'hello') { this.muted = true; this.input = null; this.x.reset(); this.follow(m.cols, m.rows); Object.assign(this.info, m); this.run = m.run; this.last = m.last; this.tries = 0; this.state = 'aberta' }
      else if (m.t == 'live') { this.x.write('', () => { this.muted = false; if (!this.el.hidden && !document.hidden) this.mine(); if (this.info.tracked) this.go(); else setTimeout(() => this.go(), 1200) }) }
      else if (m.t == 'size') { this.follow(m.cols, m.rows); return }
      else if (m.t == 'run') { this.run = m; this.info.tracked = true }
      else if (m.t == 'done') { this.run = null; this.last = m; this.info.cwd = m.cwd; this.on.done(this, m) }
      else if (m.t == 'ready') { this.info.tracked = true; this.info.cwd = m.cwd; this.go() }
      else if (m.t == 'exit') { this.state = 'fim'; this.why = m.why; this.run = null }
      this.on.change(this);
    };
    ws.onclose = e => {
      if (ws != this.ws || this.dead) return;
      this.muted = true;
      if (e.code == 4001 || e.code == 4004) { this.state = 'fim'; if (e.code == 4004) this.why = _('O terminal foi reiniciado.') }
      if (this.state != 'fim') { this.state = 'voltando'; this.timer = setTimeout(() => this.connect(), Math.min(8000, 400 * 2 ** this.tries++)) }
      this.on.change(this);
    };
  }
  wake() { if (this.state == 'voltando') { clearTimeout(this.timer); this.tries = 0; if (this.ws.readyState > 1) this.connect() } }
  destroy() { this.dead = true; clearTimeout(this.timer); this.ws.onclose = null; this.ws.close(); this.x.dispose(); this.el.remove() }

  // ---------- marcas de cada comando ----------
  mark(d) {
    const [n, k, a] = d.split(';');
    if (n != this.info.nonce) return;
    const b = this.x.buffer.active;
    if (b.type != 'normal') return;
    if (k == 'B') { this.clearInk(); this.input = {m: this.x.registerMarker(0), x: b.cursorX}; this.ink = [] }
    if (k == 'C' && this.input) {
      this.paint(); this.ink = [];
      this.cur = this.input.m; this.input = null;
      this.out = this.x.registerMarker(0);
      this.bar = this.stripe(this.cur, 'run');
    }
    if (k == 'D' && this.cur) {
      this.bar?.dispose();
      const c = +a === 0 ? 'ok' : 'bad';
      this.stripe(this.cur, c); this.tag(this.cur, c, +a);
      this.span = {a: this.out, b: this.x.registerMarker(0)}; this.cur = null;
    }
  }
  stripe(m, c) {
    if (!m || m.isDisposed) return;
    const d = this.x.registerDecoration({marker: m, width: 1, overviewRulerOptions: c == 'bad' ? {color: css('--bad')} : undefined});
    d?.onRender(e => e.classList.add('bar', c));
    return d;
  }
  tag(m, c, code) {
    if (m.isDisposed) return;
    const ln = this.x.buffer.normal.getLine(m.line), t = c == 'ok' ? '✓' : '✕ ' + code;
    if (!ln || ln.translateToString(true).length > this.x.cols - t.length - 3) return;
    this.x.registerDecoration({marker: m, anchor: 'right', width: t.length + 1})?.onRender(e => { e.classList.add('tag', c); e.textContent = t });
  }
  // Pinta o comando enquanto é digitado (o zsh local já faz isso sozinho).
  paintSoon() { if (this.input && !this.pt) this.pt = setTimeout(() => { this.pt = 0; this.paint() }, 40) }
  clearInk() { for (const d of this.ink || []) d.dispose(); this.ink = [] }
  paint() {
    const p = this.input, b = this.x.buffer.active;
    if (!p || p.m.isDisposed || b.type != 'normal' || this.on.selfColored(this)) return;
    const from = p.m.line, cur = b.baseY + b.cursorY; let end = Math.max(cur, from), text = '';
    while (b.getLine(end + 1)?.isWrapped) end++;
    if (end - from > 8) return;
    const cols = this.x.cols;
    for (let y = from; y <= end; y++) text += (b.getLine(y)?.translateToString(false) || '').padEnd(cols).slice(0, cols);
    text = text.slice(p.x).trimEnd();
    if (text == this.inkText && this.ink?.length) return;
    this.inkText = text; this.clearInk();
    for (const t of tokens(text)) {
      for (let s = t.s + p.x, e = t.e + p.x; s < e;) {
        const y = Math.floor(s / cols), x = s % cols, w = Math.min(e - s, cols - x);
        const m = this.x.registerMarker(from + y - cur), d = m && this.x.registerDecoration({marker: m, x, width: w, foregroundColor: css('--s-' + (t.c == 'kw' ? 'op' : t.c))});
        if (d) this.ink.push(d, m);
        s += w;
      }
    }
  }
  // ---------- texto ----------
  text(from, to) {
    const b = this.x.buffer.active; let out = '';
    for (let y = Math.max(0, from); y < Math.min(to, b.length); y++) { const l = b.getLine(y), nx = b.getLine(y + 1); out += l.translateToString(!nx?.isWrapped) + (nx?.isWrapped ? '' : '\n') }
    return out.replace(/\s+$/, '');
  }
  all() { return this.text(0, 1e9) }
  // Com um comando rodando, vale o que ele já escreveu.
  lastOutput() { if (this.full) return ''; if (this.cur && this.out && !this.out.isDisposed) return this.text(this.out.line, 1e9); const s = this.span; return s && !s.a?.isDisposed && !s.b.isDisposed ? this.text(s.a.line, s.b.line) : '' }
  lineNow() { const b = this.x.buffer.active; return b.getLine(b.baseY + b.cursorY)?.translateToString(true) || '' }
  get full() { return this.x.buffer.active.type == 'alternate' }
  style() { this.x.options.theme = look(); this.x.options.fontSize = fontSize(); this.refit() }

  // ---------- toque: rolar com inércia, beliscar para o tamanho, segurar para copiar ----------
  touch() {
    let y = 0, x0 = 0, y0 = 0, v = 0, t = 0, acc = 0, moved, hold, raf, pinch;
    const el = this.el, cell = () => this.el.clientHeight / this.x.rows;
    const scroll = dy => {
      acc += dy; const n = Math.trunc(acc / cell()); if (!n) return; acc -= n * cell();
      if (this.full || this.x.modes.mouseTrackingMode != 'none') for (let i = 0; i < Math.abs(n); i++) $('.xterm-screen', el).dispatchEvent(new WheelEvent('wheel', {deltaY: Math.sign(n) * cell(), clientX: x0, clientY: y0, bubbles: true, cancelable: true}));
      else this.x.scrollLines(n);
    };
    const dist = e => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    el.addEventListener('touchstart', e => {
      cancelAnimationFrame(raf); clearTimeout(hold);
      if (e.touches.length == 2) { pinch = {d: dist(e), f: fontSize()}; moved = true; return }
      y = y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; t = e.timeStamp; v = acc = 0; moved = false;
      hold = setTimeout(() => { moved = true; buzz(15); this.on.hold(this, x0, y0) }, 520);
    }, {passive: true});
    el.addEventListener('touchmove', e => {
      e.preventDefault();
      if (pinch && e.touches.length == 2) { const f = Math.round(Math.min(26, Math.max(6, pinch.f * dist(e) / pinch.d)) * 2) / 2; if (f != this.x.options.fontSize) { local.set('font', f); applySizes() } return }
      const n = e.touches[0].clientY; if (!moved && Math.hypot(n - y0, e.touches[0].clientX - x0) < 8) return;
      if (!moved) { moved = true; clearTimeout(hold) }
      const dt = Math.max(1, e.timeStamp - t); v = .7 * (y - n) / dt + .3 * v; scroll(y - n); y = n; t = e.timeStamp;
    }, {passive: false});
    el.addEventListener('touchend', e => {
      clearTimeout(hold); if (pinch) { if (!e.touches.length) { pinch = null; toast(_('Letra {0}', num(fontSize()))) } return }
      if (!moved) return; e.preventDefault(); if (e.timeStamp - t > 60) return;
      let last = performance.now(); const fly = now => { const dt = now - last; last = now; scroll(v * dt); v *= .995 ** dt; if (Math.abs(v) > .03) raf = requestAnimationFrame(fly) }; raf = requestAnimationFrame(fly);
    }, {passive: false});
    el.addEventListener('contextmenu', e => { if (coarse.matches) e.preventDefault() });
  }
}

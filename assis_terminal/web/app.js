'use strict';
let S = {hosts: [], snippets: [], settings: {}, sessions: []}, V = 'term', cur = null, mods = {ctrl: false, alt: false}, recent = [], page = {};
const terms = new Map(), COLORS = ['#f5a623', '#8fd694', '#6fd0c5', '#d59ae0', '#ff8f7f', '#e3d27a', '#b9b6ae'];
const NAV = [['term', 'term', 'Terminal'], ['conn', 'plug', 'Conexões'], ['logs', 'list', 'Execuções'], ['cmds', 'bolt', 'Comandos'], ['set', 'gear', 'Ajustes']];
let asking = null;
const T = () => terms.get(cur);
const composing = () => { const m = local.get('compose', 'auto'); return m == 'auto' ? coarse.matches : m == 'sim' };
const fail = e => toast(e.message);

// ---------- navegação ----------
function nav() {
  $('#nav').innerHTML = `<div class="brand"><img src="icon.svg" width="38" height="38" alt=""><span>Assis<br>Terminal</span></div>` + NAV.map(([k, i, t]) => `<button data-v="${k}" class="${V == k ? 'on' : ''}" ${V == k ? 'aria-current="page"' : ''}>${ic(i, 22)}<span>${t}</span></button>`).join('');
  $$('#nav button').forEach(b => b.onclick = () => go(b.dataset.v));
}
function go(v) {
  V = v; clearInterval(page.timer); page = {}; nav();
  $('#v-term').hidden = v != 'term'; $('#v-page').hidden = v == 'term'; $('#v-page').scrollTop = 0;
  if (v == 'term') { T()?.show(true); draw(); focusTerm() } else ({conn: vConn, logs: vLogs, cmds: vCmds, set: vSet})[v]();
}
function focusTerm() { if (V == 'term' && !coarse.matches && !$('#layer').children.length) T()?.x.focus() }

// ---------- terminal ----------
const on = {
  data(d) {
    if (mods.ctrl && d.length == 1) d = ctrl(d); if (mods.alt && d.length == 1) d = '\x1b' + d;
    if (mods.ctrl || mods.alt) { mods = {ctrl: false, alt: false}; keys() }
    return d;
  },
  change(t) { if (t.id == cur) { layout(); strip() } tabs() },
  done(t, m) {
    if (m.cmd) recent = [m.cmd, ...recent.filter(c => c != m.cmd)].slice(0, 200);
    const r = result(m), away = t.id != cur || V != 'term' || document.hidden;
    if (r.c == 'bad' && m.code != 130) buzz([25, 50, 25]); else if (m.dur > 5) buzz(25);
    if ((away || m.dur > 15) && m.cmd) toast(`${t.name}: ${r.t.toLowerCase()} (${dur(m.dur)})`);
    if (t.id == cur) side();
    if (V == 'logs' && page.reload) page.reload();
  },
  selfColored: t => t.info.host == 'local' && S.settings.shell == 'zsh',
  hold: t => textSheet(t),
  key(t, e) {
    if (e.type != 'keydown') return true;
    const c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (c && k == 'c' && (e.shiftKey || t.x.hasSelection())) { if (t.x.hasSelection()) { copy(t.x.getSelection()); t.x.clearSelection() } e.preventDefault(); return false }
    if (c && k == 'v') return false; // deixa o navegador colar
    if (c && e.shiftKey && k == 'f') { e.preventDefault(); find(true); return false }
    return true;
  },
};
const ctrl = ch => { const n = ch.toUpperCase().charCodeAt(0); return n >= 64 && n < 96 ? String.fromCharCode(n - 64) : ch == ' ' ? '\0' : ch };

function add(info) { if (!terms.has(info.id)) terms.set(info.id, new Term(info, on)); return terms.get(info.id) }
function pick(id) {
  if (cur != id) find(false);
  cur = id; local.set('last', id);
  for (const t of terms.values()) t.show(t.id == id);
  draw(); side(); focusTerm();
}
function draw() { tabs(); layout(); strip(); empty() }
function layout() {
  const c = document.body.classList;
  c.toggle('touch', coarse.matches && !!cur); c.toggle('compose', composing() && !!cur); c.toggle('fullscreen-app', !!T()?.full);
  requestAnimationFrame(() => T()?.refit());
}
const dot = t => t.state == 'fim' ? 'bad' : t.state != 'aberta' || t.run ? 'run' : t.last ? (t.last.code === 0 ? 'ok' : 'bad') : 'ok';
function tabs() {
  const el = $('#tabs'), sig = JSON.stringify([...terms.values()].map(t => [t.id, t.name, dot(t), t.id == cur]));
  if (el.sig == sig) return; el.sig = sig;
  const count = {};
  el.innerHTML = [...terms.values()].map(t => { const n = count[t.info.host] = (count[t.info.host] || 0) + 1, name = t.name + (n > 1 ? ' ' + n : ''); return `<div class="tab ${t.id == cur ? 'on' : ''}"><button class="go" role="tab" aria-selected="${t.id == cur}" data-t="${t.id}"><i class="dot ${dot(t)}"></i><span>${esc(name)}</span></button><button class="x" data-c="${t.id}" aria-label="Encerrar ${esc(name)}">${ic('x', 15)}</button></div>` }).join('') + `<button class="ib add" id="new" aria-label="Nova sessão">${ic('plus')}</button>`;
  $$('[data-t]', el).forEach(b => b.onclick = () => pick(b.dataset.t));
  $$('[data-c]', el).forEach(b => b.onclick = () => closeTab(b.dataset.c));
  $('#new').onclick = chooser;
  const a = $('.tab.on', el); if (a) el.scrollLeft = Math.max(0, a.offsetLeft - 40);
}
async function closeTab(id) {
  const t = terms.get(id);
  if (t.run && !await ask('Encerrar a sessão?', `<p>Ainda há um comando rodando em ${esc(t.name)}. Ele será interrompido.</p>`, 'Encerrar', true)) return;
  if (t.state != 'fim') api('DELETE', 'sessions/' + id).catch(fail);
  t.destroy(); terms.delete(id);
  if (cur == id) { cur = null; const n = [...terms.keys()].at(-1); n ? pick(n) : (draw(), side()) } else tabs();
}
function strip() {
  const t = T(), el = $('#strip'); el.hidden = !t; if (!t) return;
  let c = 'idle', b, s = '', i = 'idle', extra = '';
  if (t.state == 'fim') { c = 'bad'; i = 'bad'; b = 'Sessão encerrada'; s = t.why || ''; extra = '<button class="b" data-re style="min-height:34px">Abrir de novo</button>' }
  else if (t.state != 'aberta') { c = 'run'; i = 'run'; b = t.state == 'voltando' ? 'Reconectando…' : 'Conectando…'; s = 'A sessão continua rodando no servidor' }
  else if (t.run) { c = 'run'; i = 'run'; b = 'Rodando há ' + dur(Math.max(1, Math.floor(Date.now() / 1000 - t.run.start))).replace(',0', ''); s = t.run.cmd || 'Comando oculto'; extra = '<button class="stop" data-stop>Parar</button>' }
  else if (t.last) { const r = result(t.last); c = r.c; i = r.c; b = r.t + (r.n ? `, ${r.n}` : ''); s = `${dur(t.last.dur)} · ${t.last.cmd || 'Comando oculto'}` }
  else { b = 'Pronto'; s = t.info.tracked ? t.info.cwd : 'Este servidor não informa o resultado dos comandos'; if (!t.ready) s = '' }
  const sig = c + b + s + extra + t.id; if (el.sig == sig) return; el.sig = sig;
  el.className = c;
  if (el.kind != c + i + extra + t.id) {
    el.kind = c + i + extra + t.id;
    el.innerHTML = `<button class="st"><span class="ico">${ic(i, 21)}</span><span class="tx"><b></b><span class="c mono"></span></span></button>${extra}<button class="ib" data-f aria-label="Buscar no terminal" title="Buscar (Ctrl+Shift+F)">${ic('search')}</button><button class="ib" data-x aria-label="Copiar texto do terminal" title="Copiar texto">${ic('text')}</button><button class="ib" data-aa aria-label="Tamanhos" title="Tamanhos"><b class="aa">Aa</b></button>`;
    $('[data-aa]', el).onclick = sizeSheet;
    $('.st', el).onclick = () => { const x = T(), id = x?.run?.id || x?.last?.id; if (id) runSheet(id) };
    $('[data-f]', el).onclick = () => find($('#find').hidden);
    $('[data-x]', el).onclick = () => textSheet(T());
    if ($('[data-stop]', el)) $('[data-stop]', el).onclick = () => T().send('\x03');
    if ($('[data-re]', el)) $('[data-re]', el).onclick = () => { const x = T(), h = x.info.host; x.destroy(); terms.delete(x.id); cur = null; connect(h) };
  }
  $('b', el).textContent = b; $('.c', el).textContent = s;
}
function empty() {
  let e = $('#terms > .empty');
  if (terms.size) return e?.remove();
  if (e) return;
  e = document.createElement('div'); e.className = 'empty';
  e.innerHTML = `${ic('term', 40)}<b>Nenhuma sessão aberta</b>Abra o terminal do Home Assistant ou conecte em outro computador.<br><button class="b pri" data-h>Abrir terminal</button> <button class="b" data-o>Escolher conexão</button>`;
  $('[data-h]', e).onclick = () => connect('local'); $('[data-o]', e).onclick = chooser;
  $('#terms').append(e);
}
async function side() {
  const el = $('#side'); if (!el.offsetParent) return;
  const t = T(); if (!t) return el.innerHTML = '';
  const l = await api('GET', 'runs?sid=' + t.id).catch(() => null); if (!l || t.id != cur) return;
  el.innerHTML = `<h2>Execuções desta sessão</h2>` + (l.length ? l.map(runItem).join('') : '<p class="note" style="margin:4px">Cada comando aparece aqui com o resultado e o tempo que levou.</p>');
  bindRuns(el);
}
function find(v) {
  const el = $('#find'); if (el.hidden == !v) return; el.hidden = !v;
  if (!v) { T()?.search.clearDecorations(); T()?.refit(); return focusTerm() }
  el.innerHTML = `<input type="search" placeholder="Buscar no terminal" aria-label="Buscar no terminal"><button class="ib" data-u aria-label="Anterior">${ic('up')}</button><button class="ib" data-d aria-label="Próximo">${ic('down')}</button><button class="ib" data-c aria-label="Fechar busca">${ic('x')}</button>`;
  const i = $('input', el), o = {decorations: {matchBackground: '#6b5320', activeMatchBackground: '#f5a623', matchOverviewRuler: '#f5a623', activeMatchColorOverviewRuler: '#f5a623'}};
  const f = up => { if (i.value) T()?.search[up ? 'findPrevious' : 'findNext'](i.value, o) };
  i.oninput = () => f(true); i.onkeydown = e => { if (e.key == 'Enter') f(!e.shiftKey); if (e.key == 'Escape') find(false) };
  $('[data-u]', el).onclick = () => f(true); $('[data-d]', el).onclick = () => f(false); $('[data-c]', el).onclick = () => find(false);
  i.focus(); T()?.refit();
}
function textSheet(t) {
  if (!t) return;
  const out = t.lastOutput(), sel = t.x.getSelection(), all = t.all().split('\n').slice(-1500).join('\n');
  const s = sheet('Copiar do terminal', `<p class="note">Segure sobre o texto para escolher um trecho.</p><pre class="code" tabindex="0" style="max-height:52vh;user-select:text;-webkit-user-select:text">${esc(sel || all)}</pre>`,
    `${out ? '<button class="b pri grow" data-o>Copiar última saída</button>' : ''}<button class="b grow" data-a>${sel ? 'Copiar seleção' : 'Copiar tudo'}</button>`, {big: true});
  const p = $('pre', s); p.scrollTop = p.scrollHeight;
  if (out) $('[data-o]', s).onclick = () => { copy(out, 'Saída copiada'); s.close() };
  $('[data-a]', s).onclick = () => { copy(sel || all); s.close() };
}

// ---------- conectar ----------
function chooser() {
  const s = sheet('Abrir sessão', `<div class="list">${hostItem({id: 'local', name: 'Home Assistant', address: 'Terminal deste servidor'})}${S.hosts.map(h => hostItem(h)).join('')}</div>`, `<button class="b grow" data-new>${ic('plus')}Nova conexão</button>`);
  $$('[data-go]', s).forEach(b => b.onclick = () => { s.close(); connect(b.dataset.go) });
  $('[data-new]', s).onclick = () => { s.close(); hostSheet() };
}
let opening = false;
async function connect(host, extra = {}) {
  if (opening) return; opening = true;
  const h = S.hosts.find(x => x.id == host), name = h ? h.name : 'Home Assistant';
  go('term'); toast('Conectando em ' + name + '…');
  try {
    const m = T()?.x, i = await api('POST', 'sessions', {host, cols: m?.cols || Math.floor(($('#terms').clientWidth - 24) / (fontSize() * .6)), rows: m?.rows, ...extra});
    $('#toast').classList.remove('on');
    pick(add(i).id); return T();
  } catch (e) {
    opening = false; $('#toast').classList.remove('on'); draw();
    const b = e.body || {};
    if (b.need == 'hostkey') {
      const ok = await ask(b.changed ? 'A identidade do servidor mudou' : 'Confiar neste servidor?', b.changed
        ? `<p>${esc(name)} apresentou uma identidade diferente da anterior. Isso é normal se ele foi reinstalado. Se não foi, não conecte: outro aparelho pode estar no lugar dele.</p><p class="lab">Nova identidade</p><div class="code">${esc(b.fingerprint)}</div>`
        : `<p>É a primeira conexão com ${esc(name)}. A identidade fica guardada, e você será avisado se ela mudar.</p><p class="lab">Identidade</p><div class="code">${esc(b.fingerprint)}</div>`, b.changed ? 'Confiar na nova' : 'Confiar e conectar', b.changed);
      if (ok) return connect(host, {...extra, accept: b.fingerprint});
    } else if (b.need == 'password') {
      const s = sheet('Entrar em ' + name, `<p class="err">${esc(extra.password || h?.has_password || h?.has_key ? b.error : '')}</p><label class="fl"><span>Senha de ${esc(h?.user)}</span><input type="password" autocomplete="off"></label><p class="note">Usada só nesta conexão. Para não digitar sempre, salve a senha ou uma chave na conexão.</p>`, '<button class="b grow" data-e>Editar conexão</button><button class="b pri grow" data-k>Conectar</button>', {focus: 'input'});
      const send = () => { const v = $('input', s).value; if (v) { s.close(); connect(host, {...extra, password: v}) } };
      $('[data-k]', s).onclick = send; $('input', s).onkeydown = e => { if (e.key == 'Enter') send() }; $('[data-e]', s).onclick = () => { s.close(); hostSheet(h) };
    } else {
      const s = sheet('Não deu para conectar', `<p>${esc(e.message)}</p>`, `${h ? '<button class="b grow" data-e>Editar conexão</button>' : ''}<button class="b pri grow" data-r>Tentar de novo</button>`);
      $('[data-r]', s).onclick = () => { s.close(); connect(host, extra) }; if (h) $('[data-e]', s).onclick = () => { s.close(); hostSheet(h) };
    }
  } finally { opening = false }
}
async function exec(cmd, run = true, confirm = false) {
  let t = T();
  if (!t || t.state == 'fim') t = await connect('local');
  if (!t) return;
  go('term');
  if ((confirm || t.run || t.full) && !await ask(t.run || t.full ? 'Há algo rodando agora' : 'Executar este comando?', `${t.run || t.full ? `<p>${esc(t.name)} ainda está ocupado. O texto será enviado para o programa em execução.</p>` : `<p>Em ${esc(t.name)}:</p>`}<div class="code">${hl(cmd)}</div>`, run ? 'Executar' : 'Inserir')) return;
  t.whenReady(() => { if (!run && composing() && !t.full) { setLine(cmd); $('#cmd').focus() } else { t.put(cmd, run); focusTerm() } });
}

// ---------- teclas e linha de comando ----------
const KEYS = [['paste', `${ic('paste', 18)}Colar`, 'Colar'], ['tab', 'Tab'], ['ctrl', 'Ctrl'], ['up', ic('up'), 'Para cima'], ['down', ic('down'), 'Para baixo'], ['left', ic('left'), 'Para a esquerda'], ['right', ic('right'), 'Para a direita'], ['c', 'Ctrl C', 'Interromper'], ['esc', 'Esc'], ['alt', 'Alt'], ['/', '/'], ['-', '-'], ['|', '|'], ['~', '~'], ['home', 'Home'], ['end', 'End'], ['pgup', 'PgUp'], ['pgdn', 'PgDn'], ['mode', ic('kb'), 'Alternar linha de comando']];
const SEQ = {tab: '\t', esc: '\x1b', up: 'A', down: 'B', right: 'C', left: 'D', home: 'H', end: 'F', pgup: '\x1b[5~', pgdn: '\x1b[6~', c: '\x03'};
function keys() {
  const el = $('#keys');
  if (!el.children.length) {
    el.innerHTML = KEYS.map(([k, t, a]) => `<button type="button" tabindex="-1" data-k="${esc(k)}" class="${k == 'paste' ? 'paste' : ''}" ${a ? `aria-label="${a}"` : ''}>${t}</button>`).join('');
    $$('button', el).forEach(b => {
      let r, rep = false;
      b.onmousedown = e => e.preventDefault(); // mantém o teclado aberto
      b.oncontextmenu = e => e.preventDefault();
      b.onclick = () => { if (!rep) key(b.dataset.k); rep = false };
      const stop = () => { clearTimeout(r); clearInterval(r) };
      if (['up', 'down', 'left', 'right', 'pgup', 'pgdn'].includes(b.dataset.k)) {
        b.addEventListener('touchstart', () => { rep = false; r = setTimeout(() => { rep = true; r = setInterval(() => key(b.dataset.k), 70) }, 380) }, {passive: true});
        for (const ev of ['touchend', 'touchcancel', 'touchmove']) b.addEventListener(ev, stop, {passive: true});
      }
    });
  }
  for (const m of ['ctrl', 'alt']) { const b = $(`[data-k=${m}]`, el); b.classList.toggle('on', mods[m]); b.setAttribute('aria-pressed', mods[m]) }
}
function key(k) {
  const t = T(); if (!t) return;
  if (k == 'paste') return paste();
  if (k == 'ctrl' || k == 'alt') { mods[k] = !mods[k]; return keys() }
  if (k == 'mode') { local.set('compose', composing() ? 'nao' : 'sim'); layout(); toast(composing() ? 'Linha de comando ligada' : 'Digitação direta no terminal'); return composing() ? $('#cmd').focus() : t.x.focus() }
  const line = $('#cmd'), typing = composing() && !t.full;
  if (typing && line.value && k.length == 1 && k != 'c') return insert(k);
  if (typing && line.value && (k == 'left' || k == 'right')) { const p = Math.max(0, line.selectionStart + (k == 'left' ? -1 : 1)); return line.setSelectionRange(p, p) }
  if (typing && line.value && (k == 'home' || k == 'end')) { const p = k == 'home' ? 0 : line.value.length; return line.setSelectionRange(p, p) }
  if (typing && line.value) { if (k == 'tab') t.put(line.value, false); setLine('') }
  let s = SEQ[k] ?? k;
  if (/^[A-H]$/.test(s) && k.length > 1) s = mods.ctrl || mods.alt ? `\x1b[1;${1 + (mods.alt ? 2 : 0) + (mods.ctrl ? 4 : 0)}${s}` : (t.x.modes.applicationCursorKeysMode ? '\x1bO' : '\x1b[') + s, mods = {ctrl: false, alt: false}, keys();
  else s = on.data(s);
  t.send(s); t.x.scrollToBottom();
}
const cmd = $('#cmd');
let lineAt = '';
function setLine(v) { cmd.value = v; grow() }
function insert(s) { cmd.setRangeText(s, cmd.selectionStart, cmd.selectionEnd, 'end'); grow() }
function grow() {
  cmd.style.height = '44px'; cmd.style.height = Math.min(154, cmd.scrollHeight) + 'px';
  $('#ink').innerHTML = hl(cmd.value) + '\n'; $('#ink').scrollTop = cmd.scrollTop; hints();
}
const isSecret = () => { const t = T(); return !!t && /(password|senha|passphrase|passcode|pin)\b[^\n]*[:?]\s*$/i.test(t.lineNow()) };
function hints() {
  const v = cmd.value.trim().toLowerCase(), el = $('#hints');
  const l = v && !v.includes('\n') && !isSecret() ? [...new Set([...recent, ...S.snippets.map(s => s.cmd)])].filter(c => c.toLowerCase().includes(v) && c != cmd.value && !c.includes('\n')).sort((a, b) => b.toLowerCase().startsWith(v) - a.toLowerCase().startsWith(v)).slice(0, 5) : [];
  const had = el.children.length; el.innerHTML = l.map(c => `<button type="button" tabindex="-1">${hl(c)}</button>`).join('');
  $$('button', el).forEach((b, i) => { b.onmousedown = e => e.preventDefault(); b.onclick = () => { setLine(l[i]); cmd.focus() } });
  if (!!had != !!l.length) T()?.refit();
}
function submit() {
  const t = T(), v = cmd.value; if (!t) return;
  if (t.state == 'fim') return toast('Esta sessão terminou. Abra de novo.');
  if (t.state != 'aberta') return toast('Sem conexão. Seu texto continua aqui.');
  v ? t.put(v, true) : t.send('\r');
  setLine(''); t.x.scrollToBottom();
}
cmd.oninput = grow; cmd.onscroll = () => { $('#ink').scrollTop = cmd.scrollTop };
cmd.onfocus = () => { $('#line').classList.toggle('secret', isSecret()) };
cmd.addEventListener('beforeinput', e => {
  if (e.inputType == 'insertLineBreak' || e.inputType == 'insertParagraph') { if (!cmd.shift) { e.preventDefault(); submit() } }
  else if ((mods.ctrl || mods.alt) && e.data?.length == 1) { e.preventDefault(); if (cmd.value) setLine(''); T()?.send(on.data(e.data)) }
});
cmd.onkeydown = e => {
  cmd.shift = e.shiftKey;
  if (e.key == 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit() }
  else if (e.key == 'Tab' && !e.shiftKey) { e.preventDefault(); key('tab') }
  else if (!cmd.value && (e.key == 'ArrowUp' || e.key == 'ArrowDown')) { e.preventDefault(); key(e.key == 'ArrowUp' ? 'up' : 'down') }
  else if (e.ctrlKey && e.key == 'c' && cmd.selectionStart == cmd.selectionEnd) { e.preventDefault(); key('c') }
};
$('#line').onsubmit = e => { e.preventDefault(); submit() };
$('.send').innerHTML = ic('send', 22); $('.send').onmousedown = e => e.preventDefault();
async function paste() {
  let v = '';
  try { v = await navigator.clipboard.readText() } catch {}
  if (v) return pasted(v);
  const s = sheet('Colar', '<p class="note">Segure o dedo no campo e toque em Colar.</p><textarea class="f" rows="7" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="Texto para colar"></textarea>', '<button class="b grow" data-i>Inserir</button><button class="b pri grow" data-r>Executar</button>', {focus: 'textarea'});
  const end = run => { const x = $('textarea', s).value; s.close(); if (!x) return; run ? T()?.put(x, true) : pasted(x) };
  $('[data-i]', s).onclick = () => end(false); $('[data-r]', s).onclick = () => end(true);
}
async function pasted(v) {
  const t = T(); if (!t) return;
  if (composing() && !t.full) { insert(v); return cmd.focus() }
  if (/\n./.test(v.trim()) && !t.x.modes.bracketedPasteMode && !await ask('Colar várias linhas?', `<p>Aqui cada linha será executada assim que for colada.</p><div class="code">${hl(v)}</div>`, 'Colar')) return;
  t.put(v, false); t.x.focus();
}
// Colar direto no terminal (Ctrl+V, botão direito) passa pela mesma proteção.
$('#terms').addEventListener('paste', e => { e.preventDefault(); e.stopPropagation(); pasted(e.clipboardData.getData('text/plain')) }, true);
$('#terms').addEventListener('click', () => { const t = T(); if (t && coarse.matches && composing() && !t.full && t.state != 'fim') cmd.focus({preventScroll: true}) });

// ---------- execuções ----------
function runItem(r) {
  const x = result(r);
  return `<button class="runi ${x.c}" data-r="${r.id}"><span class="ico">${ic(x.c, 19)}</span><span class="tx"><code>${hl(r.cmd)}</code><small><b>${x.s || x.t}</b>${x.n ? ', ' + x.n : ''} · ${r.end && r.state != 'lost' ? dur(r.end - r.start) + ' · ' : ''}${hour(r.start)}${V == 'logs' ? ' · ' + esc(r.host_name) : ''}</small></span></button>`;
}
const bindRuns = el => $$('[data-r]', el).forEach(b => b.onclick = () => runSheet(b.dataset.r));
async function runSheet(id) {
  let r; try { r = await api('GET', 'runs/' + id) } catch (e) { return fail(e) }
  const x = result(r), o = r.output;
  const s = sheet('Detalhes da execução', `<div class="res ${x.c}"><span class="ico">${ic(x.c, 26)}</span><div><b>${x.t}${x.n ? ', ' + x.n : ''}</b><small>${esc(r.host_name)} · ${day(r.start)}, ${hour(r.start)}${r.state == 'done' ? ' · levou ' + dur(r.end - r.start) : ''}</small></div></div>
    <p class="lab">Comando${r.cwd ? ` em <span class="mono">${esc(r.cwd)}</span>` : ''}</p><pre class="code" tabindex="0">${hl(r.cmd)}</pre><p class="lab">Saída</p>${o ? `<div class="log" tabindex="0" style="max-height:42vh">${logLines(o.split('\n').slice(-1500).join('\n')).html}</div>` : `<p class="note">${r.state == 'running' ? 'Ainda sem saída.' : o == null ? 'A saída não foi guardada.' : 'O comando não escreveu nada.'}</p>`}`,
    `<button class="b pri grow" data-a>${ic('play', 17)}Executar de novo</button>${o ? '<button class="b grow" data-o>Copiar saída</button>' : ''}<button class="b grow" data-c>Copiar comando</button><button class="b grow" data-s>Salvar comando</button>${r.state != 'running' ? '<button class="b dan" data-d>Apagar</button>' : ''}`, {big: true});
  const L = $('.log', s); if (L) L.scrollTop = L.scrollHeight;
  $('[data-a]', s).onclick = () => { s.close(); exec(r.cmd, true, true) };
  $('[data-c]', s).onclick = () => copy(r.cmd, 'Comando copiado');
  if (o) $('[data-o]', s).onclick = () => copy(o, 'Saída copiada');
  $('[data-s]', s).onclick = () => { s.close(); cmdSheet({cmd: r.cmd}) };
  if ($('[data-d]', s)) $('[data-d]', s).onclick = async () => { try { await api('DELETE', 'runs/' + id); s.close(); page.reload?.(); side() } catch (e) { fail(e) } };
}
function vLogs(kind = 'exec') {
  const p = $('#v-page'); clearInterval(page.timer); page = {kind};
  p.innerHTML = `<div class="wrap"><div class="top"><h1>Execuções e logs</h1></div><div class="seg"><button data-k="exec" class="${kind == 'exec' ? 'on' : ''}">Meus comandos</button><button data-k="sys" class="${kind == 'sys' ? 'on' : ''}">Logs do sistema</button></div><div id="lg"></div></div>`;
  $$('.seg button', p).forEach(b => b.onclick = () => vLogs(b.dataset.k));
  kind == 'exec' ? logsExec($('#lg')) : logsSys($('#lg'));
}
function logsExec(el) {
  const f = {status: '', q: '', host: ''}, hosts = [['local', 'Home Assistant'], ...(S.settings.requests ? [['pedidos', 'Pedidos remotos']] : []), ...S.hosts.map(h => [h.id, h.name])];
  el.innerHTML = `<div style="display:flex;gap:8px;margin-top:10px"><input type="search" placeholder="Buscar comando" aria-label="Buscar comando">${hosts.length > 1 ? `<select aria-label="Conexão" style="width:auto;max-width:42%"><option value="">Todas</option>${hosts.map(h => `<option value="${h[0]}">${esc(h[1])}</option>`).join('')}</select>` : ''}</div>
    <div class="chips">${[['', 'Todos'], ['ok', 'Deu certo'], ['erro', 'Com erro'], ['rodando', 'Rodando']].map(([k, t]) => `<button class="chip ${k ? '' : 'on'}" data-s="${k}">${t}</button>`).join('')}</div><div id="rl"></div>`;
  const out = $('#rl', el); let last = '', n = 0;
  const load = async before => {
    const my = ++n; let l;
    try { l = await api('GET', 'runs?' + new URLSearchParams({...f, ...(before ? {before} : {})})) } catch (e) { if (!before) out.innerHTML = `<div class="empty"><b>${esc(e.message)}</b></div>`; return }
    if (my != n) return;
    if (!before) { out.innerHTML = ''; last = '' }
    $('.more', out)?.remove();
    if (!l.length && !before) return out.innerHTML = `<div class="empty">${ic('list', 36)}<b>${f.q || f.status || f.host ? 'Nada com esse filtro' : 'Nenhum comando ainda'}</b>${f.q || f.status || f.host ? '' : 'O que você executar no terminal aparece aqui, com o resultado e a saída.'}</div>`;
    let h = ''; for (const r of l) { const d = day(r.start); if (d != last) { h += `<div class="sec">${d}</div>`; last = d } h += `<div style="margin-bottom:6px">${runItem(r)}</div>` }
    out.insertAdjacentHTML('beforeend', h + (l.length == 60 ? '<button class="b more" style="width:100%">Carregar mais</button>' : ''));
    if ($('.more', out)) $('.more', out).onclick = () => load(l.at(-1).id);
    bindRuns(out);
  };
  let t; $('input', el).oninput = e => { clearTimeout(t); t = setTimeout(() => { f.q = e.target.value.trim(); load() }, 250) };
  if ($('select', el)) $('select', el).onchange = e => { f.host = e.target.value; load() };
  $$('.chip', el).forEach(b => b.onclick = () => { $$('.chip', el).forEach(x => x.classList.toggle('on', x == b)); f.status = b.dataset.s; load() });
  page.reload = load; load();
}
async function logsSys(el) {
  const my = page, f = {src: local.get('src', 'core'), min: 0, q: ''}; let text = '';
  const src = await api('GET', 'sources').catch(() => [{id: 'core', name: 'Home Assistant'}]);
  if (my != page) return;
  if (!src.some(s => s.id == f.src)) f.src = 'core';
  el.innerHTML = `<div style="display:flex;gap:8px;margin-top:10px"><select aria-label="Origem do log">${src.map(s => `<option value="${esc(s.id)}" ${s.id == f.src ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select><button class="b" data-up aria-label="Atualizar">${ic('sync')}</button></div>
    <input type="search" placeholder="Filtrar linhas" aria-label="Filtrar linhas" style="margin-top:8px"><div class="chips">${[[0, 'Tudo'], [1, 'Avisos e erros'], [2, 'Só erros']].map(([k, t]) => `<button class="chip ${k ? '' : 'on'}" data-l="${k}">${t}</button>`).join('')}<button class="chip" data-auto aria-pressed="false">Ao vivo</button><button class="chip" data-cp>Copiar</button></div><div class="log" tabindex="0" style="height:calc(100dvh - 330px);min-height:260px"></div>`;
  const L = $('.log', el);
  const show = keep => { const end = L.scrollHeight - L.scrollTop - L.clientHeight < 60, r = logLines(text, f.min, f.q); L.innerHTML = r.n ? r.html : '<div><i>Nenhuma linha com esse filtro.</i></div>'; if (!keep || end) L.scrollTop = L.scrollHeight };
  const load = async keep => { if (my != page) return; try { const t = (await api('GET', `syslog?src=${f.src}&lines=600`)).text.trim(); if (keep && t == text) return; text = t; show(keep) } catch (e) { if (!keep) L.innerHTML = `<div class="e">${esc(e.message)}</div>` } };
  $('select', el).onchange = e => { f.src = e.target.value; local.set('src', f.src); L.innerHTML = '<div><i>Carregando…</i></div>'; load() };
  $('[data-up]', el).onclick = () => load(); $('input', el).oninput = e => { f.q = e.target.value.trim(); show() };
  $$('[data-l]', el).forEach(b => b.onclick = () => { $$('[data-l]', el).forEach(x => x.classList.toggle('on', x == b)); f.min = +b.dataset.l; show() });
  $('[data-auto]', el).onclick = e => { const v = e.target.classList.toggle('on'); e.target.setAttribute('aria-pressed', v); clearInterval(my.timer); if (v) { load(true); my.timer = setInterval(() => { if (!document.hidden) load(true) }, 4000) } };
  $('[data-cp]', el).onclick = () => copy($$('div', L).map(d => d.textContent).join('\n'), 'Log copiado');
  L.innerHTML = '<div><i>Carregando…</i></div>'; load();
}

// ---------- conexões ----------
const hostItem = (h, edit) => `<div class="item"><span class="av ${h.id == 'local' ? 'home' : ''}" style="--h:${esc(h.color || COLORS[6])}">${h.id == 'local' ? ic('home', 22) : esc(h.name[0]?.toUpperCase())}</span><button class="tx" data-go="${h.id}"><b>${esc(h.name)}</b><small>${h.id == 'local' ? h.address : esc(`${h.user}@${h.address}${h.port != 22 ? ':' + h.port : ''}`)}</small></button>${edit && h.id != 'local' ? `<button class="ib" data-ed="${h.id}" aria-label="Editar ${esc(h.name)}">${ic('edit')}</button>` : ''}<button class="ib on" data-go="${h.id}" aria-label="Conectar em ${esc(h.name)}">${ic('play')}</button></div>`;
function vConn() {
  const p = $('#v-page');
  p.innerHTML = `<div class="wrap"><div class="top"><h1>Conexões</h1><button class="b pri" data-new>${ic('plus')}Nova</button></div><div class="list">${hostItem({id: 'local', name: 'Home Assistant', address: 'Terminal deste servidor'})}${S.hosts.map(h => hostItem(h, true)).join('')}</div>${S.hosts.length ? '' : '<p class="note" style="margin:16px 4px">Adicione aqui os computadores e servidores da sua rede. A conexão sai do Home Assistant, então funciona também quando você está fora da rede.</p>'}</div>`;
  $('[data-new]', p).onclick = () => hostSheet();
  $$('[data-go]', p).forEach(b => b.onclick = () => connect(b.dataset.go));
  $$('[data-ed]', p).forEach(b => b.onclick = () => hostSheet(S.hosts.find(h => h.id == b.dataset.ed)));
}
function hostSheet(h) {
  let auth = h?.has_key ? 'key' : 'pass', color = h?.color || COLORS[S.hosts.length % 6];
  const F = 'autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off"';
  const s = sheet(h ? 'Editar conexão' : 'Nova conexão', `<p class="err" role="alert"></p>
    <label class="fl"><span>Nome</span><input type="text" name="name" value="${esc(h?.name)}" placeholder="Servidor da sala" autocomplete="off"></label>
    <div class="grid2"><label class="fl"><span>Endereço na rede</span><input type="text" name="address" value="${esc(h?.address)}" placeholder="192.168.0.10" ${F}></label><label class="fl"><span>Porta</span><input type="number" name="port" inputmode="numeric" value="${h?.port || 22}"></label></div>
    <label class="fl"><span>Usuário</span><input type="text" name="user" value="${esc(h?.user)}" ${F}></label>
    <div class="seg"><button type="button" data-a="pass">Senha</button><button type="button" data-a="key">Chave SSH</button></div>
    <div data-p="pass"><label class="fl"><span>${h?.has_password ? 'Senha (salva; deixe vazio para manter)' : 'Senha (vazio para perguntar sempre)'}</span><input type="password" name="password" autocomplete="new-password"></label></div>
    <div data-p="key"><label class="fl"><span>${h?.has_key ? 'Chave privada (salva; deixe vazio para manter)' : 'Chave privada'}</span><textarea class="f" name="key" rows="4" placeholder="-----BEGIN OPENSSH PRIVATE KEY-----" ${F}></textarea></label><label class="fl"><span>Senha da chave, se tiver</span><input type="password" name="passphrase" autocomplete="new-password"></label><button type="button" class="b" data-gen style="margin-bottom:14px">Criar uma chave nova</button><div data-pub></div></div>
    <p class="lab">Cor</p><div class="cols" style="margin-bottom:16px">${COLORS.map((c, i) => `<button type="button" style="--h:${c}" data-col="${c}" aria-label="Cor ${i + 1}"></button>`).join('')}</div>
    <div class="set" style="background:var(--bg);border-radius:12px"><div class="tx"><b>Acompanhar comandos</b><small>Mostra o resultado de cada comando. Desligue se o aparelho não abrir a sessão.</small></div><button type="button" class="sw" role="switch" aria-label="Acompanhar comandos" aria-checked="${h?.track ?? true}"></button></div>`,
    `${h ? '<button class="b dan" data-del>Excluir</button>' : ''}<button class="b grow" data-save>Salvar</button><button class="b pri grow" data-con>Salvar e conectar</button>`, {focus: h ? null : '[name=name]'});
  const paint = () => { $$('[data-a]', s).forEach(b => b.classList.toggle('on', b.dataset.a == auth)); $$('[data-p]', s).forEach(d => d.hidden = d.dataset.p != auth); $$('[data-col]', s).forEach(b => b.classList.toggle('on', b.dataset.col == color)) };
  $$('[data-a]', s).forEach(b => b.onclick = () => { auth = b.dataset.a; paint() }); $$('[data-col]', s).forEach(b => b.onclick = () => { color = b.dataset.col; paint() });
  const sw = $('.sw', s); sw.onclick = () => sw.setAttribute('aria-checked', sw.getAttribute('aria-checked') != 'true'); paint();
  $('[data-gen]', s).onclick = async () => {
    try {
      const k = await api('POST', 'key', {}); $('[name=key]', s).value = k.private;
      const line = `mkdir -p ~/.ssh && chmod 700 ~/.ssh && echo '${k.public}' >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys`;
      $('[data-pub]', s).innerHTML = `<p class="note">Rode isto uma vez no servidor, entrando com a senha, para ele aceitar a chave:</p><div class="code">${hl(line)}</div><button type="button" class="b" style="margin-bottom:14px">Copiar comando</button>`;
      $('[data-pub] button', s).onclick = () => copy(line, 'Comando copiado');
    } catch (e) { fail(e) }
  };
  const save = async go => {
    const v = n => $(`[name=${n}]`, s).value, d = {id: h?.id, name: v('name'), address: v('address'), port: v('port'), user: v('user'), color, track: sw.getAttribute('aria-checked') == 'true', password: auth == 'pass' ? v('password') : null, key: auth == 'key' ? v('key') : null, passphrase: auth == 'key' ? v('passphrase') : null};
    if (auth == 'key' && !d.key && !h?.has_key) { $('.err', s).textContent = 'Cole a chave privada ou crie uma nova.'; $('.body', s).scrollTop = 0; return }
    try {
      const r = await api('POST', 'hosts', d), i = S.hosts.findIndex(x => x.id == r.id); i < 0 ? S.hosts.push(r) : S.hosts[i] = r;
      s.close(); if (V == 'conn') vConn(); go ? connect(r.id) : toast('Conexão salva');
    } catch (e) { $('.err', s).textContent = e.message; $('.body', s).scrollTop = 0 }
  };
  $('[data-save]', s).onclick = () => save(false); $('[data-con]', s).onclick = () => save(true);
  if (h) $('[data-del]', s).onclick = async () => { if (!await ask('Excluir ' + h.name + '?', '<p>A conexão e a senha ou chave salva serão apagadas. O histórico de execuções continua.</p>', 'Excluir', true)) return; try { await api('DELETE', 'hosts/' + h.id); S.hosts = S.hosts.filter(x => x.id != h.id); s.close(); if (V == 'conn') vConn() } catch (e) { fail(e) } };
}

// ---------- comandos salvos ----------
function vCmds() {
  const p = $('#v-page');
  p.innerHTML = `<div class="wrap"><div class="top"><h1>Comandos salvos</h1><button class="b pri" data-new>${ic('plus')}Novo</button></div><input type="search" placeholder="Buscar" aria-label="Buscar comando salvo"><div id="cl"></div></div>`;
  const list = q => {
    const g = {}; for (const c of S.snippets) if ((c.name + c.cmd).toLowerCase().includes(q)) (g[c.group] ||= []).push(c);
    $('#cl').innerHTML = Object.entries(g).map(([n, l]) => `<div class="sec">${esc(n)}</div><div class="list">${l.map(c => `<div class="item"><button class="tx" data-ins="${c.id}" title="Inserir sem executar"><b>${esc(c.name)}</b><small class="mono">${hl(c.cmd.split('\n')[0])}${c.cmd.includes('\n') ? ' …' : ''}</small></button><button class="ib" data-ed="${c.id}" aria-label="Editar ${esc(c.name)}">${ic('edit')}</button><button class="ib on" data-run="${c.id}" aria-label="Executar ${esc(c.name)}">${ic('play')}</button></div>`).join('')}</div>`).join('') || `<div class="empty">${ic('bolt', 36)}<b>Nenhum comando</b></div>`;
    const by = id => S.snippets.find(c => c.id == id);
    $$('[data-ins]', p).forEach(b => b.onclick = () => exec(by(b.dataset.ins).cmd, false)); $$('[data-ed]', p).forEach(b => b.onclick = () => cmdSheet(by(b.dataset.ed)));
    $$('[data-run]', p).forEach(b => b.onclick = () => { const c = by(b.dataset.run); exec(c.cmd, true, c.confirm) });
  };
  $('input', p).oninput = e => list(e.target.value.trim().toLowerCase()); $('[data-new]', p).onclick = () => cmdSheet(); list('');
}
function cmdSheet(c) {
  const groups = [...new Set(S.snippets.map(x => x.group))];
  const s = sheet(c?.id ? 'Editar comando' : 'Salvar comando', `<p class="err" role="alert"></p><label class="fl"><span>Nome</span><input type="text" name="name" value="${esc(c?.name)}" autocomplete="off"></label><label class="fl"><span>Comando</span><textarea class="f" name="cmd" rows="5" autocapitalize="off" autocorrect="off" spellcheck="false">${esc(c?.cmd)}</textarea></label><label class="fl"><span>Grupo</span><input type="text" name="group" list="gr" value="${esc(c?.group)}" placeholder="Meus comandos" autocomplete="off"><datalist id="gr">${groups.map(g => `<option value="${esc(g)}">`).join('')}</datalist></label>
    <div class="set" style="background:var(--bg);border-radius:12px"><div class="tx"><b>Confirmar antes de executar</b><small>Para o que reinicia ou apaga algo</small></div><button type="button" class="sw" role="switch" aria-label="Confirmar antes de executar" aria-checked="${!!c?.confirm}"></button></div>`, `${c?.id ? '<button class="b dan" data-del>Excluir</button>' : ''}<button class="b pri grow" data-save>Salvar</button>`, {focus: '[name=name]'});
  const sw = $('.sw', s); sw.onclick = () => sw.setAttribute('aria-checked', sw.getAttribute('aria-checked') != 'true');
  $('[data-save]', s).onclick = async () => { const v = n => $(`[name=${n}]`, s).value; try { const r = await api('POST', 'snippets', {id: c?.id, name: v('name'), cmd: v('cmd'), group: v('group'), confirm: sw.getAttribute('aria-checked') == 'true'}), i = S.snippets.findIndex(x => x.id == r.id); i < 0 ? S.snippets.push(r) : S.snippets[i] = r; s.close(); toast('Comando salvo'); if (V == 'cmds') vCmds() } catch (e) { $('.err', s).textContent = e.message } };
  if (c?.id) $('[data-del]', s).onclick = async () => { if (!await ask('Excluir este comando?', `<div class="code">${hl(c.cmd)}</div>`, 'Excluir', true)) return; try { await api('DELETE', 'snippets/' + c.id); S.snippets = S.snippets.filter(x => x.id != c.id); s.close(); vCmds() } catch (e) { fail(e) } };
}

// ---------- pedidos remotos ----------
async function checkRequest() {
  if (!S.settings.requests || document.hidden) return;
  const d = await api('GET', 'request').catch(() => null), r = d?.request;
  if (asking && (!r || r.id != asking.id || r.status != 'esperando')) { const a = asking; asking = null; a.sheet.close(); if (!r && !a.done) toast('O pedido expirou') }
  if (r?.status == 'esperando' && !asking) requestSheet(r);
  if (asking && r) { asking.left = r.left; asking.tick() }
}
function requestSheet(r) {
  const n = r.cmd.split('\n').length, me = asking = {id: r.id, left: r.left, done: false};
  const s = me.sheet = sheet('Pedido de comando', `<div class="res run"><span class="ico" style="animation:none">${ic('idle', 26)}</span><div><b>${esc(r.who)} quer executar</b><small data-left></small></div></div>
    ${r.why ? `<p class="lab">Motivo informado</p><p>${esc(r.why)}</p>` : ''}<p class="lab">Comando completo, ${n} linha${n > 1 ? 's' : ''}</p><pre class="code" tabindex="0" style="max-height:44vh">${hl(r.cmd)}</pre><p class="note" data-hint></p><p class="err" role="alert"></p>`,
    '<button class="b dan grow" data-no>Recusar</button><button class="b pri grow" data-ok disabled>Executar</button>', {big: true, onclose: () => { if (asking == me) { me.done = true; later(me) } }});
  const code = $('pre', s), ok = $('[data-ok]', s), read = () => { if (code.scrollTop + code.clientHeight >= code.scrollHeight - 8) { ok.disabled = false; $('[data-hint]', s).textContent = 'Só execute se entender e esperar este pedido.' } };
  $('[data-hint]', s).textContent = 'Role até o fim do comando para poder executar.';
  code.onscroll = read; setTimeout(read, 700); // evita aprovar com um toque que já estava a caminho
  me.tick = () => { $('[data-left]', s).textContent = `Expira em ${Math.floor(me.left / 60)}:${String(me.left % 60).padStart(2, '0')}` }; me.tick();
  const send = async yes => {
    ok.disabled = $('[data-no]', s).disabled = true;
    try {
      const d = await api('POST', 'request/' + r.id, {ok: yes, sha: r.sha});
      me.done = true; asking = null; s.close(); yes ? watchRun(d.run, r.id) : toast('Pedido recusado');
    } catch (e) { $('.err', s).textContent = e.message; $('[data-no]', s).disabled = false; read() }
  };
  ok.onclick = () => send(true); $('[data-no]', s).onclick = () => send(false);
  buzz([40, 60, 40]);
}
// Fechar sem decidir não recusa: o pedido volta a aparecer ao abrir de novo ou pelo aviso no topo.
function later(me) { const b = document.createElement('button'); b.className = 'b pri pend'; b.textContent = 'Há um pedido esperando'; b.onclick = () => { b.remove(); if (asking == me) asking = null; checkRequest() }; document.body.append(b); me.sheet.close = () => b.remove(); me.tick = () => {} }
async function watchRun(run, id) {
  toast('Executando o pedido…');
  for (let i = 0; i < 900; i++) {
    await new Promise(r => setTimeout(r, 1000));
    const r = await api('GET', 'runs/' + run).catch(() => null);
    if (r && r.state != 'running') { if (V == 'logs') page.reload?.(); return runSheet(run) }
  }
}
async function requestSettings(el) {
  const s = S.settings, o = await api('GET', 'request/options').catch(e => ({error: e.message}));
  if (!el.isConnected) return;
  if (o.error) return el.innerHTML = `<div class="set"><div class="tx"><b>Indisponível agora</b><small>${esc(o.error)}</small></div></div>`;
  const opt = (l, v, none) => `<option value="">${none}</option>` + l.map(([a, b]) => `<option value="${esc(a)}" ${a == v ? 'selected' : ''}>${esc(b)}</option>`).join('');
  el.innerHTML = `<div class="set"><div class="tx"><b>Quem pode pedir</b><small>Use um usuário só para isso. Ele não consegue aprovar</small></div><select data-q="req_user" aria-label="Quem pode pedir">${opt(o.users.map(u => [u.id, u.name]), s.req_user, 'Ninguém')}</select></div>
    <div class="set"><div class="tx"><b>Avisar em</b><small>O toque no aviso abre o pedido aqui</small></div><select data-q="req_notify" aria-label="Avisar em">${opt(o.notify.map(n => [n, n.replace(/^mobile_app_/, '').replace(/_/g, ' ')]), s.req_notify, 'Sem aviso')}</select></div>
    <div class="set"><div class="tx"><b>Receber pedidos</b><small>Nada roda sem o seu toque em Executar</small></div><button class="sw" role="switch" aria-label="Receber pedidos" aria-checked="${s.requests}"></button></div>`;
  $$('select', el).forEach(x => x.onchange = async () => { await put({[x.dataset.q]: x.value}); requestSettings(el) });
  $('.sw', el).onclick = async () => {
    if (!S.settings.requests) {
      if (!S.settings.req_user) return toast('Escolha antes quem pode pedir');
      if (!await ask('Receber pedidos remotos?', '<p>O usuário escolhido poderá pedir comandos que mexem na configuração, nos apps e nos backups. Cada um só roda se você ler e tocar em Executar.</p>', 'Ligar')) return;
    }
    await put({requests: !S.settings.requests}); requestSettings(el);
  };
}

// ---------- tamanhos, guardados em cada aparelho ----------
const SIZES = [['font', 'Letra do terminal', 'No celular, também dá para beliscar o terminal', 1, 6, 26], ['ui', 'Botões e barras', 'Abas, teclas, linha de comando e menu', 5, 60, 130], ['pg', 'Telas e janelas', 'Conexões, Execuções, Comandos e Ajustes', 5, 60, 130]];
const sizeOf = k => k == 'font' ? fontSize() : local.get(k, 0) || (k == 'ui' ? 80 : 90);
function applySizes() {
  const s = document.documentElement.style;
  s.setProperty('--ui', sizeOf('ui') / 100); s.setProperty('--pg', sizeOf('pg') / 100); s.setProperty('--tf', fontSize() + 'px');
  for (const t of terms.values()) t.style();
}
const sizeRows = () => SIZES.map(([k, b, t]) => `<div class="set"><div class="tx"><b>${b}</b><small>${t}</small></div><button class="ib step" data-z="${k}" data-d="-1" aria-label="Diminuir: ${b}">−</button><b class="val" data-val="${k}" aria-live="polite"></b><button class="ib step" data-z="${k}" data-d="1" aria-label="Aumentar: ${b}">+</button></div>`).join('');
function bindSizes(el) {
  const draw = () => SIZES.forEach(([k,,,, lo, hi]) => {
    const v = sizeOf(k); $(`[data-val=${k}]`, el).textContent = k == 'font' ? String(v).replace('.', ',') : v + '%';
    $(`[data-z=${k}][data-d="-1"]`, el).disabled = v <= lo; $(`[data-z=${k}][data-d="1"]`, el).disabled = v >= hi;
  });
  $$('[data-z]', el).forEach(b => b.onclick = () => { const [k,,, st, lo, hi] = SIZES.find(x => x[0] == b.dataset.z); local.set(k, Math.min(hi, Math.max(lo, sizeOf(k) + st * b.dataset.d))); applySizes(); draw() });
  draw();
}
function sizeSheet() {
  const s = sheet('Tamanhos', `<div>${sizeRows()}</div>`, '<button class="b grow" data-def>Voltar ao padrão</button><button class="b pri grow" data-ok>Pronto</button>');
  s.closest('.back')?.classList.add('clear'); // deixa ver o terminal mudando
  bindSizes(s); $('[data-ok]', s).onclick = () => s.close();
  $('[data-def]', s).onclick = () => { for (const [k] of SIZES) local.set(k, 0); applySizes(); bindSizes(s) };
}

// ---------- ajustes ----------
function theme() {
  document.documentElement.dataset.theme = S.settings.theme || 'grafite';
  applySizes();
}
async function put(d) { try { S.settings = await api('POST', 'settings', d) } catch (e) { fail(e) } }
function vSet() {
  const p = $('#v-page'), s = S.settings, sel = (k, v, o, w = 's') => `<select data-${w}="${k}" aria-label="${k}">${o.map(([a, b]) => `<option value="${a}" ${String(a) == String(v) ? 'selected' : ''}>${b}</option>`).join('')}</select>`;
  const row = (b, t, c) => `<div class="set"><div class="tx"><b>${b}</b><small>${t}</small></div>${c}</div>`, sw = (k, v, l) => `<button class="sw" role="switch" data-w="${k}" aria-checked="${v}" aria-label="${l}"></button>`;
  p.innerHTML = `<div class="wrap"><div class="top"><h1>Ajustes</h1></div>
    <div class="themes">${[['grafite', 'Grafite'], ['preto', 'Preto'], ['floresta', 'Floresta'], ['claro', 'Claro']].map(([k, n]) => `<button data-theme="${k}" class="${s.theme == k ? 'on' : ''}" aria-pressed="${s.theme == k}"><b class="k-cmd">ls</b> <i class="k-opt" style="font-style:normal">-la</i> <i class="k-str" style="font-style:normal">"texto"</i><span>${n}</span></button>`).join('')}</div>
    <div class="sec">Neste aparelho</div><div>${sizeRows()}
      ${row('Linha de comando separada', 'Campo próprio para escrever, com sugestões e correção antes de enviar', sel('compose', local.get('compose', 'auto'), [['auto', 'Só no toque'], ['sim', 'Sempre'], ['nao', 'Nunca']], 'l'))}${row('Vibrar', 'Quando um comando dá erro ou demora para terminar', sw('vibrate', local.get('vibrate', true), 'Vibrar'))}</div>
    <div class="sec">Terminal do Home Assistant</div><div>${row('Shell', 'O zsh colore enquanto você digita e sugere o que já usou. Vale para novas sessões', sel('shell', s.shell, [['zsh', 'zsh'], ['bash', 'bash']]))}${row('Tela inicial', 'IP, endereços, versões e disco ao abrir uma sessão', sw('welcome', s.welcome, 'Tela inicial'))}${row('Encerrar sessões paradas', 'Sem uso e sem comando rodando', sel('idle_hours', s.idle_hours, [[1, '1 hora'], [6, '6 horas'], [24, '1 dia'], [168, '7 dias']]))}</div>
    <div class="sec">Histórico de execuções</div><div>${row('Guardar a saída', 'Desligado, fica só o comando e o resultado', sw('save_output', s.save_output, 'Guardar a saída'))}${row('Manter por', 'Até 5.000 execuções', sel('days', s.days, [[1, '1 dia'], [7, '7 dias'], [30, '30 dias'], [90, '90 dias']]))}${row('Apagar tudo', 'Remove os comandos e as saídas guardadas', '<button class="b dan" data-wipe>Apagar</button>')}</div>
    <p class="note" style="margin:14px 4px">Comece o comando com um espaço para ele não ir para o histórico, por exemplo quando tiver uma senha.</p>
    <div class="sec">Pedidos remotos</div><div id="rq"></div>
    <div class="sec">Atalhos no computador</div><p class="note" style="margin:0 4px">Ctrl+C copia quando há texto selecionado e interrompe quando não há. Ctrl+V cola. Ctrl+Shift+F busca.</p>
    <p class="note" style="margin:22px 4px">Assis Terminal ${esc(S.version)}</p></div>`;
  requestSettings($('#rq', p));
  bindSizes(p);
  $$('.themes button', p).forEach(b => b.onclick = async () => { await put({theme: b.dataset.theme}); theme(); vSet() });
  $$('select[data-s]', p).forEach(x => x.onchange = () => put({[x.dataset.s]: isNaN(x.value) ? x.value : +x.value}));
  $('[data-l=compose]', p).onchange = e => { local.set('compose', e.target.value); layout() };
  $$('[data-w]', p).forEach(b => b.onclick = async () => { const v = b.getAttribute('aria-checked') != 'true'; b.setAttribute('aria-checked', v); if (b.dataset.w == 'vibrate') local.set('vibrate', v); else { await put({[b.dataset.w]: v}); b.setAttribute('aria-checked', S.settings[b.dataset.w]) } });
  $('[data-wipe]', p).onclick = async () => { if (await ask('Apagar todo o histórico?', '<p>Os comandos e as saídas guardadas serão apagados para sempre.</p>', 'Apagar tudo', true)) try { await api('DELETE', 'runs'); recent = []; toast('Histórico apagado') } catch (e) { fail(e) } };
}

// ---------- teclado na tela ----------
// O painel vive num iframe: a altura coberta pelo teclado só aparece na janela de fora.
function keyboard() {
  let kb = 0;
  try {
    const top = window.parent, vv = top.visualViewport, f = window.frameElement;
    if (vv && vv.scale < 1.05) { const bottom = f ? f.getBoundingClientRect().bottom : innerHeight; kb = Math.max(0, Math.min(bottom - (vv.offsetTop + vv.height), innerHeight * .7)) }
  } catch { const vv = window.visualViewport; if (vv) kb = Math.max(0, innerHeight - vv.height - vv.offsetTop) }
  if (kb < 60) kb = 0;
  document.documentElement.style.setProperty('--kb', kb + 'px');
  const a = document.activeElement, typing = coarse.matches && V == 'term' && !!a && (a == cmd || a.classList.contains('xterm-helper-textarea'));
  document.body.classList.toggle('typing', typing);
  requestAnimationFrame(() => T()?.refit());
}
for (const w of new Set([window, (() => { try { window.parent.document; return window.parent } catch { return window } })()])) { w.visualViewport?.addEventListener('resize', keyboard); w.visualViewport?.addEventListener('scroll', keyboard) }
addEventListener('resize', keyboard);
addEventListener('focusin', keyboard); addEventListener('focusout', () => setTimeout(keyboard, 60));
new ResizeObserver(() => T()?.refit()).observe($('#terms'));
for (const m of [coarse, narrow]) m.addEventListener('change', () => { layout(); theme() });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { for (const t of terms.values()) t.wake(); sync().then(checkRequest) } });
for (const ev of ['pointerdown', 'keydown', 'focus']) addEventListener(ev, () => { const t = T(); if (t?.guest) t.mine() }, true);
addEventListener('online', () => { for (const t of terms.values()) t.wake() });
setInterval(() => { if (T()?.run) strip() }, 500);
setInterval(checkRequest, 3000);
setInterval(() => { if (V == 'term') $('#line').classList.toggle('secret', isSecret()) }, 250);

// Sessões abertas em outro aparelho aparecem aqui também.
async function sync() {
  try { S = await api('GET', 'state') } catch (e) { return fail(e) }
  for (const i of S.sessions) add(i);
  tabs();
}
(async () => {
  nav(); keys();
  try { S = await api('GET', 'state') } catch (e) { $('#terms').innerHTML = `<div class="empty"><b>${esc(e.message)}</b><button class="b pri" onclick="location.reload()">Tentar de novo</button></div>`; return }
  theme();
  await Promise.race([Promise.all([document.fonts.load('14px JBM'), document.fonts.load('700 14px JBM')]), new Promise(r => setTimeout(r, 2500))]).catch(() => {});
  for (const i of S.sessions) add(i);
  api('GET', 'runs').then(l => { recent = [...new Set(l.map(r => r.cmd).filter(Boolean))] }).catch(() => {});
  const last = local.get('last'); draw(); checkRequest();
  if (terms.size) pick(terms.has(last) ? last : [...terms.keys()].at(-1)); else connect('local');
})();

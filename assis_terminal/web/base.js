'use strict';
const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const local = {get: (k, d) => { try { return JSON.parse(localStorage.getItem('at_' + k)) ?? d } catch { return d } }, set: (k, v) => { try { localStorage.setItem('at_' + k, JSON.stringify(v)) } catch {} }};

const P = {
  term: '<path d="m5 7 5 5-5 5M12 18h7"/>', plug: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/>',
  list: '<path d="M3 5.5 4.5 7 7 4M3 12.5 4.5 14 7 11M3 19.5 4.5 21 7 18M11 6h10M11 13h10M11 20h10"/>', bolt: '<path d="M13 2 4 14h7l-1 8 10-13h-7z"/>',
  gear: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="3"/><circle cx="8" cy="17" r="3"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>', ok: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>', bad: '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>',
  run: '<path d="M21 12a9 9 0 1 1-6-8.5"/>', idle: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>', text: '<rect x="8" y="8" width="13" height="13" rx="2.5"/><path d="M16 8V5.5A2.5 2.5 0 0 0 13.5 3h-8A2.5 2.5 0 0 0 3 5.5v8A2.5 2.5 0 0 0 5.5 16H8"/>',
  paste: '<rect x="5" y="4" width="14" height="17" rx="2.5"/><path d="M9 4V3h6v1M9 11h6M9 15h4"/>', send: '<path d="M12 19V5M6 11l6-6 6 6"/>', play: '<path d="M7 4v16l13-8z"/>', edit: '<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>', home: '<path d="M3 11 12 4l9 7M6 9.5V20h12V9.5"/>',
  up: '<path d="m6 15 6-6 6 6"/>', down: '<path d="m6 9 6 6 6-6"/>', left: '<path d="m15 6-6 6 6 6"/>', right: '<path d="m9 6 6 6-6 6"/>', sync: '<path d="M20 11a8 8 0 0 0-14-4L3 10M3 4v6h6M4 13a8 8 0 0 0 14 4l3-3M21 20v-6h-6"/>', kb: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M8 14h8"/>',
};
const ic = (n, s = 20) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;

async function api(method, path, body) {
  let r;
  try { r = await fetch('api/' + path, {method, headers: {'X-Assis': '1', ...(body ? {'Content-Type': 'application/json'} : {})}, body: body && JSON.stringify(body)}) }
  catch { throw Object.assign(new Error(_('Sem conexão com o Home Assistant.')), {body: {}}) }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || (r.status == 401 || r.status == 403 ? _('O acesso expirou. Abra a página de novo.') : _('O terminal não respondeu (erro {0}).', r.status))), {body: d});
  return d;
}

// ---------- cores do comando ----------
const KW = new Set('if then else elif fi for while until do done case esac in function select time sudo exec env nohup command !'.split(' '));
const NEXT = new Set('if then else elif while until do time sudo exec env nohup command !'.split(' '));
const TOK = /(#[^\n]*)|('[^']*'?|\$?"(?:\\[\s\S]|[^"\\])*"?)|(\$\{[^}]*\}?|\$\(|\$[\w?#@*!$-]+|`)|(&&|\|\||;;|<<-?|>>|[|;&()<>{}\n]|\d?>&?\d?)|(\\[\s\S])|((?:[^\s'"$`|;&()<>{}\\])+)|(\s+)/g;
function tokens(src) {
  const out = []; let head = true, prev = ' ', m;
  TOK.lastIndex = 0;
  while ((m = TOK.exec(src))) {
    const s = m.index, t = m[0]; let c = '';
    if (m[1]) c = /\s/.test(prev) ? 'com' : '';
    else if (m[2]) { c = 'str'; head = false }
    else if (m[3]) { c = 'var'; head = t == '$(' || t == '`' }
    else if (m[4]) { c = t == '\n' ? '' : 'op'; head = !/[<>]/.test(t) }
    else if (m[6]) {
      if (head && /^\w+=/.test(t)) c = 'var';
      else if (head && KW.has(t)) { c = 'kw'; head = NEXT.has(t) }
      else if (head) { c = 'cmd'; head = false }
      else if (KW.has(t) && /^(in|do|then|done|fi)$/.test(t)) { c = 'kw'; head = NEXT.has(t) }
      else if (/^-/.test(t)) c = 'opt';
      else if (/^\d+([.,]\d+)*$/.test(t)) c = 'num';
    }
    if (c) out.push({s, e: s + t.length, c});
    prev = t.at(-1);
  }
  return out;
}
function hl(src) {
  let h = '', p = 0;
  for (const t of tokens(src)) { h += esc(src.slice(p, t.s)) + `<span class="k-${t.c}">${esc(src.slice(t.s, t.e))}</span>`; p = t.e }
  return h + esc(src.slice(p));
}

// ---------- resultados ----------
const CODES = {1: _('Terminou com erro'), 126: _('Sem permissão para executar'), 127: _('Comando não encontrado'), 130: _('Interrompido por você'), 137: _('Encerrado à força'), 139: _('O programa travou'), 143: _('Encerrado'), 148: _('Pausado')};
function result(r) {
  if (r.state == 'running' || (!r.state && r.start && !r.end)) return {c: 'run', t: _('Executando')};
  if (r.state == 'lost') return {c: 'bad', t: _('Sessão encerrada antes do fim')};
  if (r.code === 0) return {c: 'ok', t: _('Executado com sucesso'), s: _('Deu certo')};
  if (r.code == null) return {c: 'idle', t: _('Terminou sem informar o resultado')};
  return {c: 'bad', t: CODES[r.code] || _('Terminou com erro'), n: _('código {0}', r.code)};
}
const dur = s => s < 1 ? Math.max(1, Math.round(s * 1000)) + ' ms' : s < 60 ? num(s.toFixed(s < 10 ? 1 : 0)) + ' s' : s < 3600 ? Math.floor(s / 60) + ' min ' + Math.floor(s % 60) + ' s' : Math.floor(s / 3600) + ' h ' + Math.floor(s % 3600 / 60) + ' min';
const hour = t => new Date(t * 1000).toLocaleTimeString(LOCALE, {hour: '2-digit', minute: '2-digit'});
function day(t) {
  const d = new Date(t * 1000), n = new Date(), k = x => new Date(x.getFullYear(), x.getMonth(), x.getDate());
  const diff = Math.round((k(n) - k(d)) / 864e5);
  return diff == 0 ? _('Hoje') : diff == 1 ? _('Ontem') : d.toLocaleDateString(LOCALE, {weekday: 'long', day: 'numeric', month: 'long'});
}
function logLines(text, min = 0, q = '') {
  let lv = 0, n = 0; q = q.toLowerCase();
  const out = [];
  for (const l of text.split('\n')) {
    const fresh = /^\S*\d\d[:/-]\d\d|^\[|^\S+ \d+ \d\d:|\b(INFO|DEBUG|NOTICE)\b/.test(l) || !/^\s|^\w+(Error|Exception)\b|^Traceback/.test(l);
    const own = /\b(ERROR|CRITICAL|FATAL|Traceback|\w+Error|\w*Exception)\b|\b(error|fatal|erro|falhou|failed|denied|cannot|not found|no such file)\b/i.test(l) && !/\b(INFO|DEBUG|0 errors?|no errors?)\b/i.test(l) ? 2 : /\b(WARNING|WARN|aviso)\b/i.test(l) ? 1 : 0;
    lv = own || (fresh ? 0 : lv);
    if (lv < min || (q && !l.toLowerCase().includes(q))) continue;
    const good = !lv && /\b(success|successful(ly)?|sucesso|completed|OK|done|valid!?)\b/i.test(l);
    const s = esc(l).replace(/^(\[?\d{4}-\d\d-\d\d[T ][\d:.,]+(?:[+-]\d\d:?\d\d|Z)?\]?|\[?\d\d:\d\d:\d\d\]?)/, '<i>$1</i>');
    out.push(`<div${lv == 2 ? ' class="e"' : lv ? ' class="w"' : good ? ' class="g"' : ''}>${s}</div>`); n++;
  }
  return {html: out.join(''), n};
}

// ---------- folhas, avisos, área de transferência ----------
let toastT;
function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 2600) }
const buzz = ms => { if (local.get('vibrate', true)) try { navigator.vibrate?.(ms) } catch {} };

function sheet(title, body, foot = '', o = {}) {
  const back = document.createElement('div'), before = document.activeElement;
  back.className = 'back';
  back.innerHTML = `<div class="sheet ${o.big ? 'big' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header><h2>${esc(title)}</h2><button class="ib" data-x aria-label="${_('Fechar')}">${ic('x')}</button></header><div class="body">${body}</div>${foot && `<footer>${foot}</footer>`}</div>`;
  const close = () => { if (!back.isConnected) return; back.remove(); removeEventListener('keydown', key, true); o.onclose?.(); if (!matchMedia('(pointer:coarse)').matches) before?.focus?.() };
  const key = e => {
    if ($('#layer').lastElementChild != back) return;
    if (e.key == 'Escape') { e.stopPropagation(); close() }
    if (e.key == 'Tab') {
      const f = $$('button:not(:disabled),input,textarea,select,[tabindex="0"]', back).filter(x => x.offsetParent), i = f.indexOf(document.activeElement);
      if (e.shiftKey ? i <= 0 : i == f.length - 1) { e.preventDefault(); f.at(e.shiftKey ? -1 : 0)?.focus() }
    }
  };
  back.addEventListener('pointerdown', e => { if (e.target == back) { e.preventDefault(); close() } });
  $('[data-x]', back).onclick = close;
  addEventListener('keydown', key, true);
  $('#layer').append(back);
  (o.focus ? $(o.focus, back) : $('[data-x]', back))?.focus({preventScroll: true});
  back.close = close;
  return back;
}
function ask(title, text, yes, danger) {
  return new Promise(res => {
    let v = false;
    const s = sheet(title, text, `<button class="b grow" data-n>${_('Cancelar')}</button><button class="b grow ${danger ? 'dan' : 'pri'}" data-y>${esc(yes)}</button>`, {onclose: () => res(v), focus: '[data-y]'});
    $('[data-n]', s).onclick = s.close;
    $('[data-y]', s).onclick = () => { v = true; s.close() };
  });
}
async function copy(t, msg = _('Copiado')) {
  try { await navigator.clipboard.writeText(t) }
  catch {
    const a = document.createElement('textarea'), f = document.activeElement;
    a.value = t; a.style.cssText = 'position:fixed;opacity:0;top:0'; ($('#layer').lastElementChild || document.body).append(a); a.select();
    const ok = document.execCommand('copy'); a.remove(); f?.focus?.({preventScroll: true});
    if (!ok) return toast(_('O navegador não deixou copiar'));
  }
  toast(msg);
}

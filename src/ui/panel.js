'use strict';
const P = window.parachute, $ = (id) => document.getElementById(id);
let S = null, dragging = null, editing = false, got = 0, wide = false, flash = null, flashT, back = -1;
const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) k in e && k !== 'list' ? (e[k] = v) : e.setAttribute(k, v); e.append(...kids); return e; };
const button = (text, cls, what, arg) => el('button', { type: 'button', className: cls, textContent: text, onclick: () => P.do(what, arg) });
const art = (d) => { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${d}"/></svg>`; return t.content.firstChild; };
const CROSS = 'm6 6 8 8M14 6l-8 8', TICK = 'm4 10.500 4 4L16 6';
const mins = (ms) => (ms < 60000 ? Math.max(1, Math.floor(ms / 1000)) + ' s' : ms < 3600000 ? Math.floor(ms / 60000) + ' min' : Math.floor(ms / 3600000) + ' h ' + Math.floor((ms % 3600000) / 60000) + ' min');
const over = () => S.tasks.filter((t) => ['done', 'skipped'].includes(t.status)).length, current = () => S.tasks.find((t) => t.status === 'now'), left = () => S.tasks.filter((t) => t.status === 'todo');
const LIST = 'Switch on Parachute in the list that opened. I’ll notice by myself.';
const STUCK = {
  permission: 'Parachute isn’t allowed to type yet', draft: 'Skydive’s box has your own text in it', closed: 'Skydive didn’t open. Open it and I’ll carry on', hidden: 'Skydive’s box didn’t appear', missing: 'I can’t find Skydive on this computer', setup: 'Skydive wants to finish its own set-up first', nocursor: 'I couldn’t reach Skydive’s box',
  unsent: 'It’s in Skydive’s box but didn’t send. Press Return there', moved: 'Something changed the text, so nothing was sent', unseen: 'The text didn’t appear in Skydive’s box', silentmic: 'Your Mac isn’t letting Parachute speak', blocked: 'Windows didn’t let Parachute type'
};
/** Your Mac forgets its permission when Parachute is updated, so a paused list has to offer it again. */
const barred = () => S.mac && !S.canType;
/** One plain line about right now, only from what is really known. [text, light, the whole of it when it needs you] */
function says() {
  const c = current(), n = `Step ${over() + 1} of ${S.tasks.length}`, t = mins(S.elapsed + (S.phase === 'working' ? Date.now() - got : 0)), w = S.why;
  if (S.busy && S.phase !== 'handing') return ['Telling Skydive', 'on'];
  if (S.phase === 'handing') return [{ opening: 'Opening Skydive', busy: 'Skydive is busy. This goes next', audio: 'Your Mac is asking about audio recording', connecting: 'Skydive is getting ready to listen', speaking: 'Speaking to Skydive', typing: 'Typing it instead' }[w] ?? (S.settings.how === 'speak' ? 'Getting the words right' : 'Typing it into Skydive'), w === 'audio' ? 'you' : 'on'];
  if (S.phase === 'next') return ['Done. Next in a moment', 'on'];
  if (S.phase === 'stopped') return barred() ? ['Paused', 'you', S.asked ? LIST : STUCK.permission] : ['Paused', ''];
  if (S.phase === 'ask') return [w === 'blocked' ? 'Skydive is stuck' : 'Skydive asks', 'you', S.question];
  if (S.phase === 'check') return ['Needs you', 'you', w === 'nostart' ? 'Skydive has it, but I didn’t see it start' : w === 'closed' ? 'Skydive closed' : w === 'waiting' ? `Skydive is waiting for you to press “${S.asks}”` : w === 'reported' ? 'Skydive says it’s done' + (c?.result ? ': ' + c.result : '') : 'Skydive stopped. Is it done?'];
  if (S.phase === 'stuck') return ['Not sent yet', 'you', w === 'waiting' ? `Skydive is waiting for you to press “${S.asks || 'a button'}”` : w === 'permission' && S.asked ? LIST : STUCK[w] ?? 'It didn’t reach Skydive'];
  if (w === 'blind') return [n + '. Sent', 'on'];
  if (['listening', 'starting'].includes(S.live)) return [n + ', ' + t, 'on'];
  if (S.says) return [S.says, 'on'];
  return S.started ? [`${n}, ${t}`, 'on'] : ['Sent. Waiting for Skydive to start', ''];
}
/** Skydive ends the wait by typing here, so this box never moves or disappears while a step is open. */
const reporting = () => S.settings.flow && ['working', 'check', 'ask'].includes(S.phase) && !!current();

/* ---------- at rest ---------- */
function rest() { const n = left().length; $('rest').lastChild.textContent = n ? (n === 1 ? 'One step ready' : n + ' steps ready') : 'What needs doing?'; }

/* ---------- the list ---------- */
function plan() {
  if (!dragging && !editing) $('todo').replaceChildren(...S.tasks.map((t, i) => {
    const past = t.status !== 'todo', input = el('input', { value: t.text, readOnly: past, maxLength: 2000, title: t.text }); input.setAttribute('aria-label', 'Step ' + (i + 1));
    input.onfocus = () => { editing = !past; }; input.onblur = () => { editing = false; if (!past && input.value.trim() && input.value !== t.text) P.do('edit', { id: t.id, text: input.value }); else plan(); };
    input.onkeydown = (e) => { if (e.key === 'Enter') { input.blur(); $('add').focus(); } if (e.altKey && ['ArrowUp', 'ArrowDown'].includes(e.key)) { e.preventDefault(); editing = false; P.do('move', { id: t.id, to: i + (e.key === 'ArrowUp' ? -1 : 1) }).then(() => { const n = [...document.querySelectorAll('#todo li')].find((l) => l.dataset.id === t.id); n?.querySelector('input').focus(); }); } };
    const grip = el('button', { type: 'button', className: 'grip', tabIndex: -1, title: 'Drag to reorder', textContent: String(i + 1) }); grip.setAttribute('aria-label', 'Drag step ' + (i + 1)); grip.onpointerdown = (e) => drag(e, t.id);
    const x = button('', 'icon', 'remove', t.id); x.setAttribute('aria-label', 'Remove ' + t.text.slice(0, 60)); x.append(art(CROSS));
    const li = el('li', { className: past ? 'past' : '' }, grip, input, x); li.dataset.id = t.id; return li;
  }));
  const n = left().length, g = S.tasks.at(-1)?.group, whole = g && S.tasks.filter((t) => t.group === g).length > 1; $('start').disabled = !n; $('start').textContent = n > 1 ? `Start ${n} steps` : 'Start'; $('join').hidden = !whole; $('join').onclick = () => P.do('join', g);
  const need = barred(); $('hint').hidden = !need; $('hint').firstChild.textContent = S.asked ? LIST : 'To type into Skydive for you, Parachute needs Accessibility.'; $('hint').lastElementChild.textContent = S.asked ? 'Show it again' : 'Allow'; bare();
}
/** With nothing on the list there is one line and nothing else. */
const bare = () => { const typed = !!add.value.trim(); $('plan').classList.toggle('empty', !typed && !S.tasks.length); if (typed) { $('start').disabled = false; if (!left().length) $('start').textContent = 'Start'; } else $('start').disabled = !left().length; };
function drag(e, id) {
  const li = e.currentTarget.closest('li'), y0 = e.clientY, list = $('todo'), rows = [...list.children], from = rows.indexOf(li); let to = from; dragging = id; li.classList.add('lift'); e.currentTarget.setPointerCapture(e.pointerId);
  const move = (m) => { const d = m.clientY - y0; li.style.transform = `translateY(${d}px)`; to = Math.max(0, Math.min(rows.length - 1, from + Math.round(d / li.offsetHeight))); rows.forEach((r, i) => { if (r !== li) r.style.transform = i > from && i <= to ? `translateY(${-li.offsetHeight}px)` : i < from && i >= to ? `translateY(${li.offsetHeight}px)` : ''; }); };
  const up = async () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); if (to !== from) await P.do('move', { id, to }); dragging = null; plan(); };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}

/* ---------- while Skydive works ---------- */
const steps = () => S.tasks.map((t, i) => { const done = t.status === 'done', b = el('span', {}, el('b', { textContent: t.text })); if (t.result) b.append(el('em', { textContent: t.result })); return el('li', { className: 'step ' + t.status }, el('i', {}, done ? art(TICK) : String(i + 1)), b); });
let needKey = '', moreKey = '';
function run() {
  const c = current(), n = left()[0], [t0, light0, whole = ''] = says(), news = flash && flash.until > Date.now(), t = news ? flash.text : t0, light = news ? (flash.tone === 'no' ? 'you' : 'on') : light0, last = [...S.tasks].reverse().find((x) => x.status === 'done');
  $('run').className = light; $('what').textContent = S.phase === 'next' ? last?.result || last?.text || '' : c ? c.text : n ? n.text : ''; $('what').title = $('what').textContent; $('says').textContent = t; $('says').title = t;
  $('ring').setAttribute('aria-valuemax', S.tasks.length); $('ring').setAttribute('aria-valuenow', over()); document.querySelector('#ring .got').style.strokeDasharray = over() / (S.tasks.length || 1) + ' 1';
  $('report').hidden = !reporting(); if ($('report').hidden) $('report').value = '';
  // What needs you, and only that
  let b = [], q = whole, type = false;
  if (S.phase === 'ask') { b = S.why === 'blocked' ? [['Try again', 'more'], ['Skip', 'skip', c.id]] : [['Yes, go ahead', 'yes'], ['No', 'no']]; type = true; }
  else if (S.phase === 'check') b = [['It’s done', 'done', c.id], ...(S.why === 'waiting' ? [['Show Skydive', 'skydive']] : [['Not yet', 'more']])];
  else if (S.phase === 'next' && n) { q = 'Next: ' + n.text; b = [['Go now', 'goNow'], ['Hold', 'stop']]; }
  else if (S.phase === 'handing' && S.why === 'busy') b = [['Send it now', 'sendNow']];
  else if (S.phase === 'working' && S.why === 'blind') b = [['It’s done', 'done', c.id]];
  else if (S.phase === 'stuck') b = S.why === 'permission' ? [[S.asked ? 'Show it again' : 'Allow', 'permission']] : ['waiting', 'setup', 'draft', 'unsent'].includes(S.why) ? [['Show Skydive', 'skydive'], ['Try again', 'retry']] : [['Try again', 'retry'], ...(S.canSpeak && ['unseen', 'nocursor', 'moved'].includes(S.why) ? [['Speak it', 'speakIt']] : [])];
  else if (S.phase === 'stopped') b = [barred() ? [S.asked ? 'Show it again' : 'Allow', 'permission'] : ['Resume', 'carryOn'], ['Back to the list', 'back']];
  const k = [S.phase, S.why, q, S.busy, c?.id, b.map((x) => x[0])].join('|'); $('need').hidden = !b.length && !q;
  if (k !== needKey) { // rebuilt only when it changes, so an answer you are typing stays
    needKey = k; const row = el('div', {}, ...b.map(([x, w, a], i) => { const e = button(x, (i ? 'soft' : 'main') + ' small', w, a); e.disabled = !!S.busy; return e; }));
    if (type) { const i = el('input', { placeholder: 'or tell it', maxLength: 1000 }); i.id = 'answer'; i.setAttribute('aria-label', 'Answer Skydive'); i.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing && i.value.trim()) { const v = i.value; i.value = ''; P.do('answer', v); } }; row.append(i); }
    $('need').replaceChildren(...(q ? [el('p', { textContent: q })] : []), ...(b.length ? [row] : []));
  }
  $('more').setAttribute('aria-expanded', String(wide)); $('details').hidden = !wide; const mk = JSON.stringify([wide, S.tasks, S.message, S.phase, S.fixed, S.instead]);
  if (wide && mk !== moreKey) {
    moreKey = mk; const l = el('div', { className: 'links' }, button('Show Skydive', 'link', 'skydive')); if (c && S.phase === 'working') l.append(button('Mark done', 'link', 'done', c.id)); if (c && S.phase !== 'handing') l.append(button('Skip this step', 'link', 'skip', c.id));
    if (S.phase === 'stuck') l.append(button('Copy the words', 'link', 'copy'), button('I’ve sent it myself', 'link', 'sent')); if (S.phase !== 'stopped') l.append(button('Pause', 'link', 'stop'));
    const why = S.instead ? { address: 'Typed, because addresses and codes are easy to mishear.', long: 'Typed, because it is long.', silentmic: 'Typed, because your Mac isn’t letting Parachute speak. You can allow it in System Settings, under Screen & System Audio Recording.' }[S.instead] ?? 'Typed, because speaking didn’t work this time.' : S.fixed ? 'Skydive’s box corrected some spelling.' : '';
    $('details').replaceChildren(el('ol', {}, ...steps()), ...(S.message && c ? [el('blockquote', {}, el('small', { textContent: 'What Skydive was given' + (why ? '. ' + why : '') }), S.message)] : []), l);
  }
}
function landed() {
  const d = S.tasks.filter((t) => t.status === 'done').length, k = S.tasks.filter((t) => t.status === 'skipped').length, ms = S.tasks.reduce((a, t) => a + t.ms, 0);
  $('sum').textContent = (d === 1 ? 'One step' : d + ' steps') + ' done' + (k ? ', ' + k + ' skipped' : '') + (ms >= 60000 ? ', in ' + mins(ms) : ''); $('results').replaceChildren(...steps());
}

/* ---------- settings ---------- */
function settings() {
  const s = S.settings, row = (key, title, text, extra) => { const b = el('button', { type: 'button', className: 'sw', onclick: () => P.do('set', { key, value: !s[key] }) }); b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', String(s[key])); b.setAttribute('aria-label', title); return el('div', { className: 'row' }, el('span', {}, el('strong', { textContent: title }), el('small', { textContent: text })), ...(extra ? [extra] : []), b); };
  const weak = (m) => { const l = m.model ? ['tl', 'tr', 'bl', 'br'].filter((z) => !m.ok?.[z]).map((z) => ({ tl: 'top left', tr: 'top right', bl: 'bottom left', br: 'bottom right' }[z])) : []; return l.length ? ' Not reliable yet: ' + l.join(', ') + '.' : ''; };
  const seg = el('div', { className: 'seg' }); seg.setAttribute('role', 'radiogroup'); seg.setAttribute('aria-label', 'How steps reach Skydive');
  for (const [v, t] of [['type', 'Type'], ['speak', 'Speak']]) { const b = el('button', { type: 'button', textContent: t, onclick: () => P.do('set', { key: 'how', value: v }) }); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(s.how === v)); b.setAttribute('aria-label', t + ' steps'); seg.append(b); }
  const key = button(pretty(s.shortcut), 'soft small', ''); key.onclick = () => record(key); const setUp = (what, m) => (s[what] ? button(m.model ? 'Set up again' : 'Set up', 'soft small', 'calibrate', what) : null);
  const focus = document.activeElement?.getAttribute('aria-label'), at = $('rows').scrollTop; $('rows').replaceChildren(
    ...(S.canType ? [] : [el('div', { className: 'row' }, el('span', {}, el('strong', { textContent: 'Let Parachute type into Skydive' }), el('small', { textContent: S.asked ? LIST : 'Turn on Parachute under Accessibility.' })), button(S.asked ? 'Show it again' : 'Allow', 'main small', 'permission'))]),
    row('flow', 'Go on by itself', s.flow ? 'When Skydive says a step is done.' : 'You say when each step is done.'), row('careful', 'Ask me first', 'Before anything is sent, bought or deleted.'),
    row('eyes', 'Use my eyes', 'Look at a corner for two seconds.' + (s.eyes ? weak(S.eyes) : ''), setUp('eyes', S.eyes)), row('hands', 'Use my finger', 'Point at a corner for two seconds.' + (s.hands ? weak(S.finger) : ''), setUp('hands', S.finger)),
    ...(S.canSpeak ? [el('div', { className: 'row' }, el('span', {}, el('strong', { textContent: 'Tell Skydive by' }), el('small', { textContent: s.how === 'speak' ? 'Borrows your mic, then gives it back.' : 'You see it in Skydive’s box.' })), seg)] : []),
    row('tidy', 'Tidy my windows', 'While Skydive works. Then they go back.'), row('withSkydive', 'Open with Skydive', S.mac && !S.installed ? 'Works from your Applications folder.' : 'Parachute comes and goes with it.'),
    el('div', { className: 'row' }, el('span', {}, el('strong', { textContent: 'Shortcut' }), el('small', { textContent: S.shortcutOK ? 'Select text first to turn it into steps.' : 'Another app uses this one. Pick another.' })), key));
  $('rows').scrollTop = at; if (focus) document.querySelector(`#rows [aria-label="${CSS.escape(focus)}"]`)?.focus(); $('about').textContent = `Camera pictures never leave this computer. Parachute ${S.version} by Neurema Labs, designed by Shoaib Salim Attar. Not made by OpenAI.`;
}
const pretty = (k) => k.split('+').map((x) => (S.mac ? { Control: '⌃', Alt: '⌥', Shift: '⇧', Command: '⌘' }[x] ?? x : { Control: 'Ctrl', Super: 'Win' }[x] ?? x)).join(S.mac ? ' ' : ' + ');
function record(b) {
  b.textContent = 'Press the keys'; const stop = () => { removeEventListener('keydown', on, true); settings(); };
  const on = async (e) => { e.preventDefault(); e.stopPropagation(); if (e.key === 'Escape') return stop(); const m = [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && (S.mac ? 'Command' : 'Super')].filter(Boolean), k = e.code === 'Space' ? 'Space' : /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : /^Digit\d$/.test(e.code) ? e.code.slice(5) : /^F\d+$/.test(e.code) ? e.code : ''; if (!k || (!m.filter((x) => x !== 'Shift').length && !/^F\d/.test(k))) return; removeEventListener('keydown', on, true); if (!(await P.do('set', { key: 'shortcut', value: [...m, k].join('+') }))) { b.textContent = 'Taken, try another'; setTimeout(settings, 1500); } };
  addEventListener('keydown', on, true);
}

/* ---------- drawing ---------- */
const views = { rest, plan, run, landed, settings };
function draw(s) {
  const was = S?.view, wasPhase = S?.phase; S = s; got = Date.now(); if (s.view !== 'run' || wasPhase === 'plan') wide = false; for (const v of Object.keys(views)) $(v).hidden = v !== s.view; document.body.dataset.view = s.view; document.body.style.setProperty('--tall', s.tall + 'px');
  views[s.view](); if (s.view === 'plan' && was !== 'plan' && !editing) $('add').focus(); fit();
}
const fit = () => { if (!S) return; const b = $('in').getBoundingClientRect(); P.do('size', { view: S.view, w: S.view === 'rest' ? $('rest').offsetWidth + 2 : b.width, h: $('in').offsetHeight + 2 }); };
const add = $('add'), grow = () => { add.style.height = '25px'; add.style.height = Math.min(175, add.scrollHeight) + 'px'; };
async function take() { const v = add.value; if (!v.trim()) return false; add.value = ''; back = -1; grow(); await P.do('add', v); bare(); $('todo').scrollTop = 1e6; return true; }
add.oninput = () => { back = -1; grow(); bare(); }; add.onkeydown = async (e) => {
  if (e.key === 'ArrowUp' && (!add.value || back >= 0) || (e.key === 'ArrowDown' && back >= 0)) { e.preventDefault(); const i = Math.max(-1, back + (e.key === 'ArrowUp' ? 1 : -1)), v = i < 0 ? '' : await P.do('recent', i); if (v || i < 0) { back = i; add.value = v; grow(); bare(); } return; } // earlier lists, like a terminal
  if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return; e.preventDefault(); if (add.value.trim()) { await take(); if (e.metaKey || e.ctrlKey) P.do('start'); } else if (left().length) P.do('start'); // Return adds, Return again starts
};
$('addForm').onsubmit = (e) => e.preventDefault(); $('rest').onclick = () => P.do('open'); $('more').onclick = () => { wide = !wide; run(); fit(); };
$('report').onkeydown = (e) => { if (e.key !== 'Enter' || e.isComposing) return; e.preventDefault(); const v = e.target.value; e.target.value = ''; if (v.trim()) P.do('report', v); };
document.querySelectorAll('[data-do]').forEach((b) => { b.onclick = async () => { if (b.dataset.do === 'start') await take(); P.do(b.dataset.do); }; });
// Drop words or a text file on Parachute and they become steps
addEventListener('dragover', (e) => e.preventDefault()); addEventListener('drop', async (e) => { e.preventDefault(); if (!['rest', 'plan'].includes(S?.view)) return; const f = e.dataTransfer.files[0], t = f ? (/\.(txt|md|markdown|csv|ics|rtf)$/i.test(f.name) && !/\.rtf$/i.test(f.name) && f.size < 200000 ? await f.text() : '') : e.dataTransfer.getData('text/plain'); if (!t.trim()) return; if (S.view === 'rest') await P.do('open'); await P.do('add', t.slice(0, 20000)); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && S) S.view === 'settings' ? P.do('closeSettings') : S.view !== 'run' && P.do('close'); });
addEventListener('click', (e) => { if (S?.view === 'run' && e.isTrusted && e.target.closest('button')) P.do('clicked', [e.screenX, e.screenY]); });
addEventListener('focus', () => { if (S?.view === 'plan' && !editing) add.focus(); });
new ResizeObserver(fit).observe($('in')); document.fonts.ready.then(fit);
setInterval(() => { if (S?.view === 'run') { const [t] = flash && flash.until > Date.now() ? [flash.text] : says(); if ($('says').textContent !== t) run(); } }, 500);
P.on(draw); P.onNote((n) => { if (n.fill) { add.value = n.fill; grow(); bare(); add.focus(); add.select(); return; } if (n.calibrate || (n.name && S?.phase !== 'stopped')) return; flash = { text: n.text, tone: n.tone, until: Date.now() + 4200 }; if (S?.view === 'run') run(); });
P.do('ready').then(draw);

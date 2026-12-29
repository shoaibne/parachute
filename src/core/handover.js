'use strict';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const BOX = 'Report to Parachute', GUARD = 'Ask me before you send, buy or delete anything.';
const sentence = (s) => String(s || '').replace(/\s+/g, ' ').trim().replace(/([^.!?…])$/, '$1.');
/** Turns a step into what Skydive gets: your words, the guardrail, and where to say it is finished. */
function words(task, { careful, again, report, speak } = {}) {
  const tell = !report ? '' : speak ? ` When it is done, type done and the result in the ${BOX} box and press return. If you need me, type ask and your question there.`
    : ` When it’s done, click the box called “${BOX}”, type DONE and the result, and press Return. If you need me, type ASK and your question there instead.`;
  return (again ? 'Carry on with this: ' : '') + sentence(task) + (careful ? ' ' + GUARD : '') + tell;
}
/** Short messages sent while a step is open. Each one repeats what matters, because Skydive reads it on its own. */
const say = {
  yes: () => 'Yes, go ahead with that.', no: () => 'No, don’t do that. Leave it as it is.', more: (careful) => 'That isn’t finished yet. Carry on with it.' + (careful ? ' ' + GUARD : ''),
  answer: (t) => sentence(t), undo: () => 'Undo the last thing you did.', faster: () => 'Go faster from here.', slower: () => 'Go slower from here, one small action at a time.',
  then: (report) => (report ? ` Then report in the “${BOX}” box, as before.` : '')
};
/** What Skydive typed in Parachute's box. Only a clear "done" counts as done; anything else is shown to you as a question. */
function readReport(text) {
  const t = String(text || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 600); if (!t) return null;
  const m = /^["'“‘*_#[(\s]*(done|finished|completed?|ask(?:ing)?|question|blocked|stuck|failed|partial(?:ly)?|can(?:no|['’]?)t|unable)\b["'”’*_\])]*[\s:;.,!–—-]*(.*)$/i.exec(t);
  if (!m) return { kind: 'ask', text: t };
  const k = m[1].toLowerCase(), rest = m[2].trim().replace(/^["“](.*)["”]$/, (q, x) => (/["“”]/.test(x) ? q : x));
  if (/^(done|finished|complete)/.test(k)) return { kind: 'done', text: rest };
  if (/^(ask|question)/.test(k)) return rest ? { kind: 'ask', text: rest } : { kind: 'ask', text: 'Skydive needs you, but didn’t say why.' };
  return { kind: 'blocked', text: /^(can|unable)/.test(k) ? t : rest || t };
}
/** Speaking didn't work out, for a reason typing doesn't share: type it instead of stopping. */
const TYPE_INSTEAD = new Set(['address', 'long', 'unclear', 'novoicemode', 'silentmic', 'nomic', 'novoice', 'oldmac', 'busy']);
/** Gives text to Skydive and says what really happened.
 *  native.sees: this system lets us read Skydive's panel, so we know if it is open, busy and whether the text went.
 *  Without that (Windows) we type into Skydive only while it is in front, and say that we can't see the rest. */
async function handOver({ native, target, text, spoken, canType, how = 'type', mid = false, alive = () => true, hurry = () => false, onWait = () => {}, pause = wait, patience = 180 }) {
  if (!canType) return { ok: false, why: 'permission' };
  const no = (why, x = {}) => ({ ok: false, why, ...x }); let t = await native.look(target, text);
  const until = async (f, n) => { for (let i = 0; i < n; i++) { t = await native.look(target, text); if (f(t)) return true; if (!alive()) return false; await pause(250); } return false; };
  /** Opens Skydive itself, and waits as long as a cold start really takes. If it isn't showing after a while, ask ChatGPT to open it. */
  const open = async (ready) => {
    onWait('opening'); const o = await native.open(target); if (o && o.why === 'missing') return 'missing';
    if (await until((x) => ready(x) || x.state === 'waiting' || x.state === 'setup', Math.round(patience * 0.35))) return ''; if (!alive()) return 'cancelled';
    await native.open(target, true); await until((x) => ready(x) || x.state === 'waiting' || x.state === 'setup', Math.round(patience * 0.65)); return '';
  };
  if (!native.sees) {
    if (!t.running) { const w = await open((x) => x.running); if (w) return no(w); } if (!alive()) return no('cancelled');
    if (!t.focused) await native.bring(target); if (!(await until((x) => x.focused, 28))) return no(!alive() ? 'cancelled' : t.running ? 'nocursor' : 'closed');
    if (!alive()) return no('cancelled'); const r = await native.hand(target, text, mid); return r && r.ok ? { ok: true, blind: true } : no(r?.why || 'error');
  }
  if (!t.shown) {
    const w = await open((x) => x.shown); if (w) return no(w); if (!alive()) return no('cancelled');
    if (!t.shown) return no(t.state === 'setup' ? 'setup' : t.state === 'waiting' ? 'waiting' : t.running ? 'hidden' : 'closed', { asks: t.asks || '' });
    onWait(''); await pause(600); // it has only just appeared: let it settle before anything is typed
  }
  if (!mid && t.state === 'working') { onWait('busy'); while (alive() && !hurry() && t.state === 'working') { await pause(700); t = await native.look(target, text); } if (alive()) onWait(''); } // it is busy with something else: wait, never interrupt
  if (!alive()) return no('cancelled'); let instead = '';
  if (how === 'speak' && !mid) {
    const r = await native.say(target, spoken || text); if (r && r.ok) return r; if (!r || !('ok' in r)) return no('error');
    if (!alive()) return no('cancelled'); if (!TYPE_INSTEAD.has(r.why)) return r; instead = r.why; onWait('typing');
  }
  const r = await native.hand(target, text, mid); return r && 'ok' in r ? { ...r, ...(instead ? { instead } : {}) } : no('error');
}
module.exports = { words, say, readReport, handOver, BOX };

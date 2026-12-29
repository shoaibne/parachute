'use strict';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** What the corners type to Skydive. Skydive reads each one on its own, so each says all that matters. Stop is not here: it presses Skydive's own Stop. */
const WORDS = { undo: 'Undo the last thing you did.', faster: 'Go faster from here, but still ask me before you send, buy or delete anything.', slower: 'Go slower from here, one small action at a time.' };
/** Types one of them into Skydive's box and says what really happened. native.sees: this system lets us read Skydive's panel, so "Skydive has it" is something we saw. */
async function request(native, target, name, pause = wait) {
  const text = WORDS[name]; if (!text) return { ok: false, why: 'error' };
  if (!native.sees) { // Windows: only ever into Skydive's own window, and only while it is in front
    let t = await native.look(target); if (!t.running) return { ok: false, why: 'closed' }; if (!t.focused) await native.bring(target); for (let i = 0; i < 20 && !t.focused; i++) { t = await native.look(target); if (!t.focused) await pause(100); } if (!t.focused) return { ok: false, why: 'nocursor' };
  }
  const r = await native.hand(target, text, true); return r && 'ok' in r ? r : { ok: false, why: 'error' };
}
const FAILED = { permission: 'Parachute needs Accessibility turned on', draft: 'Skydive’s box has your own text in it', closed: 'Skydive isn’t open', waiting: 'Skydive is waiting for you' };
/** A few plain words for the corner. */
const outcome = (r) => (r.ok ? (r.blind ? 'Typed into Skydive' : 'Skydive has it') : FAILED[r.why] || 'That didn’t reach Skydive');
module.exports = { WORDS, request, outcome };

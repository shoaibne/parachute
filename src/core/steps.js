'use strict';
/**
 * Turns one long message, a messy paragraph or a list into short steps that Skydive can do one at a time.
 *
 * It uses plain rules on this computer. Nothing is sent anywhere, and nothing you wrote is dropped or invented:
 * `split` checks its own work word by word, and gives your text back unsplit if a word went missing.
 * When it isn't sure where one job ends and the next begins, it keeps them together. A step that is a bit long
 * still works. A step cut in the wrong place doesn't.
 */

const set = (s) => new Set(s.trim().split(/\s+/));

// Verbs that nearly always start a job.
const SURE = set(`send write create make buy delete remove add find download upload install uninstall rename remind tell ask fill cancel
  compare summarise summarize translate draft prepare organise organize clean reply respond forward attach insert paste type edit fix convert
  export import archive unsubscribe subscribe submit publish invite join accept decline reject approve arrange rearrange sort merge duplicate
  compose turn switch enable disable mute unmute launch visit browse navigate calculate compute solve generate build draw read show give get
  put take keep save pay purchase reserve reschedule postpone confirm finish complete continue choose select pick highlight scan sync research
  analyse analyze explain proofread rewrite shorten enter log go let empty learn apply extract gather collect notify inform transcribe
  renew register verify replace reset restore resend redo revise reinstall upgrade combine separate rotate adjust increase decrease reduce expand tidy unpin follow unfollow
  unblock recharge refill activate deactivate connect disconnect unlock compress compile capture dim brighten brainstorm paraphrase congratulate thank apologise apologize wish chase`);
// Verbs that are just as often nouns ("a message", "the report"), so they need more to go on.
const MAYBE = set(`email mail message text call phone ring book play open search order schedule plan list note report review update check change
  move share copy close set look watch record print post request test start stop help stream google tweet dm ping snooze mark tag label file
  format group pin star zoom crop trim resize screenshot bookmark rate like block transfer work run hold queue listen clear lock count design
  sign view use try point link zip unzip track refresh quit hide minimise minimize maximise maximize restart cut drag bring minute`);
// A verb straight after one of these is part of the same job: "to send", "we will call", "the open file".
const TIED = set(`to will would can could should must may might shall do does did don't dont doesn't didn't not never cannot can't won't i we you they he
  she it who which that how when where why what whether if let let's lets help me us him her them a an the my our your his their its this these
  those of for in on at by with from into or nor be is are was were been being gonna wanna no any some each every more most very too as than
  about because while until unless before after without via per just`);
const DET = set('a an the my our your his her their its this that these those all every each some any both another new more two three four five six seven eight nine ten me him them it us everyone everybody');
// Words that point back at the step before, so the two must stay together.
const BACK = set('it them they their him her there that this those these one ones same rest others result results answer answers replies responses findings details info information link links summary both me us');
const NOUNISH = set('to for from of in on at by with is are was were and or about , . ; : ! ?');

const STRONG = ['and after that', 'and then', 'and also', 'and next', 'and finally', 'and lastly', 'and later', 'after that', 'afterwards', 'then', 'also', 'plus', 'next', 'finally', 'lastly', 'later on', 'once done', 'when done', 'when that is done', 'once that is done', 'once that’s done', 'when that’s done', "once that's done", "when that's done"].map((s) => s.split(' '));
// Polite ways into a request. They are only ever taken off as a whole.
const POLITE = ['i was thinking we should', 'i was thinking we could', 'i was thinking you could', 'i think we should', 'i was wondering if you could', 'i was hoping you could', 'it would be great if you could', 'it would be nice if you could', 'would be great if you could', 'if you could', 'one more thing'];
const PREAMBLE = [...POLITE, 'i also need to', 'i also have to', 'i also want to', "i'd also like to", 'i’d also like to', 'we also need to', 'we also have to', 'we also want to', 'i should also', 'we should also', 'maybe', 'actually', 'um', 'umm', 'uh', 'uhm', 'erm', 'oh', 'well', 'alright', 'hello', 'hi', 'i need you to', 'i want you to', 'i would like you to', "i'd like you to", 'i’d like you to', 'i need to', 'i have to', 'i want to', 'i would like to', "i'd like to", 'i’d like to', 'i’ve got to', "i've got to", 'i gotta', 'i should', 'i must', 'we need to', 'we have to', 'we should', 'we must', 'you need to', 'you have to', 'can you please', 'could you please', 'would you please', 'can you', 'could you', 'would you', 'will you', 'please can you', 'please could you', 'please', 'kindly', 'pls', 'plz', "don't forget to", 'don’t forget to', 'dont forget to', 'remember to', 'make sure to', 'make sure you', 'be sure to', 'let’s', "let's", 'lets', 'just', 'hey skydive', 'hi skydive', 'ok skydive', 'skydive', 'hey', 'okay', 'ok', 'so', 'first of all', 'first', 'firstly', 'second', 'secondly', 'third', 'thirdly', 'next', 'then', 'after that', 'afterwards', 'finally', 'lastly', 'also', 'and', 'plus', 'later on'].map((s) => s.split(' ')).sort((a, b) => b.length - a.length);
const ABBREVIATION = set('mr mrs ms dr prof sr jr st vs etc e.g i.e eg ie approx dept inc ltd co fig vol pg pp a.m p.m am pm jan feb mar apr jun jul aug sep sept oct nov dec mon tue tues wed thu thur thurs fri sat sun no');
// "Today:" adds nothing to a list, but "Tomorrow:" does: without it, a cab would come today.
const GENERIC = /^(?:(?:my|the|our)\s+)?(?:to[\s-]?dos?|to[\s-]?do list|tasks?|task list|today|list|things to do|remaining|pending|urgent|work|plan|agenda|this week|for today|today’s tasks|today's tasks|next steps|action items|actions)(?:\s+(?:list|today|for today|tasks))?$/i;
const GREETING = /^(?:(?:hi|hello|hey|dear|good (?:morning|afternoon|evening))\b[^.!?]{0,40}[,!.]?|(?:many thanks|thanks(?: a lot| so much| again)?|thank you(?: so much| very much)?|cheers|regards|best(?: regards| wishes)?|kind regards|warm regards|sincerely|yours(?: sincerely| truly)?)[,!.]?)$/i;
const BULLET = /^\s*(?:(?:[-*•–—▪◦‣·●○✓☐☑]|\(?\d{1,3}[.)]|\(?[a-z][)]|\[[ xX✓]?\]|step\s+\d{1,2}\s*[:.)-])\s+)+/i;
// Opening something is only the start of a job, so it stays with what comes next: "open Calculator and work out 12 × 8".
const OPENER = /^(?:please\s+)?(?:open|launch|go to|go on|visit|switch to|navigate to|head to|start|bring up|pull up|go through|go into|go over|look at|look in|look through|scroll through|jump to|select|highlight|click(?: on)?|log ?in(?:to| to)|sign ?in(?:to| to))\s+(?:up\s+)?(?:\S+\s*){1,5}$/i;
// "Remind me to call mum and book the dentist": what follows "to" is what you want to be told, not a new job.
const EMBED = /\b(?:remind|ask|tell|get|help|invite|request|allow|teach|telling|asking|reminding|inviting)\b[^.!?;]{0,60}?\bto\b/i;
// After these words comes the wording of a message, where "and" joins sentences rather than jobs.
const CONTENT = /\b(?:saying|says|say|that says|telling|tell|asking|ask|let\s+\S+(?:\s+\S+)?\s+know|that|message:|text:|to say|with the (?:message|text|words)|explaining|mentioning|informing|remind)\b/i;
const JOB = /^(?:email|e-mail|mail|message|text|whatsapp|post|tweet|note|letter|list|folder|reply|doc|document|reminder|event|meeting|call|summary|draft|table|room|cab|taxi|ticket|tickets|flight|train|hotel|appointment|slot|report|spreadsheet|sheet|presentation|deck|slide|form|invoice|quote|playlist|screenshot|copy|backup|pizza|gift|cake|poll|survey|page|file|ad)$/;
const SERVICE = /\b(?:on|in|from|via|using|with)\s+(?:my\s+)?(?:youtube|spotify|apple music|music|netflix|prime(?: video)?|hotstar|jiocinema|gaana|soundcloud|podcasts?|tv|safari|chrome|google|maps|whatsapp|whastapp|whatsap|watsapp|telegram|slack|teams|gmail|outlook|mail|calendar|notes|reminders|finder|excel|numbers|word|pages|amazon|flipkart|blinkit|zepto|swiggy|zomato|uber|ola|linkedin|instagram|facebook|twitter|x|notion|figma|github|drive|dropbox|icloud|zoom|meet|discord|photos|messages|facetime|preview|terminal|the web|the internet)\b/i;

// Someone to write to or call, even without a capital: "message rahul that I am late". But "call logs" and "text files" are things.
const PERSON = /^(?:email|mail|message|text|whatsapp|call|phone|ring|ping|dm)$/, THING = /^(?:logs?|lists?|notes?|history|cent(?:re|er)|threads?|boards?|body|subject|templates?|links?|records?|sheets?|messages?|files?|apps?|box(?:es)?|numbers?|bills?|size|tones?|address(?:es)?|format|fields?|settings?|signatures?|alerts?|editor|icons?|buttons?|campaigns?|marketing|clients?|servers?|accounts?|drafts?|replies|chats?|groups?|volume|case|plans?|cards?|services?|support|quality|recordings?)$/, AFTER = /^(?:that|about|saying|to|on|at|for|if|when|and|then|also|tomorrow|today|tonight|now|back|later|asap|with|the|a|an|my|i)$/;
const TALK = /^(?:send|write|email|mail|message|text|whatsapp|reply|respond|tell|ask|remind|call|dm|ping|post|tweet|inform|notify|draft|compose|answer|let)$/;
// "I need to …", "can you …", "please …": whatever comes next is a job, even with a verb we don't know.
const NOISE = set('oh um umm uh uhm erm well so ok okay alright hey hi hello and then also plus next please kindly pls plz');
const ASKS = /^(?:to|you|please|kindly|pls|plz|should|could|must|gotta)$/, NOJOB = /^(?:be|have|know|see|hear|feel|think|like|say|understand|also|first|go)$/; // "I need to be there by 9" is news, not a job
const WONDER = /^(?:(?:i|we)\s+(?:also\s+)?(?:want|need|would\s+(?:like|love))\s+to|(?:i|we)['’]d\s+(?:also\s+)?(?:like|love)\s+to)\s+(?:know|see|hear|understand)\b/i;
const HELLO = /^(?:(?:hey|hi|hello|ok|okay|so|well|alright|um|uh|skydive)\b[\s,!.:–-]*)+/i;

/* ---------- small helpers ---------- */
const bare = (w) => w.toLowerCase().replace(/’/g, "'").replace(/^[^\p{L}\p{N}@#]+|[^\p{L}\p{N}]+$/gu, '');
const isWord = (w) => /[\p{L}\p{N}]/u.test(w);
/** Is this one of our verbs, allowing two swapped letters or one missing letter in longer words? "wirte", "dowload". */
function verb(w, loose) {
  if (SURE.has(w)) return 'sure';
  if (MAYBE.has(w)) return 'maybe';
  if (!loose || w.length < 4) return '';
  for (let i = 0; i < w.length - 1; i++) { const s = w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2); if (s !== w && (SURE.has(s) || MAYBE.has(s))) return SURE.has(s) ? 'sure' : 'maybe'; }
  if (w.length >= 6) for (const v of SURE) if (v.length === w.length + 1) for (let i = 0; i < v.length; i++) if (v.slice(0, i) + v.slice(i + 1) === w) return 'sure';
  return '';
}
/** The same, for the word at i, with the verbs that only work as a pair: "back up the folder", but not "there and back". */
const PAIR = { back: 'up', figure: 'out', wrap: 'up', fire: 'up' };
const verbAt = (W, i, loose) => { const w = W[i]?.w || ''; return PAIR[w] ? (W[i + 1]?.w === PAIR[w] ? 'sure' : '') : verb(w, loose); };
/** Which characters must never be cut: anything in quotes or brackets, links and addresses. */
function guarded(s) {
  const no = new Uint8Array(s.length), mark = (a, b) => no.fill(1, a, b);
  for (const m of s.matchAll(/"[^"\n]{1,400}"|“[^”\n]{1,400}”|‘[^’\n]{2,400}’(?![\p{L}])|\([^()\n]{1,300}\)|\[[^\]\n]{1,300}\]|[^\s@]{1,80}@\S+|https?:\/\/\S+|www\.\S+/gu)) mark(m.index, m.index + m[0].length);
  return no;
}
const wordsOf = (s) => [...s.matchAll(/\S+/g)].map((m) => ({ at: m.index, end: m.index + m[0].length, raw: m[0], w: bare(m[0]) }));
const matchAt = (W, i, phrase) => phrase.every((p, k) => W[i + k] && W[i + k].w === bare(p) && (k === phrase.length - 1 || !/[.!?;,]$/.test(W[i + k].raw)));

/** Does it open with "I need to", "can you" and the like? */
function asked(s) { const W = wordsOf(s); for (let j = 0, hop = true; hop;) { hop = false; for (const p of PREAMBLE) if (matchAt(W, j, p) && W[j + p.length]) { j += p.length; if (ASKS.test(bare(p[p.length - 1])) && !NOJOB.test(W[j].w)) return true; hop = true; break; } } return false; }

/* ---------- 1. lines, lists and headings ---------- */
function units(text, skipped = new Set()) {
  const out = []; let heading = '', last = null, signed = false, bare1 = null;
  const lone = () => { if (bare1) out.splice(bare1.at, 0, { text: bare1.text, line: bare1.text, bullet: false, heading: '' }); bare1 = null; }; // a heading with nothing under it was a line like any other
  for (const raw of text.split('\n')) {
    if (!raw.trim()) { if (!bare1) heading = ''; last = null; continue; }
    const bullet = BULLET.exec(raw), line = raw.replace(BULLET, '').trim();
    if (!line) continue;
    if (!bullet && GREETING.test(line) && line.length < 48) { signed = signed || /^(?:many |best|kind|warm|thank|cheers|regards|sincerely|yours)/i.test(line); skipped.add(line); last = null; continue; }
    if (signed && !bullet && line.split(/\s+/).length <= 4 && !verb(bare(line.split(/\s+/)[0]))) { skipped.add(line); continue; } // the name under "Thanks,"
    signed = false;
    if (!bullet && /[:：]$/.test(line) && line.split(/\s+/).length <= 8) { const h = line.replace(/[:：]\s*$/, '').trim(); lone(); heading = GENERIC.test(h) ? '' : h; if (heading) bare1 = { at: out.length, text: line }; last = null; continue; }
    const indented = /^(?:\s{2,}|\t)/.test(raw), wrapped = last && !bullet && !last.bullet && /^[a-z,;]/.test(line) && last.line.length > 48 && !/[.!?:;]$/.test(last.line) && !verb(bare(line.split(/\s+/)[0]));
    if (last && !bullet && ((last.bullet && indented) || wrapped)) { last.text += ' ' + line; last.line = line; continue; }
    last = { text: line, line, bullet: !!bullet, heading }; out.push(last); bare1 = null;
  }
  lone();
  // "1. this 2. that 3. the other" on one line is a list too
  return out.flatMap((u) => {
    const marks = [...u.text.matchAll(/(?:^|\s)(\d{1,2})[.)]\s+(?=\S)/g)], first = marks.findIndex((m) => +m[1] === 1 || (u.bullet && +m[1] === 2)); if (first < 0) return [u];
    const run = [marks[first]]; for (const m of marks.slice(first + 1)) if (+m[1] === +run[run.length - 1][1] + 1) run.push(m);
    if (run.length < (u.bullet ? 1 : 2)) return [u];
    const cuts = run.map((m) => [m.index, m.index + m[0].length]), parts = [[0, cuts[0][0]], ...cuts.map((c, i) => [c[1], cuts[i + 1] ? cuts[i + 1][0] : u.text.length])].map(([a, b]) => u.text.slice(a, b).trim()).filter(Boolean);
    return parts.map((t) => ({ ...u, text: t, bullet: true }));
  });
}

/* ---------- 2. sentences ---------- */
function sentences(s) {
  const no = guarded(s), out = []; let from = 0;
  for (let i = 0; i < s.length; i++) {
    if (no[i] || !/[.!?…;।]/.test(s[i])) continue;
    if (s[i] === '.') { const before = /(\S+)$/.exec(s.slice(from, i)); const w = before ? before[1].toLowerCase().replace(/^[("“]+/, '') : ''; if (ABBREVIATION.has(w) && !(/^(?:etc|am|pm|a\.m|p\.m)$/.test(w) && /^\.\s+[A-Z]/.test(s.slice(i)))) continue; if (/^[a-z]$/i.test(w)) continue; }
    let j = i + 1; while (j < s.length && /[.!?…;।"”’)]/.test(s[j])) j++;
    if (j < s.length && !/\s/.test(s[j])) continue; // inside "3.5", "neurema.com", "v1.2"
    out.push([from, j]); from = j; i = j - 1;
  }
  if (from < s.length) out.push([from, s.length]);
  return out.map(([a, b]) => s.slice(a, b).trim()).filter((x) => isWord(x));
}

/* ---------- 3. jobs inside a sentence ---------- */
/** Does the clause starting at word i lean on what came before it? "send it", "and tell me", "upload to Drive". */
function leansBack(W, i, end, strong) {
  const rest = W.slice(i + 1, end), first = rest[0], me = W[i].w;
  if (/^(?:attach|include|cc|bcc)$/.test(me) || (me === 'let' && rest.length <= 3 && /^know$/.test(rest[rest.length - 1]?.w || ''))) return true; // "attach the PDF", "let Anna know"
  if (!first || (rest.length <= 2 && /^(?:to|for|from|up|down|off|out)$/.test(first.w) && !rest[1])) return true;
  if (/^(?:to|into|onto)$/.test(first.w) && !/^(?:go|switch|reply|respond|navigate|listen|subscribe|look|log|sign)$/.test(W[i].w)) return true; // "upload to Drive": upload what?
  if (/^(?:add|insert|append)$/.test(me) && !rest.some((x, k) => (k > 0 && /^(?:to|in|into|on|onto|at)$/.test(x.w)) || /^(?:reminder|event|meeting|appointment|alarm|task|timer|note)s?$/.test(x.w))) return true; // "add three hashtags": to what we were just working on
  const own = DET.has(first.w) || /^\d/.test(first.raw);
  return rest.slice(0, 14).some((x, k) => {
    if (!BACK.has(x.w)) return false; const n = rest[k + 1], loose = !n || /[,.;!?]$/.test(x.raw) || !isWord(n.raw);
    if (/^(?:it|them)$/.test(x.w)) return !(own && k >= 2 && verb(rest[k - 1].w)); // "draft a reply but don't send it" is about its own reply
    if (/^(?:they|their)$/.test(x.w)) return !TALK.test(me);
    if (x.w === 'there') return !/^(?:be|is|are|was|were|been|get|reach|over|out|hi|hello|hey)$/.test(rest[k - 1]?.w || '') && !/^(?:is|are|was|were|will|should|has|have)$/.test(n?.w || ''); // "tell him I'll be there"
    if (/^(?:me|us)$/.test(x.w) && k === 0 && rest.length > 3 && (me === 'remind' || (strong && /^(?:show|give|get|find|play|read|order|buy|book|make|draw|wake)$/.test(me) && !rest.slice(1, 5).some((y) => /^(?:best|cheapest|top|first|last|latest|nearest|closest|shortest|fastest|biggest|results?|list|summary|total|prices?|options?)$/.test(y.w))))) return false; // "then show me the weather for tomorrow" is a job of its own
    if (/^(?:me|us|him|her)$/.test(x.w)) return k < 2;
    if (/^(?:one|ones|same|rest|others|results?|answers?|replies|responses|findings|details|info|information|links?|summary)$/.test(x.w)) return k > 0 && /^(?:the|that|this|those|these|am|pm|first|last|best|cheapest|right|other)$/.test(rest[k - 1].w);
    if (x.w === 'that' && k > 0 && TALK.test(me)) return false; // "message rahul that …" is only grammar
    if (/^(?:this|that|these|those|both)$/.test(x.w)) return k < 2 && (loose || TIED.has(n.w) || !!NOUNISH.has(n.w));
    return false;
  });
}
/** Reasons to believe a verb really starts a job here: what follows it looks like the thing it acts on. */
function hasObject(W, i, s) {
  const n = W[i + 1]; if (!n) return false;
  if (DET.has(n.w) || /@|^https?:|^www\./.test(n.raw) || /^["“‘]/.test(n.raw) || /^\d/.test(n.raw)) return true;
  if (/^\p{Lu}/u.test(n.raw) && !NOUNISH.has(n.w)) return true;
  if (PERSON.test(W[i].w) && !NOUNISH.has(n.w) && !TIED.has(n.w) && !THING.test(n.w) && !verb(n.w) && (!W[i + 2] || /[,.;!?]$/.test(n.raw) || AFTER.test(W[i + 2].w))) return true;
  if (/^(?:to|for|on|off|up|down|out|in|through|into|with|at)$/.test(n.w)) return /^(?:go|switch|turn|look|search|clean|sign|log|reply|respond|listen|navigate|subscribe|unsubscribe|set|check|fill|apply|zoom|back|write|note|sort|browse|play|call|start|work|pay|ask|find)$/.test(W[i].w);
  const rest = s.slice(W[i].at); return SERVICE.test(rest.split(/[.!?;]|\band\b|\bthen\b/)[0]);
}
function clauses(s) {
  const W = wordsOf(s), no = guarded(s), cuts = []; let start = 0; // word where the current job began
  const job = (i) => { let j = i; for (let hop = true; hop;) { hop = false; for (const p of PREAMBLE) if (matchAt(W, j, p) && W[j + p.length]) { j += p.length; hop = true; break; } } return j; };
  for (let i = 1; i < W.length; i++) {
    if (no[W[i].at]) continue;
    // What joins this word to the one before?
    let link = '', from = i; const strong = STRONG.find((p) => i - p.length >= start && matchAt(W, i - p.length, p));
    if (strong) { link = 'strong'; from = i - strong.length; }
    else if (/^(?:and|&|\+)$/.test(W[i - 1].raw.toLowerCase())) { link = 'weak'; from = i - 1; }
    else if (/,$/.test(W[i - 1].raw)) link = 'weak';
    if (link && from > start && /^(?:and|&)$/.test(W[from - 1].raw.toLowerCase())) from--;
    const at = job(i), told = !!link && at > i && asked(s.slice(W[i].at, W[i].at + 160)), v = verbAt(W, at, !!link) || (told ? 'sure' : ''); if (!v || from <= start || W[at].at > (W[i].at + 40)) continue;
    if (!link && at !== i) { // "… paper. please write": a polite word can start a job with no "and"
      if (!/^(?:please|kindly|pls|plz)$/.test(W[i].w) || TIED.has(W[i - 1].w) || CONTENT.test(s.slice(W[start].at, W[i].at))) continue; link = 'weak';
    }
    const before = strip(s.slice(W[start].at, W[from].at)), mine = wordsOf(before); // without "hey, can you"
    let end = W.length; for (let k = at + 1; k < W.length; k++) if (/;$/.test(W[k - 1].raw) || (k > at + 1 && (/,$/.test(W[k - 1].raw) || /^(?:and|then|also|plus|finally|afterwards|after|next|&)$/.test(W[k].w)) && verbAt(W, job(k)))) { end = k; break; } // only this job's own words count
    if (leansBack(W, at, end, link === 'strong')) continue;
    const opener = OPENER.test(before) && mine.length <= 7, nextOpens = /^(?:open|launch)$/.test(W[at].w);
    if (opener && !nextOpens) continue; // "open Calculator and work out …"
    const object = told || hasObject(W, at, s), content = CONTENT.test(before), embed = EMBED.test(before);
    if (link === 'strong') { if (embed && !object) continue; }
    else if (link === 'weak') {
      if (embed) continue;
      if (content && !(v === 'sure' && object && !/^(?:let|get|give|take|go|keep|read|tell|ask|show|join|confirm|bring|make)$/.test(W[at].w))) continue;
      if (v === 'maybe' && !object) continue;
      if (mine.length < 2) continue; // "copy and paste the table"
    } else { // two jobs run together with nothing between them
      const p = W[i - 1]; if (TIED.has(p.w) || /[,:]$/.test(p.raw) || mine.length < 3 || !object || embed) continue;
      if (v === 'maybe' && !(/^(?:play|open|call|email|book|order|search|google)$/.test(W[at].w) && (SERVICE.test(s.slice(W[at].at).split(/[.!?;,]|\band\b|\bthen\b/)[0]) || /^(?:for|up)$/.test(W[at + 1]?.w || '')))) continue;
      if (v === 'sure' && !(DET.has(W[at + 1].w) || /@/.test(W[at + 1].raw))) continue;
      if (content && !(/^(?:an?|another)$/.test(W[at + 1].w) && JOB.test(W[at + 2]?.w || ''))) continue;
    }
    cuts.push([W[from].at, W[i].at]); start = i;
  }
  const out = []; let a = 0; for (const [x, y] of cuts) { out.push(s.slice(a, x)); a = y; } out.push(s.slice(a)); return out;
}

/* ---------- 4. tidy each step ---------- */
function strip(s) { // take off "and then", "can you please", "I need to", but only if a job is left behind it
  let t = s.replace(/^[\s,;:&+–—-]+|[\s,;:&+–—-]+$/g, '').trim();
  for (let hop = true; hop;) {
    hop = false; if (WONDER.test(t)) break; const W = wordsOf(t); // "I want to know the weather" stays as you said it
    for (const p of PREAMBLE) if (matchAt(W, 0, p) && W[p.length]) { const next = t.slice(W[p.length].at), rest = strip(next); if ((ASKS.test(bare(p[p.length - 1])) && !NOJOB.test(W[p.length].w)) || verb(bare(rest.split(/\s+/)[0]), true) || /^(?:and|also|then|plus|next|after|afterwards|finally|lastly|later)$/.test(p[0])) { t = next; hop = true; break; } }
  }
  return t.replace(/(?:[\s,]+(?:and|then|also|oh|um|uh|&))+$/i, '').trim();
}
const capital = (s) => (/^(?:[a-z]+[A-Z]|\S*[@/.]\S)/.test(s) ? s : s.replace(/^["“'‘(]*\p{Ll}/u, (c) => c.toUpperCase()));
const starts = (s) => { const t = strip(s), W = wordsOf(t); return !!W[0] && (!!verbAt(W, 0, true) || asked(s) || WONDER.test(t)); };
const place = (s) => /^(?:in|on|using|with|from|inside)\s+(?:my\s+|the\s+)?[\p{L}\p{N}.&’' ]{2,28}?,\s+/iu.exec(s) || /^(?:in|on|using)\s+\p{Lu}[\p{L}\p{N}.]+(?:\s\p{Lu}[\p{L}\p{N}.]+)?\s+(?=\p{Ll})/u.exec(s) || /^(?:tomorrow(?: morning| afternoon| evening| night)?|today|tonight|this (?:morning|afternoon|evening)|on \w+day(?: morning| afternoon| evening| night)?|by \w+day|before [\w: ]{1,18}|after [\w: ]{1,18}|at \d[\w: .]{0,8})[,:]?\s+/i.exec(s);

function paragraph(u) {
  const steps = [], notes = []; let opener = -1, over = null; // over: "Tomorrow:" at the top covers everything under it
  for (const s of sentences(u.text)) {
    let lead = place(s); if (lead && !steps.length && !notes.length && /:\s*$/.test(lead[0])) over = lead[0].trim().replace(/:$/, '');
    const body = lead ? s.slice(lead[0].length) : s, first = strip(body), question = /\?["”’)]*$/.test(s);
    if (!starts(body) && !question) { // background, not a job: it goes with the step it is about
      const parts = clauses(body); if (parts.length > 1 && parts.slice(1).some(starts)) { const jobs = parts.slice(1).map(strip); notes.push(parts[0].trim().replace(HELLO, '')); for (const j of jobs) steps.push({ text: j, lead: '' }); opener = -1; continue; }
      if (steps.length) steps[steps.length - 1].text += (/[.!?…]$/.test(steps[steps.length - 1].text) ? ' ' : '. ') + s; else notes.push(s); continue;
    }
    const W = wordsOf(first), dependent = steps.length && W[0] && leansBack(W, 0, W.length) && !question;
    const parts = question && !starts(body) ? [body] : clauses(body);
    parts.map(strip).filter((t) => wordsOf(t).some(({ w }) => w && !NOISE.has(w))).forEach((t, i) => { // not a step that only says "oh"
      if (i === 0 && ((dependent && !/^(?:tell|remind|ask|show|give|let)$/.test(W[0].w)) || (dependent && steps.length) || opener === steps.length - 1 && opener >= 0)) { const p = steps[steps.length - 1]; p.text += (/[.!?…]$/.test(p.text) ? ' ' : '. ') + capital(t); opener = -1; return; }
      steps.push({ text: t, lead: lead ? lead[0].trim().replace(/[,:]$/, '') : over || '' });
    });
    const tail = steps[steps.length - 1]; opener = tail && OPENER.test(tail.text.replace(/[.!]$/, '')) ? steps.length - 1 : -1;
  }
  const about = notes.map((n) => n.replace(/[\s,;:]+$/, '').replace(/[\s,;]+(?:so|and|because|then|but)$/i, '')).filter(Boolean).join(' ');
  if (!steps.length) return about ? [capital(about)] : [];
  return steps.map(({ text, lead }, i) => { let t = lead ? capital(lead) + ', ' + (verb(bare(text.split(/\s+/)[0])) ? text.replace(/^\p{Lu}(?=\p{Ll}|\s)/u, (c) => c.toLowerCase()) : text) : capital(text); if (about && i === 0) t = t.replace(/([^.!?…])$/, '$1.') + ' For context: ' + about; return t; });
}

/** Your text as steps, in order. One step comes back as one step. */
function split(text) {
  const clean = String(text || '').normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b\u2060\ufeff]/g, ' ').replace(/\u00a0/g, ' ');
  const skipped = new Set(), list = units(clean, skipped); if (!list.length) return clean.trim() ? [clean.trim()] : [];
  const steps = list.flatMap((u) => {
    // Your own lines are your own steps. Only a long line, or one that says "then", is looked at more closely.
    const long = u.text.length > 90 || STRONG.some((p) => p[0] !== 'also' && p[0] !== 'plus' && new RegExp(`\\b${p.join('\\s+')}\\b`, 'i').test(u.text)), alone = list.length === 1;
    const got = alone || long ? paragraph(u) : [capital(strip(u.text)) || u.text];
    return got.map((t) => (u.heading && !GENERIC.test(u.heading) ? capital(u.heading) + ': ' + t : t));
  }).map((t) => t.replace(/\s+/g, ' ').trim()).filter(isWord);
  return complete(clean, steps, skipped) ? steps : list.map((u) => ((u.heading ? u.heading + ': ' : '') + u.text).replace(/\s+/g, ' ').trim());
}
const POLITELY = new RegExp(`\\b(?:${POLITE.join('|')})\\b`, 'gi');
/** Every word you wrote must still be there, apart from "and then", "please" and the like. */
const FILLER = new Set([...PREAMBLE.filter((p) => !POLITE.includes(p.join(' '))).flat(), ...STRONG.flat(), ...set('and & then also hi hello dear thanks thank best kind warm regards cheers sincerely yours many lot much again wishes truly good morning afternoon evening team all everyone')].map(bare));
function complete(before, steps, skipped) {
  const have = new Map(); for (const s of steps) for (const { w } of wordsOf(s)) have.set(w, (have.get(w) || 0) + 1);
  const lost = []; for (const raw of before.split('\n')) {
    const line = raw.replace(BULLET, '').trim(); if (!line || skipped.has(line) || GENERIC.test(line.replace(/[:：]\s*$/, ''))) continue;
    for (const { w, raw: r } of wordsOf(line.replace(POLITELY, ' '))) { if (!w || /^\(?\d{1,2}[.)]$/.test(r)) continue; const n = have.get(w) || 0; if (n) have.set(w, n - 1); else if (!FILLER.has(w)) lost.push(w); }
  }
  return !lost.length;
}

/** Could this step send, buy or delete something? Those are the ones Skydive is told to check with you about. */
const risky = (t) => /\b(?:send|sending|email|e-mail|mail|message|text|whatsapp|dm|reply|respond|forward|post|publish|share|tweet|submit|comment|invite|rsvp|buy|order|pay|book|reserve|purchase|check ?out|transfer|donate|subscribe|unsubscribe|cancel|delete|remove|erase|empty|trash|uninstall|sell|call|apply|sign up)\b/i.test(t);

module.exports = { split, risky, starts };

// The four corners: a quarter of a canopy each, drawn in hairlines, that fills while you hold it. Shared by the overlay, the set-up and the window.
export const ZS = ['tl', 'tr', 'bl', 'br'], AT = { tl: 'undo', tr: 'faster', bl: 'slower', br: 'stop' }, NAME = { undo: 'Undo', faster: 'Go faster', slower: 'Go slower', stop: 'Stop' };
export const PLACE = { tl: 'top left', tr: 'top right', bl: 'bottom left', br: 'bottom right' };
const ICON = { undo: 'M8.500 5 4 9.500 8.500 14M4.500 9.500H14a5 5 0 0 1 0 10H9', faster: 'm12.500 6 6 6-6 6M5.500 6l6 6-6 6', slower: 'm11.500 6-6 6 6 6M18.500 6l-6 6 6 6', stop: 'M8.500 6.500h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z' };
const at = (a, q) => `${(q * Math.cos(a)).toFixed(1)} ${(q * Math.sin(a)).toFixed(1)}`, S = Math.PI / 6;
const quarter = `M${at(0, 62)}` + [0, 1, 2].map((i) => `Q${at((i + 0.5) * S, 70)} ${at((i + 1) * S, 62)}`).join(''), ribs = [1, 2].map((i) => `M${at(i * S, 40)}L${at(i * S, 62)}`).join('');
export class Folds {
  /** tag: 'button' where the corners can be clicked, otherwise plain drawings that nothing can land on. */
  constructor(box, tag = 'div', onclick) {
    this.el = {};
    for (const z of ZS) {
      const v = z[0] === 't' ? 'top' : 'bottom', h = z[1] === 'r' ? 'right' : 'left', e = document.createElement(tag); e.className = 'fold off'; e.dataset.z = z; e.style[v] = e.style[h] = 0; if (tag === 'button') { e.type = 'button'; e.setAttribute('aria-label', NAME[AT[z]]); e.onclick = () => onclick(AT[z], z); }
      e.innerHTML = `<svg class="art" viewBox="0 0 104 104" aria-hidden="true" style="${v}:0;${h}:0;transform-origin:${h} ${v}"><g transform="translate(${h === 'right' ? 104 : 0} ${v === 'top' ? 0 : 104}) scale(${h === 'right' ? -1 : 1} ${v === 'top' ? 1 : -1})"><path class="fill" d="${quarter}L0 0Z" style="transform:scale(0)"/><path class="under" d="${quarter}${ribs}"/><path d="${quarter}${ribs}"/></g></svg><svg class="ico" viewBox="0 0 24 24" aria-hidden="true" style="${v}:15px;${h}:15px;transform-origin:${h} ${v}"><path class="under" d="${ICON[AT[z]]}"/><path d="${ICON[AT[z]]}"/></svg><span style="${v}:15px;${h}:92px">${NAME[AT[z]]}</span>`;
      this.el[z] = e; box.append(e);
    }
  }
  show(list) { for (const z of ZS) { const on = list.includes(z), e = this.el[z]; e.classList.toggle('off', !on && !e.classList.contains('told')); e.dataset.on = on ? 1 : ''; } }
  /** Names every corner for a moment. */
  name(on) { for (const z of ZS) this.el[z].classList.toggle('named', on); }
  /** near: [corner, 0-1], the one your look is getting close to. It glows, so you can tell that a little further would do. */
  fill(zone = '', p = 0, near = ['', 0]) { for (const z of ZS) { const on = z === zone, e = this.el[z], g = !on && z === near[0] ? Math.round(near[1] * 20) / 20 : 0; if (e.glow !== g) e.style.setProperty('--near', (e.glow = g)); e.classList.toggle('on', on); e.classList.toggle('over', on && p > 0.42); e.querySelector('.fill').style.transform = `scale(${on ? p.toFixed(3) : 0})`; } }
  hit(z) { const e = this.el[z]; e.classList.add('hit'); setTimeout(() => e.classList.remove('hit'), 420); }
  /** Says what happened at the corner it happened in. */
  tell(z, text, tone) { const e = this.el[z], s = e.querySelector('span'); clearTimeout(e.t); s.textContent = text; e.classList.add('told'); e.classList.remove('off'); e.classList.toggle('no', tone === 'no'); e.t = setTimeout(() => { e.classList.remove('told', 'no'); s.textContent = NAME[AT[z]]; if (!e.dataset.on) e.classList.add('off'); }, tone === 'wait' ? 20000 : 3400); }
}

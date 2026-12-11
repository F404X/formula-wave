// In-game "how to drift" mini guide: 4 illustrated pages (inline SVG, top-down views), pt/en.
import { getLang } from './i18n.js';

const TXT = {
  pt: {
    title: 'Como fazer drift', next: 'Próximo', prev: 'Voltar', done: 'Entendi!', close: 'Fechar',
    p: [
      { h: '1. Controles', b: ['Esquerda / direita: esterçar.', 'Acelerar e freiar nos botões da direita.', 'O botão ciano é o freio de mão: um toque rápido na curva joga a traseira para fora.'] },
      { h: '2. Entre na curva rápido', b: ['Chegue com velocidade, vire forte e mantenha o acelerador.', 'A traseira solta e o carro entra de lado.', 'Sem velocidade o carro só faz a curva normal. Precisa de pelo menos ~50 km/h.'] },
      { h: '3. Segure a derrapagem', b: ['Mais acelerador = mais ângulo. Menos = o carro se endireita.', 'Se o carro for rodar, vire para o lado oposto (contra-esterço) e alivie o acelerador.', 'Soltar tudo termina o drift.'] },
      { h: '4. Marque pontos', b: ['Vale mais: ângulo grande, velocidade alta e drift longo.', 'Passe perto das faixas neon por fora da curva: bônus.', 'Emende curvas sem parar para subir o combo (até ×5). Muro tira pontos.'] },
    ],
    lbl: { left: 'esquerda', right: 'direita', brake: 'freio', gas: 'acelerar', hb: 'freio de mão', space: 'espaço', nose: 'frente do carro', path: 'para onde vai', angle: 'ângulo', more: 'mais gás', less: 'menos gás', counter: 'contra-esterço', neon: 'faixa neon', wall: 'muro', combo: 'combo', perfect: 'PERFEITO' },
  },
  en: {
    title: 'How to drift', next: 'Next', prev: 'Back', done: 'Got it!', close: 'Close',
    p: [
      { h: '1. Controls', b: ['Left / right: steer.', 'Gas and brake are the buttons on the right.', 'The cyan button is the handbrake: a quick tap mid-corner kicks the rear out.'] },
      { h: '2. Enter the corner fast', b: ['Arrive with speed, turn hard and keep the throttle down.', 'The rear lets go and the car goes in sideways.', 'Without speed the car just corners normally. You need about 50 km/h.'] },
      { h: '3. Hold the slide', b: ['More throttle = more angle. Less = the car straightens up.', 'If it is about to spin, steer the opposite way (counter-steer) and ease off the throttle.', 'Letting go of everything ends the drift.'] },
      { h: '4. Score points', b: ['Worth more: big angle, high speed, long drift.', 'Pass close to the neon strips on the outside of the corner: bonus.', 'Chain corners without stopping to build the combo (up to ×5). Hitting walls costs points.'] },
    ],
    lbl: { left: 'left', right: 'right', brake: 'brake', gas: 'gas', hb: 'handbrake', space: 'space', nose: 'car nose', path: 'where it goes', angle: 'angle', more: 'more gas', less: 'less gas', counter: 'counter-steer', neon: 'neon strip', wall: 'wall', combo: 'combo', perfect: 'PERFECT' },
  },
};

const car = (x, y, rot, c = '#ffd400', o = 1) => `<g transform="translate(${x} ${y}) rotate(${rot})" opacity="${o}"><rect x="-8" y="-14" width="16" height="28" rx="3.5" fill="${c}"/><rect x="-5.5" y="-8" width="11" height="7" rx="1.5" fill="#0b0b12"/><rect x="-9" y="-12" width="3" height="6" fill="#111"/><rect x="6" y="-12" width="3" height="6" fill="#111"/><rect x="-9" y="6" width="3" height="7" fill="#111"/><rect x="6" y="6" width="3" height="7" fill="#111"/></g>`;
const arrow = (x1, y1, x2, y2, c, w = 2.5) => { const a = Math.atan2(y2 - y1, x2 - x1), s = 6; return `<g stroke="${c}" fill="${c}" stroke-width="${w}" stroke-linecap="round"><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/><path stroke="none" d="M${x2} ${y2}L${x2 - s * Math.cos(a - 0.5)} ${y2 - s * Math.sin(a - 0.5)}L${x2 - s * Math.cos(a + 0.5)} ${y2 - s * Math.sin(a + 0.5)}z"/></g>`; };
const txt = (x, y, s, c = '#fff', size = 9, anchor = 'middle', w = 700) => `<text x="${x}" y="${y}" fill="${c}" font-size="${size}" font-weight="${w}" text-anchor="${anchor}" font-family="inherit">${s}</text>`;
const btn = (x, y, w, h, label, c, on) => `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${on ? c + '55' : 'rgba(20,20,26,.7)'}" stroke="${c}" stroke-width="2"/>${txt(x + w / 2, y + h / 2 + 4, label, c, 12)}</g>`;
const BG = '<rect width="320" height="170" fill="#12121c"/><g stroke="#2de2e6" opacity=".08">' + Array.from({ length: 9 }, (_, i) => `<line x1="${i * 40}" y1="0" x2="${i * 40}" y2="170"/>`).join('') + '</g>';

function art(i, L, touch) {
  if (i === 0) {
    const tch = `${btn(14, 90, 52, 52, '◀', '#fff')}${btn(72, 90, 52, 52, '▶', '#fff')}${btn(176, 52, 52, 36, '⤴', '#2de2e6', true)}${btn(176, 94, 52, 48, '▼', '#ff5a5a')}${btn(234, 70, 70, 72, '▲', '#ffd400')}`
      + txt(40, 82, L.left, '#bbb', 8) + txt(98, 82, L.right, '#bbb', 8) + txt(202, 44, L.hb, '#2de2e6', 8) + txt(202, 156, L.brake, '#ff5a5a', 8) + txt(269, 156, L.gas, '#ffd400', 8);
    const key = (x, y, w, l, c = '#fff') => `<rect x="${x}" y="${y}" width="${w}" height="22" rx="4" fill="#1d1d2a" stroke="${c}" stroke-width="1.5"/>${txt(x + w / 2, y + 15, l, c, 10)}`;
    const kb = `${key(236, 100, 24, '←')}${key(264, 100, 24, '↓')}${key(292, 100, 24, '→')}${key(264, 74, 24, '↑')}${key(200, 130, 108, L.space.toUpperCase(), '#2de2e6')}`;
    return touch ? tch : `${key(60, 70, 30, '←')}${key(94, 70, 30, '↓')}${key(128, 70, 30, '→')}${key(94, 44, 30, '↑', '#ffd400')}${key(60, 110, 200, L.space.toUpperCase(), '#2de2e6')}${txt(160, 154, L.hb, '#2de2e6', 10)}`;
  }
  if (i === 1) {
    return `<path d="M30 175 C30 70 80 40 310 46" fill="none" stroke="#262636" stroke-width="58" stroke-linecap="round"/><path d="M30 175 C30 70 80 40 310 46" fill="none" stroke="#ff4fa3" stroke-width="58" stroke-linecap="round" opacity=".18"/><path d="M30 175 C30 70 80 40 310 46" fill="none" stroke="#fff" stroke-width="1.5" stroke-dasharray="8 8" opacity=".5"/>`
      + car(32, 128, 0, '#ffd400', .35) + car(58, 78, 38, '#ffd400', .55) + car(132, 52, 74)
      + arrow(132, 52, 176, 40, '#ffd400') + arrow(132, 52, 160, 78, '#2de2e6')
      + txt(190, 36, L.path, '#ffd400', 9, 'start') + txt(166, 92, L.nose, '#2de2e6', 9, 'start')
      + `<path d="M152 43 A22 22 0 0 1 150 62" fill="none" stroke="#fff" stroke-width="1.5"/>` + txt(231, 118, '▲ + ' + (touch ? '◀ / ▶' : '← / →'), '#fff', 12);
  }
  if (i === 2) {
    return `<rect x="108" y="0" width="104" height="170" fill="#262636"/>` + `<line x1="110" y1="0" x2="110" y2="170" stroke="#ff4fa3" stroke-width="3"/><line x1="210" y1="0" x2="210" y2="170" stroke="#2de2e6" stroke-width="3"/>`
      + car(160, 92, -38) + arrow(160, 92, 160, 30, '#ffd400') + arrow(160, 92, 126, 50, '#2de2e6')
      + `<path d="M160 56 A36 36 0 0 0 138 62" fill="none" stroke="#fff" stroke-width="1.5"/>` + txt(138, 40, L.angle + ' 30–50°', '#fff', 8.5)
      + `<rect x="18" y="36" width="14" height="100" rx="3" fill="#1d1d2a" stroke="#ffd400"/><rect x="18" y="70" width="14" height="66" rx="3" fill="#ffd400"/>` + txt(25, 28, '▲', '#ffd400', 12) + txt(48, 60, L.more, '#ffd400', 8, 'start') + txt(48, 130, L.less, '#bbb', 8, 'start')
      + arrow(282, 112, 254, 112, '#2de2e6') + txt(262, 130, L.counter, '#2de2e6', 8.5) + txt(262, 142, touch ? '◀ / ▶' : '← / →', '#2de2e6', 11);
  }
  return `<rect x="0" y="118" width="320" height="52" fill="#262636"/><rect x="0" y="112" width="320" height="6" fill="#2de2e6"/><rect x="0" y="106" width="320" height="6" fill="#ff4fa3" opacity=".7"/>`
    + txt(36, 100, L.neon, '#2de2e6', 8.5, 'start') + `<rect x="0" y="164" width="320" height="6" fill="#c33"/>` + txt(310, 160, L.wall, '#ff7a7a', 8.5, 'end')
    + car(118, 136, 72, '#ffd400', .35) + car(176, 134, 64, '#ffd400', .6) + car(234, 128, 56)
    + `<g><text x="160" y="56" fill="#ffd400" font-size="28" font-weight="800" text-anchor="middle" font-family="inherit" stroke="#000" stroke-width="3" paint-order="stroke">+1.280</text></g>`
    + txt(160, 76, L.perfect + ' · ' + L.combo + ' ×3', '#2de2e6', 11) + arrow(234, 108, 214, 66, '#ffffff66', 1.5);
}

export function createDriftGuide({ el, onClose }) {
  let page = 0, onDone = null;
  const touch = () => document.body.classList.contains('touch');
  function render() {
    const T = TXT[getLang()] || TXT.pt, p = T.p[page], last = page === T.p.length - 1;
    el.querySelector('.card').innerHTML = `
      <h2>${T.title}</h2>
      <div class="gart"><svg viewBox="0 0 320 170" role="img" aria-label="${p.h}">${BG}${art(page, T.lbl, touch())}</svg></div>
      <h3>${p.h}</h3>
      <ul>${p.b.map((x) => `<li>${x}</li>`).join('')}</ul>
      <div class="gdots">${T.p.map((_, i) => `<i class="${i === page ? 'on' : ''}"></i>`).join('')}</div>
      <div class="gbtn"><button class="btn" data-g="prev" ${page ? '' : 'disabled'}>${T.prev}</button><button class="btn primary" data-g="${last ? 'done' : 'next'}">${last ? T.done : T.next}</button></div>
      <button class="gx" data-g="done" aria-label="${T.close}">✕</button>`;
  }
  el.addEventListener('click', (e) => {
    const a = e.target.closest('[data-g]')?.dataset.g;
    if (!a) return;
    if (a === 'next') { page++; render(); } else if (a === 'prev') { page--; render(); } else { api.close(); }
  });
  const api = {
    open(done) { page = 0; onDone = done || null; render(); el.classList.remove('hidden'); },
    close() { el.classList.add('hidden'); onClose?.(); const d = onDone; onDone = null; d?.(); },
    get isOpen() { return !el.classList.contains('hidden'); },
  };
  return api;
}

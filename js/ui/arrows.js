// Flechas del combate visual (estilo MTG Arena): una capa SVG encima de la mesa que une cada atacante
// con su objetivo (naranja) y cada bloqueador con su atacante (azul). Solo dibuja: qué flechas hay lo
// decide game.js con setArrowSource(). Se vuelven a dibujar tras cada render y al hacer scroll o girar.

const NS = 'http://www.w3.org/2000/svg';
let source = () => [];
let svg = null;
let raf = 0;
let shown = new Set(); // flechas ya dibujadas: solo se anima la entrada de las nuevas

export function setArrowSource(fn) {
  source = fn;
  refreshArrows();
}

export function refreshArrows() {
  if (raf) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    draw();
  });
}
addEventListener('resize', refreshArrows);
document.addEventListener('scroll', refreshArrows, true);

function layer() {
  if (svg?.isConnected) return svg;
  svg = document.createElementNS(NS, 'svg');
  svg.id = 'fxArrows';
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `<defs>${['att', 'blk', 'plan'].map((k) => `<marker id="ah-${k}" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4.2" markerHeight="4.2" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" class="ah-${k}"/></marker>`).join('')}</defs><g></g>`;
  document.body.appendChild(svg);
  return svg;
}

// Punto de un elemento visible: el centro, pero solo si se ve dentro de su caja con scroll (la mesa)
function anchor(el) {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  let cx = r.left + r.width / 2;
  let cy = r.top + r.height / 2;
  // Retrato de un jugador fuera de la fila visible (con muchos jugadores la fila se desplaza):
  // la flecha apunta al borde de la fila, del lado donde está
  const row = el.closest('.players');
  if (row) {
    const b = row.getBoundingClientRect();
    if (cx < b.left + 12 || cx > b.right - 12) {
      cx = Math.min(Math.max(cx, b.left + 12), b.right - 12);
      return { x: cx, y: Math.min(Math.max(cy, b.top), b.bottom), r: { width: 24, height: 24 } };
    }
    return { x: cx, y: cy, r };
  }
  const box = el.closest('.board, .incoming');
  if (box) {
    const b = box.getBoundingClientRect();
    if (cy < b.top || cy > b.bottom || cx < b.left || cx > b.right) return null;
  }
  return { x: cx, y: cy, r };
}

function draw() {
  const list = (() => {
    try {
      return source() || [];
    } catch (e) {
      console.warn('Flechas del combate', e);
      return [];
    }
  })();
  if (!list.length && !svg) return;
  const g = layer().querySelector('g');
  const now = new Set();
  const out = [];
  for (const a of list) {
    const p = anchor(a.from);
    const q = anchor(a.to);
    if (!p || !q) continue;
    // Sale del borde de la carta hacia el objetivo y acaba un poco antes de su centro
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const len = Math.hypot(dx, dy);
    if (len < 24) continue;
    const ux = dx / len;
    const uy = dy / len;
    const startOff = Math.min(p.r.height, p.r.width) * 0.35;
    const endOff = Math.min(q.r.height, q.r.width) * 0.3 + 6;
    const x1 = p.x + ux * startOff;
    const y1 = p.y + uy * startOff;
    const x2 = q.x - ux * endOff;
    const y2 = q.y - uy * endOff;
    // Curva suave hacia un lado, como un arco
    const bend = Math.min(60, len * 0.18);
    const cx = (x1 + x2) / 2 - uy * bend;
    const cy = (y1 + y2) / 2 + ux * bend;
    const key = `${a.kind}:${a.key}`;
    now.add(key);
    out.push(`<path class="arr ${a.kind} ${shown.has(key) ? '' : 'new'}" d="M${x1.toFixed(1)} ${y1.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}" marker-end="url(#ah-${a.kind})"/>`);
  }
  g.innerHTML = out.join('');
  // Animación de entrada: la flecha se «dibuja» desde la carta
  for (const path of g.querySelectorAll('path.new')) {
    const L = path.getTotalLength();
    path.style.setProperty('--len', L.toFixed(0));
  }
  shown = now;
}

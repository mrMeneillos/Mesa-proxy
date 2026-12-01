// Color de cada jugador: el reverso de sus cartas y el borde de su ficha. Lo asigna el anfitrión al entrar cada uno
// en la sala (por orden de asiento: el primer color libre) y viaja en el estado de la sala, así que todos ven el
// mismo color para el mismo jugador.
// Seis colores que se distinguen bien: además del tono cambian de luminosidad y cada uno lleva su símbolo (para
// quien no distingue bien los colores). Todos son claros sobre el reverso oscuro y sobre la mesa.
export const PALETTE = [
  { name: 'Azul', c: '#4d94ff', sym: '●' },
  { name: 'Rojo', c: '#ff5a52', sym: '▲' },
  { name: 'Verde', c: '#35d07a', sym: '◆' },
  { name: 'Ámbar', c: '#ffc23d', sym: '■' },
  { name: 'Violeta', c: '#c18cff', sym: '★' },
  { name: 'Cian', c: '#3ee0f0', sym: '✚' },
];

// Primer color que no usa nadie (con más de seis jugadores, se repiten por orden)
export function freeColor(used) {
  const u = new Set(used.filter((x) => Number.isInteger(x)));
  for (let i = 0; i < PALETTE.length; i++) if (!u.has(i)) return i;
  return u.size % PALETTE.length;
}

export const colorIndex = (i) => (Number.isInteger(i) ? ((i % PALETTE.length) + PALETTE.length) % PALETTE.length : 0);

// Contraste WCAG entre dos colores #rrggbb (para las pruebas)
export function contrast(a, b) {
  const lum = (hex) => {
    const [r, g, b2] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b2;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

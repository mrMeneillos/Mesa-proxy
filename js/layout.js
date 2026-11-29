// Cómo se coloca la mesa según el tamaño de la pantalla.
//   tall:  móvil en vertical; todo en una columna (como siempre).
//   wide:  móvil en horizontal; tres columnas y un campo de batalla a la vista.
//   split: PC o tableta en horizontal; tres columnas y tu campo y el del rival a la vez.
export const SPLIT_MIN_H = 560;

export function layoutFor(w, h) {
  // Ventanas casi cuadradas o estrechas se quedan con el diseño de móvil
  if (w < 640 || w <= h * 1.05) return 'tall';
  return h >= SPLIT_MIN_H ? 'split' : 'wide';
}

// Rival que se ve arriba en «split»: el que has tocado o, si no, el siguiente en la mesa que sigue jugando
export function shownOpponent(players, me, viewPid) {
  const others = players.filter((p) => p.id !== me);
  if (!others.length) return null;
  const picked = others.find((p) => p.id === viewPid);
  if (picked) return picked.id;
  const i = players.findIndex((p) => p.id === me);
  const after = i < 0 ? others : [...players.slice(i + 1), ...players.slice(0, i)];
  return (after.find((p) => !p.out) || after[0]).id;
}

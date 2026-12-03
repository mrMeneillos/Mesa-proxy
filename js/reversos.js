// Reversos de carta personalizados: los diseños incluidos (hechos con CSS, ninguno es el dorso oficial de Magic) y la
// limpieza del mensaje que viaja por la red. El reverso es el MISMO para todas las cartas de un jugador (nunca por
// carta: eso revelaría qué carta es) y el mensaje no lleva datos de ninguna carta. Sin DOM, para probarlo con node.
export const BACK_DESIGNS = [
  { id: 'runas', name: 'Runas' },
  { id: 'estrellas', name: 'Noche estrellada' },
  { id: 'escamas', name: 'Escamas' },
  { id: 'vidriera', name: 'Vidriera' },
  { id: 'bosque', name: 'Bosque' },
];
export const BACK_MAX_CHARS = 110000; // una imagen WebP de unos 60 KB en base64, con margen

// { k: 'd', id } (diseño incluido) o { k: 'img', data } (imagen subida, en WebP o JPEG); cualquier otra cosa: el color
export function cleanBack(b) {
  if (!b || typeof b !== 'object') return null;
  if (b.k === 'd' && BACK_DESIGNS.some((x) => x.id === b.id)) return { k: 'd', id: b.id };
  if (b.k === 'img' && typeof b.data === 'string' && b.data.length <= BACK_MAX_CHARS && /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(b.data)) return { k: 'img', data: b.data };
  return null;
}

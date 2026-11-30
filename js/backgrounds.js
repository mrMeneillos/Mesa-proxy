// Fondos de la mesa: una imagen distinta en cada partida, elegida por el anfitrión (todos ven la misma).
// Son imágenes de fantasía guardadas en img/mesa/. pos: qué parte se ve cuando la pantalla
// recorta la imagen (móvil en vertical). dim: cuánto se oscurece para que las cartas se lean bien.
// author y link: crédito a quien la hizo. Se ve en el menú de la partida y en Ayuda → Créditos de los fondos.
// Si no se sabe, se dice, y su autor puede avisar en GitHub (REPO_ISSUES) para poner su nombre o quitarla.

export const REPO_ISSUES = 'https://github.com/mrMeneillos/Mesa-proxy/issues';
const SIGNED = 'autor sin identificar (firmada en la imagen)';

export const BACKGROUNDS = [
  { id: 'dragon-nieve', name: 'Dragón en la ventisca', pos: '42% 50%', dim: 0.68, author: 'Sandara', link: 'https://www.deviantart.com/sandara' },
  { id: 'cascada', name: 'Cascada de los ciervos', pos: '56% 50%', dim: 0.45 },
  { id: 'catedral', name: 'Catedral de los cuervos', pos: '52% 50%', dim: 0.55 },
  { id: 'cthulhu-ciudad', name: 'Cthulhu sobre la ciudad', pos: '35% 50%', dim: 0.62, author: SIGNED },
  { id: 'dragon-azul', name: 'Dragón de luz azul', pos: '52% 50%', dim: 0.6 },
  { id: 'cthulhu', name: 'Cthulhu en las profundidades', pos: '47% 50%', dim: 0.58 },
  { id: 'nebulosa', name: 'Nebulosa', pos: '50% 50%', dim: 0.62 },
  { id: 'cueva', name: 'Cueva de cristales', pos: '50% 50%', dim: 0.5, author: SIGNED },
  { id: 'dragon-rojo', name: 'Dragón rojo y héroes', pos: '52% 50%', dim: 0.64, author: 'Wizards of the Coast (Dungeons & Dragons)' },
  { id: 'arbol-ciudad', name: 'Ciudad del gran árbol', pos: '50% 50%', dim: 0.72 },
  { id: 'energia', name: 'Estallido de energía', pos: '50% 50%', dim: 0.7 },
];

// Texto del autor de un fondo
export const bgAuthor = (b) => b.author || 'autor sin identificar';

export const bgById = (id) => BACKGROUNDS.find((b) => b.id === id) || BACKGROUNDS[0];

// Un fondo al azar que no sea el de la partida anterior
export function pickBackground(lastId, rnd = Math.random) {
  const opts = BACKGROUNDS.filter((b) => b.id !== lastId);
  return opts[Math.floor(rnd() * opts.length)].id;
}

// Dirección completa de la imagen (completa para que el CSS no la busque en otra carpeta)
export const bgUrl = (b) => new URL(`img/mesa/${b.id}.webp`, location.href).href;

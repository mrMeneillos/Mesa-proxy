// Fondos de la mesa: una imagen distinta en cada partida, elegida por el anfitrión (todos ven la misma).
// Todas son de uso libre: cuadros y grabados antiguos en dominio público y fotos de la NASA,
// sacados de Wikimedia Commons (file: nombre del archivo allí). Están en img/mesa/.
// pos: qué parte se ve cuando la pantalla recorta la imagen (móvil en vertical).
// dim: cuánto se oscurece para que las cartas se lean bien.

export const BACKGROUNDS = [
  { id: 'dragon-heroe', name: 'Dobrynia contra el dragón de siete cabezas', author: 'Víktor Vasnetsov (1918)', file: 'Zmei_Gorinich_(colour_fixed).jpg', pos: '50% 50%', dim: 0.6 },
  { id: 'san-jorge', name: 'San Jorge y el dragón', author: 'Paolo Uccello (h. 1470)', file: 'Saint_George_and_the_Dragon_by_Paolo_Uccello_(London)_01.jpg', pos: '42% 50%', dim: 0.58 },
  { id: 'leviatan', name: 'La destrucción del Leviatán', author: 'Gustave Doré (1865)', file: 'Destruction_of_Leviathan.png', pos: '50% 50%', dim: 0.62 },
  { id: 'pandemonium', name: 'Pandemónium', author: 'John Martin (1841)', file: 'John_Martin_Le_Pandemonium_Louvre.JPG', pos: '55% 50%', dim: 0.5 },
  { id: 'abadia', name: 'Abadía en el robledal', author: 'Caspar David Friedrich (1810)', file: 'Caspar_David_Friedrich_-_Abtei_im_Eichwald_-_Google_Art_Project.jpg', pos: '50% 50%', dim: 0.5 },
  { id: 'mar-hielo', name: 'El mar de hielo', author: 'Caspar David Friedrich (1824)', file: 'Caspar_David_Friedrich_-_Das_Eismeer_-_Hamburger_Kunsthalle_-_02.jpg', pos: '48% 50%', dim: 0.66 },
  { id: 'cascada', name: 'Cascadas de Kaaterskill', author: 'Thomas Cole (1826)', file: 'Cole_Thomas_Kaaterskill_Falls_1826.jpg', pos: '30% 50%', dim: 0.55 },
  { id: 'gruta', name: 'Gruta al atardecer', author: 'Joseph Wright of Derby (h. 1780)', file: 'Joseph_Wright_of_Derby_-_A_Grotto_in_the_Gulf_of_Salerno,_Sunset_-_Google_Art_Project.jpg', pos: '62% 50%', dim: 0.52 },
  { id: 'copa-titan', name: 'La copa del titán', author: 'Thomas Cole (1833)', file: "The_Titan's_Goblet_MET_DP-12799-001.jpg", pos: '60% 50%', dim: 0.6 },
  { id: 'nebulosa', name: 'Acantilados cósmicos', author: 'NASA, ESA, CSA y STScI (telescopio Webb)', file: 'NASA’s_Webb_Reveals_Cosmic_Cliffs,_Glittering_Landscape_of_Star_Birth.jpg', pos: '50% 50%', dim: 0.62 },
  { id: 'estallido', name: 'Nebulosa del Cangrejo', author: 'NASA y ESA (telescopio Hubble)', file: 'Crab_Nebula.jpg', pos: '50% 50%', dim: 0.66 },
];

export const bgById = (id) => BACKGROUNDS.find((b) => b.id === id) || BACKGROUNDS[0];

// Un fondo al azar que no sea el de la partida anterior
export function pickBackground(lastId, rnd = Math.random) {
  const opts = BACKGROUNDS.filter((b) => b.id !== lastId);
  return opts[Math.floor(rnd() * opts.length)].id;
}

// Dirección completa de la imagen (completa para que el CSS no la busque en otra carpeta)
export const bgUrl = (b) => new URL(`img/mesa/${b.id}.webp`, location.href).href;

// Página de la imagen en Wikimedia Commons (autor, fecha y licencia)
export const bgPage = (b) => `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(b.file)}`;

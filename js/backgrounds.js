// Fondos de la mesa: una foto distinta en cada partida, elegida por el anfitrión (todos ven la misma).
// Fotos de Unsplash con la licencia de Unsplash: uso gratuito, también sin atribución. Aun así,
// en el menú de la partida se muestra el autor. Temática de fantasía: dragones, castillos,
// caballeros y brujas. dim: cuánto se oscurece la foto para que las cartas se lean bien.

export const BACKGROUNDS = [
  { id: 'dragon-sol', name: 'Dragón contra el sol', photo: '1752339743600-8227a6cf7321', author: 'Maxim Tolchinskiy', page: 'WCUfzVs_6OY', dim: 0.62 },
  { id: 'dragon-luces', name: 'Dragón de luces', photo: '1767946324671-83f8010303a3', author: 'note thanun', page: 'T1H8u2gPtJw', dim: 0.55 },
  { id: 'dragon-madera', name: 'Dragón de madera', photo: '1712704342777-cd011380df94', author: 'Neil Daftary', page: 'l6VvNMhe9Ns', dim: 0.64 },
  { id: 'dragon-fuego', name: 'Dragón de fuego', photo: '1730430623477-735b34d3a854', author: 'Chris Linnett', page: 'rUReeBiTgyY', dim: 0.6 },
  { id: 'castillo-niebla', name: 'Castillo entre la niebla', photo: '1746950642233-088f4d301baa', author: 'Maik Winnecke', page: 'bKa4qlBzpZ4', dim: 0.68 },
  { id: 'torre-bruma', name: 'Torre entre la bruma', photo: '1567177729328-d8ce1beef8f0', author: 'Daniela Turcanu', page: 'zXOXzOtqb_s', dim: 0.64 },
  { id: 'castillo-nieve', name: 'Castillo de cuento nevado', photo: '1767528137321-870256e722b2', author: 'Kevin Woblick', page: 'dw9NVTzGqB8', dim: 0.66 },
  { id: 'castillo-noche', name: 'Castillo al anochecer', photo: '1754399877291-b54b10fad155', author: 'Zuoranyi', page: 'zsLhReTaRP8', dim: 0.58 },
  { id: 'armadura', name: 'Armadura de caballero', photo: '1784720528927-eae7c13fd7ae', author: 'martin lea', page: 'UPx773TBluo', dim: 0.58 },
  { id: 'caballero', name: 'Caballero de madera', photo: '1755411392183-69d3b40e661c', author: 'Bernardine Cantwell', page: 'PthekNjPbU8', dim: 0.64 },
  { id: 'bruja', name: 'Bruja en la nieve', photo: '1644430262498-afac0ee30990', author: 'Ksenia Yakovleva', page: 'StA1dXHqXr4', dim: 0.6 },
  { id: 'ruinas-niebla', name: 'Ruinas entre la niebla', photo: '1641223861461-6d6475d8e325', author: 'Jessica Burnett', page: 'AZZAARa_wsQ', dim: 0.45 },
];

export const bgById = (id) => BACKGROUNDS.find((b) => b.id === id) || BACKGROUNDS[0];

// Un fondo al azar que no sea el de la partida anterior
export function pickBackground(lastId, rnd = Math.random) {
  const opts = BACKGROUNDS.filter((b) => b.id !== lastId);
  return opts[Math.floor(rnd() * opts.length)].id;
}

// Dirección de la foto, recortada a la forma de la pantalla (vertical en el móvil)
export function bgUrl(b, portrait = true) {
  const size = portrait ? 'w=900&h=1600' : 'w=1600&h=900';
  return `https://images.unsplash.com/photo-${b.photo}?${size}&fit=crop&q=60&auto=format`;
}

export const bgPage = (b) => `https://unsplash.com/photos/${b.page}`;

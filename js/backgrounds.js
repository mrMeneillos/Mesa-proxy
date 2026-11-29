// Fondos de la mesa: una foto distinta en cada partida, elegida por el anfitrión (todos ven la misma).
// Fotos de Unsplash con la licencia de Unsplash: uso gratuito, también sin atribución. Aun así,
// en el menú de la partida se muestra el autor. Temática de fantasía: dragones, castillos,
// caballeros y brujas. dim: cuánto se oscurece la foto para que las cartas se lean bien.

export const BACKGROUNDS = [
  { id: 'dragon-sol', name: 'Dragón contra el sol', photo: '1752339743600-8227a6cf7321', author: 'Maxim Tolchinskiy', page: 'WCUfzVs_6OY', dim: 0.55 },
  { id: 'caballero-dragon', name: 'Caballero a lomos de un dragón', photo: '1529981188441-8a2e6fe30103', author: 'Jack B', page: 'hRwrvvZHk70', dim: 0.62 },
  { id: 'dragon-negro', name: 'Dragón negro y oro', photo: '1604624113787-53ef29da5841', author: 'Sergio Camalich', page: 'Hw7tNYLN_io', dim: 0.56 },
  { id: 'dragon-oro', name: 'Dragón dorado', photo: '1596583164564-5d6e7a9e0c68', author: 'Brett Garwood', page: 'uvvvKneSp_U', dim: 0.66 },
  { id: 'castillo-niebla', name: 'Castillo entre la niebla', photo: '1746950642233-088f4d301baa', author: 'Maik Winnecke', page: 'bKa4qlBzpZ4', dim: 0.62 },
  { id: 'castillo-bosque', name: 'Castillo en el bosque', photo: '1567177729328-d8ce1beef8f0', author: 'Daniela Turcanu', page: 'zXOXzOtqb_s', dim: 0.62 },
  { id: 'castillo-nieve', name: 'Castillo de cuento nevado', photo: '1767528137321-870256e722b2', author: 'Kevin Woblick', page: 'dw9NVTzGqB8', dim: 0.66 },
  { id: 'castillo-noche', name: 'Castillo al anochecer', photo: '1754399877291-b54b10fad155', author: 'Zuoranyi', page: 'zsLhReTaRP8', dim: 0.58 },
  { id: 'armadura', name: 'Armadura de caballero', photo: '1784720528927-eae7c13fd7ae', author: 'martin lea', page: 'UPx773TBluo', dim: 0.6 },
  { id: 'caballero', name: 'Caballero de piedra', photo: '1755411392183-69d3b40e661c', author: 'Bernardine Cantwell', page: 'PthekNjPbU8', dim: 0.64 },
  { id: 'bruja', name: 'Bruja en la nieve', photo: '1644430262498-afac0ee30990', author: 'Ksenia Yakovleva', page: 'StA1dXHqXr4', dim: 0.6 },
  { id: 'ruinas-niebla', name: 'Ruinas entre la niebla', photo: '1641223861461-6d6475d8e325', author: 'Jessica Burnett', page: 'AZZAARa_wsQ', dim: 0.6 },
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

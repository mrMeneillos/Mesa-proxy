// Fondos de la mesa: una foto distinta en cada partida, elegida por el anfitrión (todos ven la misma).
// Fotos de Unsplash con la licencia de Unsplash: uso gratuito, también sin atribución. Aun así,
// en el menú de la partida se muestra el autor. Inspiradas en las cinco tierras básicas y en
// escenarios de fantasía. dim: cuánto se oscurece la foto para que las cartas se lean bien.

export const BACKGROUNDS = [
  { id: 'bosque', name: 'Bosque antiguo', photo: '1760705186476-f99676a9d8c9', author: 'Martin Katler', page: 'x7D2959S-cc', dim: 0.6 },
  { id: 'isla', name: 'Acantilados de Islandia', photo: '1447522996537-6cfa03193770', author: 'Gian-Reto Tarnutzer', page: 'eTE_LlOhmMg', dim: 0.62 },
  { id: 'pantano', name: 'Pantano de Luisiana', photo: '1767468200552-a106b3a1b6f2', author: 'Sasha Matveeva', page: 'FJBmvR0cJ4I', dim: 0.66 },
  { id: 'montana', name: 'Volcán en erupción', photo: '1582721478779-0ae163c05a60', author: 'USGS', page: 'WQ5HOvrDZ6Y', dim: 0.58 },
  { id: 'llanura', name: 'Pradera dorada', photo: '1475656106224-d72c2ab53e8d', author: 'Mike Erskine', page: '-rSka4Bw-EU', dim: 0.62 },
  { id: 'castillo', name: 'Castillo de Eltz', photo: '1518709268805-4e9042af9f23', author: 'Tim Rebkavets', page: 'B5PNmw5XSpk', dim: 0.68 },
  { id: 'estrellas', name: 'Noche en los Dolomitas', photo: '1764366795867-a0e7fcbf791e', author: 'Marek Piwnicki', page: 'ktllNfb9cBs', dim: 0.45 },
  { id: 'ruinas', name: 'Templo de Tikal', photo: '1555566922-aa65db398b62', author: 'Aaron Thomas', page: 'L-DugFVqGFs', dim: 0.66 },
  { id: 'aurora', name: 'Aurora boreal', photo: '1483086431886-3590a88317fe', author: 'Vincent Guth', page: 'uhoILl3HUZM', dim: 0.5 },
  { id: 'hielo', name: 'Cueva de hielo', photo: '1682696936116-126db8e073d7', author: 'Paulius Dragunas', page: 'B58imH8nRHA', dim: 0.66 },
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

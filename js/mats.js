// Tapetes del campo de batalla: los fondos que ya trae la app (img/mesa/), uno por jugador, dentro del plano 3D.
// Cada jugador elige en Ajustes: «random» (al azar, por defecto), uno de los incluidos (su id) o «upload» (una
// imagen suya, que solo ve él: se guarda en su móvil y no viaja por la red; los demás ven uno incluido al azar).
// El anfitrión resuelve la elección al empezar la partida y la manda como id, así todos ven el mismo.
import { BACKGROUNDS } from './backgrounds.js';

export const MATS = BACKGROUNDS.map((b) => ({ id: b.id, name: b.name, pos: b.pos }));
export const isMat = (id) => MATS.some((m) => m.id === id);
export const matById = (id) => MATS.find((m) => m.id === id) || null;

// El tapete de un jugador: el incluido que eligió o, si no (al azar o una imagen suya), uno incluido al azar
export function resolveMat(pref, rnd = Math.random) {
  if (isMat(pref)) return pref;
  return MATS[Math.floor(rnd() * MATS.length) % MATS.length].id;
}

// Dirección de la imagen de un tapete incluido (completa, para que el CSS no la busque en otra carpeta)
export const matUrl = (id) => (isMat(id) ? new URL(`img/mesa/${id}.webp`, location.href).href : '');

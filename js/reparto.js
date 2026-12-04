// Reparto del daño de combate entre varios bloqueadores (reglas actuales: sin «orden de asignación de daño»).
// Lo usan el motor (js/engine.js: «Repartir automático» y avisos) y el panel «Repartir daño» (js/ui/reparto.js).
// Sin DOM: se prueba en Node (tests/reparto.test.js).
//
// Una fila: { c: iid, t: resistencia, dmg: daño ya marcado, lethal }. Con toque mortal, 1 punto es letal.

// Daño letal para un bloqueador, contando el daño que ya tiene marcado
export function lethalOf(t, dmg = 0, deathtouch = false) {
  if (deathtouch) return 1;
  const n = parseInt(t, 10);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, n - (dmg || 0));
}

// «Repartir automático»: daño letal a cada bloqueador en el orden en que aparecen; lo que sobre, al último (o al
// defensor si arrolla). Devuelve { c: { iid: n }, def: n }.
export function autoSplit(power, rows, trample = false) {
  let left = Math.max(0, power | 0);
  const c = {};
  rows.forEach((r, k) => {
    const give = k === rows.length - 1 && !trample ? left : Math.min(left, r.lethal);
    c[r.c] = give;
    left -= give;
  });
  return { c, def: trample ? left : 0 };
}

export const splitTotal = (plan) => Object.values(plan?.c || {}).reduce((s, n) => s + (n | 0), 0) + ((plan?.def | 0) || 0);

// Avisos (no bloquean: las reglas se avisan): totales que no cuadran y arrollar sin letal a todos
export function splitWarnings(power, rows, plan, trample = false) {
  const out = [];
  const tot = splitTotal(plan);
  if (tot < power) out.push(`Faltan ${power - tot} punto${power - tot === 1 ? '' : 's'} por asignar`);
  if (tot > power) out.push(`Sobran ${tot - power} punto${tot - power === 1 ? '' : 's'}: la fuerza es ${power}`);
  if (trample && (plan?.def | 0) > 0 && rows.some((r) => (plan.c?.[r.c] | 0) < r.lethal)) out.push('Con arrollar, antes de dañar al defensor hay que asignar daño letal a todos los bloqueadores');
  return out;
}

// Deja el reparto en números enteros entre 0 y 99, solo para las filas que existen
export function cleanPlan(rows, a = {}, trample = false) {
  const n = (x) => Math.max(0, Math.min(99, parseInt(x, 10) || 0));
  const c = {};
  for (const r of rows) c[r.c] = n(a.c?.[r.c]);
  return { c, def: trample ? n(a.def) : 0 };
}

// Modo aprendiz: textos que explican la partida a quien está empezando.
// Todo es puro (sin pantalla): la interfaz (ui/game.js) reúne los datos de la mesa que ve el jugador
// y aquí se convierten en consejos. Solo usa lo que ese jugador ya puede ver.
import { face, typeOf } from './cardinfo.js';

// Qué pasa en cada paso del turno: mine, si es tu turno; theirs, si es el de otro jugador
export const PHASE_HELP = {
  untap: { mine: 'Se enderezan tus cartas giradas. La app lo hace sola.', theirs: 'Se enderezan sus cartas giradas.' },
  upkeep: { mine: 'Mantenimiento: aquí se disparan las cartas que dicen «al comienzo de tu mantenimiento». Casi nunca hay que hacer nada.', theirs: 'Su mantenimiento: se disparan sus cartas de «al comienzo de tu mantenimiento».' },
  draw: { mine: 'Robas una carta. La app la roba sola.', theirs: 'Roba su carta del turno.' },
  main1: { mine: 'Fase principal: el momento de jugar una tierra y lanzar criaturas, conjuros y el resto de cartas.', theirs: 'Su fase principal: juega tierras y lanza hechizos.' },
  combat: { mine: 'Inicio de combate: lo siguiente es elegir quién ataca.', theirs: 'Va a empezar su combate.' },
  attack: { mine: 'Declarar atacantes: elige qué criaturas atacan. Al atacar se giran (salvo las que tienen vigilancia).', theirs: 'Está eligiendo con qué criaturas te ataca.' },
  block: { mine: 'Declarar bloqueadores: tus rivales eligen con qué criaturas bloquean a tus atacantes.', theirs: 'Los atacados eligen con qué criaturas bloquean.' },
  damage: { mine: 'Daño de combate: las criaturas se hacen daño. Las que nadie bloquea dañan al jugador atacado.', theirs: 'Daño de combate: las criaturas se hacen daño.' },
  endcombat: { mine: 'Fin de combate.', theirs: 'Fin de su combate.' },
  main2: { mine: 'Segunda fase principal: si aún no jugaste tierra o te sobra maná, aprovecha. Es buen momento para lanzar criaturas después de atacar.', theirs: 'Su segunda fase principal: puede jugar tierras y lanzar hechizos.' },
  end: { mine: 'Paso final: se disparan las cartas de «al comienzo del paso final». Después acaba tu turno.', theirs: 'Su paso final: su turno está a punto de acabar.' },
  cleanup: { mine: 'Limpieza: si tienes más de 7 cartas en la mano, te descartas. Se borra el daño de las criaturas.', theirs: 'Limpieza: se borra el daño de las criaturas.' },
};

// Palabras clave más habituales (en inglés y en minúsculas, como las da Scryfall)
export const KW_HELP = {
  flying: ['Volar', 'Solo la pueden bloquear criaturas con volar o alcance.'],
  reach: ['Alcance', 'Puede bloquear criaturas con volar.'],
  trample: ['Arrollar', 'Si la bloquean, el daño que sobra después de matar al bloqueador pasa al jugador.'],
  'first strike': ['Dañar primero', 'Hace su daño de combate antes que las criaturas sin esta habilidad.'],
  'double strike': ['Dañar dos veces', 'Hace daño de combate dos veces: primero y luego con las demás.'],
  deathtouch: ['Toque mortal', 'Cualquier daño que haga a una criatura la destruye.'],
  lifelink: ['Vínculo vital', 'Cuando hace daño, su controlador gana esa cantidad de vidas.'],
  menace: ['Amenaza', 'Hace falta bloquearla con dos o más criaturas.'],
  vigilance: ['Vigilancia', 'Atacar no la gira: puede atacar y luego seguir defendiendo.'],
  indestructible: ['Indestructible', 'El daño y los efectos que «destruyen» no la mandan al cementerio.'],
  haste: ['Prisa', 'Puede atacar y girarse el mismo turno en que llega (no tiene mareo de invocación).'],
  hexproof: ['Antimaleficio', 'Tus rivales no pueden elegirla como objetivo de sus hechizos y habilidades.'],
  shroud: ['Velo', 'Nadie puede elegirla como objetivo, ni siquiera tú.'],
  defender: ['Defensor', 'No puede atacar; solo bloquear.'],
  ward: ['Guarda', 'Si un rival la elige como objetivo, tiene que pagar un coste extra o se contrarresta.'],
  flash: ['Destello', 'Se puede lanzar en cualquier momento, como un instantáneo, también en el turno rival.'],
  infect: ['Infectar', 'Hace daño en forma de contadores −1/−1 a las criaturas y de veneno a los jugadores (con 10 se pierde).'],
  wither: ['Marchitar', 'El daño que hace a criaturas es en forma de contadores −1/−1.'],
  toxic: ['Tóxico', 'Al hacer daño de combate a un jugador, le da contadores de veneno.'],
  prowess: ['Destreza', 'Cada vez que lanzas un hechizo que no es criatura, gana +1/+1 hasta el final del turno.'],
  scry: ['Adivinar', 'Miras las primeras cartas de tu biblioteca y eliges cuáles dejas arriba y cuáles mandas al fondo.'],
  surveil: ['Vigilar', 'Miras las primeras cartas de tu biblioteca y eliges cuáles van al cementerio.'],
  mill: ['Moler', 'Pones las primeras cartas de la biblioteca en el cementerio.'],
  equip: ['Equipar', 'Pagando ese coste, anexas el equipo a una criatura tuya. Solo cuando podrías lanzar un conjuro.'],
  enchant: ['Encantar', 'El aura se anexa a lo que dice al lanzarla.'],
  kicker: ['Estímulo', 'Puedes pagar un coste extra al lanzarla para que haga algo más.'],
  flashback: ['Retrospectiva', 'Se puede lanzar otra vez desde el cementerio pagando ese coste; luego se exilia.'],
  cycling: ['Ciclo', 'Pagando ese coste, la descartas y robas una carta.'],
  convoke: ['Convocar', 'Tus criaturas pueden ayudar a pagarla: cada una que giras paga {1} o un maná de su color.'],
  protection: ['Protección', 'No la pueden bloquear, elegir como objetivo, encantar ni hacerle daño las cosas de lo que indica.'],
  fear: ['Miedo', 'Solo la pueden bloquear criaturas negras o artefactos.'],
  intimidate: ['Intimidar', 'Solo la pueden bloquear artefactos o criaturas que compartan un color con ella.'],
  skulk: ['Merodear', 'No la pueden bloquear criaturas con más fuerza que ella.'],
  shadow: ['Sombra', 'Solo bloquea y la bloquean criaturas con sombra.'],
};

// Tipos de carta y qué hacen
export const TYPE_HELP = [
  ['Land', 'Tierra', 'Se juega gratis, una por turno, en tu fase principal. Se gira para dar maná con el que pagar el resto de cartas.'],
  ['Creature', 'Criatura', 'Se queda en el campo y puede atacar y bloquear. El primer número es su fuerza (el daño que hace) y el segundo su resistencia (el daño que aguanta). El turno en que llega no puede atacar: tiene mareo de invocación.'],
  ['Instant', 'Instantáneo', 'Hace su efecto y va al cementerio. Se puede lanzar en cualquier momento, también en el turno de otro jugador o en respuesta a algo.'],
  ['Sorcery', 'Conjuro', 'Hace su efecto y va al cementerio. Solo se lanza en tu fase principal y con la pila vacía.'],
  ['Artifact', 'Artefacto', 'Un objeto que se queda en el campo. Se lanza en tu fase principal.'],
  ['Enchantment', 'Encantamiento', 'Un efecto mágico que se queda en el campo. Se lanza en tu fase principal.'],
  ['Planeswalker', 'Planeswalker', 'Un aliado poderoso con contadores de lealtad. Una vez por turno, en tu fase principal, puedes usar una de sus habilidades. Los rivales pueden atacarlo.'],
  ['Battle', 'Batalla', 'Se queda en el campo y hay que atacarla para derrotarla y conseguir su otra cara.'],
  ['Aura', 'Aura', 'Encantamiento que se anexa a otra carta y la cambia. Si esa carta se va, el aura va al cementerio.'],
  ['Equipment', 'Equipo', 'Artefacto que se anexa a una criatura tuya pagando su coste de equipar.'],
  ['Legendary', 'Legendaria', 'Solo puedes tener una con el mismo nombre en el campo.'],
];

// Qué es una carta y qué significan sus palabras clave. extraKw: las que tiene ahora por otros efectos.
export function cardHelp(d, i = 0, extraKw = []) {
  if (!d) return { types: [], kws: [] };
  const t = typeOf(d, i);
  const types = TYPE_HELP.filter(([k]) => new RegExp(`\\b${k}\\b`).test(t)).map(([, name, text]) => ({ name, text }));
  const text = (face(d, i)?.oracle_text || '').toLowerCase();
  const seen = new Set();
  const kws = [];
  const add = (k) => {
    const key = String(k).toLowerCase().replace(/^protection from .+$/, 'protection');
    if (seen.has(key) || !KW_HELP[key]) return;
    seen.add(key);
    kws.push({ name: KW_HELP[key][0], text: KW_HELP[key][1] });
  };
  for (const k of [...(d.kw || []), ...extraKw]) add(k);
  // Algunas no siempre vienen en la lista de Scryfall (p. ej. «protection from red»)
  if (/\bprotection from\b/.test(text)) add('protection');
  return { types, kws };
}

const list = (names, max = 4) => {
  const u = [...new Set(names)];
  const shown = u.slice(0, max);
  const rest = u.length - shown.length;
  const s = shown.length > 1 ? `${shown.slice(0, -1).join(', ')} y ${shown.at(-1)}` : shown[0] || '';
  return rest > 0 ? `${shown.join(', ')} y ${rest} más` : s;
};

// Consejos para el momento actual. f son los datos que prepara la interfaz:
// { over, out, mull, myTurn, phase, activeName, stackN, prioMine, prioName, decide, blockMine,
//   landNow, landPlayed, landInHand, castNow: [nombres], instantsNow: [nombres], attackers: [nombres],
//   attacking: n, handN, handMax }
// Devuelve { title, text, tips: [] } o null si no hay nada que explicar.
export function guideTips(f) {
  if (!f || f.over || f.out) return null;
  const tips = [];
  if (f.mull)
    return {
      title: 'Tu mano inicial',
      text: 'Antes de empezar decides si te quedas con estas 7 cartas.',
      tips: ['Una buena mano suele tener entre 2 y 5 tierras.', 'Si no te gusta, «Mulligan»: barajas y robas otra mano, pero luego pondrás una carta en el fondo de la biblioteca por cada mulligan.'],
    };
  if (f.decide) return { title: 'Te toca decidir', text: 'Una carta o una regla te pide elegir algo.', tips: ['Pulsa el botón de abajo para ver qué tienes que decidir.'] };
  if (f.blockMine)
    return {
      title: '¡Te atacan!',
      text: 'Elige qué criaturas tuyas bloquean a los atacantes.',
      // Lo que hay que hacer va primero: en el móvil el recuadro es corto para que se vean tus criaturas
      tight: true,
      tips: [
        f.fx
          ? 'Toca una criatura tuya que brille en azul y luego al atacante que bloquea; después «Confirmar bloqueos» (o «No bloquear»).'
          : 'Pulsa «Decidir bloqueos», toca qué criatura tuya bloquea a cuál y «Confirmar bloqueos».',
        'Si no bloqueas, pierdes tantas vidas como la fuerza (el primer número) de cada atacante.',
        'Una criatura que bloquea recibe el daño del atacante en vez de ti, y le hace su daño.',
        'Si una criatura recibe tanto daño como su resistencia (el segundo número), muere.',
      ],
    };
  if (f.stackN) {
    if (f.prioMine) {
      tips.push('«Pasar prioridad» deja que se resuelva lo de arriba de la pila.');
      if (f.instantsNow.length) tips.push(`Puedes responder con ${list(f.instantsNow)}: pulsa «Responder».`);
      else tips.push('No tienes nada con lo que responder ahora: pasa la prioridad.');
      return { title: 'Hay algo en la pila', text: 'Antes de que se resuelva, cada jugador puede responder con instantáneos o habilidades.', tips };
    }
    return { title: 'Hay algo en la pila', text: `Esperando a que ${f.prioName || 'otro jugador'} decida si responde.`, tips: ['Toca lo que hay en la pila para leer qué hace.'] };
  }
  const ph = PHASE_HELP[f.phase] || { mine: '', theirs: '' };
  if (!f.myTurn) {
    if (f.instantsNow.length) tips.push(`En su turno puedes lanzar ${list(f.instantsNow)} (instantáneos o con destello).`);
    else tips.push('En el turno rival solo se lanzan instantáneos y cartas con destello. Ahora no tienes ninguna que puedas pagar.');
    tips.push('Toca sus cartas para leer qué hacen.');
    return { title: `Turno de ${f.activeName || 'otro jugador'}`, text: ph.theirs, tips };
  }
  const main = f.phase === 'main1' || f.phase === 'main2';
  if (main) {
    if (f.landNow) tips.push('Juega una tierra: toca una de las tierras que brillan en tu mano y «Jugar tierra». Solo una por turno.');
    else if (!f.landPlayed && !f.landInHand) tips.push('No tienes tierras en la mano este turno.');
    if (f.castNow.length) tips.push(`Puedes lanzar ${list(f.castNow)}: brillan en tu mano.`);
    else if (!f.landNow) tips.push('No te queda nada que puedas pagar ahora.');
    if (f.phase === 'main1' && f.attackers.length) tips.push(`Cuando acabes, ve a combate: pueden atacar ${list(f.attackers)}.`);
    else if (f.phase === 'main1') tips.push('Ninguna criatura tuya puede atacar este turno: puedes pasar el turno cuando acabes.');
    else tips.push('Cuando acabes, pulsa «Pasar turno».');
  } else if (f.phase === 'combat' || f.phase === 'attack') {
    if (f.attacking) tips.push(`Atacan ${f.attacking === 1 ? 'una criatura' : `${f.attacking} criaturas`}. Cuando estén todas, avanza a los bloqueos.`);
    if (f.attackers.length) tips.push(f.fx ? `Pueden atacar ${list(f.attackers)}: brillan en naranja; tócalas y atacan (otra vez para retirarlas).` : `Pueden atacar ${list(f.attackers)}. Tócalas y «Atacar».`);
    else if (!f.attacking) tips.push('Ninguna criatura tuya puede atacar (las que llegaron este turno tienen mareo de invocación). Avanza.');
    tips.push('Ojo: las que atacan se giran y no podrán bloquear en el turno rival.');
  } else if (f.phase === 'untap' || f.phase === 'upkeep' || f.phase === 'draw') {
    tips.push('Avanza con el botón de abajo hasta la fase principal.');
  } else if (f.phase === 'cleanup' && f.handN > f.handMax) {
    tips.push(`Tienes ${f.handN} cartas: tendrás que descartarte hasta ${f.handMax}.`);
  } else {
    tips.push('Avanza con el botón de abajo.');
  }
  return { title: 'Tu turno', text: ph.mine, tips };
}

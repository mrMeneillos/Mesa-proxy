// Glosario sin conexión: traduce al castellano, de forma aproximada, el texto de reglas de una carta cuando no hay
// impresión oficial en castellano ni conexión para la traducción automática. Cambia las palabras clave, los tipos y
// las frases más habituales de las cartas («Draw a card», «deals 3 damage to any target», «When ~ enters»…); lo que no
// conoce se queda en inglés. Sin DOM ni red, para poder probarlo con node --test.

// Tipos y subtipos frecuentes (también se usan para la línea de tipo de la traducción automática)
export const TYPES = {
  Legendary: 'legendaria', Basic: 'básica', Snow: 'nevada', World: 'mundial', Token: 'Ficha', Creature: 'Criatura', Instant: 'Instantáneo', Sorcery: 'Conjuro',
  Enchantment: 'Encantamiento', Artifact: 'Artefacto', Land: 'Tierra', Planeswalker: 'Planeswalker', Battle: 'Batalla', Tribal: 'Tribal', Kindred: 'Afín',
  Emblem: 'Emblema', Vehicle: 'Vehículo', Equipment: 'Equipo', Aura: 'Aura', Saga: 'Saga', Food: 'Comida', Treasure: 'Tesoro', Clue: 'Pista', Blood: 'Sangre',
  Forest: 'Bosque', Island: 'Isla', Mountain: 'Montaña', Plains: 'Llanura', Swamp: 'Pantano', Human: 'Humano', Elf: 'Elfo', Goblin: 'Trasgo', Wizard: 'Hechicero',
  Warrior: 'Guerrero', Soldier: 'Soldado', Knight: 'Caballero', Cleric: 'Clérigo', Rogue: 'Pícaro', Zombie: 'Zombie', Vampire: 'Vampiro', Dragon: 'Dragón',
  Angel: 'Ángel', Demon: 'Demonio', Beast: 'Bestia', Bear: 'Oso', Wolf: 'Lobo', Cat: 'Felino', Bird: 'Ave', Spirit: 'Espíritu', Druid: 'Druida', Shaman: 'Chamán',
  Insect: 'Insecto', Elemental: 'Elemental', Giant: 'Gigante', Merfolk: 'Tritón', Faerie: 'Hada', Horror: 'Horror', Construct: 'Constructo', Dinosaur: 'Dinosaurio',
};
export const trType = (t) => String(t || '').replace(/\b[A-Z][a-z]+\b/g, (w) => TYPES[w] || w);

// Palabras clave: [inglés, castellano]. Se cambian como palabra suelta (con mayúscula o sin ella).
const KEYWORDS = [
  ['First strike', 'Dañar primero'], ['Double strike', 'Dañar dos veces'], ['Deathtouch', 'Toque mortal'], ['Lifelink', 'Vínculo vital'], ['Trample', 'Arrollar'],
  ['Vigilance', 'Vigilancia'], ['Haste', 'Prisa'], ['Hexproof', 'Antimaleficio'], ['Shroud', 'Velo'], ['Indestructible', 'Indestructible'], ['Menace', 'Amenaza'],
  ['Reach', 'Alcance'], ['Defender', 'Defensor'], ['Flash', 'Destello'], ['Flying', 'Vuela'], ['Ward', 'Guarda'], ['Prowess', 'Destreza'], ['Convoke', 'Convocar'],
  ['Cascade', 'Cascada'], ['Delve', 'Excavar'], ['Flashback', 'Retrospectiva'], ['Kicker', 'Estímulo'], ['Evoke', 'Evocar'], ['Equip', 'Equipar'], ['Crew', 'Tripular'],
  ['Scry', 'Adivina'], ['Surveil', 'Vigila'], ['Mill', 'Muele'], ['Infect', 'Infectar'], ['Wither', 'Marchitar'], ['Toxic', 'Tóxico'], ['Fear', 'Miedo'],
  ['Intimidate', 'Intimidar'], ['Shadow', 'Sombra'], ['Skulk', 'Merodear'], ['Protection', 'Protección'], ['Enchant', 'Encantar'], ['Affinity', 'Afinidad'],
  ['Cycling', 'Ciclo'], ['Landfall', 'Aterrizaje'], ['Morph', 'Metamorfosis'], ['Persist', 'Persistir'], ['Undying', 'Inmortal'], ['Exalted', 'Exaltado'],
];

// Frases habituales (expresiones regulares sobre el texto en inglés). Van de las más largas a las más cortas.
// $1, $2… son los números o nombres capturados. «~» es el nombre de la carta.
const PHRASES = [
  [/When (~|this creature) enters( the battlefield)?,/g, 'Cuando $1 entre al campo de batalla,'],
  [/When (~|this creature) dies,/g, 'Cuando $1 muera,'],
  [/Whenever (~|this creature) attacks,/g, 'Siempre que $1 ataque,'],
  [/Whenever (~|this creature) deals combat damage to a player,/g, 'Siempre que $1 haga daño de combate a un jugador,'],
  [/At the beginning of your upkeep,/g, 'Al comienzo de tu mantenimiento,'],
  [/At the beginning of each upkeep,/g, 'Al comienzo de cada mantenimiento,'],
  [/At the beginning of your end step,/g, 'Al comienzo de tu paso final,'],
  [/At the beginning of combat on your turn,/g, 'Al comienzo del combate en tu turno,'],
  [/deals (\d+|X) damage to any target/g, 'hace $1 puntos de daño a cualquier objetivo'],
  [/deals (\d+|X) damage to target creature or planeswalker/g, 'hace $1 puntos de daño a la criatura o planeswalker objetivo'],
  [/deals (\d+|X) damage to target creature/g, 'hace $1 puntos de daño a la criatura objetivo'],
  [/deals (\d+|X) damage to target player or planeswalker/g, 'hace $1 puntos de daño al jugador o planeswalker objetivo'],
  [/deals (\d+|X) damage to each opponent/g, 'hace $1 puntos de daño a cada oponente'],
  [/deals (\d+|X) damage to each creature/g, 'hace $1 puntos de daño a cada criatura'],
  [/Counter target spell\./g, 'Contrarresta el hechizo objetivo.'],
  [/Counter target (\w+) spell\./g, 'Contrarresta el hechizo de $1 objetivo.'],
  [/Destroy target creature\./g, 'Destruye la criatura objetivo.'],
  [/Destroy target artifact\./g, 'Destruye el artefacto objetivo.'],
  [/Destroy target enchantment\./g, 'Destruye el encantamiento objetivo.'],
  [/Destroy target land\./g, 'Destruye la tierra objetivo.'],
  [/Destroy target permanent\./g, 'Destruye el permanente objetivo.'],
  [/Destroy all creatures\./g, 'Destruye todas las criaturas.'],
  [/Exile target creature\./g, 'Exilia la criatura objetivo.'],
  [/Exile target permanent\./g, 'Exilia el permanente objetivo.'],
  [/Return target creature to its owner's hand\./g, 'Regresa la criatura objetivo a la mano de su propietario.'],
  [/Return target (\w+) to its owner's hand\./g, 'Regresa el $1 objetivo a la mano de su propietario.'],
  [/[Tt]arget creature gets ([+-]\d+\/[+-]\d+) until end of turn/g, 'La criatura objetivo obtiene $1 hasta el final del turno'],
  [/[Cc]reatures you control get ([+-]\d+\/[+-]\d+)/g, 'Las criaturas que controlas obtienen $1'],
  [/[Oo]ther (\w+) you control get ([+-]\d+\/[+-]\d+)/g, 'Los otros $1 que controlas obtienen $2'],
  [/gets ([+-]\d+\/[+-]\d+) until end of turn/g, 'obtiene $1 hasta el final del turno'],
  [/until end of turn/g, 'hasta el final del turno'],
  [/[Cc]reate a (\d+\/\d+) (\w+) (\w+) creature token/g, 'Crea una ficha de criatura $3 $2 $1'],
  [/[Cc]reate a Treasure token/g, 'Crea una ficha de Tesoro'],
  [/Draw two cards\./g, 'Roba dos cartas.'],
  [/Draw three cards\./g, 'Roba tres cartas.'],
  [/[Dd]raw a card\./g, 'roba una carta.'],
  [/[Dd]raw a card/g, 'roba una carta'],
  [/[Yy]ou gain (\d+|X) life\./g, 'ganas $1 vidas.'],
  [/[Yy]ou lose (\d+|X) life\./g, 'pierdes $1 vidas.'],
  [/[Ee]ach opponent loses (\d+|X) life\./g, 'cada oponente pierde $1 vidas.'],
  [/[Tt]arget player draws (\w+) cards?\./g, 'El jugador objetivo roba $1 cartas.'],
  [/[Ss]earch your library for a basic land card, put it onto the battlefield tapped, then shuffle\./g, 'Busca en tu biblioteca una carta de tierra básica, ponla en el campo de batalla girada y luego baraja.'],
  [/[Ss]earch your library for (a|an) (\w+) card/g, 'Busca en tu biblioteca una carta de $2'],
  [/then shuffle\./g, 'luego baraja.'],
  [/put a \+1\/\+1 counter on/g, 'pon un contador +1/+1 sobre'],
  [/put (\w+) \+1\/\+1 counters on/g, 'pon $1 contadores +1/+1 sobre'],
  [/enters the battlefield tapped\./g, 'entra al campo de batalla girada.'],
  [/enters tapped\./g, 'entra girada.'],
  [/can't block\./g, 'no puede bloquear.'],
  [/can't attack\./g, 'no puede atacar.'],
  [/can't be blocked\./g, 'no puede ser bloqueada.'],
  [/You may /g, 'Puedes '],
  [/you may /g, 'puedes '],
  [/Add (\{[^}]+\}(?:\{[^}]+\})*)\./g, 'Agrega $1.'],
  [/Add one mana of any color\./g, 'Agrega un maná de cualquier color.'],
  [/Activate only as a sorcery\./g, 'Activa esto solo como un conjuro.'],
  [/[Ss]acrifice (~|a creature)/g, 'Sacrifica $1'],
  [/[Tt]ap target creature\./g, 'Gira la criatura objetivo.'],
  [/[Uu]ntap target creature\./g, 'Endereza la criatura objetivo.'],
  [/[Ss]cry (\d+)\./g, 'Adivina $1.'],
  [/[Ss]urveil (\d+)\./g, 'Vigila $1.'],
  [/[Mm]ill (\d+)\./g, 'Muele $1.'],
  [/[Ee]nchant creature/g, 'Encantar criatura'],
  [/[Ee]nchanted creature gets ([+-]\d+\/[+-]\d+)/g, 'La criatura encantada obtiene $1'],
  [/[Ee]quipped creature gets ([+-]\d+\/[+-]\d+)/g, 'La criatura equipada obtiene $1'],
  [/[Ee]quip (\{[^}]+\}(?:\{[^}]+\})*)/g, 'Equipar $1'],
  [/any target/g, 'cualquier objetivo'],
  [/target creature/g, 'la criatura objetivo'],
  [/target player/g, 'el jugador objetivo'],
  [/each opponent/g, 'cada oponente'],
  [/your graveyard/g, 'tu cementerio'],
  [/your library/g, 'tu biblioteca'],
  [/your hand/g, 'tu mano'],
  [/the battlefield/g, 'el campo de batalla'],
];

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const KW_RE = KEYWORDS.map(([en, es]) => [new RegExp(`(^|[\\s,;(])${escRe(en)}(?=$|[\\s,;.)])`, 'gi'), es]);

// Traduce lo que conoce de un texto de reglas. name: el nombre de la carta (se sustituye por «~» para buscar frases).
export function glossaryText(text, name = '') {
  if (!text) return '';
  let t = String(text);
  if (name) t = t.split(name).join('~');
  for (const [re, es] of PHRASES) t = t.replace(re, es);
  for (const [re, es] of KW_RE)
    t = t.replace(re, (m, pre) => {
      const w = m.slice(pre.length);
      return pre + (w[0] === w[0].toLowerCase() ? es.toLowerCase() : es);
    });
  // Las frases empiezan en mayúscula tras un punto o al principio de una línea
  t = t.replace(/(^|[.:]\s+|\n)([a-záéíóú])/g, (m, pre, ch) => pre + ch.toUpperCase());
  return name ? t.split('~').join(name) : t;
}

// La traducción completa de una carta (todas sus caras) solo con el glosario
export function glossaryCard(d) {
  const fs = d?.faces?.length ? d.faces : [d || {}];
  return { src: 'glosario', faces: fs.map((f) => ({ name: f.name || '', type: trType(f.type_line), text: glossaryText(f.oracle_text || '', f.name || '') })) };
}

// Ayuda: qué se puede hacer y cómo, en pocas líneas. Se abre con el botón «?» de la portada y desde
// el menú de la partida (allí empieza abierta la parte de la partida).
import { SHEETS, A, openSheet, closeSheet } from './core.js';
import { esc } from '../util.js';
import { BACKGROUNDS, bgAuthor, REPO_ISSUES } from '../backgrounds.js';
import { LEGEND } from './simbolos.js';
import { ico, hasIcon } from './iconos.js';

const SECTIONS = [
  [
    'start',
    'Empezar',
    [
      '<b>Mis mazos</b>: crea un mazo y pega la lista exportada de Moxfield, Archidekt, MTG Arena o MTGO, o añade un mazo precon de Commander. La app avisa si no cumple el formato.',
      '<b>Crear sala</b>: tu móvil hace de servidor. Comparte el código (o «Invitar») y los demás entran con <b>Unirse</b>, desde casa o por internet.',
      'En la sala de espera, el anfitrión puede <b>sortear quién empieza</b>. Si no, se elige al azar.',
      '<b>Solitario</b> sirve para probar un mazo; <b>Abrir sobres</b>, para jugar un sellado.',
    ],
  ],
  [
    'turn',
    'Tu turno',
    [
      'El turno avanza con el botón de abajo («Ir a combate ›», «Pasar turno»…). Enderezar y robar se hacen solos.',
      '<b>Tierras</b>: una por turno, en tu fase principal. Toca una tierra del campo para girarla y añadir su maná.',
      '<b>Lanzar</b>: toca la carta de tu mano y «Lanzar». La app paga girando tus tierras y criaturas de maná. Las cartas que no puedes lanzar ahora salen apagadas.',
      'Criaturas y otras cartas que dan maná: toca la carta y «Girar y añadir su maná». Lo que no gastas se queda en la reserva hasta que cambia el paso.',
      '<b>Robar</b> a mano solo hace falta si una carta te hace robar.',
      '¿Estás empezando? Activa el <b>modo aprendiz</b> (el birrete de arriba, o «Aprendiz» en el móvil girado): explica cada paso, hace brillar lo que puedes jugar y, al tocar una carta, te dice qué es y por qué no la puedes jugar.',
    ],
  ],
  [
    'stack',
    'Pila, prioridad y disparos',
    [
      'Lo que lanzas va a la pila y los demás pueden responder. Si tienes la prioridad, «Pasar» o «Responder». Cuando todos pasan, se resuelve lo de arriba.',
      'Cuando una carta dispara (⚡ «Disparo»), sale un aviso. Si pide objetivo o es opcional, se te pregunta.',
      'La app aplica sola lo que entiende del texto (daño, robar, destruir, contrarrestar, fichas…). Lo que no, te pide que lo hagas a mano.',
    ],
  ],
  [
    'combat',
    'Combate',
    [
      'En tu turno, ve a «Declarar atacantes»: tus criaturas que pueden atacar brillan en naranja. Tócalas para atacar (se elevan y una flecha señala a quién); tócalas otra vez para retirarlas. Después, «Ir a bloqueos ›».',
      'Al defensor le salen arriba las criaturas que le atacan y sus posibles bloqueadoras brillan en azul: toca una tuya y luego al atacante (una flecha los une) y «Confirmar bloqueos», o «No bloquear». «Lista» abre los bloqueos en una lista.',
      'Ese «combate visual» se puede quitar en la sala de espera o en el menú de la partida; sin él, se ataca desde el menú de cada carta y los bloqueos se deciden en una lista.',
      'El daño se hace solo (dañar primero, toque mortal, vínculo vital, infectar…). Si tu atacante está bloqueada por dos o más criaturas, o arrolla, se abre «Repartir daño»: tú decides cuánto va a cada una (con «Repartir automático» si no quieres pensarlo). La partida espera; si no respondes en un minuto, el anfitrión puede repartirlo por ti.',
    ],
  ],
  [
    'rules',
    'Reglas y errores',
    [
      'Si intentas algo que las reglas no permiten, la app te dice por qué. Si se equivoca con una carta, pulsa <b>«Hacerlo igualmente»</b>: se hace y se avisa a todos en el registro.',
      'Al crear la sala puedes activar «Aplicar las reglas» y «Automatizaciones» (vienen desactivadas: las reglas solo se avisan y todo se hace a mano) o quitar «Comprobar el maná».',
      'Para arreglar algo a mano: toca una carta y muévela de zona, cambia contadores o vidas (toca las vidas de un jugador). «Lanzar sin efectos automáticos» lanza sin que la app aplique el texto.',
      'Si alguien pierde por error, el anfitrión lo devuelve a la partida desde sus vidas.',
    ],
  ],
  [
    'screen',
    'Pantalla y conexión',
    [
      'Toca a un jugador para ver su campo. Toca una carta para verla en grande; mantenla pulsada para su menú (los iconos más usados arriba y el resto en «Más acciones»).',
      'Gira el móvil para jugar en horizontal. En el ordenador: clic derecho para el menú de una carta y barra espaciadora para el botón principal.',
      'El anfitrión no debe cerrar la app. Si alguien se desconecta, vuelve a entrar con el mismo código; si se cierra la del anfitrión, «Recuperar partida» en la portada.',
    ],
  ],
];

// Leyenda de los símbolos de la mesa (contadores y estados)
const legend = () => [
  'Toca un contador de tu carta para sumar uno; mantenlo pulsado (o clic derecho) para quitarlo. A 0 desaparece.',
  ...LEGEND.map(([k, txt]) => `<span class="lg-ic">${k && hasIcon(k) ? ico(k) : `<b>${esc(k || 'AB')}</b>`}</span>${esc(txt)}`),
];

// Créditos de las imágenes de fondo de la mesa
const credits = () =>
  BACKGROUNDS.map((b) => `<b>${esc(b.name)}</b>: ${b.link ? `<a href="${esc(b.link)}" target="_blank" rel="noopener">${esc(b.author)}</a>` : esc(bgAuthor(b))}`).concat(
    `¿Eres autor de alguna y quieres que pongamos tu nombre o que la quitemos? <a href="${REPO_ISSUES}" target="_blank" rel="noopener">Avísanos en GitHub</a>.`
  );

SHEETS.help = {
  title: () => 'Ayuda',
  wide: true,
  html: (sh) => `<div class="helpbox">${[...SECTIONS, ['symbols', 'Símbolos de la mesa', legend()], ['credits', 'Créditos de los fondos', credits()]].map(
    ([k, title, items]) => `<details ${k === (sh.open || 'start') ? 'open' : ''}><summary>${title}</summary><ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul></details>`
  ).join('')}
  <p class="hint">Mesa Proxy es gratuita y no oficial. Los datos e imágenes de las cartas vienen de Scryfall.</p></div>`,
};

A.help = (ds) => {
  if (ds?.close) closeSheet(true);
  openSheet('help', { open: ds?.open });
};

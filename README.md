# Mesa Proxy

App web para móvil para jugar a Magic: The Gathering con mazos de proxies. Un móvil hace de servidor (anfitrión) y los demás se conectan a él con un código de sala. Funciona en la misma WiFi y por internet.

Esta versión incluye las **fases 1 a 4** del plan.

| Fase | Qué incluye |
|---|---|
| 1. Mazos | Importar listas de texto (Moxfield, Archidekt, MTG Arena, MTGO), buscador de cartas de Scryfall, editor con curva de maná, validación por formato (Estándar, Pioneer, Modern, Legacy, Vintage, Pauper, Premodern, Commander, Pauper Commander, Brawl, Brawl Estándar), exportación a texto, borrar un mazo o todos desde «Mis mazos» y cartas en castellano cuando existen (interruptor en la portada y en Ajustes; las reglas se leen del texto oficial en inglés). En los mazos temáticos (Final Fantasy, Marvel, Tortugas Ninja…) se mantiene la edición de la temática aunque la carta solo exista en inglés |
| 2. Mesa | Robar, barajar, mulligan de Londres con mano suavizada como en MTG Arena (activada por defecto, se puede quitar al crear la sala), jugar tierras, girar y enderezar, mover cartas entre zonas, fichas (las de cada carta, buscadas o personalizadas), contadores, notas, transformar cartas de doble cara, boca abajo, copias, mirar y recolocar las primeras cartas, buscar en la biblioteca, revelar, dados y moneda, fases del turno con robo y enderezado automáticos |
| 3. Multijugador en la misma WiFi | Salas de hasta 8 jugadores con código de 6 letras, sorteo de quién empieza en la sala de espera (si no, al azar), pila visible con prioridad (Pasar / Responder), Commander (zona de mando, impuesto de comandante, daño de comandante, 40 vidas), todos contra todos, registro de acciones y avisos |
| 4. Multijugador por internet | La misma conexión WebRTC funciona por internet, con reconexión automática si alguien pierde la conexión y recuperación de la partida si el anfitrión cierra la app |

Durante la partida, cada jugador puede **deshacer su última acción** (botón ↶ arriba o en el menú) si nadie ha jugado después: el anfitrión guarda una copia de la partida antes de cada acción (las 20 últimas) y el registro avisa a todos de lo que se deshizo. Tirar un dado o rendirse no se puede deshacer.

Además incluye una biblioteca de **38 mazos precon de Commander**, listos para añadir a «Mis mazos» con un toque (también desde el selector de mazo al crear o unirse a una sala):

- 14 de los más jugados, elegidos por la popularidad de su comandante en EDHREC.
- Los cuatro mazos de cada edición de Universes Beyond: Final Fantasy, Marvel Super Heroes, Warhammer 40.000, El Señor de los Anillos, Doctor Who y Fallout.

Se juega con el **móvil en vertical u horizontal y en el ordenador**:

- **Móvil en vertical**: todo en una columna, con la mano y los botones abajo.
- **Móvil en horizontal y ordenador** (disposición al estilo de MTG Arena): el tapete ocupa toda la pantalla con una ligera perspectiva y encima, en capas planas, van la barra de arriba, los rivales, los retratos, las pilas, la mano y los botones. Arriba a la izquierda, el menú ☰ (un panel que se desliza por encima de la mesa con deshacer, historial, pantalla completa en el PC, ajustes, efecto global, tu ficha, «Más acciones», Rendirse y Salir), el **circulito de la música** (es el propio reproductor de YouTube; al tocarlo, sus controles) y el turno con su fase. Arriba a la derecha, la **ayuda de la fase** (?), el botón del **panel** (amplía los botones de abajo con el modo Aprendiz, el maná y el efecto global) y, en el PC, el engranaje de Ajustes. Enfrente, **un solo rival** (con varios, se elige con las pestañas de arriba): su retrato con su vida, los dorsos de su mano asomando y sus pilas arriba a la derecha. Tú, abajo: tu retrato con tu vida y tu zona de mando (en el PC, en el centro con el **indicador de fases** a los lados; en el móvil, abajo a la derecha encima de los botones), tu biblioteca grande abajo a la izquierda con el cementerio y el exilio (en el móvil, el exilio y la zona de mando desde las pestañas de la hoja del cementerio). Dos filas por lado: delante las criaturas y demás permanentes, detrás las tierras; las cartas toman el tamaño de su fila y, si no caben, se solapan. Las **tierras iguales van en un montón «×N»** (tuyas y del rival) que se separa solo cuando dejan de ser iguales y se despliega al tocarlo. En el PC la **mano asoma desde el borde** y sube al pasar el ratón, y los botones de abajo a la derecha llevan icono y texto («Robar carta», «Pasar turno» y la acción principal, como «Ir a combate ›»); en el móvil la mano va entera por encima de la zona del gesto del sistema y los botones son iconos (salvo «Pasar turno»); el botón de la mano (a la izquierda, encima de tu biblioteca) la minimiza para que el campo ocupe su sitio y las cartas se vean más grandes, y lleva el número de cartas que tienes (el móvil lo recuerda). Al pasar el ratón por una carta de tu mano se ve su imagen en grande a la izquierda; el clic en una carta de tu mano abre su información (imagen y texto en castellano) y su ventana de acciones (otro clic en la misma o un clic fuera las cierra); el clic en una carta del campo la enseña en grande a la izquierda (otro clic la oculta); el doble clic la lanza, el clic derecho abre su menú y la barra espaciadora pulsa el botón principal. El botón de **pantalla completa** quita las barras del navegador y, en Android, gira la mesa a horizontal. En iPhone, Safari no deja poner pantalla completa: hay que añadir Mesa Proxy a la pantalla de inicio y abrirla desde ese icono.

Y un modo **Sellado** («Abrir sobres»): eliges una edición (solo salen las que se vendían en sobres de draft o Play Booster), abres 6 sobres simulados (Play Booster de 14 cartas desde 2024 o Draft Booster de 15 en ediciones anteriores), construyes un mazo de al menos 40 cartas con lo que te toque más las tierras básicas que quieras, y lo juegas en solitario o en una sala con el formato «Limitado». Los sobres abiertos se guardan en el móvil hasta que abras otros. La composición de los sobres es aproximada.

La **fase 5** (asistente de reglas) está empezada:

- La app lee el texto de reglas de las cartas y aplica sola lo que entiende al resolverse: daño (con muerte por daño letal), robar, ganar y perder vidas, destruir, exiliar, devolver a la mano, contrarrestar, fichas, contadores, girar y enderezar, +N/+N hasta el final del turno, adivinar, vigilar, moler y buscar en la biblioteca.
- Al lanzar un hechizo o activar una habilidad se eligen los objetivos (y X) en una hoja que muestra qué va a pasar. Se puede lanzar sin efectos automáticos.
- Cada permanente muestra botones con sus habilidades activadas, que pagan los costes que la app entiende: girar, lealtad, sacrificarlo, vidas y contadores.
- Con la prioridad, el botón **Responder** muestra a qué respondes y lo que puedes lanzar o activar en ese momento.
- **Maná**: cada jugador tiene una reserva. Las tierras (por su tipo básico) y los permanentes que dicen «Add…» son fuentes de maná: tocar una tierra la gira y añade su maná. Al lanzar o activar, la app paga con la reserva y gira las fuentes que hagan falta (como MTG Arena). Si no llega, no deja lanzar, aunque siempre se puede «lanzar igualmente» avisando a todos. Las cartas que no puedes pagar salen apagadas en la mano y la reserva se vacía al cambiar de paso. Se puede desactivar al crear la sala («Comprobar el maná»).
- **Combate**: al atacar se elige a quién (jugador, planeswalker o batalla). Al pasar a «Declarar bloqueadores», a cada defensor con criaturas sin girar se le abre una hoja para bloquear o recibir el daño, con la previsión de daño. Cuando todos deciden, se hace el daño de combate. Si una atacante está bloqueada por dos o más criaturas, o arrolla, su controlador lo reparte en el panel «Repartir daño» (con «letal», avisos que no bloquean y «Repartir automático»); los demás ven quién está repartiendo y, si no responde en un minuto, el anfitrión puede repartirlo por él. El resto se hace solo: dañar primero y dos veces (se reparte en cada paso), toque mortal, vínculo vital, infectar, marchitar, tóxico, daño de comandante y planeswalkers. Defensor y mareo se avisan.
- **Disparos**: la app detecta los disparos más habituales y los pone solos en la pila:
  - entrar, morir o salir del campo
  - atacar, bloquear o hacer daño de combate a un jugador
  - mantenimiento, paso de robar, inicio del combate y paso final
  - lanzar un hechizo, ganar vidas o robar
  - que entre o muera otra criatura, o que entre una tierra

  Si piden objetivo o son opcionales, a su dueño se le abre una hoja para decidir. Los que no entiende se avisan para hacerlos a mano.
- **Símbolos**: cada contador lleva su dibujo, su color y su número (+1/+1 verde, −1/−1 rojo, lealtad, veneno, energía, experiencia, carga, tiempo, escudo; los demás, sus iniciales; con más de tres tipos, «+N»). En tu carta, tocar la marca suma uno y mantenerla pulsada (o clic derecho) quita uno. La F/R sale en verde si sube y en rojo si baja. Los estados (girada, mareo «zZ», ataca, bloquea, boca abajo, ficha) también son iconos, y el menú de una carta es una barra de iconos con lo menos usado tras «Más acciones». La leyenda está en la Ayuda (`js/ui/simbolos.js`).
- **Botones rápidos** (en el menú ☰, solo con su símbolo; en vertical, en el menú de la partida): «Añadir contadores» pide tocar una carta o un jugador y abre un panel junto a ella con − y + por cada contador (las pulsaciones seguidas cuentan como una sola acción para «Deshacer»); «Crear ficha» abre las recientes, las de las cartas de la partida, las frecuentes (Tesoro, Pista, Soldado 1/1…, Copia), la búsqueda en Scryfall y la personalizada, con cantidad, «entra girada» y «entra atacando» (`js/ui/rapido.js`).
- **Contadores**: los hechizos, habilidades y disparos que ponen contadores lo hacen solos, también «entra con N contadores» y «entra girada». Los +1/+1 y −1/−1 se suman a la fuerza y resistencia (y al daño de combate) y se anulan entre sí.
- **Efectos continuos**: los «señores» («Other Goblins you control get +1/+1 and have haste», «Creatures you control get +1/+1»), los equipos (la habilidad «Equipar» los anexa) y las auras (al lanzarlas se elige a qué se anexan; si esa criatura se va, el aura va al cementerio) cambian la fuerza, la resistencia y las habilidades de verdad. También «gana volar hasta el final del turno», los contadores de habilidad, la niebla («Prevent all combat damage…»), los escudos de este turno, «Prevent all damage that would be dealt to ~», los multiplicadores de daño (Furnace of Rath, Torbran) y la protección.
- **Costes especiales**: estímulo, evocar (se sacrifica al entrar), retrospectiva (desde el cementerio y al exilio), convocar (girar criaturas), excavar (exiliar del cementerio), afinidad, «This spell costs {1} less to cast for each…» y los permanentes que abaratan o encarecen hechizos (Goblin Electromancer, Thalia). Si la carta tiene alguna de estas formas de pago, al lanzarla se abre una hoja para elegir cómo pagas.
- **Reglas que se aplican** (con «Aplicar las reglas», que se activa al crear la sala; viene desactivado, igual que «Automatizaciones», y la sala recuerda lo último elegido):
  - Tierras: una por turno (más con Exploration, Azusa o Explore), en tu turno, en tu fase principal y con la pila vacía. Si la juegas al principio del turno, la app ofrece pasar a la fase principal y jugarla. Las tierras de la mano se apagan cuando ya no puedes jugar más.
  - Momento de lanzar: lo que no es instantáneo ni tiene destello (criaturas, conjuros, artefactos, encantamientos, planeswalkers), en tu turno, en tu fase principal y con la pila vacía; igual con las habilidades de lealtad y las de «solo como un conjuro» (equipar). Al principio de tu turno se ofrece pasar a la fase principal y lanzarla; fuera de su momento, la carta sale apagada en la mano.
  - Atacar: en tu turno, en el paso de declarar atacantes y con criaturas sin girar, sin mareo de invocación (salvo prisa), sin defensor y sin «can't attack» (Pacifismo).
  - Prioridad: con algo en la pila, solo lanza o activa quien tiene la prioridad (las habilidades de maná y los disparos no la necesitan).
  - Objetivos: no se pueden elegir objetivos con antimaleficio, velo o protección (tampoco a un jugador con «You have hexproof»). La guarda de maná o de vidas se paga junto al coste. Si un objetivo deja de ser legal antes de resolverse (p. ej. gana antimaleficio en respuesta), el hechizo no hace nada sobre él.
  - Bloqueos: volar y alcance, amenaza, protección, sombra, miedo, intimidar, merodear, cruzar tierras, «can't be blocked», «can't block» (Pacifismo) y criaturas giradas.
  - Fin de partida: pierde quien llega a 0 vidas, a 10 contadores de veneno, a 21 de daño de un mismo comandante o roba con la biblioteca vacía. Si fue un error, el anfitrión puede devolverlo a la partida desde sus vidas.
  - Regla de leyendas: con dos permanentes legendarios del mismo nombre, su controlador elige con cuál se queda.
  - Limpieza: al final del turno hay que descartarse hasta 7 cartas (salvo Reliquary Tower y similares).
- **Modo aprendiz**: un botón (el birrete de arriba, «Aprendiz» con el móvil girado o desde el menú) que cada jugador activa solo para sí. Explica el paso del turno y qué puedes hacer ahora (jugar tierra, qué lanzar, quién puede atacar, cómo bloquear, responder en la pila), hace brillar las cartas de la mano que puedes jugar y, al tocar una carta, explica su tipo, sus palabras clave y por qué no la puedes jugar ahora. La guía completa (turno, maná, tipos y palabras clave) se abre con el «?» del recuadro. Los textos están en `js/guide.js`.
- **Vehículos**: «Tripular» en el vehículo deja elegir criaturas tuyas (propone las que bastan); se giran, la habilidad va a la pila y el vehículo es una criatura hasta el final del turno, colocado junto a quien lo tripula.
- **Exiliar «con» una carta** (Duplicant, Oblivion Ring, Banisher Priest…): lo que exilian sus disparos queda enlazado; para lo que la app no lee, «Exiliar una carta con…» en su menú. Su ficha muestra lo exiliado (Duplicant toma su fuerza y resistencia) y, si se va del campo, se avisa para «Devolver al campo» desde el exilio.
- **Maná del comandante**: Command Tower, Arcane Signet, Path of Ancestry… solo ofrecen los colores de tu comandante. Las tierras de dolor y los talismanes dejan elegir su {C} o su color (avisando del daño).
- **Estadísticas de la partida** (al estilo de Playgroup): se abren solas al terminar y desde el menú en cualquier momento. Duración, turnos y quién empezó; menciones (más daño, más eliminaciones, turnos más rápidos…); gráfica de vidas por turno (tócala para ver cada turno); y por jugador: daño hecho y recibido, de comandante, vidas ganadas, daño a sí mismo, eliminaciones, hechizos, tierras, cartas robadas, fichas, criaturas perdidas, mulligans, tiempo en sus turnos, a quién más daño hizo y su némesis. Las apunta el motor del anfitrión (`js/stats.js`); son solo números, sin revelar cartas ocultas.
- **Disparos de los rivales**: cuando se dispara una carta de otro jugador, sale arriba un aviso con la carta, su texto y lo que va a hacer, para comprobar que se cumple (solo informa; tocarlo lo cierra).
- **Contadores de fuerza/resistencia**: +1/+1, -1/-1, +1/+0, +0/+1, -1/-0 y -0/-1 en «Contadores»; todos cuentan en la F/R de la carta.
- **Vista previa al bloquear**: al elegir bloqueos (en la lista o tocando las cartas) se ve el daño que se harán y quién muere, con dañar primero, doble golpe, toque mortal, arrollar, indestructible, protección, vínculo vital y niebla.
- **Fichas de la misma colección**: las fichas que crea una carta son, por defecto, las de su misma colección (Scryfall las guarda en «t» + el código de la edición). Salen al momento como ficha de texto y el anfitrión las cambia por la de verdad en cuanto la encuentra; si esa colección no la tiene, la que Scryfall enlaza a la carta.
- **Mesa en 3D** (estilo MTG Arena): un solo tapete inclinado con perspectiva; el rival arriba y tú abajo, cada uno con su tapete. En horizontal y en el PC lo que no es campo va en capas planas encima y las filas se colocan en el hueco libre (`fitAr` en `js/ui/game.js`); en vertical, el tapete lleva dentro las pilas y la vida (`fitPlanes`). Las manos no se inclinan: la tuya, en abanico; la del rival, en dorsos. La biblioteca, el cementerio, el exilio y la zona de mando son montones con una capa por carta (hasta 40); el cementerio y el exilio, boca arriba con un pequeño giro en cada carta. Las cartas del campo se levantan al pasar el ratón o tocarlas. El tapete se ve siempre entero, de borde a borde de la pantalla y sin desplazarse.
- **Varios jugadores (3 a 6)**: la pantalla muestra solo tu tapete y, enfrente, el de **un rival**. Arriba, una pestaña por rival en el orden de turno (PC: nombre y vida; móvil: inicial y vida, y su nombre al mantenerla pulsada), con un punto naranja en el que juega su turno, unas espadas en el último que te atacó y resaltada la del que se ve; con muchos, la fila se desliza de lado. Al tocar una pestaña su tapete aparece enfrente con una transición corta. Cuando empieza el turno de un rival se ve el suyo; en tu turno, el del último que te atacó (si nadie te ha atacado, el que estabas viendo); si un rival te declara atacantes, el suyo. Si en ese momento estás eligiendo objetivos, atacantes o bloqueadores, repartiendo daño o con un panel abierto, la vista espera a que termines (`viewRule` en `js/layout.js`; cada móvil lo calcula con lo que ya recibe). Mientras eliges objetivos o a quién atacas puedes cambiar de pestaña sin cancelar nada, y se resaltan las de los rivales con objetivos válidos. Lo que va a un rival que no se ve (una carta a su cementerio, una ficha…) vuela hasta su pestaña, que hace un destello; sus avisos se siguen viendo y, al tocarlos, se enseña su tapete. En vertical, las mismas pestañas y reglas, con los dos lados en el tapete.
- **Animaciones**: las cartas vuelan en arco de una zona a otra (técnica FLIP) y aterrizan en la cima de la pila con su giro y un pequeño rebote; lo oculto vuela boca abajo y se da la vuelta al llegar a una zona pública; varias a la vez salen escalonadas. Al barajar, la biblioteca se parte y se intercala dos veces (el motor solo avisa de que se ha barajado: el orden nunca sale del anfitrión). Al girar o enderezar, el giro entero; el daño a una criatura baja su resistencia poco a poco; las vidas bajan en rojo o suben en verde. Se pueden quitar en Ajustes («Animaciones»); con «reducir movimiento», tampoco hay (`js/ui/anim.js`).
- **Combate animado**: cada atacante (y cada bloqueador) va hasta su objetivo y da un golpe por cada punto de daño; con cada golpe baja su fuerza (⚔) y la resistencia del objetivo o las vidas del jugador. Lo que muere se desvanece después.
- **Del campo al cementerio** (morir, sacrificar, destruir, a mano): si es una criatura, sus puntos bajan uno a uno hasta 0 y luego se desvanece (gris y transparente) camino del cementerio; si no es una criatura, solo se desvanece. **Al exilio**: se abre un portal, la carta se inclina y el vórtice se la lleva. **Eliminado por veneno**: una calavera verde humeante.
- **Gestos de la mano**: en el móvil, el primer toque selecciona la carta (y la eleva si la puedes pagar) y el segundo la lanza («Jugar tierra» si es una tierra); la lupa que sale en la carta seleccionada la enseña en grande. Con ratón, doble clic. Arrastrarla hasta tu campo y soltarla, lo mismo: con el dedo vale hacia arriba aunque sea en diagonal, y deslizar de lado sobre las cartas mueve la mano (ese desplazamiento lo hace la app y no el navegador, para que no cancele el arrastre). Con ratón, el menú de la carta es el clic derecho, así que mantenerla pulsada y moverla siempre la arrastra (`js/ui/handgest.js`).
- **La mano con ratón (PC)**: al pasar el ratón por una carta de tu mano, además de elevarse, sale su imagen en grande a la izquierda (solo la imagen, sin botones; no recibe el ratón, aparece a los 120 ms, cambia al instante de una carta a otra y se va 100 ms después de salir de la mano). El clic abre a la izquierda su información (imagen y texto en castellano) y, al lado, su ventana de acciones; la carta queda elevada y resaltada y pasar por las demás solo las eleva. Clic en otra carta de la mano: cambian a esa; en la misma, un clic fuera o Esc: se cierran. El clic fuera **solo cierra** (no selecciona lo que haya debajo), salvo los botones de la barra de arriba y del panel derecho, que cierran y hacen lo suyo. Está en `js/ui/game.js` (un solo `pointerdown` en captura, sin capas por encima de la mesa).
- **Tocar una carta** (en el campo): en el **ordenador**, el clic la enseña en grande a la izquierda (y el clic derecho abre sus acciones). En el **móvil**, un toque la enseña en grande, sola y sin marco; tocando fuera se cierra. Si está en inglés, debajo hay un botón «Traducir al castellano»: usa el texto oficial de Scryfall si existe una impresión en español y, si no, una traducción automática (MyMemory, marcada como tal; necesita conexión y se guarda en el móvil). Las acciones, en el móvil, **manteniendo pulsada** la carta.
- **Lo que se gastaría**: al pasar el ratón por una carta de tu mano (o seleccionarla en el móvil) que puedes pagar ahora con lo que hay en tu campo y tu reserva, la carta se eleva y se iluminan, con el color del maná que darían, las fuentes que se girarían: primero la reserva, luego las de un solo color, dejando libres las que dan varios. Si no la puedes pagar, no pasa nada (y al lanzarla se avisa: «Puede que no tengas maná suficiente»). Es una estimación (`payEstimate` en `js/mana.js`: genérico, colores, {C}, híbrido, pirexiano con 2 vidas, X = 0 y cartas de dos caras) que se calcula solo en tu móvil. También al tocar una carta para verla: En el ordenador se ven en la mesa junto al menú; en el móvil, el zoom tapa la mesa, así que debajo de la carta aparecen esas fuentes iluminadas (y también en la mesa al arrastrarla).
- **Daño doble o repetido**: «Double all damage that creatures you control [with counters on them] would deal» (Raphael, the Muscle) se aplica solo. Para lo que la app no lee, el menú de la carta tiene «Duplicar su daño» (hasta el final del turno; se marca ×2) y, si ya ha hecho daño de combate este turno, «Repetir su daño (volver a atacar)», que hace el mismo daño a los mismos sitios.
- **Recuperar el maná**: tocar una tierra tuya girada pregunta si quieres recuperar su maná (por si la giraste sin querer): se endereza y lo que añadió sale de tu reserva. Si ese maná ya se gastó o cambió el paso, se avisa y se puede enderezar igualmente (queda en el registro). Las tierras sin girar no se giran con un toque: el pago automático las gira solo y a mano se usa «Girar» de su menú.
- **Sacrificar**: en el menú de tus permanentes; pregunta antes y dispara lo que toque al morir o dejar el campo.
- **Hacer daño**: en el menú de una criatura o un planeswalker; se escribe el daño y se ve el cálculo (resistencia − daño que ya tiene − el nuevo) antes de hacerlo.
- **Temporizador de la prioridad**: si quien tiene la prioridad tarda más de 10 s, sale una cuenta atrás de otros 10 s (todos la ven) y al acabar pasa sola. Se pausa mientras ese jugador tiene abierta una hoja (está respondiendo) y se puede quitar en Ajustes.
- **Mulligan sin decidir**: quien cambia de fase sin elegir se queda la mano (si le tocaba poner cartas en el fondo, se ponen las últimas de su mano).
- **Música de fondo**: en la partida (nunca en la portada) suena una pista de YouTube al 20 % de volumen. En *Ajustes* o tocando la nota ♪ (también Menú → Música) se elige «Aleatoria» (por defecto: una al azar en cada partida, sin repetir la anterior), una de las siete pistas o «Sin música». Usa el reproductor oficial de YouTube (IFrame Player API), pequeño en una esquina y en grande al abrir su panel; no se descarga ni se guarda en el móvil. Es de cada jugador (no se sincroniza) y sin conexión la partida sigue sin música.
- **Sonido del comandante**: cada vez que el comandante de cualquier jugador entra en el campo (al resolverse, no al lanzarlo), suena en todos los móviles (`assets/audio/Sonido_comandante.mp3`), con el volumen de «Efectos de sonido» de cada uno (a 0 %, en silencio).
- **Reverso de color**: el anfitrión da a cada jugador un color al entrar en la sala (seis, que además del tono cambian de luminosidad y llevan su símbolo: ● ▲ ◆ ■ ★ ✚). Sus cartas boca abajo (biblioteca, mano vista por los rivales, boca abajo en el campo o el exilio, animaciones) usan un reverso de ese color, hecho con CSS a partir de las cartas de la portada, y su ficha lleva ese borde.
- **Revelar cartas de la mano**: en el menú de una carta de tu mano, «Revelar» (a todos o a un jugador; hasta que la ocultes, hasta el final del turno o mientras esté en tu mano), «Revelar toda la mano» y «Ocultar». El anfitrión envía solo esa carta a quien debe verla; el resto de la mano sigue en dorsos. Los rivales la ven voltearse en tu mano (con la marca «Revelada») o como miniatura en tu ficha; tú, un ojo en la carta. Se acaba al cumplirse el plazo o al salir de tu mano, y el móvil que la veía la olvida. El registro lo cuenta solo a quienes la vieron.
- **Tapetes y universo**: cada jugador tiene su tapete, dentro del plano inclinado (por defecto, uno de los incluidos al azar; todos ven el mismo para cada jugador). En *Ajustes → Tapete* se elige uno o se sube una imagen (JPG, PNG o WebP de hasta 10 MB; se reduce a 1600 px, se pasa a WebP y se guarda en IndexedDB): solo la ves tú y no viaja por la red. «Oscurecer tapete» (0-70 %) ayuda a leer las cartas. Alrededor de la mesa, un fondo de espacio con estrellas (canvas, como mucho 200, que solo se dibuja al cambiar el tamaño) y nebulosas en CSS.
- Las reglas nunca dejan la partida atascada: si la app lee mal una carta, siempre se puede hacer la jugada igualmente y se avisa a todos en el registro. Con «Aplicar las reglas» desactivado, todo esto solo se avisa. Lo que la app no entiende se indica para hacerlo a mano.

## Cómo funciona la conexión

- El móvil anfitrión ejecuta la partida y es la fuente de verdad. A cada jugador le envía solo lo que puede ver: nadie recibe las cartas de la mano o la biblioteca de otro.
- La conexión entre móviles es WebRTC (librería PeerJS). El servidor gratuito de PeerJS solo sirve para presentar a los jugadores. Después, la partida va directa de móvil a móvil.
- Hace falta internet para entrar en la sala y para descargar los datos de las cartas de Scryfall. Las imágenes se guardan en el móvil al verlas.
- Algunas redes móviles impiden la conexión directa. Si os pasa, añade un servidor TURN en Ajustes → Conexión avanzada.
- El anfitrión debe mantener la app abierta y la pantalla encendida (la app intenta evitar que se apague). En iPhone, si la app pasa a segundo plano, la conexión se corta.

## Criaturas 0/0

Al lanzar una criatura 0/0 (que no entre con contadores +1/+1 que la app sepa leer), la app pregunta adónde va al resolverse: **al campo de batalla** (se queda aunque tenga resistencia 0, hasta que algo le dé resistencia; con resistencia negativa sí muere) o **al cementerio**. Hay criaturas 0/0 que se juegan igualmente; las reglas se avisan, no se bloquean.

## Chat de voz, chat de texto y Discord

- **Chat de voz**: en la barra de arriba (junto al circulito de la música) y en la sala de espera, el botón de auriculares («Unirse al chat de voz»). El micrófono **solo se pide al pulsarlo**, nunca al abrir la app ni al entrar en la sala. Al unirte sale el botón del micrófono (abierto, o tachado en rojo si te silencias; se recuerda para la próxima vez). En el móvil en vertical, por espacio, el micrófono ocupa el sitio de los auriculares y se sale desde *Menú › Voz*. Si no das permiso o no hay micrófono, puedes escuchar a los demás sin hablar.
- **Cómo funciona**: el audio va **directo de móvil a móvil** (WebRTC con PeerJS, en malla): cada jugador llama a cada uno de los demás que estén en la voz y, en cada pareja, llama solo el de identificador menor. El audio no pasa por el anfitrión, que solo lleva la lista de quién está dentro. Nunca se graba ni se guarda audio; al salir de la voz, de la sala o de la partida se paran las pistas del micrófono (el móvil deja de avisar de que está en uso). Si alguien se reconecta a la sala, su voz vuelve sola.
- **Límite: 6 jugadores** con voz a la vez (con malla, cada uno envía su audio a todos los demás). Al 7.º se le avisa («El chat de voz admite hasta 6 jugadores») y la partida sigue igual.
- En la ficha de cada jugador: auriculares (está en la voz), micrófono tachado (silenciado), un aviso si no hay conexión de voz con él y un **aro verde mientras habla**. En *Menú ☰ › Voz*: volumen de cada uno (0-100 %) y silenciarlo solo para ti (se recuerda por su nombre en tu móvil).
- *Ajustes › Sonido*: **Pulsar para hablar** (en el PC, mantén la tecla V; en el móvil, el botón del micrófono), **Bajar la música cuando alguien habla** (al 30 %, y vuelve con un fundido) y el sonido de los mensajes.
- **Chat de texto**: el bocadillo de la barra de arriba (con los mensajes sin leer). Los mensajes pasan por el anfitrión, que descarta los de más de 300 caracteres y más de uno por segundo y jugador. Se muestran siempre como texto (sin HTML ni enlaces que se puedan tocar) y solo duran lo que dura la sala. En solitario, «Mensaje» sigue apuntando una nota en el historial.
- **Discord del grupo**: pon el enlace (una invitación `discord.gg/…` o un canal `discord.com/channels/…`) en *Ajustes › Partida*. Sale un botón en el chat, en *Menú › Voz* y en la sala de espera; si lo pone el anfitrión, lo tienen todos los de la sala.

### Si la voz no conecta: servidor TURN

Con WiFi o con la mayoría de las conexiones basta con los servidores STUN (vienen puestos). Algunas redes móviles y de empresa no dejan conectar directamente: entonces la ficha de ese jugador sale con un aviso y «No hay conexión de voz con X (puede que su red necesite un servidor TURN)». Para eso hace falta un servidor TURN (por ejemplo, uno propio con coturn o un servicio con plan gratuito):

1. Pon su dirección en `data/ice.json`, **sin usuario ni contraseña** (este archivo es público en GitHub Pages):

   ```json
   { "iceServers": [
       { "urls": ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
       { "urls": "turn:mi-servidor.com:3478" }
   ] }
   ```
2. En cada móvil, en *Ajustes › Conexión avanzada*, escribe el **usuario y la contraseña** del TURN (se guardan solo en ese móvil y se aplican a los TURN de `data/ice.json`). También se puede poner ahí la dirección del TURN sin tocar el archivo.

No subas nunca credenciales al repositorio: cualquier credencial que viaje a una web pública se puede leer. Si tu servicio TURN da credenciales temporales, es mejor esa opción.

## Publicarla gratis en GitHub Pages

Los archivos de la app están en la raíz del repositorio, así que basta con activar GitHub Pages:

1. En el repositorio, ve a **Settings → Pages**.
2. En *Build and deployment*, elige **Deploy from a branch**, rama `main` y carpeta `/ (root)`. Pulsa **Save**.
3. En uno o dos minutos la app estará en `https://mrmeneillos.github.io/Mesa-proxy/` (la dirección exacta aparece en esa misma página).
4. Ábrela en el móvil y, en el menú del navegador, elige **Añadir a pantalla de inicio**. Se abrirá como una app.

Para invitar a alguien, crea una sala y pulsa **Invitar**: se comparte un enlace que abre directamente la pantalla para unirse.

## Probarla en tu ordenador

```bash
python3 -m http.server 8080
# abre http://localhost:8080
```

Para probar con móviles de tu red local necesitas HTTPS (los navegadores bloquean algunas funciones en HTTP). Lo más sencillo es GitHub Pages.

## Convertirla en APK de Android (opcional)

Con Node.js y Android Studio instalados, copia `index.html`, `sw.js`, `manifest.webmanifest` y las carpetas `css`, `js`, `lib` e `icons` a una carpeta `www/`, y después:

```bash
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap init "Mesa Proxy" es.mesaproxy.app --web-dir www
npx cap add android
npx cap open android   # en Android Studio: Build → Build APK
```

## Estructura del código

```
index.html, manifest.webmanifest, sw.js     página, instalación y modo sin conexión
css/app.css                                estilos (móvil primero)
lib/peerjs.min.js                          conexión WebRTC (PeerJS 1.5.4)
js/
  parser.js     lectura de listas de mazo en texto
  scryfall.js   API de Scryfall (máx. 10 peticiones/s) y formato compacto de carta
  formats.js    formatos y validación de mazos
  store.js      mazos, caché de cartas y ajustes en el móvil
  engine.js     motor de la mesa: zonas, turnos, pila, prioridad e información oculta
  net.js        sala del anfitrión y del invitado (PeerJS), reconexión y guardado
  wire.js       troceado de los mensajes grandes (PeerJS no admite mensajes JSON de 16 KB o más)
  cardinfo.js   ayudas para leer cartas (tipo, fuerza/resistencia, habilidades)
  effects.js    lector de efectos: convierte el texto de reglas en efectos que aplica el motor
  rules.js      reglas que comparten el motor y la interfaz: fuerza y habilidades de ahora, objetivos,
                bloqueos, regla de leyendas, mano máxima y coste final de un hechizo
  mana.js       maná: costes, fuentes de maná, reserva y cómo pagar un coste
  backgrounds.js fondos de la mesa (img/mesa/) y cuál toca en cada partida
  guide.js      modo aprendiz: consejos según el momento de la partida y explicación de tipos y palabras clave
  youtube.js    lectura de enlaces de YouTube para la música de fondo (la reproduce ui/music.js)
  stats.js      estadísticas de la partida (las apunta el motor; ui/stats.js las enseña)
  layout.js     cómo se coloca la mesa según la pantalla (móvil en vertical, en horizontal u ordenador) y qué rival se ve
                enfrente (viewRule)
  colors.js     colores de los jugadores (reverso de sus cartas y borde de su ficha)
  mats.js       tapetes del campo de batalla (los de img/mesa/) y cómo se elige el de cada jugador
  glosario.js   traducción aproximada sin conexión (palabras clave y frases habituales)
  reversos.js   diseños de reverso incluidos y limpieza del mensaje del reverso
  fichas.js     fichas frecuentes, ficha de texto (personalizada o sin conexión) y lista de recientes
  reparto.js    reparto del daño de combate entre varios bloqueadores (letal, automático y avisos)
  voz.js        chat de voz: llamadas en malla con PeerJS, micrófono, volumen, quién habla (sin pasar por el anfitrión)
  charla.js     lógica del chat de texto (límites), de la voz (quién llama, límite de 6, quién habla), de bajar la música,
                del enlace de Discord y de los servidores ICE (data/ice.json)
  ui/           pantallas (con iconos.js: iconos SVG, tips.js: nombres de los iconos, cardview.js: texto de la carta en
                castellano (el mismo en móvil y PC), settings.js: ajustes por secciones, phasehelp.js: ayuda de la fase,
                globalfx.js: efecto global, simbolos.js: símbolos de contadores y estados, rapido.js: botones rápidos de
                contadores y fichas, reparto.js: panel «Repartir daño», charla.js: botones de voz y chat, panel del chat y Menú › Voz, backs.js: reversos personalizados, music.js: música de fondo, sfx.js: efectos de sonido, mats.js: tapete y tu imagen, universe.js: el fondo de estrellas, priotimer.js: temporizador de la prioridad, anim.js: animaciones, stats.js: estadísticas y trigfeed.js: disparos de los rivales) (inicio, mazos, buscador, sala, partida) y componentes
assets/audio/   sonidos (Sonido_comandante.mp3: al entrar un comandante)
data/precons.json                          listas de los mazos precon
data/ayuda-fases.json                      textos editables de la ayuda de cada paso del turno
data/ice.json                              servidores STUN/TURN de la sala y de la voz (sin credenciales)
docs/planos/                               planos de la interfaz, encargo y progreso del rediseño (no se sirven sin conexión)
tools/precons.py                           genera data/precons.json
data/booster-sets.json                     ediciones con sobres para Sellado
tools/booster-sets.py                      genera data/booster-sets.json
tests/
  *.test.js       pruebas del lector de listas, la validación, el motor y las reglas (npm test)
  e2e/            prueba completa en Chrome con dos y tres jugadores conectados por WebRTC (ui.py: ayudas comunes)
```

## Pruebas

```bash
npm install
npm test                       # lector de listas, validación de formatos y motor de juego
node tests/e2e/peerserver.cjs  # servidor PeerJS local (en otra terminal)
python3 -m http.server 8080   # (en otra terminal)
python3 tests/e2e/run.py       # requiere Playwright: pip install playwright (lanza también traduccion.py e interfaz.py)
python3 tests/e2e/interfaz.py  # pantalla de partida rediseñada con tres jugadores (PC 1920 × 1080 y móvil 640 × 360)
python3 tests/e2e/traduccion.py # texto de las cartas en castellano durante la partida (PC y móvil girado)
python3 tests/e2e/learn.py     # modo aprendiz: consejos, cartas que brillan, guía y que no desborde a 360 px ni en horizontal
python3 tests/e2e/rules.py     # partidas con las reglas: a dos (jugando el anfitrión y el invitado), Commander, sin reglas y a seis
python3 tests/e2e/mesa3d.py    # mesa 3D con 2, 4 y 6 jugadores en vertical, horizontal y PC
python3 tests/e2e/partec.py    # reverso de color, música, sonido del comandante, revelar, tapetes (Commander a 4)
python3 tests/e2e/tapete.py    # el tapete entero y sin scroll en 640 × 360, 844 × 390, 360 × 740 y 1920 × 1080 (también en run.py)
python3 tests/e2e/cero.py      # criaturas 0/0: al lanzarlas, ¿al campo o al cementerio? (también en run.py)
python3 tests/e2e/charla.py    # chat de voz (micrófono simulado), chat de texto y Discord a tres (también en run.py)
python3 tests/e2e/rivales.py   # PC: mulligan con 3 rivales, cuadrícula de rivales, sus cartas en grande y doble clic para girar
python3 tests/e2e/prioridad.py   # sala sin prioridad: se resuelve al momento y la carta lanzada se ve en grande
python3 tests/e2e/imagenes.py    # cambiar la imagen de una carta del mazo por otra de sus impresiones
python3 tests/e2e/vidas.py       # vidas a mano con «¿Quién lo hace?» y el diagrama de Sankey «Quién dañó a quién»
```

`mesa3d.py` espía los mensajes que llega a cada móvil y comprueba que barajar no envía el orden, que en una partida a 4 nadie recibe cartas ocultas de otro, que los contadores de las pilas son correctos tras mover cartas, que al pasar el ratón por una carta pagable se elevan la carta y sus fuentes (y con una no pagable, nada), los dos toques del móvil, las fichas de los rivales, el rival ampliado y que nada desborda. `partec.py` comprueba que todos ven el mismo color de reverso y el mismo tapete para cada jugador, que una imagen subida no viaja nunca, que el aviso del comandante llega a todos y que al revelar una carta (a todos o a uno) solo la reciben quienes deben.

`rules.py` juega cinco partidas reales entre móviles simulados (con mazos distintos) y comprueba desde la pantalla cada regla (la partida a dos se juega dos veces: haciendo las jugadas el anfitrión y luego el invitado): tierras por turno, prioridad, objetivos protegidos y guarda, costes especiales, señores, equipos y auras, bloqueos ilegales, niebla, regla de leyendas, limpieza, fin de partida (vidas, veneno, comandante, biblioteca vacía), la sala sin «Aplicar las reglas» y una partida de seis jugadores con un eliminado, comparando en cada turno lo que ve cada móvil con el anfitrión.

`tests/e2e/sim.py` simula tres partidas a dos. La primera se centra en deshacer (un hechizo en la pila, un «pasar», el turno del otro, un dado que no se deshace) y en el combate visual (atacar, deshacer el ataque, bloquear tocando las cartas, con sus flechas). La segunda juega con el modo aprendiz junto a todo lo demás: consejos y brillos al jugar y deshacer una tierra, la guía al atacar y al bloquear con el combate visual, el turno rival sin revelar cartas ocultas y que todo quepa a 360 px. La tercera es una partida de Commander: quien empieza cambia de fase sin decidir el mulligan (se queda la mano), el aviso de que no roba, Command Tower con los colores del comandante, tripular un vehículo, Duplicant y Oblivion Ring (exiliar «con» una carta y devolverla), el comandante que brilla cuando te llega el maná, tierras de dolor y City of Brass que cuentan para pagar y restan la vida, tierras iguales agrupadas, el mareo en el centro de la carta y la fuerza/resistencia que baja con el daño. Se lanza igual que rules.py.

Las pruebas en Chrome simulan también YouTube (`tests/e2e/mock_youtube.py`): no hay que tener conexión y se comprueba lo que la app pide al reproductor (volumen, vídeo, apagar), y oEmbed (el título de las pistas que se añaden a la lista).

`interfaz.py` juega una partida a tres (Ana en el PC, Luis y Marta en el móvil girado) y comprueba la pantalla de los planos: el menú ☰ (empieza oculto; se cierra con Esc, tocando fuera y con ✕), rendirse y salir con su confirmación (y volver a entrar con el código), el circulito de la música siempre visible, el panel derecho minimizado (Robar y la acción principal funcionan) y ampliado, el icono de la siguiente fase en el botón principal, el nombre de los iconos (tooltip y pulsación larga sin activarlos), la pregunta del mulligan en una pastilla, la mano (ratón: elevar las pagables, clic para verla en grande y doble clic para lanzar; dedo: primer toque, segundo toque y pulsación larga; nada en los 20 px de abajo), la ayuda de la fase, los avisos de acciones fuera de fase a los otros dos jugadores, un efecto global con un solo «Deshacer», los reversos personalizados, el orden de Esc y que no se solapan las esquinas en 640 × 360, 1280 × 720 y 1920 × 1080 (capturas en `/tmp/shots-interfaz`). La mano va en abanico solapado: las pruebas tocan cada carta en la parte que se ve (`ui.py`).

La prueba completa simula la API de Scryfall, importa mazos (y los pasa del castellano al inglés y al revés), juega una partida en solitario (con la música: volumen, enlace propio, apagarla y que no tape la mesa) y otra a dos jugadores (pila, prioridad, vidas, reconexión del invitado y recuperación del anfitrión). También gira la pantalla a horizontal y la pone en tamaño de ordenador para comprobar la mesa en tres columnas, la vista ampliada, el clic derecho, la barra espaciadora y la pantalla completa.

## Tapetes de la mesa

Los tapetes son imágenes de fantasía (dragones, Cthulhu, una catedral, una cueva, una nebulosa…): cada jugador tiene el suyo en su lado del campo de batalla (al azar o el que elija en Ajustes; todos ven el mismo para cada jugador). Están en `img/mesa/` en WebP y se guardan en el móvil al verlas, para jugar sin conexión. La lista, con la parte que se ve en vertical (`pos`), cuánto se oscurece (`dim`) y su autor, está en `js/backgrounds.js`. Para añadir una: guárdala como `img/mesa/<id>.webp` (unos 1600 px de ancho) y añade su línea con el autor.

Las imágenes son de sus autores; se usan sin ánimo de lucro y con su crédito. El menú de la partida muestra el autor de los tapetes que hay en la mesa y la Ayuda tiene la lista completa. Si eres autor de alguna y quieres que pongamos tu nombre o que la quitemos, [abre un aviso](https://github.com/mrMeneillos/Mesa-proxy/issues).

| Tapete | Autor |
|---|---|
| Dragón en la ventisca | [Sandara](https://www.deviantart.com/sandara) |
| Cascada de los ciervos | sin identificar |
| Catedral de los cuervos | sin identificar |
| Cthulhu sobre la ciudad | sin identificar (firmada en la imagen) |
| Dragón de luz azul | sin identificar |
| Cthulhu en las profundidades | sin identificar |
| Nebulosa | sin identificar |
| Cueva de cristales | sin identificar (firmada en la imagen) |
| Dragón rojo y héroes | Wizards of the Coast (Dungeons & Dragons) |
| Ciudad del gran árbol | sin identificar |
| Estallido de energía | sin identificar |

## Aviso legal

Mesa Proxy es contenido de fans no oficial permitido por la Fan Content Policy. No está aprobado ni respaldado por Wizards. Parte de los materiales usados son propiedad de Wizards of the Coast. ©Wizards of the Coast LLC.

La lista de ediciones con sobres sale de las definiciones de sobres de https://github.com/taw/magic-search-engine.

Las listas de los mazos precon son las oficiales que publica Wizards of the Coast, recopiladas en https://github.com/taw/magic-preconstructed-decks.

Los iconos de la interfaz están dibujados a partir de [Tabler Icons](https://tabler.io/icons) (licencia MIT, © Paweł Kuna) y van como SVG en línea en `js/ui/iconos.js`.

Los datos y las imágenes de las cartas vienen de Scryfall. Su uso debe ser gratuito: no se puede cobrar por la app ni poner los datos tras un muro de pago. No recortes ni tapes el copyright ni el nombre del artista de las imágenes.

INSTRUCCIONES DE LA SESIÓN (léelas antes que el prompt)

1. Añade el repo mrMeneillos/Mesa-proxy con acceso de escritura (push), clónalo y lee el README.
2. Trabaja en la rama «rediseno-interfaz». Si ya existe en origin, haz checkout de ella y lee docs/planos/progreso.md para continuar donde se quedó; si no existe, créala desde main.
3. Planos de referencia: lee con la herramienta del proyecto (Projects, project_read) «planos/planos-interfaz.html» y guárdalo en docs/planos/ de la rama. Guarda también este prompt como docs/planos/prompt-interfaz.md.
4. Crea o actualiza docs/planos/progreso.md con los 14 bloques en el orden indicado más abajo (10; del 1 al 9; 11 y 12; 13 y 14) y su estado (pendiente / hecho / con problemas).
5. Antes de cambiar nada, lista las funciones que dependen de lo que vas a mover (eventos data-a del objeto A, claves de localStorage, selectores del e2e, reproductor de YouTube) y anótalas en progreso.md. Al terminar, confirma una por una que siguen funcionando. Conserva las claves de localStorage existentes o migra sus valores.
6. Al terminar CADA bloque: npm test, actualiza progreso.md, commit en castellano y git push a origin rediseno-interfaz. Así, si la sesión se corta por el límite de uso, no se pierde nada y otra sesión puede continuar.
7. NUNCA subas nada a main, no hagas merge ni abras pull requests.
8. Al final: la prueba completa (tests/e2e/run.py), capturas en 640 × 360 y 1920 × 1080, marca progreso.md con «TERMINADO» y dame un resumen breve de qué ha cambiado y qué falta probar en móviles y PC reales.

══════════════════════════════════════════════════════════════

ORDEN: haz primero el punto 10 (error de traducción en PC); después, del 1 al 9 y del 11 al 12; y por último, los puntos 13 y 14. (Hecho.) Después, la tarea de continuación del final: 17, 15, 18 y 16.

Tarea: rediseñar la pantalla de partida de Mesa Proxy en móvil horizontal y en PC para que sea más limpia: menús laterales minimizados, botones de acción con iconos, mesa más grande, mano solapada al estilo MTG Arena con animaciones, carta ampliada con clic, música en un circulito siempre visible con lista editable y ajustes por secciones. Además, cambiar el icono de ajustes de la página principal por un engranaje.

PLANOS DE REFERENCIA: docs/planos/planos-interfaz.html (te lo adjunto o lo subo al repo en esa ruta; si no lo encuentras, búscalo en los documentos del proyecto «planos/planos-interfaz.html» o pídemelo). Ábrelo en Chrome antes de empezar: tiene una leyenda de iconos y dos maquetas interactivas (móvil horizontal y PC) con el comportamiento y las animaciones que hay que reproducir. Sigue la disposición y el comportamiento; los colores y tamaños son orientativos. Copia el archivo a docs/planos/ si no está, y no lo añadas a SHELL de sw.js.

Antes de empezar: clona el repo, lee el README y revisa js/ui/game.js, js/ui/core.js, js/ui/screens.js, el CSS de la mesa, el código de la música, los ajustes y, si ya existen de tareas anteriores, js/mana.js y js/audio.js. Reutiliza lo que ya haya y no cambies las reglas ni la red.

━━━━━━━━━━ 1. BARRA SUPERIOR Y MENÚ IZQUIERDO (oculto por defecto) ━━━━━━━━━━

- La columna izquierda fija desaparece. Arriba a la izquierda, siempre visibles en la pantalla principal, quedan por este orden: el botón redondo ☰, el circulito de la música y una etiqueta compacta con el icono de la fase actual y el turno («T6 · Principal 1»).
- ☰ abre un panel lateral que se desliza por encima de la mesa (unos 220 px, transform translateX, 250 ms) con una capa oscura detrás. Se cierra tocando fuera, con su botón ✕ o con Esc en PC.
- Contenido, de arriba abajo:
  · fila de iconos: deshacer · historial · pantalla completa (solo en PC) · ajustes (engranaje);
  · la tarjeta del jugador: turno, vida, cartas en mano y en biblioteca;
  · espacio libre;
  · «Rendirse» (en rojo) y «Salir de la partida», separados del resto y cada uno con un diálogo de confirmación:
    – Rendirse: «Pierdes la partida. Los demás jugadores seguirán jugando.»
    – Salir: «Saldrás de la sala. Podrás volver a entrar con el mismo código mientras la partida siga.» (usa la reconexión que ya existe).
- Las preguntas de la partida («¿Te quedas esta mano?» con Mulligan / Quedarme y similares) se muestran como una pastilla compacta arriba (centrada en PC; en móvil, alineada a la derecha junto al botón del panel), no como una barra a todo el ancho.

Música (circulito, siempre visible junto a ☰)
- La música se ve como un botón circular, igual que el actual de la app, en la pantalla principal y justo al lado de ☰. Nunca se oculta, ni con el menú cerrado ni con el panel derecho minimizado.
- Si el círculo es el propio reproductor de YouTube, se mantiene así: el vídeo se ve recortado dentro del círculo, nunca oculto ni tapado, ni con opacidad 0 ni con un tamaño inferior al que tiene ahora. Si no lo es, convierte el círculo en el contenedor del reproductor.
- Al tocarlo se despliega justo debajo, sobre la mesa, un panel flotante con: la pista que suena, anterior, pausa/reproducir, siguiente, pista aleatoria, volumen con «−» y «+» de 1 en 1 % y el valor exacto, y un botón «Gestionar lista de música» que abre Ajustes > Sonido. Mientras está abierto, el círculo queda resaltado. Se cierra tocando de nuevo el círculo, tocando fuera o con Esc.
- Usa la lógica de la tarea de música (aleatoria sin repetir y silencio durante el audio del comandante), pero con la lista editable del punto 6.

━━━━━━━━━━ 2. PANEL DERECHO (minimizable) Y BOTONES CON ICONOS ━━━━━━━━━━

Panel
- El botón para plegarlo o ampliarlo es redondo y va arriba a la derecha.
- Minimizado (por defecto en móvil y en PC): una columna estrecha abajo a la derecha con solo «Robar carta» y el botón de la acción principal, siempre visibles.
- Ampliado: además, Modo Aprendiz, maná disponible y «Pasar turno».
- La mesa y la mano se ensanchan o estrechan con una transición de 250 ms. El estado se recuerda si así lo indica el ajuste.

Iconos (como en la leyenda de los planos)
- Todos los botones de acción son iconos, salvo «Pasar turno», que es el único con texto. Iconos de fase:
  · Enderezar: flecha circular.
  · Mantenimiento: reloj de arena.
  · Robo: una mano.
  · Fase principal 1: dos cartas solapadas con un «1».
  · Combate: espadas cruzadas.
  · Bloqueos: un escudo.
  · Daño de combate: una llama.
  · Fase principal 2: dos cartas solapadas con un «2».
  · Final: una luna.
- Otros botones:
  · Robar carta (acción manual): una mano con «+1».
  · Modo Aprendiz: un birrete.
  · Maná disponible: una gota con el número de fuentes sin girar.
- El botón de la acción principal es el más grande y destacado. Muestra el icono de la SIGUIENTE fase con «›» (por ejemplo, en Principal 1 muestra las espadas), y su nombre es «Ir a combate», «Ir a bloqueos», etc.
- Cualquier otro botón de acción que exista en la app sigue la misma regla. Si alguno no tiene un icono claro, déjalo con texto y dímelo.
- Los iconos van como SVG en línea en un módulo propio (por ejemplo, js/ui/iconos.js), sin fuentes ni librerías externas, para que funcionen sin conexión. Puedes basarte en Tabler Icons (licencia MIT): si lo haces, cítalo en el README.
- Cada icono lleva aria-label con su nombre. En PC, el nombre sale como tooltip al pasar el ratón. En móvil, sale al mantener pulsado el botón unos 450 ms, sin activarlo.
- Añade en Ajustes > Interfaz la opción «Nombres bajo los iconos» (desactivada por defecto), para quien prefiera ver el texto.
- Zona táctil de 44 px como mínimo.

━━━━━━━━━━ 3. MESA ━━━━━━━━━━

- Con los menús plegados, la mesa 3D ocupa casi todo el ancho y el alto disponible entre la barra superior y la mano.
- Si hay rivales, sus fichas se colocan como en la tarea de multijugador, sin tapar los botones de las esquinas.

━━━━━━━━━━ 4. MANO AL ESTILO MTG ARENA ━━━━━━━━━━

Disposición
- Cartas solapadas en abanico (cada una tapa más o menos el 55 % de la anterior), con un ligero giro y una curva hacia abajo en los extremos. Si hay muchas cartas, se solapan más en vez de salirse de la pantalla.
- La mano se sube respecto a la posición actual y respeta las zonas seguras del sistema: padding-bottom con env(safe-area-inset-bottom) + unos 24 px, y lo mismo a los lados en horizontal (notch). Ninguna carta debe quedar en la zona del gesto de «inicio/cerrar app».
- La mano no se inclina con la mesa 3D.

Móvil
- Primer toque: si la carta se puede pagar, se eleva y se amplía (unos 1,4×, por delante del resto) y se iluminan las tierras o fuentes de maná que la pagarían. Aparece el aviso «Toca otra vez o arrastra para lanzar».
- Segundo toque, o arrastrarla a la mesa: se lanza.
- Si no se puede pagar, no se eleva ni ilumina nada y sale «Puede que no tengas maná suficiente». Aun así se puede lanzar arrastrándola: las reglas se avisan, no se bloquean.
- Mantener pulsada una carta unos 450 ms la muestra en grande (punto 5).
- Tocar la mesa deselecciona.

PC
- Al pasar el ratón por encima, una carta que se pueda pagar sube un poco e ilumina las fuentes de maná que la pagarían. Una carta que no se pueda pagar no se mueve.
- Clic: muestra la carta en grande (punto 5). Un segundo clic en la misma carta la oculta.
- Para lanzarla: el botón «Lanzar» de la vista grande, doble clic sobre la carta o arrastrarla a la mesa.

Común
- Las cartas que no se pueden pagar se ven ligeramente apagadas. El cálculo es el de js/mana.js; si aún no existe, créalo como se describió en la tarea anterior (genérico, colores, incoloro, híbrido, phyrexiano, X = 0, maná flotante), con sus pruebas.
- Las tierras de la mano se pueden jugar siempre, sin cálculo de maná.

Animaciones
- Lanzar: la carta vuela desde la mano hasta su sitio (pila o campo, en la fila que corresponda) con FLIP y la Web Animations API, subiendo un poco a mitad del recorrido (unos 650 ms). Al llegar, las fuentes usadas se giran.
- Robar: una carta vuela desde la biblioteca hasta el final del abanico y se voltea al llegar.
- El abanico se recoloca suavemente cada vez que entra o sale una carta.
- Respeta prefers-reduced-motion y el interruptor «Animaciones»: sin animaciones, todo se coloca directamente, pero la iluminación del maná se mantiene.

━━━━━━━━━━ 5. CARTA AMPLIADA ━━━━━━━━━━

- En PC aparece en el mismo sitio y con el mismo tamaño que ahora (a la izquierda, por encima de la mesa), solo al hacer clic en una carta: de la mano, del campo o de cualquier pila pública. Se oculta con otro clic sobre la misma carta, con el botón «Cerrar» o con Esc.
- En móvil aparece centrada, al mantener pulsada la carta, y se cierra con «Cerrar» o tocando fuera.
- Debajo lleva una sombra suave (box-shadow o una capa oscura desenfocada) para que se distinga de la mesa.
- Muestra la imagen de Scryfall completa (sin recortar el copyright ni el artista) y el texto en castellano de la tarea de traducción. Si la carta está en tu mano y se puede pagar, lleva el botón «Lanzar».
- Nunca se puede ampliar una carta oculta de otro jugador.

━━━━━━━━━━ 6. AJUSTES (engranaje) Y LISTA DE MÚSICA ━━━━━━━━━━

- Se abren en una ventana centrada con 5 pestañas:
  · Sonido: música en cada partida (aleatoria de la lista / sin música), volumen de la música, volumen de efectos y la gestión de la lista de música (abajo).
  · Mesa: tapete, oscurecer tapete, fondo, animaciones (sí/no).
  · Juego: modo Aprendiz, avisos de reglas, en móvil «Lanzar con: dos toques / un toque».
  · Interfaz: recordar si el panel derecho estaba minimizado, modo zurdo (intercambia los lados de los paneles y de la barra superior), tamaño de la mano (pequeño / normal / grande), nombres bajo los iconos.
  · Partida: información de la sala, reconectar y el aviso de la Fan Content Policy.
- Las opciones que ya existan se mueven aquí: no las dupliques. Todo se guarda en localStorage, dentro de try/catch.

Lista de música editable (en Ajustes > Sonido)
- La lista empieza con la música por defecto actual y las 6 pistas de la tarea de música.
- Cada pista se ve con su título y un botón de papelera para quitarla. Al quitarla, sale un aviso «Pista quitada · Deshacer» unos segundos.
- Debajo hay un campo «Pega un enlace de YouTube» con el botón «Añadir». Acepta enlaces de vídeo (youtube.com/watch?v=, youtu.be/, /shorts/, /embed/ y music.youtube.com/watch?v=), extrae el ID de 11 caracteres e ignora list, index y start_radio. Si el enlace no es válido, sale un error en línea junto al campo. No se admiten duplicados.
- El título se obtiene con oEmbed (https://www.youtube.com/oembed?url=…&format=json). Si falla, la pista se añade como «Pista N» y el título se puede editar tocándolo. Los títulos también se pueden renombrar.
- Un botón «Restaurar lista original» devuelve la lista por defecto, con confirmación.
- Al empezar cada partida suena una pista al azar de la lista, sin repetir la anterior. Si la lista está vacía, no suena música. Si un vídeo no se puede reproducir (insertado desactivado o borrado), se salta al siguiente y la pista se marca con un aviso en la lista.
- La lista es local de cada jugador (localStorage, con un máximo de 50 pistas): no se sincroniza por la red.

━━━━━━━━━━ 7. PÁGINA PRINCIPAL ━━━━━━━━━━

- El botón de la página principal que abre los ajustes de conexión y similares cambia su icono actual por un engranaje, el mismo dibujo que el engranaje de la partida, con aria-label «Ajustes» y una zona táctil de 44 px como mínimo. No cambies lo que hace el botón.

━━━━━━━━━━ 8. BOTÓN DE AYUDA DE FASE ━━━━━━━━━━

- Arriba a la derecha, justo al lado del botón que muestra u oculta el panel derecho, va un botón redondo del mismo tamaño con un signo de interrogación dentro de un círculo (aria-label «Ayuda de la fase»). Siempre visible, en móvil y en PC. No está en los planos: colócalo a la izquierda del botón del panel, con la misma separación que los botones de la barra superior izquierda.
- Al pulsarlo se despliega debajo un panel flotante que dice:
  · en qué fase y paso estás, con su icono y si es tu turno o el de otro jugador;
  · qué puedes hacer ahora, en 2 o 3 líneas sencillas. Por ejemplo:
    – Principal 1 en tu turno: «Puedes jugar una tierra (solo una por turno) y lanzar criaturas, conjuros, artefactos, encantamientos y planeswalkers. Cuando quieras atacar, pulsa las espadas.»
    – Turno de otro jugador: «Solo puedes lanzar instantáneos, cartas con destello y activar habilidades cuando tengas prioridad.»
  · el siguiente paso y el botón que lleva a él.
- Los textos de cada fase y paso (enderezar, mantenimiento, robo, principal 1, inicio del combate, declarar atacantes, declarar bloqueadores, daño de combate, fin del combate, principal 2, final y limpieza) van en un archivo de datos editable (por ejemplo, data/ayuda-fases.json), con una versión para tu turno y otra para el turno de otro jugador.
- Se cierra pulsando otra vez el botón, tocando fuera o con Esc. Si cambia la fase con el panel abierto, el texto se actualiza solo.
- Con el modo Aprendiz activado, el panel se abre solo durante unos segundos al empezar cada fase de tu turno.

━━━━━━━━━━ 9. AVISOS DE ACCIONES FUERA DE FASE ━━━━━━━━━━

- ANTES de hacer nada de este punto, comprueba si la app ya avisa a los demás jugadores cuando alguien hace una acción fuera de su momento. Si ya existe, no lo dupliques: solo revisa que cumple lo de abajo, completa lo que falte y anótalo en el resumen.
- Cuando un jugador haga algo que no corresponde a la fase o al momento, el anfitrión (js/engine.js) lo detecta y envía un aviso a TODOS los demás jugadores. Casos mínimos:
  · jugar una tierra fuera de su fase principal, en el turno de otro, con la pila no vacía o siendo la segunda del turno;
  · lanzar una criatura, conjuro, artefacto, encantamiento o planeswalker sin destello fuera de su fase principal, en el turno de otro o con la pila no vacía;
  · declarar atacantes fuera de su paso de declarar atacantes, o bloqueadores fuera del suyo;
  · robar cartas fuera del paso de robo (el aviso dice «ha robado N cartas fuera de la fase de robo»: puede ser legal por un efecto, así que solo informa);
  · enderezar permanentes fuera del paso de enderezar.
- El aviso NO bloquea la acción (las reglas se avisan, no se bloquean):
  · los demás ven una notificación breve con un icono de alerta, por ejemplo «⚠ Luis ha lanzado [carta] fuera de su fase principal», y queda registrada en el historial, marcada como aviso;
  · el jugador que hizo la acción ve «Se ha avisado al resto de jugadores» y puede deshacerla si fue un error.
- Información oculta: el aviso solo nombra cartas que ya son públicas (hechizos lanzados, tierras jugadas, permanentes). Las cartas robadas solo se cuentan, nunca se nombran.
- Las cartas con destello y los instantáneos no generan aviso, ni tampoco las habilidades activadas. Si no se puede saber si una acción es legal (efectos raros), no avises: es mejor un aviso de menos que uno falso.
- En Ajustes > Juego, el anfitrión puede elegir «Avisos de acciones fuera de fase: Sí (por defecto) / No» para toda la sala.

━━━━━━━━━━ 10. ERROR: LA TRADUCCIÓN NO FUNCIONA EN PARTIDA EN PC ━━━━━━━━━━

- Error comunicado: en PC, durante la partida, el texto de las cartas no aparece traducido al castellano (la vista de información o la carta ampliada siguen en inglés). Hazlo ANTES que los demás puntos de interfaz, porque la carta ampliada del punto 5 depende de ello.
- Pasos:
  · reprodúcelo en Chrome de escritorio (1920 × 1080) en una partida, con Scryfall y el traductor simulados;
  · busca la causa: por ejemplo, que el clic en PC abra una vista que no llama a la traducción, que se use otro componente que en móvil, que falle la petición al traductor (CORS o límite) o la caché de IndexedDB, o que dependa de un evento táctil;
  · arréglala en el origen: que móvil y PC usen el mismo código para mostrar la información de una carta;
  · anota la causa y la solución en el resumen.
- Comprueba también que funcionan las tres fuentes: impresión en español, traducción automática y glosario sin conexión.

━━━━━━━━━━ 11. EFECTOS GLOBALES SOBRE EL CAMPO ━━━━━━━━━━

- Añade un botón de icono «Efecto global» (icono de explosión o de planeta, con tooltip o pulsación larga) en el panel derecho ampliado y en la fila de iconos del menú izquierdo. Abre una ventana (en móvil, una hoja que sube desde abajo) en tres pasos:
  1) A QUÉ: tipo (criaturas, artefactos, encantamientos, tierras, planeswalkers, todos los permanentes, todos los no tierra) y de quién (todos los jugadores, los míos, los de mis rivales o los de un jugador concreto). Filtros opcionales: color, fichas sí/no, giradas o enderezadas, fuerza o valor de maná menor o igual / mayor o igual que N.
  2) QUÉ HACER:
     · destruir (van al cementerio de su dueño; las fichas desaparecen);
     · exiliar;
     · devolver a la mano de su dueño;
     · barajar en la biblioteca de su dueño;
     · girar o enderezar;
     · poner N contadores (+1/+1, −1/−1 o un contador con nombre libre) o quitarlos;
     · +X/+X o −X/−X hasta el final del turno;
     · hacer N de daño a cada uno.
  3) CONFIRMAR: la lista de cartas afectadas, con miniaturas y una casilla para desmarcar cada una. Las que tengan indestructible, protección o similar (según el texto de Scryfall) vienen desmarcadas con un aviso, para destruir, por ejemplo, todas las criaturas salvo las indestructibles.
- Accesos rápidos al principio de la ventana: «Destruir todas las criaturas», «Destruir todos los encantamientos», «Destruir todos los artefactos», «+1/+1 a mis criaturas», «Enderezar todo lo mío».
- Lo ejecuta el anfitrión (js/engine.js) como UNA sola acción:
  · se puede deshacer con un solo «Deshacer»;
  · el historial lo registra («X: destruir todas las criaturas (7)»);
  · todos los jugadores reciben una notificación;
  · los movimientos usan la animación de cambio de zona, escalonados unos 60 ms entre carta y carta;
  · una criatura con resistencia 0 o menos tras −X/−X o contadores va al cementerio como comprobación de estado.
- Si afecta a permanentes de otros jugadores, sale un aviso, pero no se bloquea (las reglas se avisan, no se bloquean).
- Solo afecta a permanentes del campo de batalla, que son públicos: nunca toca ni revela manos ni bibliotecas.

━━━━━━━━━━ 12. REVERSOS DE CARTA PERSONALIZADOS ━━━━━━━━━━

- En Ajustes > Mesa, la opción «Reverso de mis cartas» con estas opciones: «Color del jugador» (por defecto, el reverso con su color de la tarea anterior), uno de varios diseños incluidos (crea 4 o 5 variantes hechas con CSS o SVG) o «Subir imagen».
- Subir imagen:
  · acepta JPG, PNG y WebP de hasta 10 MB;
  · se recorta a proporción de carta (63:88) con una vista previa en la que se puede mover y hacer zoom;
  · se reduce a unos 300 × 418 px en WebP (como mucho unos 60 KB) y se guarda en IndexedDB;
  · tiene un botón para borrarla.
- El reverso es el MISMO para todas las cartas de un jugador: nunca por carta, porque eso revelaría qué carta es.
- Los demás ven tu reverso: el anfitrión lo reparte una vez al entrar en la sala y lo reenvía si cambia. Los diseños incluidos viajan solo por su identificador.
- Cada jugador tiene en Ajustes > Mesa «Ver reversos personalizados de otros jugadores: Sí (por defecto) / No». Con «No», ve los reversos de los demás con su color de jugador. Sirve para evitar imágenes molestas.
- La app no incluye el dorso oficial de Magic entre los diseños.
- Si una imagen falla o tarda, se usa el reverso de color.

━━━━━━━━━━ 15. SÍMBOLOS PARA ACCIONES DE CARTA Y CONTADORES ━━━━━━━━━━

- Objetivo: identificar de un vistazo los contadores y las acciones sobre las cartas, sin leer texto. Usa los mismos SVG en línea de js/ui/iconos.js (punto 2), con aria-label y el nombre como tooltip en PC o al mantener pulsado en móvil.

Menú de acciones de una carta
- Al tocar o hacer clic en un permanente propio aparece una barra o rueda de iconos alrededor de la carta (no una lista de texto), con las acciones más usadas primero:
  · Girar / Enderezar: flecha curva de 90°.
  · Atacar: espadas cruzadas. Bloquear: escudo.
  · Añadir contador: círculo con «+».
  · Voltear (cartas de dos caras): flecha circular doble.
  · Boca abajo: ojo tachado. Revelar: ojo.
  · Ampliar: lupa.
  · Copiar / crear ficha: dos cuadrados.
  · Al cementerio: lápida. Exiliar: remolino. A la mano: mano. A la biblioteca: pila de cartas con flecha (arriba o abajo).
  · Sacrificar: puñal. Destruir: explosión.
- Las acciones menos usadas van tras un icono «más» (tres puntos). En móvil, cada icono tiene 44 px de zona táctil como mínimo y la barra no puede salirse de la pantalla.
- Si la app ya tiene este menú con texto, conviértelo a iconos sin cambiar lo que hace cada acción ni sus eventos data-a.

Contadores en las cartas
- Cada tipo de contador se ve sobre la carta como una insignia con su símbolo, su color y el número. Nunca solo color, para que se distingan también sin ver colores:
  · +1/+1: verde con «+1».
  · −1/−1: rojo con «−1».
  · Lealtad: escudo con el número (planeswalkers).
  · Veneno: gota.
  · Energía: rayo.
  · Experiencia: estrella.
  · Carga: batería.
  · Tiempo: reloj de arena.
  · Escudo: escudo pequeño.
  · Cualquier otro: círculo con las iniciales del nombre libre.
- Si una carta tiene muchos tipos de contadores, se apilan en una columna y, a partir de 3, se agrupan en una insignia «+N» que se despliega al tocarla.
- Tocar una insignia suma 1, mantenerla pulsada o hacer clic derecho resta 1, y al llegar a 0 la insignia desaparece. Todo pasa por el motor y se puede deshacer.
- Los +1/+1 y −1/−1 se anulan entre sí (regla de Magic), y la fuerza y resistencia resultantes se muestran en una esquina de la carta, en verde si suben y en rojo si bajan.
- Los contadores de jugador (veneno, energía, experiencia y daño de comandante) usan los mismos símbolos junto a su vida y en las fichas de rival.

Estados de la carta
- Girada: además de rotar 90°, un pequeño símbolo de flecha curva en la esquina.
- Mareada (entró este turno, sin prisa): un pequeño «zZ».
- Atacando: espadas. Bloqueando: escudo. Boca abajo: ojo tachado.

Coherencia
- El historial, las notificaciones y los avisos usan los mismos símbolos delante del texto (por ejemplo, «[espadas] Luis ataca con…»).
- El panel de ayuda «?» (punto 8) incluye una leyenda de todos los símbolos.

Pruebas de este punto
- e2e: añadir y quitar contadores con las insignias (tocar suma, mantener resta, a 0 desaparece) y comprobar que el motor guarda el valor.
- Unitaria: los +1/+1 y −1/−1 se anulan.
- e2e: el menú de acciones muestra iconos con aria-label, cabe en 640 × 360 y girar o enderezar funciona desde él.
- Capturas para revisar que las insignias no tapan el nombre ni la fuerza y resistencia de la carta.

━━━━━━━━━━ 18. BOTONES RÁPIDOS: CREAR FICHAS Y AÑADIR CONTADORES ━━━━━━━━━━

- En la fila de iconos del menú lateral izquierdo, añade dos botones SIN texto, solo con símbolo (SVG de js/ui/iconos.js), con aria-label y el nombre como tooltip en PC o al mantener pulsado en móvil:
  · «Crear ficha»: una carta con un «+» o una moneda/ficha con «+».
  · «Añadir contadores»: el círculo con «+» de los contadores del punto 15.
- Al pulsar cualquiera de los dos, el menú se cierra solo para dejar ver la mesa.

Añadir contadores
1) Entra en modo selección: una pastilla arriba dice «Elige una carta o un jugador» con un botón ✕ para cancelar (también se cancela con Esc o tocando el botón otra vez). Los objetivos válidos se resaltan: permanentes de cualquier jugador y los retratos o fichas de los jugadores (para veneno, energía y experiencia).
2) Al tocar el objetivo se abre un panel compacto junto a él (en móvil, una hoja que sube desde abajo sin tapar la carta) con:
  · una fila por tipo de contador con su símbolo del punto 15 (+1/+1, −1/−1, lealtad, veneno, energía, experiencia, carga, tiempo, escudo y los que ya tenga la carta);
  · botones «−» y «+» de 44 px y el número actual;
  · «Otro contador…» para escribir un nombre libre;
  · los más usados para ese tipo de objetivo, arriba (por ejemplo, +1/+1 en criaturas, lealtad en planeswalkers, veneno en jugadores).
3) Los cambios se aplican al momento a través del motor (cada pulsación es una acción que se puede deshacer, pero las pulsaciones seguidas sobre el mismo contador se agrupan en una sola entrada del historial). El botón «Listo» cierra el panel.
- Opción «Seguir añadiendo»: si está activada, tras cerrar el panel vuelve al modo selección para elegir otra carta.

Crear fichas
1) Se abre un panel con:
  · Fichas frecuentes, en una cuadrícula de iconos con su nombre corto: Tesoro, Pista, Comida, Sangre, Soldado 1/1 blanco, Zombi 2/2 negro, Espíritu 1/1 blanco con vuela, Goblin 1/1 rojo, Elfo guerrero 1/1 verde, Bestia 3/3 verde, Ángel 4/4 blanco con vuela y Copia (de un permanente; pide elegirlo).
  · «Fichas de las cartas de esta partida»: las fichas que crean las cartas de los mazos en juego, sacadas de Scryfall (all_parts con component «token»). Va primero si hay alguna.
  · «Buscar ficha»: busca en Scryfall (t:token), respetando el límite de 10 peticiones por segundo y con caché.
  · «Ficha personalizada»: nombre, fuerza/resistencia, colores (con los símbolos de maná), tipos y habilidades en texto libre.
2) Opciones antes de crear: cantidad (− / + de 1 en 1), «entra girada» y «entra atacando» (esta última solo en combate).
3) Al confirmar, el motor crea las fichas en el campo de quien las crea, con la animación de entrada (escalonadas si son varias) y una entrada en el historial («[ficha] Toni crea 3 Soldado 1/1»). Se puede deshacer como una sola acción.
- Las fichas se ven con la imagen de Scryfall si existe (sin recortar copyright ni artista) o con un diseño propio con su nombre, tipo y fuerza/resistencia. Llevan una pequeña marca de «ficha».
- Si una ficha sale del campo de batalla, desaparece (no va al cementerio, ni al exilio ni a la mano), con una animación de desvanecerse.
- Recuerda en cada jugador las 6 últimas fichas creadas, en localStorage, como accesos rápidos al principio del panel.

Pruebas de este punto
- e2e:
  · los dos botones están en el menú, sin texto, con aria-label;
  · añadir contadores: elegir una criatura, +3 en +1/+1, la insignia muestra +3 y la fuerza y resistencia se actualizan; «Deshacer» lo revierte; poner veneno a un jugador funciona;
  · crear 3 fichas de Soldado 1/1: aparecen 3 en el campo de quien las crea y en el historial; todos los jugadores las ven;
  · una ficha destruida desaparece y no va al cementerio;
  · el panel cabe en 640 × 360 y en 360 px de ancho.
- Unitarias del motor: crear N fichas, ficha que sale del campo deja de existir, contadores de jugador.

━━━━━━━━━━ 16. REPARTIR EL DAÑO DE COMBATE ENTRE VARIOS BLOQUEADORES ━━━━━━━━━━

Regla (reglas actuales, sin «orden de asignación de daño» desde Magic Foundations): si una criatura atacante es bloqueada por dos o más criaturas, su controlador reparte su daño de combate como quiera entre los bloqueadores. Además:
- Arrollar: para asignar daño al jugador o planeswalker defensor, primero debe asignar daño letal a todos los bloqueadores (contando el daño que ya tengan marcado), y el resto puede ir al defensor.
- Toque mortal: 1 punto de daño cuenta como letal.
- Si una criatura bloquea a varias atacantes, su controlador reparte igual su daño entre ellas.
- Con daño de primer golpe y daño normal, el reparto se hace en cada uno de los dos pasos de daño.

Implementación
- Si la app ya tiene algo parecido, revísalo y complétalo con lo de abajo, sin duplicarlo.
- En el paso de daño de combate, por cada atacante bloqueada por 2 o más criaturas (o con arrollar), y por cada bloqueadora que bloquee a varias atacantes, se abre para su controlador un panel «Repartir daño» con:
  · arriba: la carta que hace el daño y su fuerza (por ejemplo, «Daño por repartir: 6»), con un contador de lo que queda por repartir;
  · una fila por cada criatura que recibe daño: miniatura, nombre, resistencia, daño ya marcado, un indicador «letal» cuando se llega al daño letal (teniendo en cuenta toque mortal), y botones «−» y «+» de 44 px para asignar de 1 en 1 (mantener pulsado avanza más deprisa);
  · con arrollar: una fila más para el jugador o planeswalker defensor;
  · el botón «Repartir automático», que asigna daño letal a cada bloqueador en el orden en que aparecen y pone el resto en el último, o en el defensor si hay arrollar;
  · el botón «Confirmar».
- Avisos (no bloquean: las reglas se avisan, no se bloquean):
  · si el total asignado no coincide con la fuerza: «Faltan/sobran N puntos por asignar»;
  · con arrollar, si asignas daño al defensor sin haber asignado daño letal a todos los bloqueadores: aviso;
  · si el daño de un bloqueador es menor que el letal y pones daño en otro, no hace falta avisar (ya no existe el orden de asignación).
- En móvil, el panel es una hoja que sube desde abajo, cabe en 640 × 360 y 360 px de ancho, y no tapa la carta atacante.
- Se usan los iconos del rediseño (espadas, escudo, llama del daño) y las insignias de contadores del punto 15 si ya existen.
- El anfitrión (js/engine.js) aplica todo el daño de combate a la vez al confirmar. Después, las comprobaciones de estado mandan al cementerio a las criaturas con daño letal, como ya haga la app.
- Los demás jugadores ven el reparto en el historial («[espadas] Luis reparte 6 de daño: 3 a Oso, 3 a Elfo») y en una notificación. Con el panel de reparto abierto, los demás ven el aviso «Luis está repartiendo el daño…».
- Se puede deshacer con «Deshacer» como una sola acción.
- Si el controlador no reparte en 60 segundos, o se desconecta, no se aplica nada automáticamente: la partida espera, y el anfitrión tiene un botón para aplicar «Repartir automático» en su lugar.

Pruebas de este punto
- Unitarias del motor:
  · atacante 5/5 bloqueada por un 2/2 y un 3/3, repartiendo 2 y 3: mueren las dos;
  · repartir 4 y 1: muere solo la 2/2 (que recibe 4);
  · arrollar 6/6 contra un 2/2: hasta 4 al defensor; asignar al defensor sin dar daño letal al bloqueador genera aviso;
  · toque mortal 3/3 contra tres bloqueadores: 1 a cada uno basta como letal;
  · una bloqueadora que bloquea a dos atacantes reparte su daño;
  · con primer golpe, el reparto se pide en cada paso de daño;
  · «Repartir automático» da el resultado esperado;
  · un solo «Deshacer» revierte todo el daño del paso.
- e2e con 2 y 3 jugadores: el panel aparece solo al controlador que reparte, los demás ven «está repartiendo el daño», y el resultado y el historial coinciden en todos. Cabe en 640 × 360 y 360 px de ancho.

━━━━━━━━━━ 17. CORRECCIÓN: MESA COMPLETA, CAPAS SUPERPUESTAS Y ELEVACIÓN DE CARTAS ━━━━━━━━━━

━━━━━━━━━━ PROBLEMA ━━━━━━━━━━

En móvil, la barra superior (header) y el contenedor de la mano tapan parte del campo de batalla: el tapete se ve cortado. Además, esos contenedores ocupan espacio y bloquean los toques aunque estén vacíos («barreras invisibles»).

━━━━━━━━━━ 1. CAPAS: EL CAMPO OCUPA TODA LA PANTALLA ━━━━━━━━━━

- El campo de batalla (con el tapete y la perspectiva 3D) ocupa TODA la pantalla: position fixed o absolute con inset: 0, y se dimensiona para que el tapete se vea entero en 640 × 360, en 360 px de ancho en vertical y en PC.
- La barra superior, los botones de las esquinas, el panel derecho y la mano dejan de ocupar espacio en el flujo de la página: son capas independientes superpuestas al campo (position absolute o fixed, con su z-index).
  · Sus contenedores son transparentes (sin fondo), con pointer-events: none.
  · Solo los elementos interactivos tienen pointer-events: auto: cada botón, cada carta de la mano, la etiqueta de la fase y los paneles abiertos.
  · Así, un toque en un hueco entre botones o entre cartas llega al campo que hay debajo.
- Revisa que ningún otro contenedor (envoltorios de la mano, la barra superior, el panel derecho, las fichas de rival, los avisos) tenga fondo opaco, alto fijo o márgenes que tapen o reserven espacio sobre el campo.
- Para que se lean los botones y textos sobre cualquier tapete, cada botón lleva su propio fondo semitransparente (por ejemplo, rgba(10, 20, 48, 0.7)) y, si hace falta, un borde. Nada de franjas de fondo a todo el ancho.
- Respeta las zonas seguras: las capas usan env(safe-area-inset-*), pero el tapete sí puede verse por debajo de ellas.
- Ten en cuenta que transform, filter y opacity crean contextos de apilamiento: comprueba que los z-index quedan como se espera (cartas de la mano por encima del campo, paneles y diálogos por encima de todo).

━━━━━━━━━━ 2. ELEVAR CARTAS DE LA MANO (AL ESTILO MTG ARENA) ━━━━━━━━━━

PC
- Al pasar el ratón por encima de una carta de la mano, esa carta sube (translateY de unos −30 px y scale 1,15), se endereza (rotate 0) y queda POR ENCIMA de todas las demás (z-index mayor), en unos 120 ms. Las vecinas se separan un poco hacia los lados para dejarla ver.
- Si se puede pagar, se iluminan las fuentes de maná que la pagarían. Si no, la carta sube igual para poder leerla, pero sin iluminar nada y algo apagada.
- Al quitar el ratón, todo vuelve a su sitio.
- El clic sigue mostrando la carta ampliada (con un segundo clic se oculta), y el doble clic, el botón «Lanzar» o arrastrarla la lanzan.
- Asegúrate de que el hover funciona aunque las cartas estén solapadas: la carta bajo el ratón es la que se eleva, no la de al lado. Usa el área real de cada carta y que la elevada no «robe» el hover a sus vecinas al moverse.

Móvil
- Primer toque en una carta de la mano: la carta se eleva por encima de las demás (mismo efecto que el hover de PC, un poco mayor: scale 1,3) Y se muestra su información: la carta ampliada con el texto en castellano.
  · La información sale en un panel que NO tapa la carta elevada ni la mano: encima de la mano, centrado o al lado contrario, según el espacio. Debe caber en 640 × 360 y en 360 px de ancho.
  · Si se puede pagar, se iluminan las fuentes de maná y aparece el botón «Lanzar».
- Segundo toque en la misma carta, el botón «Lanzar» o arrastrarla al campo: se lanza.
- Tocar otra carta: cambia la selección a esa. Tocar el campo o fuera: se cierra todo y la carta vuelve a su sitio.
- Esto sustituye a la pulsación larga para ver la carta en la mano. La pulsación larga se mantiene solo para los nombres de los botones de icono y para ver cartas del campo.

Común
- Animaciones solo con transform y opacity. Respeta prefers-reduced-motion y el interruptor «Animaciones» (sin animación, la carta cambia de posición directamente).

━━━━━━━━━━ PRUEBAS ━━━━━━━━━━

- e2e en 640 × 360, en 360 × 740 (vertical) y en 1920 × 1080:
  · el tapete se ve completo: su rectángulo está dentro de la pantalla y no lo tapa ningún contenedor opaco;
  · con document.elementFromPoint, un punto en el hueco entre dos botones de la barra superior y otro en un hueco junto a la mano devuelven un elemento del campo, no un contenedor de la barra o de la mano;
  · tocar una carta del campo que queda por debajo de la zona de la mano (en un hueco sin cartas) la selecciona;
  · PC: al pasar el ratón por una carta de la mano, tiene el mayor z-index de la mano y está desplazada hacia arriba; al quitarlo, vuelve;
  · móvil: el primer toque eleva la carta y muestra su información en castellano sin tapar la carta; el segundo toque la lanza; tocar el campo lo cierra.
- Capturas en los tres tamaños para comparar con los planos.
- npm test y tests/e2e/run.py completos. Arregla lo que falle.

━━━━━━━━━━ 13. REQUISITOS ━━━━━━━━━━

- Todos los botones miden como mínimo 44 px de zona táctil, aunque se vean más pequeños. Todo cabe sin desbordes en un móvil horizontal de 640 × 360 y en PC desde 1280 × 720. La vista vertical sigue como en la tarea de multijugador, pero con los mismos iconos.
- Esc cierra, en este orden: la carta ampliada, los ajustes, el panel de ayuda, el panel de música y el menú.
- Interfaz en castellano. Mantén el aviso de la Fan Content Policy.
- Sube VERSION en sw.js y añade a SHELL los archivos nuevos (por ejemplo, js/ui/iconos.js y data/ayuda-fases.json), pero no docs/planos/.

━━━━━━━━━━ 14. PRUEBAS ━━━━━━━━━━

- npm test, con pruebas unitarias de:
  · la extracción del ID de YouTube (todos los formatos de enlace, enlaces no válidos y duplicados);
  · que la pista aleatoria nunca repite la anterior y que con la lista vacía no hay música;
  · el cálculo de maná, si se ha creado o cambiado.
- tests/e2e/run.py, ampliado para que compruebe:
  · que el menú izquierdo empieza oculto, se abre con ☰ y se cierra con Esc y tocando fuera;
  · que rendirse y salir piden confirmación y hacen lo esperado;
  · que el circulito de la música está visible con el menú cerrado y abierto y con el panel derecho minimizado, y que despliega y pliega sus opciones;
  · que se puede añadir un enlace a la lista de música y quitar una pista (simula oEmbed y YouTube: nada de peticiones reales);
  · que con el panel derecho minimizado, Robar y la acción principal siguen visibles y funcionan;
  · que el botón de la acción principal muestra el icono de la siguiente fase y tiene su aria-label;
  · en PC: pasar el ratón por una carta pagable la eleva e ilumina sus fuentes; con una no pagable no pasa nada; clic muestra la carta ampliada y un segundo clic la oculta; el doble clic la lanza;
  · en móvil: el primer toque eleva, el segundo lanza, y mantener pulsado muestra la carta ampliada;
  · que ninguna carta de la mano queda en los 20 px inferiores de la pantalla en 640 × 360;
  · que el botón de ajustes de la página principal tiene el engranaje y aria-label «Ajustes»;
  · que el botón de ayuda está junto al del panel derecho, muestra la fase actual y su texto, y se actualiza al cambiar de fase;
  · avisos con 3 jugadores: jugar una tierra en el turno de otro y lanzar un conjuro con la pila no vacía generan un aviso en los otros 2 jugadores y en el historial; un instantáneo no genera aviso; el aviso de robo no incluye el nombre de ninguna carta; la acción no se bloquea.
- Unitarias del motor para cada caso de aviso de acción fuera de fase, incluidos los que NO deben avisar (destello, instantáneos, habilidades activadas).
- Traducción: e2e en 1920 × 1080 que abre la información de una carta durante la partida y comprueba que el texto sale en castellano en los tres casos (impresión en español, traducción automática y glosario sin conexión). Repite la prueba en 640 × 360.
- Efectos globales:
  · unitarias: destruir todas las criaturas (las fichas desaparecen, las indestructibles desmarcadas se quedan), +1/+1 a mis criaturas, −2/−2 mata a las de resistencia 2, y un solo «Deshacer» lo revierte todo;
  · e2e con 3 jugadores: todos ven el resultado y la notificación, y ningún mensaje incluye cartas de manos o bibliotecas.
- Reversos:
  · e2e: un reverso subido llega a los demás y todas las cartas boca abajo de ese jugador lo usan;
  · con «Ver reversos personalizados: No», se ve el color del jugador;
  · el mensaje del reverso es el mismo para todas las cartas y no contiene datos de ninguna carta.
- Haz capturas en 640 × 360 y 1920 × 1080 y compáralas con los planos para revisar que no hay solapes. Arregla lo que falle.

No subas a main hasta que yo lo diga. Al terminar, resúmeme qué ha cambiado y qué falta probar en móviles y PC reales: el gesto del borde inferior en iPhone y Android, la pulsación larga en cartas y botones, el arrastre al campo, la sombra de la carta ampliada y añadir enlaces de YouTube desde el móvil.

══════════════════════════════════════════════════════════════

TAREA DE CONTINUACIÓN (3 de diciembre de 2026)

Tarea de continuación (puntos 17, 15, 18 y 16): corrección de la mesa en móvil, símbolos para acciones y contadores, botones rápidos de fichas y contadores, y reparto del daño de combate.

- Trabaja en la rama «rediseno-interfaz», sobre lo que ya está hecho. Si estás en una sesión nueva: añade el repo mrMeneillos/Mesa-proxy con permiso de escritura, clónalo, lee el README, haz checkout de la rama y lee docs/planos/progreso.md.
- ORDEN:
  1. Punto 17, la corrección de capas y mano, porque afecta a toda la pantalla de partida.
  2. Punto 15, los símbolos, porque los siguientes puntos los usan.
  3. Punto 18, los botones rápidos.
  4. Punto 16, el reparto del daño.
  Si alguno ya está hecho (míralo en progreso.md y en el código), revísalo, completa lo que falte y sigue.
- Añade estos puntos a docs/planos/progreso.md y a docs/planos/prompt-interfaz.md.
- Al terminar CADA punto: npm test, actualiza progreso.md, haz commit en castellano y git push a origin rediseno-interfaz.

(Los puntos 17, 15, 18 y 16 están arriba.)

━━━━━━━━━━ NORMAS Y CIERRE ━━━━━━━━━━

- Interfaz en castellano, 44 px de zona táctil como mínimo, sin desbordes a 360 px, y nunca enviar a un jugador cartas ocultas de otro.
- Sube VERSION en sw.js y añade a SHELL los archivos nuevos.
- Al final: npm test y tests/e2e/run.py completos, y capturas en 640 × 360, 360 × 740 y 1920 × 1080. Arregla lo que falle.
- Último commit y push a origin rediseno-interfaz. Nunca subas nada a main.
- Dame un resumen breve de qué ha cambiado y qué falta probar en móviles y PC reales: tocar cartas del campo junto a la mano, el hover con cartas solapadas, el primer toque en móvil y el panel de reparto del daño en pantallas pequeñas.
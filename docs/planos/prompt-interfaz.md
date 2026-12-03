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

ORDEN: haz primero el punto 10 (error de traducción en PC); después, del 1 al 9 y del 11 al 12; y por último, los puntos 13 y 14.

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

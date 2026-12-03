# Rediseño de la interfaz de partida · progreso

Rama: `rediseno-interfaz` (nunca a `main`). Planos: `docs/planos/planos-interfaz.html`. Encargo: `docs/planos/prompt-interfaz.md`.

Estados: **pendiente** · **hecho** · **con problemas**.

| Orden | Bloque | Estado | Notas |
|---|---|---|---|
| 1 | 10. Error: la traducción no funciona en partida en PC | hecho | Causa: en el PC el clic abría el menú de la carta (hoja `gcard`), que pintaba el texto en inglés con `faceHtml` y nunca llamaba a `spanishFor`; la traducción solo existía en el zoom del móvil y tras pulsar un botón. Solución: `js/ui/cardview.js` (un único componente para móvil y PC, en el zoom, el menú de la carta y la pila), traducción automática al enseñar la carta (con «Cartas en castellano») y glosario sin conexión (`js/glosario.js`). Pruebas: `tests/glosario.test.js` y `tests/e2e/traduccion.py` (1920 × 1080 y 640 × 360). |
| 2 | 1. Barra superior y menú izquierdo (oculto por defecto) + música en circulito | hecho | Sin columna izquierda en horizontal y PC: ☰, circulito de la música y fase arriba (`hudHtml`); menú ☰ deslizante con deshacer, historial, pantalla completa (PC), ajustes, tarjeta del jugador, «Más acciones» (la hoja de siempre), Rendirse y Salir con confirmación; preguntas en pastilla (`askHtml`). Música: el circulito es el reproductor (vídeo recortado, sin capa encima), siempre visible (también con el menú abierto, por encima de él) y con panel flotante (anterior, pausa, siguiente, aleatoria, volumen ±1 %, gestionar lista). Esc por prioridades (`escClosers` en core.js). Tooltip/pulsación larga: `js/ui/tips.js`. |
| 3 | 2. Panel derecho minimizable y botones con iconos | hecho | `rpHtml`: botón redondo arriba a la derecha (sin repintar: 250 ms), minimizado por defecto (Robar carta + acción principal), ampliado con Modo Aprendiz, maná (gota con las fuentes) y «Pasar turno». `barParts()` decide los botones una sola vez para la barra vertical y el panel. Iconos SVG en `js/ui/iconos.js` (Tabler, MIT). La acción principal muestra el icono de la siguiente fase con «›» y se llama «Ir a combate», «Ir a bloqueos»… Otros con icono: Responder (rayo), Pasar prioridad (⏭), Decidir disparo (destellos), Confirmar bloqueos / No bloquear (escudo), Lista de bloqueos, Seguir sin esperar, Estadísticas. **Con texto (sin icono claro):** «Descartarte N cartas», «¿Contrarrestar X?» y «Elegir con qué X te quedas». |
| 4 | 3. Mesa | hecho | `fitArena()` mide cuánto encoge el tapete al inclinarse y lo alarga para llenar el alto entre la barra de arriba y la mano; el ancho llega hasta el panel derecho (que se pliega). En el móvil girado tu lado es compacto (filas a la izquierda, pilas 2 × 2, vida debajo) y las cartas del campo más pequeñas. Las fichas de los rivales siguen como en el multijugador, dentro de la zona de la mesa (no tapan las esquinas). La pastilla de preguntas no tapa la fase (en el móvil girado la fase se queda en icono + turno). |
| 5 | 4. Mano al estilo MTG Arena | hecho | Abanico solapado (55 %, se solapa más si no cabe: `min()` con `cqw`), giro y curva; padding inferior `env(safe-area-inset-bottom)` + 24 px + margen de la curva; no se inclina con la mesa. Móvil: primer toque eleva 1,4× e ilumina fuentes («Toca otra vez o arrastra para lanzar»); si no se puede pagar, «Puede que no tengas maná suficiente» (arrastrando se lanza igual); pulsación larga = carta en grande; tocar la mesa deselecciona; «Lanzar con: un toque» (ajuste `oneTap`). PC: pasar el ratón eleva solo las pagables; clic = carta en grande, otro clic la oculta; doble clic o arrastrar lanza. Animaciones: vuelo de 650 ms (FLIP + WAAPI, ya en anim.js), las fuentes se giran al llegar la carta (`animation-delay`), robar vuela al final del abanico y se voltea, el abanico se recoloca con FLIP. Sin animaciones o con «reducir movimiento», todo directo (la iluminación se mantiene). Lo hecho en 4 y 5 va en el mismo commit (dependen uno del otro). |
| 6 | 5. Carta ampliada | hecho | `showZoom()` único para móvil (centrada, pulsación larga, se cierra con «Cerrar» o tocando fuera) y PC (a la izquierda, por encima de la mesa, del tamaño de la antigua vista ampliada; clic, otro clic en la misma la oculta, «Cerrar» o Esc). Sombra suave debajo, imagen completa de Scryfall, texto en castellano (cardview.js), «Lanzar»/«Jugar tierra» si está en tu mano y se puede pagar, y «Acciones» (el menú de la carta). Nunca se amplía una carta oculta de otro. |
| 7 | 6. Ajustes (engranaje) y lista de música | hecho | `js/ui/settings.js`: ventana centrada (hoja `gset`, clase `modal`) con Sonido, Mesa, Juego, Interfaz y Partida. Movido aquí (y quitado de la portada y del menú de la partida para no duplicarlo): música, volúmenes, tapete, animaciones, combate visual, temporizador de la prioridad, modo Aprendiz. Nuevo: fondo (espacio/liso), avisos de reglas, «Lanzar con» (dos toques / un toque), avisos fuera de fase (anfitrión), recordar panel, modo zurdo, tamaño de la mano, nombres bajo los iconos, reconectar. Lista de música editable en `localStorage` (`mtgprox.musicList`, máx. 50): papelera con «Pista quitada · Deshacer», añadir enlace (valida y no admite duplicados, error en línea), título con oEmbed o «Pista N», renombrar tocando el título, «Restaurar lista original» con confirmación; las pistas que fallan se marcan con ⚠ y se saltan. El enlace propio antiguo (`musicUrl`) se añade a la lista. |
| 8 | 7. Página principal (engranaje) | hecho | El botón de la portada usa el mismo engranaje que la partida (Tabler, compartido en `core.js` desde `iconos.js`), con `aria-label="Ajustes"`, tooltip y 44 × 44 px. Hace lo mismo que antes (abre Ajustes). |
| 9 | 8. Botón de ayuda de fase | hecho | `js/ui/phasehelp.js` + `data/ayuda-fases.json` (12 pasos, versión «tuyo» y «otro», editable; si no carga, los textos de guide.js). Botón redondo «?» a la izquierda del del panel (también en vertical, en la barra de arriba). Panel flotante: paso con icono, de quién es el turno, qué puedes hacer y el siguiente paso con su botón. Se cierra con el botón, tocando fuera (el botón de avanzar no lo cierra, para ver cómo cambia) o con Esc; se actualiza solo. Con el modo Aprendiz se abre 4,5 s al empezar cada paso de tu turno. |
| 10 | 9. Avisos de acciones fuera de fase | pendiente | |
| 11 | 11. Efectos globales sobre el campo | pendiente | |
| 12 | 12. Reversos de carta personalizados | pendiente | |
| 13 | 13. Requisitos | pendiente | |
| 14 | 14. Pruebas | pendiente | |

## Lo que depende de lo que se va a mover (comprobar al final, una por una)

### Eventos `data-a` / `data-lp` del objeto A en la pantalla de partida
- Cabecera y menú: `gMenu` (hoja «Menú de la partida»), `logSheet` (registro), `gUndo` (deshacer, `.g-top [data-a=gUndo]` en las e2e), `learnToggle` (birrete, `.g-top [data-a=learnToggle]`), `fullscreen`, `musicSheet` (nota ♪), `phaseSheet` (`.phase`, `.phase em`), `stackSheet`, `help`.
- Barra de acciones (`.g-bar`): `gDraw`, `nextPhase`, `endTurn`, `passPrio`, `respond`, `openChoice`, `forceChoice`, `openTrig`, `openBlocks`, `fxBlkGo`, `forceNext`, `statsOpen`, `forceResolve`.
- Mulligan (`.mull`): `mulligan`, `keep` (y la hoja `bottom`: `bottomSel`, `bottomDone`).
- Partida terminada / rendirse / salir: `rematch`, `gLeave`, `concede`.
- Maná: `manaSheet` (`.manabar`), `poolAdj`.
- Cartas: `cardZoom` (toque/clic), `cardMenu` (pulsación larga / clic derecho, `data-lp`), `handZoom` (lupa `.hzoom`), `revZoom`, `stackItem`, `zone`, `pStats`, `viewP`, `exOpen`.
- Modo aprendiz: `guideMin`, `guideSheet`.
- Gestos de la mano (`js/ui/handgest.js`): `A.handSelect`, `A.payHint`, arrastre al campo (`.drag-ghost`, `body.hand-drag`).
- Teclado: barra espaciadora → `.g-bar .btn.primary`; Esc → cierra la hoja de arriba y el zoom.

### Claves de localStorage (prefijo `mtgprox.`)
- `settings` (un objeto): `name`, `cardLang`, `fx`, `music` (antiguo), `musicTrack`, `musicUrl` (antiguo), `musicVol`, `sfxVol`, `prioTimer`, `anim`, `learn`, `mat`, `matDim`, `peerHost`, `peerPort`, `peerPath`, `peerSecure`, `turnUrl`, `turnUser`, `turnPass`.
- `lastTrack` (última pista que sonó), `tr.<oracle_id|nombre>` (traducciones guardadas), `hostSave`, `lastDeck`, `lastBg`, `manaCheck`, `rulesCheck`, `smoothHand`, `preconCmd`, `sealed`, `sets2`, `tok.*`, `cards`, `decks`.
- IndexedDB: tapete propio (`js/ui/mats.js`).

### Selectores de las pruebas en Chrome (tests/e2e/*.py)
- Muy usados: `#sheet`, `#dialog`, `.g-bar`, `.g-bar [data-a=passPrio]`, `.g-bar .btn.primary`, `.g-top [data-a=gUndo]`, `.g-top [data-a=learnToggle]`, `.phase em`, `.mull [data-a=keep]`, `.hand .hcard`, `.hand .hcard.lift`, `.hand .hslot.sel`, `.hand .hslot.sel .hzoom`, `.zoomv`, `.zoomv .zv-tr`, `.zoomv [data-z=tr]`, `.manabar`, `#app .board .cd.pay-hi`, `.guide`, `.over`, `.rival .rclose`, `.players.opps .otok`, `.pchip`, `.stackp`, `#music`, `#payMsg`, `.drag-ghost`, `#prioTimer`, `#fxArrows`.
- Botones por nombre: «Mando», «Robar», «Pasar prioridad», «Menú», «Mulligan», «Quedarme».

### Reproductor de YouTube (`js/ui/music.js`)
- `#music` (fijo, 44 px, redondo) con `.music-frame` (iframe del reproductor oficial) y `.music-tap` (`data-a=musicSheet`). Se coloca sobre `.music-slot` de la cabecera; con la hoja «Música» abierta pasa a `.big`.
- El iframe no se mueve en el DOM (moverlo lo recarga). Hoja `music` con `select[data-ch=musicPick]` y volúmenes `data-in=musicVol` / `sfxVol`.
- Pruebas: `tests/e2e/mock_youtube.py` simula la API.

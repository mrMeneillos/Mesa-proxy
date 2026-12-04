// Iconos de la interfaz: SVG en línea (funcionan sin conexión, sin fuentes ni librerías externas).
// Dibujos basados en Tabler Icons (https://tabler.io/icons, licencia MIT, © Paweł Kuna); los de las fases siguen la
// leyenda de los planos (docs/planos/planos-interfaz.html).
// Uso: ico('swords') da el <svg>. Los botones llevan aria-label con su nombre (tooltip en el PC, pulsación larga en
// el móvil: ver js/ui/tips.js).
import { esc } from '../util.js';

export const P = {
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>',
  music: '<path d="M3 17a3 3 0 1 0 6 0a3 3 0 0 0 -6 0M13 17a3 3 0 1 0 6 0a3 3 0 0 0 -6 0"/><path d="M9 17V4h10v13M9 8h10"/>',
  undo: '<path d="M9 14l-4 -4l4 -4"/><path d="M5 10h11a4 4 0 1 1 0 8h-1"/>',
  history: '<path d="M12 8v4l2 2"/><path d="M3.05 11a9 9 0 1 1 .5 4m-.5 5v-5h5"/>',
  maximize: '<path d="M4 8V6a2 2 0 0 1 2 -2h2M4 16v2a2 2 0 0 0 2 2h2M16 4h2a2 2 0 0 1 2 2v2M16 20h2a2 2 0 0 0 2 -2v-2"/>',
  minimize: '<path d="M15 19v-2a2 2 0 0 1 2 -2h2M15 5v2a2 2 0 0 0 2 2h2M5 15h2a2 2 0 0 1 2 2v2M5 9h2a2 2 0 0 0 2 -2V5"/>',
  // Engranaje: el mismo en la portada y en la partida
  gear: '<path d="M10.325 4.317c.426 -1.756 2.924 -1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543 -.94 3.31 .826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572c1.756 .426 1.756 2.924 0 3.35a1.724 1.724 0 0 0 -1.066 2.573c.94 1.543 -.826 3.31 -2.37 2.37a1.724 1.724 0 0 0 -2.572 1.065c-.426 1.756 -2.924 1.756 -3.35 0a1.724 1.724 0 0 0 -2.573 -1.066c-1.543 .94 -3.31 -.826 -2.37 -2.37a1.724 1.724 0 0 0 -1.065 -2.572c-1.756 -.426 -1.756 -2.924 0 -3.35a1.724 1.724 0 0 0 1.066 -2.573c-.94 -1.543 .826 -3.31 2.37 -2.37c1 .608 2.296 .07 2.572 -1.065z"/><path d="M9 12a3 3 0 1 0 6 0a3 3 0 0 0 -6 0"/>',
  flag: '<path d="M5 5a5 5 0 0 1 7 0a5 5 0 0 0 7 0v9a5 5 0 0 1 -7 0a5 5 0 0 0 -7 0V5zM5 21v-7"/>',
  logout: '<path d="M14 8V6a2 2 0 0 0 -2 -2H5a2 2 0 0 0 -2 2v12a2 2 0 0 0 2 2h7a2 2 0 0 0 2 -2v-2"/><path d="M9 12h12l-3 -3M18 15l3 -3"/>',
  // Fases
  untap: '<path d="M19.95 11a8 8 0 1 0 -.5 4m.5 5v-5h-5"/>',
  hourglass: '<path d="M6.5 7h11M6.5 17h11"/><path d="M6 20v-2a6 6 0 1 1 12 0v2a1 1 0 0 1 -1 1H7a1 1 0 0 1 -1 -1zM6 4v2a6 6 0 1 0 12 0V4a1 1 0 0 0 -1 -1H7a1 1 0 0 0 -1 1z"/>',
  hand: '<path d="M8 11V7.5a1.5 1.5 0 0 1 3 0V10M11 9.5v-3a1.5 1.5 0 0 1 3 0V10M14 7.5a1.5 1.5 0 0 1 3 0V10"/><path d="M17 9.5a1.5 1.5 0 0 1 3 0V14a6 6 0 0 1 -6 6h-2h.208a6 6 0 0 1 -5.012 -2.7l-.196 -.3c-.312 -.479 -1.407 -2.388 -3.286 -5.728a1.5 1.5 0 0 1 .536 -2.022a1.867 1.867 0 0 1 2.28 .28L8 13"/>',
  cards: '<path d="M3.604 7.197l7.138 -3.109a.96 .96 0 0 1 1.27 .527l4.924 11.902a1 1 0 0 1 -.514 1.304l-7.137 3.109a.96 .96 0 0 1 -1.271 -.527L3.09 8.5a1 1 0 0 1 .514 -1.304z"/><path d="M15 4h1a1 1 0 0 1 1 1v3.5M20 6c.264 .112 .52 .217 .768 .315a1 1 0 0 1 .53 1.311L19 13"/>',
  swords: '<path d="M21 3v5l-11 9l-4 4l-3 -3l4 -4l9 -11zM5 13l6 6"/><path d="M14.32 17.32L18 21l3 -3l-3.365 -3.365M10 5.5L8 3H3v5l3 2.5"/>',
  shield: '<path d="M12 3a12 12 0 0 0 8.5 3a12 12 0 0 1 -8.5 15a12 12 0 0 1 -8.5 -15a12 12 0 0 0 8.5 -3"/>',
  shieldCheck: '<path d="M12 3a12 12 0 0 0 8.5 3a12 12 0 0 1 -8.5 15a12 12 0 0 1 -8.5 -15a12 12 0 0 0 8.5 -3"/><path d="M9 12l2 2l4 -4"/>',
  shieldOff: '<path d="M17.67 17.667a12 12 0 0 1 -5.67 3.333a12 12 0 0 1 -8.5 -15c.794 .036 1.583 -.006 2.357 -.124M9.019 3.703a12 12 0 0 0 2.981 -.703a12 12 0 0 0 8.5 3a12 12 0 0 1 -1.012 6.832M3 3l18 18"/>',
  flame: '<path d="M12 12c2 -2.96 0 -7 -1 -8c0 3.038 -1.773 4.741 -3 6c-1.226 1.26 -2 3.24 -2 5a6 6 0 1 0 12 0c0 -1.532 -1.056 -3.94 -2 -5c-1.786 3 -2.791 3 -4 2z"/>',
  moon: '<path d="M12 3c.132 0 .263 0 .393 0a7.5 7.5 0 0 0 7.92 12.446a9 9 0 1 1 -8.313 -12.454z"/>',
  // Otros botones
  school: '<path d="M22 9L12 5L2 9l10 4l10 -4v6"/><path d="M6 10.6V16a6 3 0 0 0 12 0v-5.4"/>',
  droplet: '<path d="M7.502 19.423c2.602 2.105 6.395 2.105 8.996 0c2.602 -2.105 3.262 -5.708 1.566 -8.546l-4.89 -7.26c-.42 -.625 -1.287 -.803 -1.936 -.397a1.376 1.376 0 0 0 -.41 .397l-4.893 7.26c-1.695 2.838 -1.035 6.441 1.567 8.546z"/>',
  panelOpen: '<path d="M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2H6a2 2 0 0 1 -2 -2zM15 4v16M10 10l-2 2l2 2"/>',
  panelClose: '<path d="M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2H6a2 2 0 0 1 -2 -2zM15 4v16M9 10l2 2l-2 2"/>',
  help: '<path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0M12 17v.01"/><path d="M12 13.5a1.5 1.5 0 0 1 1 -1.5a2.6 2.6 0 1 0 -3 -4"/>',
  prev: '<path d="M20 5v14l-12 -7zM4 5v14"/>',
  next: '<path d="M4 5v14l12 -7zM20 5v14"/>',
  pause: '<path d="M6 6a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v12a1 1 0 0 1 -1 1H7a1 1 0 0 1 -1 -1zM14 6a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v12a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1z"/>',
  play: '<path d="M7 4v16l13 -8z"/>',
  shuffle: '<path d="M18 4l3 3l-3 3M18 20l3 -3l-3 -3"/><path d="M3 7h3a5 5 0 0 1 5 5a5 5 0 0 0 5 5h5M21 7h-5a4.98 4.98 0 0 0 -3 1m-4 8a4.98 4.98 0 0 1 -3 1H3"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M5 6v.01M5 12v.01M5 18v.01"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2 -2l1 -12M9 7V4a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v3"/>',
  refresh: '<path d="M20 11a8.1 8.1 0 0 0 -15.5 -2m-.5 -4v4h4M4 13a8.1 8.1 0 0 0 15.5 2m.5 4v-4h-4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  alert: '<path d="M12 9v4M10.363 3.591l-8.106 13.534a1.914 1.914 0 0 0 1.636 2.871h16.214a1.914 1.914 0 0 0 1.636 -2.87L13.637 3.59a1.914 1.914 0 0 0 -3.274 0zM12 16h.01"/>',
  youtube: '<path d="M2 8a4 4 0 0 1 4 -4h12a4 4 0 0 1 4 4v8a4 4 0 0 1 -4 4H6a4 4 0 0 1 -4 -4z"/><path d="M10 9l5 3l-5 3z"/>',
  bolt: '<path d="M13 3v7h6l-8 11v-7H5l8 -11"/>',
  sparkles: '<path d="M16 18a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2zm0 -12a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2zm-7 12a6 6 0 0 1 6 -6a6 6 0 0 1 -6 -6a6 6 0 0 1 -6 6a6 6 0 0 1 6 6z"/>',
  check: '<path d="M5 12l5 5L20 7"/>',
  pass: '<path d="M3 5v14l8 -7zM14 5v14l8 -7z"/>',
  chart: '<path d="M3 13a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1H4a1 1 0 0 1 -1 -1zM15 9a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v10a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1zM9 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v14a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1zM4 20h14"/>',
  // Efecto global: una explosión
  burst: '<path d="M12 2.5l1.9 4.6l4.6 -2.1l-2 4.7l4.9 1.3l-4.4 2.5l3 4l-5 -.4l-.6 5l-2.4 -4.4l-3.9 3.2l.4 -5l-5 -.2l3.7 -3.4l-4.2 -2.6l4.9 -.9l-1.4 -4.8l4.4 2.4z"/>',
  stack: '<path d="M12 4L4 8l8 4l8 -4l-8 -4M4 12l8 4l8 -4M4 16l8 4l8 -4"/>',
  skip: '<path d="M4 5v14l12 -7zM20 5v14"/>',
  more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',
  edit: '<path d="M4 20h4L18.5 9.5a2.828 2.828 0 1 0 -4 -4L4 16v4M13.5 6.5l4 4"/>',
  upload: '<path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2 -2v-2M7 9l5 -5l5 5M12 4v12"/>',
  eye: '<path d="M10 12a2 2 0 1 0 4 0a2 2 0 0 0 -4 0"/><path d="M21 12c-2.4 4 -5.4 6 -9 6c-3.6 0 -6.6 -2 -9 -6c2.4 -4 5.4 -6 9 -6c3.6 0 6.6 2 9 6"/>',
  // Contadores, estados y acciones de carta (js/ui/simbolos.js y el menú de una carta)
  arrowUp: '<path d="M12 5v14M18 11l-6 -6l-6 6"/>',
  arrowDown: '<path d="M12 5v14M18 13l-6 6l-6 -6"/>',
  loyalty: '<path d="M12 3a12 12 0 0 0 8.5 3a12 12 0 0 1 -8.5 15a12 12 0 0 1 -8.5 -15a12 12 0 0 0 8.5 -3"/><path d="M8.5 13.5l3.5 -3l3.5 3"/>',
  star: '<path d="M12 17.75l-6.172 3.245l1.179 -6.873l-5 -4.867l6.9 -1l3.086 -6.253l3.086 6.253l6.9 1l-5 4.867l1.179 6.873z"/>',
  battery: '<path d="M6 7h11a2 2 0 0 1 2 2v.5a.5 .5 0 0 0 .5 .5a.5 .5 0 0 1 .5 .5v3a.5 .5 0 0 1 -.5 .5a.5 .5 0 0 0 -.5 .5v.5a2 2 0 0 1 -2 2H6a2 2 0 0 1 -2 -2V9a2 2 0 0 1 2 -2"/><path d="M7 10v4M10 10v4"/>',
  book: '<path d="M3 19a9 9 0 0 1 9 0a9 9 0 0 1 9 0M3 6a9 9 0 0 1 9 0a9 9 0 0 1 9 0M3 6v13M12 6v13M21 6v13"/>',
  tap: '<path d="M4.05 11a8 8 0 1 1 .5 4m-.5 5v-5h5"/>',
  eyeOff: '<path d="M10.585 10.587a2 2 0 0 0 2.829 2.828M16.681 16.673a8.717 8.717 0 0 1 -4.681 1.327c-3.6 0 -6.6 -2 -9 -6c1.272 -2.12 2.712 -3.678 4.32 -4.674m2.86 -1.146a9.055 9.055 0 0 1 1.82 -.18c3.6 0 6.6 2 9 6c-.666 1.11 -1.379 2.067 -2.138 2.87M3 3l18 18"/>',
  coin: '<path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0"/><path d="M8 12a4 4 0 1 0 8 0a4 4 0 0 0 -8 0"/>',
  msg: '<path d="M8 9h8M8 13h6M18 4a3 3 0 0 1 3 3v8a3 3 0 0 1 -3 3h-5l-5 3v-3H6a3 3 0 0 1 -3 -3V7a3 3 0 0 1 3 -3z"/>',
  heart: '<path d="M19.5 12.572l-7.5 7.428l-7.5 -7.428a5 5 0 1 1 7.5 -6.566a5 5 0 1 1 7.5 6.572"/>',
  circlePlus: '<path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0M9 12h6M12 9v6"/>',
  tokenPlus: '<path d="M5 5a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2H7a2 2 0 0 1 -2 -2z"/><path d="M9 12h6M12 9v6"/>',
  skull: '<path d="M12 4c4.418 0 8 3.358 8 7.5c0 1.901 -.755 3.637 -2 4.96v2.54a1 1 0 0 1 -1 1H7a1 1 0 0 1 -1 -1v-2.54c-1.245 -1.322 -2 -3.058 -2 -4.96c0 -4.142 3.582 -7.5 8 -7.5zM10 17v3M14 17v3"/><path d="M8 11a1 1 0 1 0 2 0a1 1 0 0 0 -2 0M14 11a1 1 0 1 0 2 0a1 1 0 0 0 -2 0"/>',
  mountain: '<path d="M3 20h18l-6.921 -14.612a2.3 2.3 0 0 0 -4.158 0z"/><path d="M7.5 11l2 2.5l2.5 -2.5l2 3l2.5 -2"/>',
  ban: '<path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0M5.7 5.7l12.6 12.6"/>',
  copy: '<path d="M7 9.667A2.667 2.667 0 0 1 9.667 7h8.666A2.667 2.667 0 0 1 21 9.667v8.666A2.667 2.667 0 0 1 18.333 21H9.667A2.667 2.667 0 0 1 7 18.333z"/><path d="M4.012 16.737A2.005 2.005 0 0 1 3 15V5c0 -1.1 .9 -2 2 -2h10c.75 0 1.158 .385 1.5 1"/>',
  link: '<path d="M9 15l6 -6M11 6l.463 -.536a5 5 0 0 1 7.071 7.072L18 13M13 18l-.397 .534a5.068 5.068 0 0 1 -7.127 0a4.972 4.972 0 0 1 0 -7.071L6 11"/>',
  unlink: '<path d="M11 6l.463 -.536a5 5 0 0 1 7.071 7.072L18 13M13 18l-.397 .534a5.068 5.068 0 0 1 -7.127 0a4.972 4.972 0 0 1 0 -7.071L6 11M3 3l18 18"/>',
  transfer: '<path d="M20 10H4l5.5 -6M4 14h16l-5.5 6"/>',
  grave: '<path d="M7 21V9a5 5 0 0 1 10 0v12M5 21h14M10 11h4M12 9v5"/>',
  libTop: '<path d="M12 14V4M8 8l4 -4l4 4M4 20h16"/>',
  libBottom: '<path d="M12 10v10M8 16l4 4l4 -4M4 4h16"/>',
  crown: '<path d="M12 6l4 6l5 -4l-2 10H5L3 8l5 4z"/>',
  repeat: '<path d="M4 12V9a3 3 0 0 1 3 -3h13m-3 -3l3 3l-3 3M20 12v3a3 3 0 0 1 -3 3H4m3 3l-3 -3l3 -3"/>',
  wheel: '<path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0M10 12a2 2 0 1 0 4 0a2 2 0 0 0 -4 0M12 14v7M10 12l-6.75 -2M14 12l6.75 -2"/>',
  dot: '<path d="M12 12h.01" stroke-width="5"/>',
  target: '<path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0M8 12a4 4 0 1 0 8 0a4 4 0 0 0 -8 0M12 12h.01"/>',
  // Chat de voz, chat de texto y Discord (js/ui/charla.js)
  headphones: '<path d="M4 15a2 2 0 0 1 2 -2h1a2 2 0 0 1 2 2v3a2 2 0 0 1 -2 2H6a2 2 0 0 1 -2 -2zM15 15a2 2 0 0 1 2 -2h1a2 2 0 0 1 2 2v3a2 2 0 0 1 -2 2h-1a2 2 0 0 1 -2 -2z"/><path d="M4 15v-3a8 8 0 0 1 16 0v3"/>',
  headphonesOff: '<path d="M3 3l18 18"/><path d="M4 15a2 2 0 0 1 2 -2h1a2 2 0 0 1 2 2v3a2 2 0 0 1 -2 2H6a2 2 0 0 1 -2 -2zM17 13h1a2 2 0 0 1 2 2v1m-.589 3.417c-.361 .36 -.86 .583 -1.411 .583h-1a2 2 0 0 1 -2 -2v-3"/><path d="M4 15v-3c0 -2.21 .896 -4.21 2.344 -5.658m2.369 -1.638a8 8 0 0 1 11.287 7.296v3"/>',
  mic: '<path d="M9 5a3 3 0 0 1 6 0v5a3 3 0 0 1 -6 0z"/><path d="M5 10a7 7 0 0 0 14 0M8 21h8M12 17v4"/>',
  micOff: '<path d="M3 3l18 18"/><path d="M9 5a3 3 0 0 1 6 0v5a3 3 0 0 1 -.13 .874m-2 2a3 3 0 0 1 -3.87 -2.872v-1"/><path d="M5 10a7 7 0 0 0 10.846 5.85m2 -2a6.967 6.967 0 0 0 1.152 -3.85M8 21h8M12 17v4"/>',
  volume: '<path d="M15 8a5 5 0 0 1 0 8M17.7 5a9 9 0 0 1 0 14"/><path d="M6 15H4a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1h2l3.5 -4.5a.8 .8 0 0 1 1.5 .5v14a.8 .8 0 0 1 -1.5 .5l-3.5 -4.5"/>',
  volumeOff: '<path d="M15 8a5 5 0 0 1 1.912 4.934m-1.377 2.602a5 5 0 0 1 -.535 .464M17.7 5a9 9 0 0 1 2.362 11.086m-1.676 2.299a9 9 0 0 1 -.686 .615"/><path d="M9.069 5.054l.431 -.554a.8 .8 0 0 1 1.5 .5v2m0 4v8a.8 .8 0 0 1 -1.5 .5l-3.5 -4.5H4a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1h2l1.294 -1.664M3 3l18 18"/>',
  send: '<path d="M10 14l11 -11"/><path d="M21 3l-6.5 18a.55 .55 0 0 1 -1 0l-3.5 -7l-7 -3.5a.55 .55 0 0 1 0 -1l18 -6.5"/>',
  discord: '<path d="M8 12a1 1 0 1 0 2 0a1 1 0 0 0 -2 0M14 12a1 1 0 1 0 2 0a1 1 0 0 0 -2 0"/><path d="M15.5 17c0 1 1.5 3 2 3c1.5 0 2.833 -1.667 3.5 -3c.667 -1.667 .5 -5.833 -1.5 -11.5c-1.457 -1.015 -3 -1.34 -4.5 -1.5l-.972 1.923a11.913 11.913 0 0 0 -4.053 0l-.975 -1.923c-1.5 .16 -3.043 .485 -4.5 1.5c-2 5.667 -2.167 9.833 -1.5 11.5c.667 1.333 2 3 3.5 3c.5 0 2 -2 2 -3"/><path d="M7 16.5c3.5 1 6.5 1 10 0"/>',
};

export const ico = (n, cls = '') => `<svg class="ic ti ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || ''}</svg>`;
export const hasIcon = (n) => !!P[n];

// ---------- fases del turno (los pasos del motor, js/engine.js) ----------
// Icono, número pequeño (las dos fases principales) y nombre corto de cada paso
export const PHASE_UI = {
  untap: { ic: 'untap', name: 'Enderezar', go: 'Ir a enderezar' },
  upkeep: { ic: 'hourglass', name: 'Mantenimiento', go: 'Ir a mantenimiento' },
  draw: { ic: 'hand', name: 'Robo', go: 'Ir a robar' },
  main1: { ic: 'cards', bd: '1', name: 'Principal 1', go: 'Ir a fase principal 1' },
  combat: { ic: 'swords', name: 'Combate', go: 'Ir a combate' },
  attack: { ic: 'swords', name: 'Atacantes', go: 'Ir a declarar atacantes' },
  block: { ic: 'shield', name: 'Bloqueos', go: 'Ir a bloqueos' },
  damage: { ic: 'flame', name: 'Daño de combate', go: 'Ir a daño de combate' },
  endcombat: { ic: 'swords', name: 'Fin del combate', go: 'Ir a fin del combate' },
  main2: { ic: 'cards', bd: '2', name: 'Principal 2', go: 'Ir a fase principal 2' },
  end: { ic: 'moon', name: 'Final', go: 'Ir a fase final' },
  cleanup: { ic: 'moon', name: 'Limpieza', go: 'Ir a limpieza' },
};
// Icono de un paso, con su número si lo lleva
export const phaseIco = (k) => {
  const u = PHASE_UI[k] || {};
  return `${ico(u.ic || 'cards')}${u.bd ? `<span class="bd">${u.bd}</span>` : ''}`;
};

// Botón de icono: aria-label y data-tip con su nombre (tooltip en el PC, pulsación larga en el móvil) y, si se pide
// en Ajustes > Interfaz, el nombre debajo (.nm). attrs: el resto de atributos (data-a…). badge: número en la esquina.
export function iconBtn(name, label0, attrs = '', { cls = '', badge = '', chev = false, html = '' } = {}) {
  const label = esc(label0);
  return `<button class="ib ${cls}" ${attrs} aria-label="${label}" data-tip="${label}">${html || ico(name)}${badge !== '' && badge != null ? `<span class="bd">${badge}</span>` : ''}${chev ? '<span class="ch" aria-hidden="true">›</span>' : ''}<span class="nm" aria-hidden="true">${label}</span></button>`;
}

// Pantallas fuera de la partida: inicio, mazos, editor, buscador, ajustes, crear/unirse y sala de espera
import { comHtml, vozMarca, discordUrl, discordBtn } from './charla.js';
import { esc, norm } from '../util.js';
import * as store from '../store.js';
import { parseDecklist, exportDecklist } from '../parser.js';
import { resolveEntries, searchCards, printsOf } from '../scryfall.js';
import { FORMATS, validateDeck, legalName } from '../formats.js';
import { GROUPS, deckGroup, imgOf, nameOf, typeOf, face } from '../cardinfo.js';
import { S, SCREENS, SHEETS, A, go, render, toast, openSheet, closeSheet, ask, confirmDlg, icon, symText, backBar, faceHtml } from './core.js';
import { hostRoom, joinRoom, restoreHost, leaveRoom, deckPayload } from './room.js';
import { importText, relangDecks, localized } from './importer.js';
import { preconList, ensurePrecons, addPrecon, GROUPS as PRECON_GROUPS } from './precons.js';

const fmtOptions = (sel) =>
  Object.entries(FORMATS)
    .map(([k, f]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(f.name)}</option>`)
    .join('');

// Selector de mazo: tus mazos y, debajo, los precon (se descargan al elegirlos)
const deckOptions = (sel) => {
  const decks = store.listDecks();
  const mine = decks.length
    ? decks.map((d) => `<option value="${esc(d.id)}" ${d.id === sel ? 'selected' : ''}>${esc(d.name)} (${count(d)})</option>`).join('')
    : '<option value="">— Elige un mazo —</option>';
  const list = preconList();
  if (!list) {
    ensurePrecons().then(() => refreshDeckSelects()).catch(() => {});
    return mine;
  }
  const have = new Set(decks.map((d) => d.precon).filter(Boolean));
  const pre = list.filter((p) => !have.has(p.id));
  const groups = PRECON_GROUPS.map(([g, label]) => {
    const l = pre.filter((p) => (p.group || 'popular') === g);
    return l.length ? `<optgroup label="Precon · ${esc(label)} (se descarga al elegirlo)">${l.map((p) => `<option value="precon:${esc(p.id)}">${esc(p.name)} · ${esc(p.commander)}</option>`).join('')}</optgroup>` : '';
  }).join('');
  return pre.length ? `${decks.length ? `<optgroup label="Tus mazos">${mine}</optgroup>` : mine}${groups}` : mine;
};

function refreshDeckSelects(sel) {
  document.querySelectorAll('select[data-ch="deckPick"], select[data-ch="lobbyDeck"]').forEach((el) => {
    const keep = sel || el.value;
    el.innerHTML = deckOptions(keep);
    if (keep) el.value = keep;
  });
}

// Si se elige un precon, se descarga y se guarda como mazo propio antes de seguir
async function pickDeck(v, el) {
  if (!v.startsWith('precon:')) return v;
  const form = el.closest('form, main');
  const status = form.querySelector('.deck-status');
  const btn = form.querySelector('button.primary');
  el.disabled = true;
  if (btn) btn.disabled = true;
  try {
    const { deck: d } = await addPrecon(v.slice(7), (m) => status && (status.textContent = m));
    store.set('lastDeck', d.id);
    refreshDeckSelects(d.id);
    if (status) status.textContent = `«${d.name}» guardado en tus mazos.`;
    return d.id;
  } catch (e) {
    toast(e.message, 'err');
    if (status) status.textContent = '';
    refreshDeckSelects(store.get('lastDeck') || '');
    return null;
  } finally {
    el.disabled = false;
    if (btn) btn.disabled = false;
  }
}
A.deckPick = async (v, el) => {
  const id = await pickDeck(v, el);
  if (id) store.set('lastDeck', id);
};
const count = (d) => d.main.reduce((s, e) => s + e.n, 0) + d.commanders.length;

// ===================== INICIO =====================
SCREENS.home = {
  html() {
    const saved = store.get('hostSave');
    const decks = store.listDecks();
    return `<main class="home">
      <section class="hero">
        <button class="icon-btn hero-gear" data-a="go" data-to="settings" aria-label="Ajustes" title="Ajustes">${icon('gear', 'gear')}</button>
        <button class="icon-btn hero-help" data-a="help" aria-label="Ayuda">${icon('help')}</button>
        <div class="hero-cards" aria-hidden="true"><i></i><i></i><i></i></div>
        <h1>Mesa Proxy</h1>
        <p>Juega a Magic con tus mazos de proxies desde el móvil. Un móvil hace de servidor y los demás se conectan con un código.</p>
      </section>
      ${saved ? `<button class="banner" data-a="restore">${icon('back')}<span><b>Recuperar partida</b><small>${saved.offline ? 'Partida en solitario' : 'Sala ' + esc(saved.code)} · ${new Date(saved.savedAt).toLocaleString('es-ES', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })}</small></span></button>` : ''}
      <nav class="menu-grid">
        <button class="tile primary" data-a="go" data-to="create"><b>Crear sala</b><small>Tu móvil hace de servidor</small></button>
        <button class="tile" data-a="go" data-to="join"><b>Unirse</b><small>Con el código del anfitrión</small></button>
        <button class="tile" data-a="go" data-to="solo"><b>Solitario</b><small>Prueba un mazo</small></button>
        <button class="tile" data-a="go" data-to="sealed"><b>Abrir sobres</b><small>Sellado: juega con lo que te toque</small></button>
        <button class="tile" data-a="go" data-to="decks"><b>Mis mazos</b><small>${decks.length} guardado${decks.length === 1 ? '' : 's'} · precon</small></button>
        <button class="tile" data-a="go" data-to="search"><b>Buscar cartas</b><small>Base de datos de Scryfall</small></button>
      </nav>
      <label class="home-lang"><span><b>Cartas en castellano</b><small>Si Scryfall tiene la versión en castellano; si no, en inglés</small></span>
        <input type="checkbox" class="switch" data-ch="homeLang" ${store.settings().cardLang !== 'en' ? 'checked' : ''}></label>
      <footer class="legal">Mesa Proxy es contenido de fans no oficial permitido por la Fan Content Policy. No está aprobado ni respaldado por Wizards. Parte de los materiales usados son propiedad de Wizards of the Coast. ©Wizards of the Coast LLC. Datos e imágenes de cartas: Scryfall. Uso gratuito y sin ánimo de lucro.</footer>
    </main>`;
  },
};
A.restore = () => restoreHost();
A.musicVolLabel = (v, el) => {
  const b = el.closest('.field')?.querySelector('.music-vol');
  if (b) b.textContent = `${v}%`;
};
A.sfxVolLabel = (v, el) => {
  const b = el.closest('.field')?.querySelector('.sfx-vol');
  if (b) b.textContent = `${v}%`;
};
// Combate visual (brillos y flechas): un ajuste de cada jugador, en su móvil
A.fxToggle = (on) => {
  store.saveSettings({ ...store.settings(), fx: !!on });
  toast(on ? 'Combate visual activado' : 'Combate visual quitado');
};
// Interruptor de la portada: el mismo ajuste que en Ajustes; se ofrece cambiar también los mazos guardados
A.homeLang = async (on) => {
  const cardLang = on ? 'es' : 'en';
  store.saveSettings({ ...store.settings(), cardLang });
  toast(on ? 'Cartas en castellano cuando existan' : 'Cartas en inglés');
  if (!store.listDecks().length) return;
  const ok = await confirmDlg(
    on ? '¿Pasar también tus mazos a castellano?' : '¿Pasar también tus mazos al inglés?',
    on ? 'Las cartas que tengan versión en castellano se cambiarán por ella en todos tus mazos.' : 'Las cartas en castellano se cambiarán por su versión en inglés en todos tus mazos.',
    'Pasarlos'
  );
  if (ok) A.relang();
};

// ===================== MAZOS =====================
SCREENS.decks = {
  html() {
    const decks = store.listDecks();
    return `${backBar('Mis mazos')}
    <main class="pad">
      <div class="row2"><button class="btn primary" data-a="newDeck">${icon('plus')} Nuevo mazo</button><button class="btn" data-a="go" data-to="precons">${icon('crown')} Mazos precon</button></div>
      ${
        decks.length
          ? `<ul class="list">${decks
              .map((d) => {
                const v = validateDeck(d, d.format, store.getCard);
                const cmd = d.commanders.map(store.getCard).filter(Boolean)[0];
                const art = imgOf(cmd || store.getCard(d.main[0]?.id), 0, 'small');
                return `<li class="deck-li"><button class="deck-row" data-a="openDeck" data-id="${esc(d.id)}">
                ${art ? `<img src="${esc(art)}" alt="" loading="lazy">` : '<span class="ph"></span>'}
                <span><b>${esc(d.name)}</b><small>${esc(FORMATS[d.format]?.name || 'Libre')} · ${count(d)} cartas</small></span>
                <em class="${v.errors.length ? 'bad' : 'ok'}">${v.errors.length ? `${v.errors.length} aviso${v.errors.length > 1 ? 's' : ''}` : 'Válido'}</em></button>
                <button class="icon-btn deck-del" data-a="delDeckRow" data-id="${esc(d.id)}" aria-label="Borrar «${esc(d.name)}»" title="Borrar mazo">${icon('trash')}</button></li>`;
              })
              .join('')}</ul>
            <button class="btn danger ghost del-all" data-a="delAllDecks">${icon('trash')} Borrar todos los mazos</button>`
          : `<p class="empty">Aún no tienes mazos. Crea uno y pega la lista exportada de Moxfield, Archidekt, MTG Arena o cualquier web.</p>`
      }
    </main>`;
  },
};
A.newDeck = () => {
  const d = store.newDeck();
  store.saveDeck(d);
  go('deck', { id: d.id, importOpen: true });
};
A.openDeck = (ds) => go('deck', { id: ds.id });

// ===================== EDITOR DE MAZO =====================
const curDeck = () => store.getDeck(S.p.id);

function deckRows(list, section) {
  const groups = {};
  for (const e of list) {
    const d = store.getCard(e.id);
    const g = d ? deckGroup(d) : 'other';
    (groups[g] ||= []).push({ e, d });
  }
  return GROUPS.filter(([g]) => groups[g])
    .map(([g, label]) => {
      const items = groups[g].sort((a, b) => (a.d?.cmc || 0) - (b.d?.cmc || 0) || (a.d ? nameOf(a.d) : '').localeCompare(b.d ? nameOf(b.d) : '', 'es'));
      const n = items.reduce((s, x) => s + x.e.n, 0);
      return `<h4 class="grp">${label} <span>${n}</span></h4><ul class="cards">${items
        .map(
          ({ e, d }) => `<li>
        <button class="qty" data-a="qty" data-id="${esc(e.id)}" data-sec="${section}" data-d="-1" aria-label="Quitar una">${icon('minus')}</button>
        <b class="n">${e.n}</b>
        <button class="qty" data-a="qty" data-id="${esc(e.id)}" data-sec="${section}" data-d="1" aria-label="Añadir una">${icon('plus')}</button>
        <button class="cname" data-a="cardInfo" data-id="${esc(e.id)}" data-sec="${section}">${esc(d ? nameOf(d) : 'Carta sin datos')}<span class="mana">${symText(d?.mana_cost || '')}</span></button>
      </li>`
        )
        .join('')}</ul>`;
    })
    .join('');
}

SCREENS.deck = {
  html() {
    const d = curDeck();
    if (!d) return `${backBar('Mazo', 'decks')}<main class="pad"><p class="empty">Este mazo ya no existe.</p></main>`;
    const v = validateDeck(d, d.format, store.getCard);
    const f = FORMATS[d.format] || FORMATS.casual;
    const missing = S.p.missing || [];
    const curve = manaCurve(d);
    return `${backBar(d.name, 'decks', `<button class="icon-btn" data-a="deckMenu" aria-label="Opciones">${icon('menu')}</button>`)}
    <main class="pad deck-ed">
      <div class="row2">
        <label class="field"><span>Nombre</span><input value="${esc(d.name)}" data-ch="deckName" maxlength="60"></label>
        <label class="field"><span>Formato</span><select data-ch="deckFormat">${fmtOptions(d.format)}</select></label>
      </div>
      <div class="check ${v.errors.length ? 'bad' : 'ok'}">
        <b>${v.errors.length ? `No es válido para ${esc(f.name)}` : `Válido para ${esc(f.name)}`}</b> · ${v.counts.total} cartas${v.counts.side ? ` + ${v.counts.side} en banquillo` : ''}
        ${v.errors.length || v.warnings.length ? `<ul>${[...v.errors, ...v.warnings].slice(0, 8).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      </div>
      <details class="import" ${S.p.importOpen || !d.main.length ? 'open' : ''}>
        <summary>Importar lista de texto</summary>
        <textarea id="importText" rows="8" placeholder="4 Lightning Bolt&#10;4 Goblin Guide (ZEN) 126&#10;20 Mountain&#10;&#10;Sideboard&#10;2 Smash to Smithereens"></textarea>
        <div class="row"><button class="btn primary" data-a="doImport" data-mode="replace">Importar (sustituir)</button><button class="btn" data-a="doImport" data-mode="add">Añadir</button></div>
        <p class="hint" id="importStatus">Copia la lista desde Moxfield, Archidekt, MTG Arena o MTGO. Los nombres en inglés funcionan mejor.</p>
      </details>
      ${missing.length ? `<div class="check bad"><b>No se encontraron ${missing.length} línea(s):</b><ul>${missing.map((m) => `<li>${esc(m.line || m.name)}</li>`).join('')}</ul><button class="btn small" data-a="clearMissing">Entendido</button></div>` : ''}
      <div class="row"><button class="btn block" data-a="go" data-to="search" data-id="${esc(d.id)}">${icon('search')} Añadir cartas</button></div>
      ${curve}
      ${f.commander || d.commanders.length ? `<h3 class="sec">Comandante</h3>${d.commanders.length ? `<ul class="cards">${d.commanders.map((id) => `<li><button class="cname" data-a="cardInfo" data-id="${esc(id)}" data-sec="commander"><span>${icon('crown')} ${esc(store.getCard(id) ? nameOf(store.getCard(id)) : id)}</span></button><button class="qty" data-a="unCommander" data-id="${esc(id)}" aria-label="Quitar comandante">${icon('x')}</button></li>`).join('')}</ul>` : '<p class="hint">Toca una carta legendaria del mazo y elige «Hacer comandante».</p>'}` : ''}
      <h3 class="sec">Mazo principal <span>${v.counts.main}</span></h3>
      ${d.main.length ? deckRows(d.main, 'main') : '<p class="hint">Vacío.</p>'}
      ${d.side.length ? `<h3 class="sec">Banquillo <span>${v.counts.side}</span></h3>${deckRows(d.side, 'side')}` : ''}
    </main>`;
  },
};

function manaCurve(d) {
  const bins = [0, 0, 0, 0, 0, 0, 0, 0];
  for (const e of d.main) {
    const c = store.getCard(e.id);
    if (!c || /\bLand\b/.test(typeOf(c))) continue;
    bins[Math.min(7, Math.floor(c.cmc))] += e.n;
  }
  const max = Math.max(1, ...bins);
  if (!bins.some(Boolean)) return '';
  return `<div class="curve" aria-label="Curva de maná">${bins.map((n, i) => `<div><span style="height:${(n / max) * 100}%"></span><b>${n || ''}</b><i>${i === 7 ? '7+' : i}</i></div>`).join('')}</div>`;
}

function mutateDeck(fn) {
  const d = curDeck();
  if (!d) return;
  fn(d);
  d.main = d.main.filter((e) => e.n > 0);
  d.side = d.side.filter((e) => e.n > 0);
  if (!store.saveDeck(d)) toast('No queda espacio en el móvil para guardar', 'err');
  render();
}

A.deckName = (v) => mutateDeck((d) => (d.name = v.trim() || 'Mazo sin nombre'));
A.deckFormat = (v) => mutateDeck((d) => (d.format = v));
A.clearMissing = () => {
  S.p.missing = [];
  render();
};
A.qty = (ds) =>
  mutateDeck((d) => {
    const list = ds.sec === 'side' ? d.side : d.main;
    const e = list.find((x) => x.id === ds.id);
    if (e) e.n += parseInt(ds.d, 10);
    else if (parseInt(ds.d, 10) > 0) list.push({ id: ds.id, n: 1 });
  });
A.unCommander = (ds) =>
  mutateDeck((d) => {
    d.commanders = d.commanders.filter((x) => x !== ds.id);
  });

A.doImport = async (ds) => {
  const text = document.getElementById('importText').value;
  const status = document.getElementById('importStatus');
  const btns = document.querySelectorAll('[data-a="doImport"]');
  btns.forEach((b) => (b.disabled = true));
  try {
    const d = curDeck();
    const r = await importText(d, text, ds.mode, (m) => (status.textContent = m));
    if (d.name === 'Mazo nuevo' && d.commanders.length) d.name = nameOf(store.getCard(d.commanders[0])).split(',')[0] || d.name;
    store.saveDeck(d);
    S.p.missing = r.notFound;
    S.p.importOpen = false;
    toast(`Importadas ${r.n} cartas${r.notFound.length ? `; ${r.notFound.length} sin encontrar` : ''}`);
    render();
  } catch (e) {
    toast(e.message, 'err');
    status.textContent = e.message;
  } finally {
    btns.forEach((b) => (b.disabled = false));
  }
};

A.deckMenu = () => openSheet('deckMenu');
SHEETS.deckMenu = {
  title: () => 'Opciones del mazo',
  html: () => `<div class="actions">
    <button class="btn" data-a="exportDeck">${icon('copy')} Exportar como texto</button>
    <button class="btn" data-a="dupDeck">Duplicar mazo</button>
    <button class="btn" data-a="soloDeck">Probar en solitario</button>
    <button class="btn danger" data-a="delDeck">Eliminar mazo</button></div>`,
};
A.exportDeck = () => {
  const d = curDeck();
  closeSheet();
  openSheet('exportDeck', { text: exportDecklist(d, store.getCard) });
};
SHEETS.exportDeck = {
  title: () => 'Lista en texto',
  form: true,
  html: (sh) => `<textarea class="mono" rows="14" readonly>${esc(sh.text)}</textarea><button class="btn primary block" data-a="copyText">${icon('copy')} Copiar</button>`,
};
A.copyText = async () => {
  const t = document.querySelector('#sheet textarea').value;
  try {
    await navigator.clipboard.writeText(t);
    toast('Copiado');
  } catch {
    document.querySelector('#sheet textarea').select();
    toast('Selecciona el texto y cópialo');
  }
};
A.dupDeck = () => {
  const d = curDeck();
  const n = { ...structuredClone(d), id: store.newDeck().id, name: d.name + ' (copia)' };
  store.saveDeck(n);
  go('deck', { id: n.id });
};
A.soloDeck = () => go('solo', { deck: S.p.id });
A.delDeckRow = async (ds) => {
  const d = store.getDeck(ds.id);
  if (!d || !(await confirmDlg(`¿Borrar «${d.name}»?`, 'No se puede deshacer.', 'Borrar', true))) return;
  store.deleteDeck(d.id);
  toast(`«${d.name}» borrado`);
  render();
};
A.delAllDecks = async () => {
  const n = store.listDecks().length;
  if (!n || !(await confirmDlg(`¿Borrar ${n === 1 ? 'tu mazo' : `tus ${n} mazos`}?`, 'Se borran todos los mazos guardados en este móvil. No se puede deshacer.', 'Borrar todos', true))) return;
  store.deleteAllDecks();
  toast('Mazos borrados');
  render();
};
A.delDeck = async () => {
  const d = curDeck();
  if (!(await confirmDlg(`¿Eliminar «${d.name}»?`, 'No se puede deshacer.', 'Eliminar', true))) return;
  store.deleteDeck(d.id);
  go('decks');
};

// ---- ficha de carta (fuera de la partida) ----
A.cardInfo = (ds) => openSheet('cardInfo', { id: ds.id, sec: ds.sec, deck: S.screen === 'deck' ? S.p.id : S.p.id && S.screen === 'search' ? S.p.id : null });
SHEETS.cardInfo = {
  title: (sh) => {
    const d = S.cardCache?.[sh.id] || store.getCard(sh.id);
    return d ? nameOf(d) : 'Carta';
  },
  wide: true,
  html(sh) {
    const d = S.cardCache?.[sh.id] || store.getCard(sh.id);
    if (!d) return '<p>Sin datos.</p>';
    const faces = d.faces && d.dfc ? d.faces : null;
    const deck = sh.deck && store.getDeck(sh.deck);
    const isLeg = /\bLegendary\b/.test(d.type_line) || /can be your commander/i.test(d.oracle_text);
    return `<div class="card-detail">
      <div class="imgs">${(faces || [d]).map((f, i) => `<img class="card-img" src="${esc(imgOf(d, i, 'normal') || '')}" alt="${esc(nameOf(d, i))}">`).join('')}</div>
      <div class="txt">${(d.faces || [d])
        .map((f) => `${faceHtml(f)}${f.power != null ? `<p class="ptx">${esc(f.power)}/${esc(f.toughness)}</p>` : ''}${f.loyalty != null ? `<p class="ptx">Lealtad ${esc(f.loyalty)}</p>` : ''}`)
        .join('<hr>')}</div>
      ${
        deck
          ? `<div class="actions inline">
        <button class="btn primary" data-a="addTo" data-id="${esc(d.id)}" data-sec="main">+1 al mazo</button>
        <button class="btn" data-a="addTo" data-id="${esc(d.id)}" data-sec="side">+1 al banquillo</button>
        ${isLeg ? `<button class="btn" data-a="makeCommander" data-id="${esc(d.id)}">${icon('crown')} Hacer comandante</button>` : ''}
        ${sh.sec === 'main' || sh.sec === 'side' ? `<button class="btn" data-a="moveSec" data-id="${esc(d.id)}" data-sec="${sh.sec}">${sh.sec === 'main' ? 'Pasar al banquillo' : 'Pasar al mazo'}</button>` : ''}
        ${['main', 'side', 'commander'].includes(sh.sec) ? `<button class="btn" data-a="printsOpen" data-id="${esc(d.id)}">${icon('image')} Cambiar imagen</button>` : ''}
        ${sh.sec === 'main' || sh.sec === 'side' ? `<button class="btn danger" data-a="removeAll" data-id="${esc(d.id)}" data-sec="${sh.sec}">Quitar todas</button>` : ''}
      </div>`
          : ''
      }
      <h4 class="grp">Legalidad</h4>
      <table class="legal-t"><tbody>${Object.entries(FORMATS)
        .filter(([, f]) => f.key)
        .map(([, f]) => `<tr><td>${esc(f.name)}</td><td class="lg-${d.legal?.[f.key] || 'n'}">${legalName(d.legal?.[f.key])}</td></tr>`)
        .join('')}</tbody></table>
    </div>`;
  },
};

// ---------- Cambiar la imagen de una carta del mazo (sus impresiones en Scryfall) ----------
// Se elige entre todas las impresiones de la carta; la elegida sustituye a la del mazo (en el mazo, el banquillo y como
// comandante), y es la que se ve en la partida, también para los rivales. Las reglas no cambian: es la misma carta.
A.printsOpen = (ds) => {
  const sh = S.sheets.at(-1);
  openSheet('prints', { id: ds.id, deck: sh.deck, sec: sh.sec, list: null, err: null });
  const d = store.getCard(ds.id);
  if (!d) return;
  printsOf(d.name)
    .then((list) => {
      const top = S.sheets.at(-1);
      if (top?.type !== 'prints' || top.id !== ds.id) return;
      top.list = list;
      render();
    })
    .catch(() => {
      const top = S.sheets.at(-1);
      if (top?.type !== 'prints') return;
      top.err = 'No se han podido cargar las impresiones. Comprueba la conexión y vuelve a probar.';
      render();
    });
};
SHEETS.prints = {
  title: () => 'Cambiar imagen',
  wide: true,
  html(sh) {
    if (sh.err) return `<p class="hint">${esc(sh.err)}</p>`;
    if (!sh.list) return '<p class="hint">Buscando sus impresiones en Scryfall…</p>';
    if (!sh.list.length) return '<p class="hint">No hay otras imágenes de esta carta.</p>';
    return `<p class="hint">${sh.list.length} impresiones. Toca la que quieras usar.</p><div class="prints-grid">${sh.list
      .map(
        (p, i) =>
          `<button class="pcard ${p.def.id === sh.id ? 'on' : ''}" data-a="printPick" data-n="${i}" aria-pressed="${p.def.id === sh.id}"><img src="${esc(imgOf(p.def, 0, 'small') || '')}" alt="${esc(nameOf(p.def))} (${esc(p.setName)})" loading="lazy"><span>${esc(p.setName)} · ${esc(p.def.cn || '')}${p.lang !== 'en' ? ` · ${esc(p.lang.toUpperCase())}` : ''}</span></button>`
      )
      .join('')}</div>`;
  },
};
A.printPick = (ds) => {
  const sh = S.sheets.at(-1);
  const p = sh?.list?.[+ds.n];
  if (!p) return;
  const from = sh.id;
  const to = p.def.id;
  if (to !== from) {
    store.putCards([p.def]);
    withDeck(sh.deck, (d) => remapIds(d, from, to));
  }
  closeSheet();
  // La ficha de la carta pasa a la impresión elegida
  const info = S.sheets.at(-1);
  if (info?.type === 'cardInfo') info.id = to;
  toast('Imagen cambiada');
  render();
};
function remapIds(d, from, to) {
  for (const k of ['main', 'side']) {
    const out = [];
    for (const e of d[k]) {
      const id = e.id === from ? to : e.id;
      const ex = out.find((x) => x.id === id);
      if (ex) ex.n += e.n;
      else out.push({ ...e, id });
    }
    d[k] = out;
  }
  d.commanders = [...new Set(d.commanders.map((id) => (id === from ? to : id)))];
}

function withDeck(id, fn) {
  const d = store.getDeck(id);
  if (!d) return;
  fn(d);
  d.main = d.main.filter((e) => e.n > 0);
  d.side = d.side.filter((e) => e.n > 0);
  store.saveDeck(d);
}
// Carta elegida en la ficha: la del buscador se cambia por su versión en castellano si se prefiere
async function pickedDef(id) {
  const fromSearch = S.cardCache?.[id];
  const def = fromSearch ? await localized(fromSearch) : store.getCard(id);
  if (def) store.putCards([def]);
  return def;
}
A.addTo = async (ds) => {
  const sh = S.sheets.at(-1);
  const def = await pickedDef(ds.id);
  const id = def?.id || ds.id;
  withDeck(sh.deck, (d) => {
    const list = ds.sec === 'side' ? d.side : d.main;
    const e = list.find((x) => x.id === id);
    if (e) e.n++;
    else list.push({ id, n: 1 });
    toast(`${def ? nameOf(def) : 'Carta'} añadida (${list.find((x) => x.id === id).n})`);
  });
  if (S.screen === 'deck') render();
};
A.makeCommander = async (ds) => {
  const sh = S.sheets.at(-1);
  const def = await pickedDef(ds.id);
  const id = def?.id || ds.id;
  withDeck(sh.deck, (d) => {
    if (d.commanders.includes(id)) return;
    if (d.commanders.length >= 2) d.commanders.shift();
    d.commanders.push(id);
    // Si estaba en el mazo principal, se quita una copia
    const e = d.main.find((x) => x.id === id);
    if (e) e.n--;
    if (d.format === 'casual') d.format = 'commander';
  });
  closeSheet();
  toast('Comandante asignado');
  if (S.screen === 'deck') render();
};
A.moveSec = (ds) => {
  const sh = S.sheets.at(-1);
  withDeck(sh.deck, (d) => {
    const [from, to] = ds.sec === 'main' ? [d.main, d.side] : [d.side, d.main];
    const e = from.find((x) => x.id === ds.id);
    if (!e) return;
    e.n--;
    const t = to.find((x) => x.id === ds.id);
    if (t) t.n++;
    else to.push({ id: ds.id, n: 1 });
  });
  closeSheet();
  render();
};
A.removeAll = (ds) => {
  const sh = S.sheets.at(-1);
  withDeck(sh.deck, (d) => {
    const list = ds.sec === 'side' ? d.side : d.main;
    const e = list.find((x) => x.id === ds.id);
    if (e) e.n = 0;
  });
  closeSheet();
  render();
};

// ===================== BUSCADOR =====================
SCREENS.search = {
  html() {
    const deck = S.p.id && store.getDeck(S.p.id);
    const r = S.search || { q: '', cards: [], total: 0 };
    return `${backBar(deck ? `Añadir a ${deck.name}` : 'Buscar cartas', deck ? 'deck' : 'home')}
    <main class="pad">
      <form class="search-f" data-submit="doSearch"><input name="q" type="search" value="${esc(r.q)}" placeholder="Nombre o búsqueda de Scryfall" enterkeyhint="search" autocomplete="off"><button class="btn primary">${icon('search')}</button></form>
      <p class="hint">Ejemplos: <code>lightning bolt</code>, <code>t:dragon c:r</code>, <code>o:"draw a card" cmc&lt;=2</code>, <code>lang:es rayo</code></p>
      <div id="results">${resultsHtml(r)}</div>
    </main>`;
  },
};
// Volver desde el buscador al editor del mazo
const _go = A.go;
A.go = (ds) => (ds.to === 'deck' && S.p.id ? go('deck', { id: S.p.id }) : _go(ds));

function resultsHtml(r) {
  if (r.loading) return '<p class="hint">Buscando…</p>';
  if (r.q && !r.cards.length) return '<p class="empty">Sin resultados.</p>';
  return `${r.total ? `<p class="hint">${r.total} carta${r.total === 1 ? '' : 's'}</p>` : ''}<div class="grid">${r.cards
    .map((c) => `<button class="gcard" data-a="cardInfo" data-id="${esc(c.id)}"><img src="${esc(imgOf(c, 0, 'small') || '')}" alt="${esc(nameOf(c))}" loading="lazy"><span>${esc(nameOf(c))}</span></button>`)
    .join('')}</div>${r.next ? '<button class="btn block" data-a="moreResults">Más resultados</button>' : ''}`;
}

A.doSearch = async (form) => {
  const q = form.elements.q.value.trim();
  if (!q) return;
  form.elements.q.blur();
  S.search = { q, cards: [], total: 0, loading: true };
  document.getElementById('results').innerHTML = resultsHtml(S.search);
  try {
    const r = await searchCards(q);
    S.search = { q, ...r };
    S.cardCache = Object.fromEntries(r.cards.map((c) => [c.id, c]));
  } catch (e) {
    S.search = { q, cards: [], total: 0 };
    toast(e.message, 'err');
  }
  document.getElementById('results').innerHTML = resultsHtml(S.search);
};
A.moreResults = async () => {
  const r0 = S.search;
  try {
    const r = await searchCards(null, r0.next);
    S.search = { ...r0, cards: [...r0.cards, ...r.cards], next: r.next };
    for (const c of r.cards) S.cardCache[c.id] = c;
  } catch (e) {
    toast(e.message, 'err');
  }
  document.getElementById('results').innerHTML = resultsHtml(S.search);
};

// ===================== AJUSTES =====================
SCREENS.settings = {
  html() {
    const s = store.settings();
    return `${backBar('Ajustes')}
    <main class="pad">
      <form class="stack-f" data-submit="saveSettings">
        <label class="field"><span>Tu nombre en las partidas</span><input name="name" value="${esc(s.name)}" maxlength="24" placeholder="Por ejemplo, Toni"></label>
        <div><label class="check-l"><input type="checkbox" name="cardLang" ${s.cardLang !== 'en' ? 'checked' : ''}> Cartas en castellano cuando existan</label>
        <p class="hint">Al importar o añadir cartas se usa su versión en castellano si Scryfall la tiene; si no, la inglesa. Las reglas se leen siempre del texto oficial en inglés.</p></div>
        <button type="button" class="btn block" data-a="openSettings">${icon('gear')} Sonido, mesa, juego e interfaz</button>
        <p class="hint">Música y su lista, tapete, animaciones, modo Aprendiz, tamaño de la mano… (también desde el engranaje de la partida).</p>
        <details><summary>Conexión avanzada</summary>
          <p class="hint">Por defecto se usa el servidor gratuito de PeerJS solo para presentar a los jugadores; la partida va directa entre móviles. Si alguna vez no conectáis por internet (algunas redes móviles lo impiden), añade un servidor TURN.</p>
          <label class="field"><span>Servidor PeerJS propio (host)</span><input name="peerHost" value="${esc(s.peerHost)}" placeholder="vacío = servidor público"></label>
          <div class="row2"><label class="field"><span>Puerto</span><input name="peerPort" value="${esc(s.peerPort)}" inputmode="numeric" placeholder="443"></label>
          <label class="field"><span>Ruta</span><input name="peerPath" value="${esc(s.peerPath)}" placeholder="/"></label></div>
          <label class="check-l"><input type="checkbox" name="peerSecure" ${s.peerSecure !== false ? 'checked' : ''}> Conexión segura (https)</label>
          <label class="field"><span>Servidor TURN (turn:host:puerto)</span><input name="turnUrl" value="${esc(s.turnUrl)}" placeholder="turn:mi-servidor.com:3478"></label>
          <div class="row2"><label class="field"><span>Usuario TURN</span><input name="turnUser" value="${esc(s.turnUser)}"></label>
          <label class="field"><span>Clave TURN</span><input name="turnPass" type="password" value="${esc(s.turnPass)}"></label></div>
        </details>
        <button class="btn primary block">Guardar</button>
      </form>
      <h3 class="sec">Datos</h3>
      <button class="btn block" data-a="relang">${s.cardLang !== 'en' ? 'Pasar a castellano los mazos que ya tengo' : 'Pasar al inglés los mazos que ya tengo'}</button>
      <button class="btn block" data-a="pruneCache">Limpiar cartas que no usa ningún mazo</button>
      <p class="hint">Los mazos y las cartas se guardan solo en este móvil.</p>
    </main>`;
  },
};
A.saveSettings = async (f) => {
  const e = f.elements;
  const before = store.settings().cardLang;
  const cardLang = e.cardLang.checked ? 'es' : 'en';
  // Se guardan junto a lo demás (combate visual, aprendiz…), sin borrarlo
  store.saveSettings({
    ...store.settings(),
    name: e.name.value.trim().slice(0, 24),
    cardLang,
    peerHost: e.peerHost.value.trim(),
    peerPort: e.peerPort.value.trim(),
    peerPath: e.peerPath.value.trim() || '/',
    peerSecure: e.peerSecure.checked,
    turnUrl: e.turnUrl.value.trim(),
    turnUser: e.turnUser.value.trim(),
    turnPass: e.turnPass.value,
  });
  toast('Ajustes guardados');
  if (cardLang !== before && store.listDecks().length) {
    const ok = await confirmDlg(
      cardLang === 'es' ? '¿Pasar también tus mazos a castellano?' : '¿Pasar también tus mazos al inglés?',
      cardLang === 'es' ? 'Las cartas que tengan versión en castellano se cambiarán por ella en todos tus mazos.' : 'Las cartas en castellano se cambiarán por su versión en inglés en todos tus mazos.',
      'Pasarlos'
    );
    if (ok) return A.relang();
  }
  go('home');
};
A.relang = async () => {
  const lang = store.settings().cardLang === 'en' ? 'en' : 'es';
  const btn = document.querySelector('[data-a="relang"]');
  if (btn) btn.disabled = true;
  toast(lang === 'es' ? 'Buscando las cartas en castellano…' : 'Buscando las cartas en inglés…');
  try {
    const r = await relangDecks(lang);
    toast(r.cards ? `${r.cards === 1 ? 'Cambiada 1 carta' : `Cambiadas ${r.cards} cartas`} en ${r.decks} mazo${r.decks === 1 ? '' : 's'}` : lang === 'es' ? 'No hay más cartas con versión en castellano' : 'Tus mazos ya están en inglés');
  } catch (err) {
    toast(err.message, 'err');
  }
  if (btn) btn.disabled = false;
  if (S.screen === 'settings') render();
};
A.pruneCache = () => {
  store.pruneCards();
  toast('Caché limpiada');
};

// ===================== CREAR / SOLITARIO / UNIRSE =====================
function roomForm(mode) {
  const s = store.settings();
  const deckSel = S.p.deck || store.get('lastDeck') || store.listDecks()[0]?.id;
  const d = store.getDeck(deckSel);
  const fmt = S.p.format || (d?.format && d.format) || 'casual';
  const life = FORMATS[fmt]?.life || 20;
  const title = { create: 'Crear sala', solo: 'Partida en solitario', join: 'Unirse a una sala' }[mode];
  return `${backBar(title)}
  <main class="pad">
    <form class="stack-f" data-submit="roomSubmit" data-mode="${mode}">
      ${S.p.error ? `<div class="check bad">${esc(S.p.error)}</div>` : ''}
      ${mode === 'join' ? `<label class="field big"><span>Código de la sala</span><input name="code" value="${esc(S.p.code || '')}" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="ABC123" required></label>` : ''}
      ${mode !== 'solo' ? `<label class="field"><span>Tu nombre</span><input name="name" value="${esc(s.name)}" maxlength="24" placeholder="Tu nombre" required></label>` : ''}
      <label class="field"><span>Tu mazo</span><select name="deck" data-ch="deckPick">${deckOptions(deckSel)}</select><small class="hint deck-status"></small></label>
      ${
        mode !== 'join'
          ? `<div class="row2"><label class="field"><span>Formato</span><select name="format" data-ch="fmtLife">${fmtOptions(fmt)}</select></label>
      <label class="field"><span>Vidas iniciales</span><input name="life" type="number" inputmode="numeric" value="${life}" min="1" max="999"></label></div>
      <div><label class="check-l"><input type="checkbox" name="smooth" ${store.get('smoothHand') !== false ? 'checked' : ''}> Mano suavizada (como en MTG Arena)</label>
      <p class="hint">La mano inicial y cada mulligan se eligen entre 3 barajados, el que tenga las tierras más acordes al mazo. Casi no salen manos sin tierras o solo con tierras. Se aplica a todos los jugadores.</p></div>
      <div><label class="check-l"><input type="checkbox" name="mana" ${store.get('manaCheck') !== false ? 'checked' : ''}> Comprobar el maná</label>
      <p class="hint">Solo se puede lanzar lo que se puede pagar: la app gira tus tierras para pagar y apaga las cartas que no te llegan. Siempre se puede lanzar igualmente, avisando a todos.</p></div>
      <div><label class="check-l"><input type="checkbox" name="rules" ${store.get('reglasOn') === true ? 'checked' : ''}> Aplicar las reglas</label>
      <p class="hint">No deja hacer jugadas ilegales: lanzar sin la prioridad, elegir objetivos con antimaleficio o protección, bloqueos imposibles… Quien pierde (0 vidas, veneno, comandante, robar sin cartas) sale de la partida. Si la app lee mal una carta, siempre se puede hacer igualmente, avisando a todos.</p></div>
      <div><label class="check-l"><input type="checkbox" name="auto" ${store.get('autoOn') === true ? 'checked' : ''}> Automatizaciones</label>
      <p class="hint">La app lee las cartas y aplica sola efectos, disparos, señores y equipos, paga el maná, hace el daño de combate y manda al cementerio lo que muere. Quítalo para jugar en modo manual, como en una mesa de verdad: tú mueves las cartas, cambias vidas y contadores, y las reglas solo se avisan. El anfitrión lo puede cambiar durante la partida (Ajustes → Juego).</p></div>
      ${mode === 'solo' ? `<label class="home-lang"><span><b>Combate visual</b><small>Brillos y flechas al atacar y bloquear, como en MTG Arena. Solo cambia tu pantalla: quítalo si te da algún problema.</small></span>
        <input type="checkbox" class="switch" data-ch="fxToggle" ${store.settings().fx !== false ? 'checked' : ''}></label>` : ''}
      <p class="hint">${mode === 'create' ? 'Al crear la sala, tu móvil hará de servidor: mantén la app abierta durante la partida.' : 'Juegas tú solo: ideal para probar manos y el mazo.'}</p>`
          : '<p class="hint">Pide el código de 6 letras al anfitrión. Funciona en la misma WiFi y por internet.</p>'
      }
      <button class="btn primary block">${mode === 'join' ? 'Unirse' : mode === 'solo' ? 'Empezar' : 'Crear sala'}</button>
      ${!store.listDecks().length ? '<p class="hint">¿No tienes mazos? Elige uno de los precon en la lista: se descarga en un momento.</p>' : ''}
    </form>
  </main>`;
}
SCREENS.create = { html: () => roomForm('create') };
SCREENS.solo = { html: () => roomForm('solo') };
SCREENS.join = { html: () => roomForm('join') };
A.fmtLife = (v, el) => {
  const f = FORMATS[v];
  if (f) el.form.elements.life.value = f.life;
};
A.roomSubmit = (f) => {
  const e = f.elements;
  const mode = f.dataset.mode;
  const deckId = e.deck.value;
  if (!deckId || deckId.startsWith('precon:')) return toast('Elige un mazo', 'err');
  store.set('lastDeck', deckId);
  const name = (e.name?.value || store.settings().name || 'Yo').trim().slice(0, 24);
  if (e.name) store.saveSettings({ ...store.settings(), name });
  if (mode === 'join') return joinRoom({ code: e.code.value, name, deckId });
  const smooth = !!e.smooth?.checked;
  const mana = !!e.mana?.checked;
  const rules = !!e.rules?.checked;
  const auto = !!e.auto?.checked;
  store.set('smoothHand', smooth);
  // «Aplicar las reglas» y «Automatizaciones» salen desactivadas la primera vez; después se recuerda lo último elegido
  // (claves nuevas: las de antes guardaban «sí» porque era lo que venía marcado)
  store.set('autoOn', auto);
  store.set('manaCheck', mana);
  store.set('reglasOn', rules);
  hostRoom({ name, deckId, format: e.format.value, life: parseInt(e.life.value, 10) || 20, smooth, mana, rules, auto, solo: mode === 'solo' });
};

// ===================== SALA DE ESPERA =====================
SCREENS.lobby = {
  html() {
    const r = S.room;
    if (!r) return `${backBar('Sala')}<main class="pad"><p class="empty">No estás en ninguna sala.</p></main>`;
    const L = r.isHost ? r.lobbyView || r.publicLobby() : r.lobbyView;
    const status =
      r.status === 'ready' ? '' : r.status === 'error' || r.status === 'closed' ? `<div class="check bad">${esc(r.error || 'Error de conexión')}</div>` : `<p class="hint pulse">${r.isHost ? 'Abriendo la sala…' : 'Conectando con el anfitrión…'}</p>${
            !r.isHost && r.retries >= 2
              ? `<div class="check bad">No se consigue conectar (${r.retries} intentos). Comprueba el código y que el anfitrión tenga la app abierta en la sala de espera. Si estáis en redes distintas y sigue sin conectar, puede hacer falta un servidor TURN (Ajustes → Conexión avanzada). Se sigue intentando solo.</div>`
              : ''
          }`;
    if (!L) return `${backBar('Sala', 'home')}<main class="pad">${status}<p class="code-big">${esc(r.code)}</p></main>`;
    const fmt = FORMATS[L.settings.format] || FORMATS.casual;
    const link = `${location.origin}${location.pathname}?sala=${L.code}`;
    const myDeck = store.get('lastDeck');
    return `<header class="topbar"><button class="icon-btn" data-a="leave" aria-label="Salir">${icon('back')}</button><h1>Sala de espera</h1></header>
    <main class="pad lobby">
      ${status}
      ${
        r.offline
          ? ''
          : `<section class="code-box"><small>Código de la sala</small><p class="code-big">${esc(L.code)}</p>
        <div class="row"><button class="btn" data-a="shareRoom" data-link="${esc(link)}" data-code="${esc(L.code)}">${icon('share')} Invitar</button><button class="btn" data-a="copyCode" data-code="${esc(L.code)}">${icon('copy')} Copiar código</button></div></section>`
      }
      <p class="meta">${esc(fmt.name)} · ${L.settings.life} vidas · ${L.settings.smooth !== false ? 'mano suavizada' : 'mano al azar'} · ${L.settings.mana !== false ? 'maná comprobado' : 'maná libre'} · ${L.settings.rules !== false ? 'reglas aplicadas' : 'reglas solo avisadas'}${L.settings.auto === false ? ' · modo manual' : ''} · ${L.seats.length}/${L.settings.max} jugadores</p>
      <ul class="seats">${L.seats
        .map(
          (s) => `<li class="${s.connected ? '' : 'off'}" data-id="${esc(s.id)}">
        <span class="dot ${s.connected ? 'on' : ''}"></span>
        <span class="who"><b>${esc(s.name)}${s.host ? ' <em>anfitrión</em>' : ''}${s.id === r.me ? ' <em>tú</em>' : ''}${vozMarca(s.id)}</b>
        <small>${s.deckName ? `${esc(s.deckName)} · ${s.check?.n ?? '?'} cartas` : 'Sin mazo'}${s.check?.nErr ? ` · <span class="warn-t">${s.check.nErr} aviso${s.check.nErr > 1 ? 's' : ''} para ${esc(fmt.name)}</span>` : s.check ? ' · válido' : ''}</small>
        ${s.check?.nErr ? `<small class="warn-t">${esc(s.check.errors[0])}</small>` : ''}</span>
        ${r.isHost && !s.host ? `<button class="icon-btn" data-a="kick" data-id="${esc(s.id)}" aria-label="Expulsar">${icon('x')}</button>` : ''}
      </li>`
        )
        .join('')}</ul>
      ${r.offline ? '' : `<section class="com-row" aria-label="Voz, chat y Discord">${comHtml('lobby')}${discordUrl() ? discordBtn() : ''}<small class="hint">Voz y chat de la sala</small></section>`}
      ${!r.offline && L.seats.length > 1 ? drawHtml(L, r) : ''}
      <label class="home-lang"><span><b>Combate visual</b><small>Brillos y flechas al atacar y bloquear, como en MTG Arena. Solo cambia tu pantalla: quítalo si te da algún problema.</small></span>
        <input type="checkbox" class="switch" data-ch="fxToggle" ${store.settings().fx !== false ? 'checked' : ''}></label>
      <label class="field"><span>Tu mazo</span><select data-ch="lobbyDeck">${deckOptions(myDeck)}</select><small class="hint deck-status"></small></label>
      ${r.isHost ? `<button class="btn primary block" data-a="startGame" ${r.status !== 'ready' ? 'disabled' : ''}>Empezar partida</button><p class="hint">Los mazos que no cumplen el formato muestran avisos, pero se puede jugar igualmente.</p>` : `<p class="hint pulse">Esperando a que el anfitrión empiece la partida…</p>`}
    </main>`;
  },
};
SCREENS.lobby.after = () => tickDraw();

// ---- sorteo de quién empieza ----
// La animación va pasando por los nombres cada vez más despacio hasta parar en el elegido. Es igual en
// todos los móviles: el orden y el resultado vienen del anfitrión, y la duración es fija.
const DRAW_MS = 2600;
const anim = { n: 0, t0: 0, times: [], L: null, r: null, shown: '' };
function drawState(d) {
  if (d.n !== anim.n) {
    const pickIdx = Math.max(0, d.order.findIndex((o) => o.id === d.pick));
    const n = d.order.length;
    const steps = n * Math.max(3, Math.ceil(12 / n)) + pickIdx; // varias vueltas y acaba en el elegido
    const raw = Array.from({ length: steps }, (_, i) => 1 + 5 * (i / steps) ** 2); // cada vez más despacio
    const k = DRAW_MS / raw.reduce((a, b) => a + b, 0);
    let t = 0;
    anim.times = raw.map((x) => (t += x * k));
    anim.n = d.n;
    // Si el sorteo es de antes (al volver a la sala), se enseña el resultado sin animación
    anim.t0 = performance.now() - (d.ago > DRAW_MS + 2000 ? 1e9 : 0);
  }
  const e = performance.now() - anim.t0;
  let k = 0;
  while (k < anim.times.length && anim.times[k] <= e) k++;
  const done = k >= anim.times.length;
  return { cur: done ? d.pick : d.order[k % d.order.length].id, done, step: k };
}
function drawHtml(L, r) {
  anim.L = L;
  anim.r = r;
  const d = L.draw;
  const a = d ? drawState(d) : null;
  const winner = d && d.order.find((o) => o.id === d.pick)?.name;
  return `<section class="draw" id="drawBox">
    <h3 class="sec">¿Quién empieza?</h3>
    ${
      d
        ? `<div class="draw-names">${d.order.map((o) => `<span class="draw-n ${o.id === a.cur ? (a.done ? 'win' : 'on') : ''}">${esc(o.name)}</span>`).join('')}</div>
    <p class="draw-res" aria-live="polite">${a.done ? `Empieza <b>${esc(winner)}</b>${d.pick === r.me ? ' (tú)' : ''}` : 'Sorteando…'}</p>`
        : `<p class="hint">${r.isHost ? 'Puedes sortearlo ahora; si no, se elige al azar al empezar la partida.' : 'El anfitrión puede sortearlo; si no, se elige al azar al empezar la partida.'}</p>`
    }
    ${r.isHost ? `<button class="btn block" data-a="drawFirst" ${a && !a.done ? 'disabled' : ''}>${icon('dice')} ${d ? 'Volver a sortear' : 'Sortear quién empieza'}</button>` : ''}
  </section>`;
}
let drawRaf = 0;
function tickDraw() {
  cancelAnimationFrame(drawRaf);
  const box = document.getElementById('drawBox');
  const d = anim.L?.draw;
  if (!box || !d || S.screen !== 'lobby') return;
  const a = drawState(d);
  const key = `${d.n}:${a.step}:${a.done}`;
  if (key !== anim.shown) {
    box.outerHTML = drawHtml(anim.L, anim.r);
    if (a.done && anim.shown && !anim.shown.endsWith('true')) navigator.vibrate?.(40);
    anim.shown = key;
  }
  if (!a.done) drawRaf = requestAnimationFrame(tickDraw);
}
A.drawFirst = () => {
  const e = S.room?.drawFirst?.();
  if (e) toast(e, 'err');
};

A.leave = async () => {
  if (await leaveRoom()) go('home');
};
A.kick = (ds) => S.room?.kick(ds.id);
A.startGame = () => {
  const e = S.room?.startGame();
  if (e) toast(e, 'err');
};
A.lobbyDeck = async (v, el) => {
  v = await pickDeck(v, el);
  if (!v) return;
  store.set('lastDeck', v);
  const p = deckPayload(v);
  S.room?.setMyDeck(p.deckName, p.deck, p.defs);
};
A.copyCode = async (ds) => {
  try {
    await navigator.clipboard.writeText(ds.code);
    toast('Código copiado');
  } catch {
    toast(`Código: ${ds.code}`);
  }
};
A.shareRoom = async (ds) => {
  const text = `Únete a mi partida en Mesa Proxy. Código: ${ds.code}`;
  try {
    if (navigator.share) return await navigator.share({ title: 'Mesa Proxy', text, url: ds.link });
  } catch (e) {
    if (e.name === 'AbortError') return;
  }
  try {
    await navigator.clipboard.writeText(`${text}\n${ds.link}`);
    toast('Enlace copiado');
  } catch {
    toast(ds.link);
  }
};

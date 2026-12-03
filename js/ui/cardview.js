// Texto de una carta en castellano: el MISMO código para el móvil (carta ampliada al mantenerla pulsada) y para el PC
// (carta ampliada al hacer clic y menú de la carta). Antes el PC abría el menú de la carta, que solo enseñaba el texto
// en inglés: la traducción solo existía en el zoom del móvil (y tras pulsar un botón).
// Fuentes (ver spanishFor en js/scryfall.js): impresión oficial en castellano, traducción automática o, sin conexión,
// el glosario. Se pide sola al enseñar la carta (con «Cartas en castellano» activado en Ajustes); si no, con un botón.
import { esc } from '../util.js';
import * as store from '../store.js';
import { spanishFor, spanishCached } from '../scryfall.js';
import { face, shownText } from '../cardinfo.js';
import { symText } from './core.js';

const keyOf = (d) => d?.oracle_id || d?.name || '';
const results = new Map(); // clave → resultado (también el del glosario, que no se guarda en el móvil)
const loading = new Map(); // clave → promesa
const failed = new Set();

export const autoTranslate = () => store.settings().cardLang !== 'en';

// Estado de la traducción de una carta: el resultado, 'loading', 'failed' o null (sin pedir)
export function trState(d) {
  const k = keyOf(d);
  if (!k) return null;
  if (results.has(k)) return results.get(k);
  const hit = spanishCached(d);
  if (hit) {
    results.set(k, hit);
    return hit;
  }
  if (loading.has(k)) return 'loading';
  if (failed.has(k)) return 'failed';
  return null;
}

// Pide la traducción (una sola vez a la vez por carta). Al llegar, avisa con el evento «mesa:tr» para repintar.
export function requestTr(d, { retry = false } = {}) {
  const k = keyOf(d);
  if (!k) return null;
  if (retry) {
    failed.delete(k);
    if (results.get(k)?.src === 'glosario') results.delete(k);
  }
  if (results.has(k) || loading.has(k)) return loading.get(k) || Promise.resolve(results.get(k));
  const p = spanishFor(d)
    .then((r) => {
      if (r) results.set(k, r);
      else failed.add(k);
      return r;
    })
    .catch(() => {
      failed.add(k);
      return null;
    })
    .finally(() => {
      loading.delete(k);
      document.dispatchEvent(new CustomEvent('mesa:tr', { detail: { key: k } }));
    });
  loading.set(k, p);
  return p;
}

const SRC = { oficial: 'texto oficial', auto: 'traducción automática', glosario: 'glosario sin conexión, aproximado' };

// Nombre, coste, tipo y texto en castellano de una cara, con el texto oficial en inglés plegado debajo.
// iid: la carta en la partida (para el botón de traducir o reintentar).
export function cardTextHtml(d, faceIdx = 0, iid = '') {
  if (!d) return '';
  const f = face(d, faceIdx) || d;
  const btn = (label) => `<button class="btn small zv-btn" data-a="cardTr" data-z="tr" data-i="${esc(iid)}">${esc(label)}</button>`;
  const oracle = f.oracle_text || '';
  const fold = (txt) => (txt ? `<details class="oracle"><summary>Texto oficial en inglés</summary><p class="ot">${symText(txt)}</p></details>` : '');
  // La carta ya es una impresión en castellano (mazo en castellano): lo impreso es el texto oficial
  if (d.lang && d.lang !== 'en') {
    const t = shownText(f);
    return `<div class="cinfo zv-tr" data-src="oficial"><p class="zt-h">En castellano <small>· texto oficial</small></p>
      <p class="tl zt-n"><b>${esc(t.name)}</b><span class="mana">${symText(f.mana_cost || '')}</span></p><p class="ty">${esc(t.type)}</p>${t.text ? `<p class="ot zt-t">${symText(t.text)}</p>` : ''}${fold(t.oracle)}</div>`;
  }
  let st = trState(d);
  if (st == null && autoTranslate()) {
    requestTr(d);
    st = 'loading';
  }
  const english = `<p class="tl"><b>${esc(f.name || '')}</b><span class="mana">${symText(f.mana_cost || '')}</span></p><p class="ty">${esc(f.type_line || '')}</p>${oracle ? `<p class="ot">${symText(oracle)}</p>` : ''}`;
  if (st && typeof st === 'object') {
    const tf = st.faces?.[Math.min(faceIdx, st.faces.length - 1)];
    if (tf)
      return `<div class="cinfo zv-tr" data-src="${esc(st.src)}"><p class="zt-h">En castellano <small>· ${esc(SRC[st.src] || st.src)}</small></p>
        <p class="tl zt-n"><b>${esc(tf.name || f.name || '')}</b><span class="mana">${symText(f.mana_cost || '')}</span></p><p class="ty">${esc(tf.type || '')}</p>${tf.text ? `<p class="ot zt-t">${symText(tf.text)}</p>` : ''}
        ${st.src === 'glosario' ? btn('Reintentar la traducción') : ''}${fold(oracle)}</div>`;
  }
  if (st === 'loading') return `<div class="cinfo">${english}<p class="zv-tr hint">Traduciendo al castellano…</p></div>`;
  if (st === 'failed') return `<div class="cinfo">${english}<p class="zv-tr hint">No se ha podido traducir ahora.</p>${btn('Reintentar')}</div>`;
  return `<div class="cinfo">${english}${btn('Traducir al castellano')}</div>`;
}

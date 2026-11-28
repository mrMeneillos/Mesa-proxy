// Importación de listas de texto: compartida por el editor de mazos y los precon
import * as store from '../store.js';
import { parseDecklist } from '../parser.js';
import { resolveEntries } from '../scryfall.js';

// Resuelve una lista de texto con Scryfall y la mete en el mazo d (no lo guarda)
export async function importText(d, text, mode, onProgress) {
  const parsed = parseDecklist(text);
  if (!parsed.entries.length) throw new Error('No he encontrado cartas en el texto');
  const { found, notFound } = await resolveEntries(parsed.entries, onProgress);
  store.putCards(found.map((f) => f.def));
  if (mode === 'replace') {
    d.main = [];
    d.side = [];
    d.commanders = [];
  }
  for (const { entry, def } of found) {
    if (entry.section === 'commander') {
      if (!d.commanders.includes(def.id) && d.commanders.length < 2) d.commanders.push(def.id);
      continue;
    }
    const list = entry.section === 'side' ? d.side : d.main;
    const ex = list.find((x) => x.id === def.id);
    if (ex) ex.n += entry.qty;
    else list.push({ id: def.id, n: entry.qty });
  }
  if (d.commanders.length && d.format === 'casual') d.format = 'commander';
  return { found, notFound, n: found.reduce((s, f) => s + f.entry.qty, 0) };
}

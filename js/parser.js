// Lectura de listas de mazo en texto.
// Admite los formatos habituales de exportación:
//   4 Lightning Bolt
//   4x Lightning Bolt
//   4 Lightning Bolt (M10) 146          (Arena / Moxfield)
//   4 Lightning Bolt [M10]               (algunas webs)
//   SB: 2 Duress                         (MTGO)
//   Encabezados: Deck / Mazo / Sideboard / Banquillo / Commander / Comandante / Companion ...
//   Una línea en blanco tras el mazo principal (sin encabezados) indica banquillo (MTGO)

const HEADERS = [
  [/^(deck|mazo|main ?deck|main|principal|mazo principal|library)$/, 'main'],
  [/^(sideboard|side ?board|side|banquillo|sb)$/, 'side'],
  [/^(commanders?|comandantes?|general|oathbreaker)$/, 'commander'],
  [/^(companion|compa[nñ]ero)$/, 'side'],
  [/^(maybe ?board|maybe|considering|quiz[aá]s|tokens?|fichas?|about)$/, 'skip'],
  // Encabezados por tipo de carta que añaden algunas webs: se tratan como mazo principal
  [/^(creatures?|criaturas?|lands?|tierras?|instants?|instant[aá]neos?|sorcer(y|ies)|conjuros?|artifacts?|artefactos?|enchantments?|encantamientos?|planeswalkers?|battles?|batallas?|spells?|hechizos?|others?|otras?|otros?)$/, 'main'],
];

function headerOf(line) {
  const h = line
    .replace(/^[/#\s]+/, '')
    .replace(/[:\s]+$/, '')
    .replace(/\s*\(\d+\)$/, '')
    .replace(/\s+\d+$/, '')
    .trim()
    .toLowerCase();
  if (!h) return null;
  for (const [re, sec] of HEADERS) if (re.test(h)) return sec;
  return null;
}

export function parseCardText(rest) {
  let s = rest.trim();
  let commander = false;
  if (/\*CMDR\*/i.test(s)) {
    commander = true;
    s = s.replace(/\*CMDR\*/gi, '');
  }
  // Etiquetas de Archidekt/Moxfield: "^Ramp^", "#Removal", "*F*", "*E*"
  s = s.replace(/\s\^[^^]*\^/g, '').replace(/\s#\S.*$/, '').replace(/\s\*[A-Z]+\*/g, '').trim();
  let set, cn;
  let m = s.match(/^(.*?)\s+\(([A-Za-z0-9]{2,6})\)(?:\s+([A-Za-z0-9★†\-]+))?\s*$/);
  if (m) {
    s = m[1];
    set = m[2].toLowerCase();
    cn = m[3];
  } else {
    m = s.match(/^(.*?)\s+\[([A-Za-z0-9]{2,6})(?:[:\s]([A-Za-z0-9★†\-]+))?\]\s*$/);
    if (m) {
      s = m[1];
      set = m[2].toLowerCase();
      cn = m[3];
    }
  }
  // Arena separa las dos caras con " / " a veces; Scryfall usa " // "
  s = s.replace(/\s+\/\s+(?!\/)/g, ' // ').replace(/\s+/g, ' ').trim();
  return { name: s, set, cn, commander };
}

export function parseDecklist(text) {
  const out = { entries: [], ignored: [] };
  let section = 'main';
  let hadHeader = false;
  let blankAfterMain = false;
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  for (const raw of lines) {
    let line = raw.trim();
    if (!line) {
      if (!hadHeader && out.entries.length) blankAfterMain = true;
      continue;
    }
    const h = headerOf(line);
    // Una línea como "Lands" sin número es encabezado; "1 Lands..." no
    if (h && !/^\d/.test(line)) {
      section = h;
      hadHeader = true;
      continue;
    }
    if (/^(\/\/|#)/.test(line)) continue; // comentario
    let sec = section;
    let blockB = false;
    if (/^SB:\s*/i.test(line)) {
      sec = 'side';
      line = line.replace(/^SB:\s*/i, '');
    } else if (blankAfterMain && !hadHeader) {
      sec = 'side';
      blockB = true;
    }
    if (sec === 'skip') continue;
    let qty = 1;
    let rest = line;
    const m = line.match(/^(\d{1,3})\s*[xX×]?\s+(.+)$/) || line.match(/^(\d{1,3})[xX×](.+)$/);
    if (m) {
      qty = parseInt(m[1], 10);
      rest = m[2];
    }
    if (qty <= 0) continue;
    const c = parseCardText(rest);
    if (!c.name || c.name.length < 2) {
      out.ignored.push(raw);
      continue;
    }
    if (c.commander) sec = 'commander';
    out.entries.push({ qty, name: c.name, set: c.set, cn: c.cn, section: sec, line: raw.trim(), blockB });
  }
  // Sin encabezados y con una línea en blanco: normalmente es mazo + banquillo (MTGO),
  // pero algunas webs exportan el comandante separado por una línea en blanco.
  if (!hadHeader && blankAfterMain) {
    const A = out.entries.filter((e) => !e.blockB && e.section === 'main');
    const B = out.entries.filter((e) => e.blockB);
    const sum = (l) => l.reduce((s, e) => s + e.qty, 0);
    if (A.length <= 2 && sum(A) <= 2 && sum(B) >= 50) {
      A.forEach((e) => (e.section = 'commander'));
      B.forEach((e) => (e.section = 'main'));
    } else if (B.length <= 2 && sum(B) <= 2 && sum(A) >= 90) {
      B.forEach((e) => (e.section = 'commander'));
    }
  }
  out.entries.forEach((e) => delete e.blockB);
  // Fusionar repetidas dentro de cada sección
  const merged = new Map();
  for (const e of out.entries) {
    const k = `${e.section}|${e.name.toLowerCase()}|${e.set || ''}|${e.cn || ''}`;
    if (merged.has(k)) merged.get(k).qty += e.qty;
    else merged.set(k, { ...e });
  }
  out.entries = [...merged.values()];
  return out;
}

// Exporta un mazo a texto (formato compatible con Moxfield/Arena sin edición)
export function exportDecklist(deck, getDef) {
  const name = (id) => getDef(id)?.name || id;
  const lines = [];
  if (deck.commanders?.length) {
    lines.push('Commander');
    for (const id of deck.commanders) lines.push(`1 ${name(id)}`);
    lines.push('');
    lines.push('Deck');
  }
  for (const e of deck.main) lines.push(`${e.n} ${name(e.id)}`);
  if (deck.side?.length) {
    lines.push('');
    lines.push('Sideboard');
    for (const e of deck.side) lines.push(`${e.n} ${name(e.id)}`);
  }
  return lines.join('\n');
}

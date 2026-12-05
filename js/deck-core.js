// Parse YDK IDs and plain-text card names while ignoring PDF/report headings.
function parseDecklistText(text) {
  const ids = new Map();
  const names = new Map();
  let section = "";

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith("#") || line.startsWith("!")) {
      section = line;
      continue;
    }

    if (["#main", "#extra", "!side"].includes(section) && /^\d+$/.test(line)) {
      ids.set(line, (ids.get(line) || 0) + 1);
      continue;
    }
    if (line.startsWith("//") || /^\d+$/.test(line) ||
        /^(?:monster cards?|spell cards?|trap cards?|main deck|extra deck|side deck|for judge use only|full name|card game id|event:|date:|judge|deck list checked|deck checked|infraction|description:|total in|<<<)/i.test(line)) {
      continue;
    }

    const entry = line.match(/^(\d+)\s*x\s+(.+)$/i) ||
      line.match(/^(\d+)\s+(.+)$/);
    const quantity = entry ? Number(entry[1]) : 1;
    const name = entry ? entry[2].trim() : line;
    if (quantity > 0 && /\p{L}/u.test(name) &&
        !/^<<<|^total\b/i.test(name)) {
      names.set(name, (names.get(name) || 0) + quantity);
    }
  }

  return { ids, names };
}

// Add actions must use the editable textbox, not regenerate entries from the deck.
function parseNeededCards(text) {
  const headers = new Set([
    "Already on your wanted list:",
    "Not on your wanted or owned lists:",
    "Not on your wanted list:"
  ]);
  const entries = [];

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || headers.has(line) || line.startsWith("Congratulations!")) continue;

    const match = line.match(/^(-?\d+)\s*x?\s+(.+?)\s*$/i);
    const quantity = match ? Number(match[1]) : 1;
    const name = match ? match[2] : line;
    if (quantity > 0 && name && !/^\d+\s*x?$/i.test(line)) {
      entries.push({ name, quantity, key: normalizeName(name) });
    }
  }

  return entries;
}

function removeWantedCards(text, cardKeys) {
  const keysToRemove = new Set(cardKeys);
  const removedKeys = new Set();
  const remainingLines = text.split(/\r?\n/).filter(line => {
    const entries = parseNeededCards(line);
    const matchingEntries = entries.filter(entry => keysToRemove.has(entry.key));
    matchingEntries.forEach(entry => removedKeys.add(entry.key));
    return !matchingEntries.length;
  });
  return { text: remainingLines.join("\n"), removedCount: removedKeys.size };
}

function addResultCardsToOwned(groups, category, groupName, additions, wantedText) {
  groups[category][groupName] = formatOwnedList([
    groups[category][groupName],
    ...additions.map(({ name, quantity }) => `${quantity}x ${name}`)
  ].filter(Boolean).join("\n"));

  return {
    groups,
    wantedUpdate: wantedText === undefined
      ? null
      : removeWantedCards(wantedText, additions.map(entry => entry.key))
  };
}

const RESULT_ACTION_STORAGE_KEYS = [GROUPS_KEY, GROUP_CATEGORIES_KEY, WANTED_CARDS_KEY];

function captureResultActionState(storage) {
  return Object.fromEntries(
    RESULT_ACTION_STORAGE_KEYS.map(key => [key, storage.getItem(key)])
  );
}

function restoreResultActionState(storage, state) {
  const previous = captureResultActionState(storage);
  try {
    for (const key of RESULT_ACTION_STORAGE_KEYS) {
      if (state[key] === null) storage.removeItem(key);
      else storage.setItem(key, state[key]);
    }
  } catch (error) {
    try {
      for (const key of RESULT_ACTION_STORAGE_KEYS) {
        if (previous[key] === null) storage.removeItem(key);
        else storage.setItem(key, previous[key]);
      }
    } catch (rollbackError) {
      throw new Error(
        `Could not restore result data (${error.message}); rollback failed (${rollbackError.message}).`
      );
    }
    throw error;
  }
}

function resultActionStatesEqual(left, right) {
  return RESULT_ACTION_STORAGE_KEYS.every(key => left[key] === right[key]);
}

function createResultActionHistory() {
  const undoStack = [];
  const redoStack = [];

  return {
    get canUndo() {
      return undoStack.length > 0;
    },
    get canRedo() {
      return redoStack.length > 0;
    },
    record(action) {
      undoStack.push(action);
      redoStack.length = 0;
    },
    peekUndo() {
      return undoStack[undoStack.length - 1];
    },
    peekRedo() {
      return redoStack[redoStack.length - 1];
    },
    commitUndo() {
      redoStack.push(undoStack.pop());
    },
    commitRedo() {
      undoStack.push(redoStack.pop());
    },
    clear() {
      undoStack.length = 0;
      redoStack.length = 0;
    }
  };
}

// Extract quantity/name rows from text-based Neuron PDFs using their page coordinates.
async function extractPdfDecklist(pdfData) {
  if (!globalThis.pdfjsLib) {
    throw new Error("PDF support could not load. Check your internet connection and try again.");
  }
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  const pdf = await pdfjsLib.getDocument({
    data: pdfData,
    cMapUrl: "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/",
    cMapPacked: true,
    standardFontDataUrl: "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/standard_fonts/"
  }).promise;
  const entries = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const rows = [];
    for (const item of content.items) {
      if (!item.str?.trim()) continue;
      const y = item.transform[5];
      let row = rows.find(candidate => Math.abs(candidate.y - y) <= 2);
      if (!row) {
        row = { y, items: [] };
        rows.push(row);
      }
      row.items.push({
        x: item.transform[4],
        width: item.width,
        text: item.str.trim()
      });
    }

    for (const row of rows) {
      row.items.sort((a, b) => a.x - b.x);
      const cells = [];
      let cell = null;
      let right = -Infinity;
      for (const item of row.items) {
        if (!cell || item.x - right > 26) {
          cell = { x: item.x, text: item.text };
          cells.push(cell);
        } else {
          cell.text += ` ${item.text}`;
        }
        right = item.x + item.width;
      }
      for (const { text } of cells) {
        const match = text.match(/^\s*(\d+)\s+(.+?)\s*$/);
        if (match && !/^<<<|^total\b/i.test(match[2])) {
          entries.push(`${match[1]}x ${match[2]}`);
        }
      }
    }
  }

  if (!entries.length) {
    throw new Error("No card entries were found in this PDF. Try a text-based Neuron decklist.");
  }
  return entries.join("\n");
}

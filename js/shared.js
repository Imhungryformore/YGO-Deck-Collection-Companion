const STORAGE_KEY = "ydkToCardmarketOwnedCards";
const GROUPS_KEY = "ydkToCardmarketOwnedGroups";
const BANLIST_KEY = "ydkToCardmarketManualBanlists";
const CUSTOM_BANLISTS_KEY = "ydkToCardmarketCustomBanlists";
const DECK_SESSION_KEY = "ydkToCardmarketCurrentDeck";
const WANTED_CARDS_KEY = "ygoCompanionWantedCards";
const PAGE_NOTICE_KEY = "ydkToCardmarketPageNotice";
const GROUP_CATEGORIES_KEY = "ygoCompanionOwnedCategories";
const ACTIVE_GROUP_KEY = "ygoCompanionActiveOwnedList";
const MAX_OWNED_GROUP_NAME_LENGTH = 60;
// Fall back to one collection only when saved category data is unavailable.
const DEFAULT_CATEGORIES = ["My cards"];
const DEFAULT_GROUP_NAME = "Cards";
let CATEGORIES = [...DEFAULT_CATEGORIES];
// These fields are supplied by the card lookup API and drive legal-copy limits.
const API_BANLIST_FIELDS = {
  TCG: "ban_tcg",
  OCG: "ban_ocg",
  Goat: "ban_goat"
};
const BUILTIN_FORMATS = Object.keys(API_BANLIST_FIELDS);
// Accept older backups containing manual presets that are no longer selectable.
const LEGACY_MANUAL_FORMATS = ["Master Duel", "Edison", "HAT"];
const DATA_VERSION = 1;

// Normalize names consistently so card matching ignores case and repeated spaces.
function normalizeName(name) {
  return name.trim().toLocaleLowerCase().replace(/\s+/g, " ");
}

// Warn before navigation when editing a list would otherwise lose changes.
function guardUnsavedChanges(hasUnsavedChanges) {
  let navigationConfirmed = false;
  const message = "You have unsaved changes. Save them before leaving this page. Leave without saving?";

  window.addEventListener("beforeunload", event => {
    if (navigationConfirmed || !hasUnsavedChanges()) return;
    event.preventDefault();
    event.returnValue = "";
  });

  document.querySelectorAll('a[data-page]').forEach(link => {
    link.addEventListener("click", event => {
      if (!hasUnsavedChanges()) return;
      if (!window.confirm(message)) {
        event.preventDefault();
        return;
      }
      navigationConfirmed = true;
    });
  });
}

// Validate persisted/imported collection names before using them as storage keys.
function validateGroupCategories(categories) {
  if (!Array.isArray(categories) || !categories.length) {
    throw new Error("At least one collection is required.");
  }
  const seen = new Set();
  return categories.map(rawName => {
    if (typeof rawName !== "string" || !rawName.trim()) {
      throw new Error("Collection names cannot be empty.");
    }
    const name = rawName.trim();
    const key = name.toLocaleLowerCase();
    if (seen.has(key)) {
      throw new Error(`The collection "${name}" is repeated.`);
    }
    seen.add(key);
    return name;
  });
}

// Recover collection names from older saves that did not store their order separately.
function inferGroupCategories(savedGroups) {
  if (savedGroups && typeof savedGroups === "object" && !Array.isArray(savedGroups)) {
    const categories = Object.entries(savedGroups)
      .filter(([, value]) => value && typeof value === "object" && !Array.isArray(value))
      .map(([name]) => name);
    if (categories.length) return validateGroupCategories(categories);
  }
  return [...DEFAULT_CATEGORIES];
}

// Build a correctly shaped collection map with no inherited object keys.
function createEmptyGroups(categories = CATEGORIES) {
  return Object.fromEntries(
    categories.map(category => [category, Object.create(null)])
  );
}

// Count all card lists across the current collections.
function groupCount(groups, categories = CATEGORIES) {
  return categories.reduce(
    (total, category) => total + Object.keys(groups[category]).length,
    0
  );
}

// Upgrade older flat list data while retaining existing nested collections.
function migrateGroups(savedGroups, oldList = "", categories = CATEGORIES) {
  const migrated = createEmptyGroups(categories);

  if (savedGroups && typeof savedGroups === "object" && !Array.isArray(savedGroups)) {
    const hasCategories = categories.some(category =>
      savedGroups[category] && typeof savedGroups[category] === "object"
    );

    if (hasCategories) {
      for (const category of categories) {
        const categoryGroups = savedGroups[category];
        if (!categoryGroups || typeof categoryGroups !== "object") continue;
        for (const [name, text] of Object.entries(categoryGroups)) {
          if (typeof text === "string") migrated[category][name] = text;
        }
      }
    } else {
      for (const [name, text] of Object.entries(savedGroups)) {
        if (typeof text === "string") migrated[categories[0]][name] = text;
      }
    }
  }

  if (!groupCount(migrated, categories)) {
    migrated[categories[0]][DEFAULT_GROUP_NAME] = oldList || "";
  }
  return migrated;
}

// Load and migrate saved collections, falling back to session-only defaults on storage errors.
function loadGroups(status) {
  try {
    const savedGroups = JSON.parse(localStorage.getItem(GROUPS_KEY) || "null");
    const oldList = localStorage.getItem(STORAGE_KEY);
    const storedCategories = localStorage.getItem(GROUP_CATEGORIES_KEY);
    const categories = storedCategories === null
      ? inferGroupCategories(savedGroups)
      : validateGroupCategories(JSON.parse(storedCategories));
    CATEGORIES = categories;
    const groups = migrateGroups(savedGroups, oldList, CATEGORIES);
    localStorage.setItem(GROUPS_KEY, JSON.stringify(groups));
    localStorage.setItem(GROUP_CATEGORIES_KEY, JSON.stringify(CATEGORIES));
    return groups;
  } catch {
    status.textContent = "Could not access saved groups. You can still use groups for this session.";
    CATEGORIES = [...DEFAULT_CATEGORIES];
    const groups = createEmptyGroups();
    groups[CATEGORIES[0]][DEFAULT_GROUP_NAME] = "";
    return groups;
  }
}

// Parse a card list into normalized card names and total quantities.
function parseOwnedList(text) {
  const owned = new Map();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const match = line.match(/^(\d+)\s*x?\s+(.+?)\s*$/i);
    const quantity = match ? Number(match[1]) : 1;
    const name = match ? match[2] : line;
    if (quantity > 0 && name) {
      const key = normalizeName(name);
      owned.set(key, (owned.get(key) || 0) + quantity);
    }
  }
  return owned;
}

// Merge duplicate names, sort entries, and serialize a consistent card list.
function formatOwnedList(text) {
  const entries = new Map();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const match = line.match(/^(\d+)\s*x?\s+(.+?)\s*$/i);
    const quantity = match ? Number(match[1]) : 1;
    const name = match ? match[2] : line;
    if (!quantity || !name) continue;

    const key = normalizeName(name);
    const entry = entries.get(key);
    if (entry) {
      entry.quantity += quantity;
    } else {
      entries.set(key, { name, quantity });
    }
  }

  return [...entries.values()]
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))
    .map(({ name, quantity }) => `${quantity}x ${name}`)
    .join("\n");
}

// Parse user-created banlists, rejecting malformed or repeated entries.
function parseManualBanlist(text) {
  const limits = new Map();
  for (const [index, rawLine] of text.split(/\r?\n/).entries()) {
    const line = rawLine.trim();
    if (!line) continue;

    const match = line.match(/^([0-3])\s*x?\s+(.+?)\s*$/i);
    if (!match) {
      throw new Error(`Line ${index + 1} must start with a limit from 0 to 3.`);
    }

    const [, limit, name] = match;
    const key = normalizeName(name);
    if (limits.has(key)) {
      throw new Error(`Line ${index + 1} repeats "${name}".`);
    }
    limits.set(key, Number(limit));
  }
  return limits;
}

// Return every card-list name across the collections.
function getGroupNames(groups) {
  return CATEGORIES.flatMap(category => Object.keys(groups[category]));
}

// Locate the collection that owns a card-list name.
function findGroupCategory(groups, name) {
  return CATEGORIES.find(category => Object.hasOwn(groups[category], name));
}

// Keep custom banlist names distinct from API-backed formats and the add action.
function validateCustomFormats(formats) {
  if (!Array.isArray(formats)) throw new Error("Invalid custom banlist names.");
  const seen = new Set(BUILTIN_FORMATS.map(name => name.toLocaleLowerCase()));
  return formats.map(rawName => {
    if (typeof rawName !== "string" || !rawName.trim()) {
      throw new Error("Custom banlist names cannot be empty.");
    }
    const name = rawName.trim();
    const key = name.toLocaleLowerCase();
    if (seen.has(key) || key === "__add__") {
      throw new Error(`The banlist name "${name}" is already in use.`);
    }
    seen.add(key);
    return name;
  });
}

// Load custom banlists and their parsed limits from browser storage.
function readManualBanlistSettings(status) {
  let saved = {};
  let customFormats = [];
  try {
    saved = JSON.parse(localStorage.getItem(BANLIST_KEY) || "{}");
    customFormats = validateCustomFormats(
      JSON.parse(localStorage.getItem(CUSTOM_BANLISTS_KEY) || "[]")
    );
  } catch {
    status.textContent = "Could not load saved banlists from browser storage.";
    saved = {};
    customFormats = [];
  }

  const texts = Object.create(null);
  const maps = Object.create(null);
  for (const format of customFormats) {
    const text = typeof saved[format] === "string" ? saved[format] : "";
    texts[format] = text;
    try {
      maps[format] = parseManualBanlist(text);
    } catch {
      texts[format] = "";
      maps[format] = new Map();
      status.textContent = `The saved ${format} banlist has invalid entries.`;
    }
  }
  return { customFormats, texts, maps };
}



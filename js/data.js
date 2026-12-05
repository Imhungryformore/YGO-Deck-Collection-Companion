// Export and import the user's collections and settings as a portable backup.
function initDataPage() {
  const status = document.querySelector("#dataStatus");

  document.querySelector("#exportData").addEventListener("click", () => {
    try {
      const bundle = {
        app: "YGO Deck & Collection Companion",
        version: DATA_VERSION,
        groups: loadGroups(status),
        groupCategories: CATEGORIES,
        wantedCards: localStorage.getItem(WANTED_CARDS_KEY) || "",
        manualBanlists: JSON.parse(localStorage.getItem(BANLIST_KEY) || "{}"),
        customBanlists: JSON.parse(localStorage.getItem(CUSTOM_BANLISTS_KEY) || "[]")
      };
      const url = URL.createObjectURL(new Blob(
        [JSON.stringify(bundle, null, 2)],
        { type: "application/json;charset=utf-8" }
      ));
      const link = document.createElement("a");
      link.href = url;
      link.download = "ygo-companion-data.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 0);
      status.textContent = "Saved data downloaded.";
    } catch {
      status.textContent = "Could not export saved data.";
    }
  });

  const importFile = document.querySelector("#importDataFile");
  document.querySelector("#importDataButton").addEventListener("click", () => importFile.click());
  importFile.addEventListener("change", async () => {
    const file = importFile.files[0];
    if (!file) return;

    try {
      if (!window.confirm(
        "Importing this backup replaces your saved cards, wanted list, and banlist settings " +
        "in this browser. Continue reading and importing this file?"
      )) {
        status.textContent = "Saved data import canceled.";
        return;
      }

      const bundle = JSON.parse(await file.text());
      const imported = validateImport(bundle);
      localStorage.setItem(GROUPS_KEY, JSON.stringify(imported.groups));
      localStorage.setItem(GROUP_CATEGORIES_KEY, JSON.stringify(imported.groupCategories));
      localStorage.setItem(WANTED_CARDS_KEY, imported.wantedCards);
      localStorage.setItem(BANLIST_KEY, JSON.stringify(imported.manualBanlists));
      localStorage.setItem(CUSTOM_BANLISTS_KEY, JSON.stringify(imported.customBanlists));
      sessionStorage.setItem(PAGE_NOTICE_KEY, "Saved data imported.");
      location.href = "index.html?page=owned";
    } catch (error) {
      status.textContent = `Could not import saved data: ${error.message}`;
    } finally {
      importFile.value = "";
    }
  });
}

// Validate the full backup before writing any imported values to browser storage.
function validateImport(bundle) {
  if (!bundle || bundle.version !== DATA_VERSION || !bundle.groups ||
      typeof bundle.groups !== "object" || Array.isArray(bundle.groups)) {
    throw new Error("Unsupported or invalid data file.");
  }

  const groupCategories = bundle.groupCategories === undefined
    ? inferGroupCategories(bundle.groups)
    : validateGroupCategories(bundle.groupCategories);
  const groups = migrateGroups(bundle.groups, "", groupCategories);
  if (bundle.wantedCards !== undefined && typeof bundle.wantedCards !== "string") {
    throw new Error("Invalid wanted-card data.");
  }
  const customBanlists = validateCustomFormats(bundle.customBanlists || []);
  const manualBanlists = bundle.manualBanlists || {};
  if (typeof manualBanlists !== "object" || Array.isArray(manualBanlists)) {
    throw new Error("Invalid manual banlist data.");
  }

  const allowedManual = new Set([...LEGACY_MANUAL_FORMATS, ...customBanlists]);
  const validatedBanlists = Object.create(null);
  for (const [format, text] of Object.entries(manualBanlists)) {
    if (!allowedManual.has(format) || typeof text !== "string") {
      throw new Error(`Invalid manual banlist for "${format}".`);
    }
  }
  for (const format of allowedManual) {
    const text = manualBanlists[format] || "";
    parseManualBanlist(text);
    validatedBanlists[format] = text;
  }

  return {
    groups,
    groupCategories,
    wantedCards: bundle.wantedCards || "",
    customBanlists,
    manualBanlists: validatedBanlists
  };
}


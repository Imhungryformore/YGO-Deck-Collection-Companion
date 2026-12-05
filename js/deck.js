// Connect deck input, API lookups, result filtering, banlists, and card actions.
function initDeckPage() {
  const status = document.querySelector("#deckStatus");
  const fileInput = document.querySelector("#file");
  const decklistText = document.querySelector("#decklistText");
  const output = document.querySelector("#output");
  const wantedOutput = document.querySelector("#wantedOutput");
  const neededActionButtons = document.querySelectorAll("[data-needed-action]");
  const listOptionButtons = document.querySelectorAll("[data-list-action]");
  const neededGroupSelects = document.querySelectorAll("[data-owned-group]");
  const individualEntryLists = document.querySelectorAll("[data-individual-entries]");
  const neededSection = document.querySelector("#neededSection");
  const undoResultActionButton = document.querySelector("#undoResultAction");
  const redoResultActionButton = document.querySelector("#redoResultAction");
  const conclusion = document.querySelector("#deckConclusion");
  const resultsScroll = document.querySelector(".results-scroll");
  const resultsBody = document.querySelector("#results tbody");
  const resultFilter = document.querySelector("#resultFilter");
  const formatSelect = document.querySelector("#banlistFormat");
  const manualBanlistPanel = document.querySelector("#manualBanlistPanel");
  const manualBanlistTitle = document.querySelector("#manualBanlistTitle");
  const manualBanlistBox = document.querySelector("#manualBanlist");
  const formatLimitHeader = document.querySelector("#formatLimitHeader");
  const deleteBanlistButton = document.querySelector("#deleteManualBanlist");
  const listOutput = name => name === "wanted" ? wantedOutput : output;
  const listGroupSelect = name =>
    [...neededGroupSelects].find(select => select.dataset.ownedGroup === name);
  const settings = readManualBanlistSettings(status);
  const { customFormats, texts, maps } = settings;
  const manualDrafts = { ...texts };
  const resultActionHistory = createResultActionHistory();
  let deckCards = [];
  let missingCardIds = [];
  let ownedGroups = loadGroups(status);
  let preferredOwnedGroup = "";

  function updateResultHistoryButtons() {
    undoResultActionButton.disabled = !resultActionHistory.canUndo;
    redoResultActionButton.disabled = !resultActionHistory.canRedo;
  }

  function recordResultAction(label, before) {
    try {
      const after = captureResultActionState(localStorage);
      if (resultActionStatesEqual(before, after)) return false;
      resultActionHistory.record({ label, before, after });
      updateResultHistoryButtons();
      return true;
    } catch (error) {
      status.textContent = `Action completed, but undo/redo history could not be saved: ${error.message}`;
      return false;
    }
  }

  function undoResultAction() {
    const action = resultActionHistory.peekUndo();
    if (!action) return;

    try {
      const current = captureResultActionState(localStorage);
      if (!resultActionStatesEqual(current, action.after)) {
        status.textContent = "Could not undo because saved card lists have changed.";
        return;
      }
      restoreResultActionState(localStorage, action.before);
    } catch (error) {
      status.textContent = `Could not undo the result action: ${error.message}`;
      return;
    }

    resultActionHistory.commitUndo();
    renderDeckResults();
    status.textContent = `Undid ${action.label}.`;
    updateResultHistoryButtons();
  }

  function redoResultAction() {
    const action = resultActionHistory.peekRedo();
    if (!action) return;

    try {
      const current = captureResultActionState(localStorage);
      if (!resultActionStatesEqual(current, action.before)) {
        status.textContent = "Could not redo because saved card lists have changed.";
        return;
      }
      restoreResultActionState(localStorage, action.after);
    } catch (error) {
      status.textContent = `Could not redo the result action: ${error.message}`;
      return;
    }

    resultActionHistory.commitRedo();
    renderDeckResults();
    status.textContent = `Redid ${action.label}.`;
    updateResultHistoryButtons();
  }

  function updateNeededActionStates() {
    for (const button of neededActionButtons) {
      button.disabled = !parseNeededCards(listOutput(button.dataset.list).value).length;
    }
    for (const button of listOptionButtons) {
      button.disabled = !parseNeededCards(listOutput(button.dataset.list).value).length;
    }
  }

  function populateOwnedGroupSelect(select, groups, selectedGroup = select.value) {
    const groupNames = getGroupNames(groups);
    select.replaceChildren();
    for (const category of CATEGORIES) {
      const names = Object.keys(groups[category]).sort((a, b) =>
        a.localeCompare(b, undefined, { sensitivity: "base" })
      );
      for (const groupName of names) {
        const option = document.createElement("option");
        option.value = groupName;
        option.textContent = `${groupName} (${category})`;
        select.appendChild(option);
      }
    }

    if (groupNames.includes(selectedGroup)) {
      select.value = selectedGroup;
    } else if (groupNames.includes(preferredOwnedGroup)) {
      select.value = preferredOwnedGroup;
    }
    return groupNames;
  }

  function renderIndividualNeededEntries(groups) {
    for (const container of individualEntryLists) {
      const listName = container.dataset.individualEntries;
      const details = container.closest("details");
      const previousSelections = new Map(
        [...container.querySelectorAll("[data-needed-entry]")].map(row => [
          row.dataset.entryKey,
          row.querySelector("select").value
        ])
      );
      const entries = parseNeededCards(listOutput(listName).value);
      container.replaceChildren();
      details.hidden = !entries.length;

      const occurrences = new Map();
      for (const [index, entry] of entries.entries()) {
        const occurrence = occurrences.get(entry.key) || 0;
        occurrences.set(entry.key, occurrence + 1);
        const entryKey = `${entry.key}\u0000${occurrence}`;
        const row = document.createElement("div");
        row.className = "individual-needed-entry";
        row.dataset.neededEntry = "";
        row.dataset.entryIndex = String(index);
        row.dataset.entryKey = entryKey;

        const name = document.createElement("span");
        name.className = "individual-needed-entry-name";
        name.textContent = `${entry.quantity}x ${entry.name}`;

        const select = document.createElement("select");
        populateOwnedGroupSelect(
          select,
          groups,
          previousSelections.get(entryKey) || ""
        );
        select.setAttribute("aria-label", `Owned list for ${name.textContent}`);

        const button = document.createElement("button");
        button.type = "button";
        button.dataset.entryAction = "add-owned";
        button.textContent = "Add";
        button.setAttribute("aria-label", `Add ${name.textContent} to the selected owned list`);
        button.disabled = !select.options.length;
        row.append(name, select, button);
        container.appendChild(row);
      }
    }
  }

  // Preserve the parsed deck when navigating away and restore it on return.
  function persistDeckSession() {
    try {
      sessionStorage.setItem(DECK_SESSION_KEY, JSON.stringify({
        deckCards,
        missingCardIds,
        format: formatSelect.value,
        filter: resultFilter.value
      }));
    } catch {
      status.textContent += " Results may not persist when changing pages.";
    }
  }

  function restoreDeckSession() {
    let saved;
    try {
      saved = JSON.parse(sessionStorage.getItem(DECK_SESSION_KEY) || "null");
    } catch {
      status.textContent = "Could not restore the previously read deck.";
      return false;
    }
    if (!saved) return false;

    const validCards = Array.isArray(saved.deckCards) &&
      saved.deckCards.every(card =>
        card && typeof card.name === "string" &&
        Number.isInteger(card.inDeck) && card.inDeck > 0 &&
        card.limits && typeof card.limits === "object"
      );
    if (!validCards || !Array.isArray(saved.missingCardIds)) {
      status.textContent = "The saved deck session is invalid and could not be restored.";
      sessionStorage.removeItem(DECK_SESSION_KEY);
      return false;
    }

    deckCards = saved.deckCards;
    missingCardIds = saved.missingCardIds.filter(id => typeof id === "string");
    if ([...BUILTIN_FORMATS, ...customFormats].includes(saved.format)) {
      formatSelect.value = saved.format;
    }
    if (["all", "legal", "banned"].includes(saved.filter)) {
      resultFilter.value = saved.filter;
    }
    return true;
  }

  // Persist both the list of custom formats and their raw editable contents.
  function persistBanlists() {
    localStorage.setItem(BANLIST_KEY, JSON.stringify(texts));
    localStorage.setItem(CUSTOM_BANLISTS_KEY, JSON.stringify(customFormats));
  }

  // Rebuild format choices from API-backed and user-created banlists.
  function setFormatOptions(selected) {
    formatSelect.replaceChildren();
    for (const name of [...BUILTIN_FORMATS, ...customFormats]) {
      const option = document.createElement("option");
      option.value = name;
      option.textContent = name;
      formatSelect.appendChild(option);
    }
    const addOption = document.createElement("option");
    addOption.value = "__add__";
    addOption.textContent = "+ Add banlist";
    formatSelect.appendChild(addOption);
    formatSelect.value = selected;
  }

  // API-backed formats use live card data; custom formats use their saved manual limits.
  function isManualFormat(format) {
    return !Object.hasOwn(API_BANLIST_FIELDS, format);
  }

  // Keep the editable banlist panel and table heading in sync with the current format.
  function renderFormatControls() {
    const format = formatSelect.value;
    const manual = isManualFormat(format);
    manualBanlistPanel.hidden = !manual;
    manualBanlistTitle.textContent = `${format} banlist`;
    manualBanlistBox.value = manual ? (manualDrafts[format] || "") : "";
    deleteBanlistButton.hidden = !customFormats.includes(format);
    formatLimitHeader.textContent = `${format} limit`;
  }

  function getCopyLimit(card) {
    const format = formatSelect.value;
    if (isManualFormat(format)) {
      return maps[format]?.get(normalizeName(card.name)) ?? 3;
    }
    const apiStatus = card.limits[format] || "Unlimited";
    return {
      Forbidden: 0,
      Limited: 1,
      "Semi-Limited": 2
    }[apiStatus] ?? 3;
  }

  // Apply the selected legal/banned filter without rebuilding the result rows.
  function applyResultFilter() {
    for (const row of resultsBody.rows) {
      const illegal = row.dataset.illegal === "true";
      row.hidden =
        resultFilter.value === "legal" ? illegal :
          resultFilter.value === "banned" ? !illegal : false;
    }
  }

  function renderNeededGroupOptions(groups) {
    let savedSelection = null;
    let savedSelectionRead = true;
    try {
      savedSelection = JSON.parse(localStorage.getItem(ACTIVE_GROUP_KEY) || "null");
    } catch {
      savedSelectionRead = false;
    }
    const preferredGroup = getInitialOwnedGroupSelection(
      groups,
      CATEGORIES,
      null,
      savedSelection
    ).group;
    preferredOwnedGroup = preferredGroup;
    ownedGroups = groups;

    for (const select of neededGroupSelects) {
      populateOwnedGroupSelect(select, groups, select.value);
    }
    return savedSelectionRead;
  }

  // Populate result rows and update the editable list of cards still needed.
  function renderDeckResults() {
    if (!deckCards.length && !missingCardIds.length) return;
    const groups = loadGroups(status);
    const savedSelectionRead = renderNeededGroupOptions(groups);
    let wantedCards;
    try {
      wantedCards = parseOwnedList(localStorage.getItem(WANTED_CARDS_KEY) || "");
    } catch {
      status.textContent = "Could not load wanted cards from browser storage.";
      return;
    }
    const owned = new Map();
    for (const category of CATEGORIES) {
      for (const [groupName, groupText] of Object.entries(groups[category])) {
        for (const [name, quantity] of parseOwnedList(groupText)) {
          const entry = owned.get(name) || [];
          entry.push({ name: groupName, quantity });
          owned.set(name, entry);
        }
      }
    }

    resultsBody.replaceChildren();
    const wantedLines = [];
    const otherLines = [];
    for (const card of deckCards) {
      const ownedGroups = owned.get(normalizeName(card.name)) || [];
      const ownedCount = ownedGroups.reduce((total, group) => total + group.quantity, 0);
      const copyLimit = getCopyLimit(card);
      const allowedCopies = Math.min(card.inDeck, copyLimit);
      const stillNeed = Math.max(0, allowedCopies - ownedCount);
      const illegal = card.inDeck > copyLimit;
      const row = document.createElement("tr");
      row.dataset.illegal = String(illegal);
      row.classList.add(
        stillNeed === 0 ? "status-complete" :
          stillNeed === allowedCopies ? "status-needed" : "status-partial"
      );
      const cells = [
        card.name,
        card.inDeck,
        null,
        copyLimit === 0 ? "Forbidden" :
          copyLimit === 1 ? "Limited (1)" :
            copyLimit === 2 ? "Semi-Limited (2)" : "Unlimited",
        stillNeed,
        wantedCards.has(normalizeName(card.name)) ? "Yes" : "No"
      ];
      for (const [index, value] of cells.entries()) {
        const cell = document.createElement("td");
        if (index === 0) {
          cell.className = "card-name";
          const name = document.createElement("span");
          name.className = "card-name-text";
          name.textContent = value;
          name.title = card.name;
          cell.appendChild(name);
        } else if (index === 2 && ownedGroups.length) {
          cell.className = "owned-groups";
          ownedGroups.forEach(group => {
            const link = document.createElement("a");
            const params = new URLSearchParams({ page: "owned", group: group.name });
            link.href = `index.html?${params}`;
            link.textContent = `${group.name} (${group.quantity})`;
            cell.appendChild(link);
          });
        } else {
          cell.textContent = value === null || value === 0 || value === "No" ? "—" : value;
        }
        row.appendChild(cell);
      }
      resultsBody.appendChild(row);

      if (stillNeed > 0) {
        const lines = wantedCards.has(normalizeName(card.name)) ? wantedLines : otherLines;
        lines.push(`${stillNeed}x ${card.name}`);
      }
    }

    const noCardsNeeded =
      !wantedLines.length && !otherLines.length && !missingCardIds.length;
    output.value = otherLines.join("\n");
    wantedOutput.value = wantedLines.join("\n");
    renderIndividualNeededEntries(groups);
    resultsScroll.hidden = false;
    conclusion.textContent = noCardsNeeded
      ? "Congratulations! You don't need any more cards for this deck."
      : missingCardIds.length
        ? `Could not identify deck entries: ${missingCardIds.join(", ")}.`
        : "";
    conclusion.hidden = !conclusion.textContent;
    status.textContent = savedSelectionRead
      ? ""
      : "Could not read the last selected owned list.";
    neededSection.hidden = false;
    applyResultFilter();
    updateNeededActionStates();
    persistDeckSession();
  }

  function addCardsToOwned(listName, groupName, additions) {
    let before;
    try {
      before = captureResultActionState(localStorage);
    } catch (error) {
      status.textContent = `Could not prepare the owned-card action: ${error.message}`;
      return;
    }
    const groups = loadGroups(status);
    const category = findGroupCategory(groups, groupName);
    if (!category) {
      status.textContent = "Choose a valid owned group before adding cards.";
      return;
    }

    if (!additions.length) {
      status.textContent = "No card entries found in this needed-card list.";
      return;
    }
    const totalAdded = additions.reduce((total, card) => total + card.quantity, 0);

    let wantedUpdate = null;
    let wantedText;
    try {
      if (listName === "wanted") {
        wantedText = localStorage.getItem(WANTED_CARDS_KEY) || "";
      }
      wantedUpdate = addResultCardsToOwned(
        groups, category, groupName, additions, wantedText
      ).wantedUpdate;
      localStorage.setItem(GROUPS_KEY, JSON.stringify(groups));
      if (wantedUpdate) {
        localStorage.setItem(WANTED_CARDS_KEY, wantedUpdate.text);
      }
    } catch (error) {
      try {
        restoreResultActionState(localStorage, before);
      } catch (rollbackError) {
        status.textContent =
          `Could not add cards to the owned group: ${error.message}. ` +
          `Could not restore the previous lists: ${rollbackError.message}`;
        return;
      }
      status.textContent = `Could not add cards to the owned group: ${error.message}`;
      return;
    }

    renderDeckResults();
    const historyRecorded = recordResultAction("Add to Owned Cards", before);
    if (historyRecorded) {
      const removalMessage = wantedUpdate
        ? wantedUpdate.removedCount
          ? ` and removed ${wantedUpdate.removedCount} card${wantedUpdate.removedCount === 1 ? "" : "s"} from your wanted list`
          : "; no matching cards were found to remove from your wanted list"
        : "";
      status.textContent =
        `Added ${totalAdded} needed card${totalAdded === 1 ? "" : "s"} to "${groupName}"${removalMessage}.`;
    } else if (!status.textContent) {
      status.textContent = "Cards were added, but undo history was not recorded.";
    }
  }

  function addListToOwned(listName) {
    addCardsToOwned(
      listName,
      listGroupSelect(listName).value,
      parseNeededCards(listOutput(listName).value)
    );
  }

  for (const button of neededActionButtons) {
    if (button.dataset.neededAction === "add-owned") {
      button.addEventListener("click", () => addListToOwned(button.dataset.list));
    }
  }

  for (const container of individualEntryLists) {
    container.addEventListener("click", event => {
      const button = event.target.closest('[data-entry-action="add-owned"]');
      if (!button || !container.contains(button)) return;

      const row = button.closest("[data-needed-entry]");
      const entry = parseNeededCards(
        listOutput(container.dataset.individualEntries).value
      )[Number(row.dataset.entryIndex)];
      if (!entry) {
        status.textContent = "That needed-card entry is no longer available.";
        return;
      }
      addCardsToOwned(
        container.dataset.individualEntries,
        row.querySelector("select").value,
        [entry]
      );
    });
  }

  const duplicateDialog = document.querySelector("#wantedDuplicateDialog");
  const duplicateMessage = document.querySelector("#wantedDuplicateMessage");
  const applyWantedDecision = document.querySelector("#applyWantedDecision");

  function askDuplicateDecision(name, quantity) {
    duplicateMessage.textContent =
      `"${name}" is already on your wanted list. Add ${quantity} more ` +
      `cop${quantity === 1 ? "y" : "ies"}, or skip this card?`;
    applyWantedDecision.checked = false;
    duplicateDialog.returnValue = "";

    return new Promise(resolve => {
      duplicateDialog.addEventListener("close", () => {
        resolve({
          action: duplicateDialog.returnValue,
          applyToRemaining: applyWantedDecision.checked
        });
      }, { once: true });
      duplicateDialog.showModal();
    });
  }

  async function moveCardsToWanted() {
    try {
      const before = captureResultActionState(localStorage);
      const current = localStorage.getItem(WANTED_CARDS_KEY) || "";
      const wanted = parseOwnedList(current);
      const entries = parseNeededCards(output.value);
      if (!entries.length) {
        status.textContent = "No card entries found in this needed-card list.";
        return;
      }
      const additions = [];
      let bulkAction = "";
      let skipped = 0;

      for (const entry of entries) {
        if (wanted.has(entry.key)) {
          let action = bulkAction;
          if (!action) {
            const decision = await askDuplicateDecision(entry.name, entry.quantity);
            if (!decision.action) {
              status.textContent = "Moving cards to your wanted list was canceled.";
              return;
            }
            action = decision.action;
            if (decision.applyToRemaining) bulkAction = action;
          }
          if (action === "skip") {
            skipped++;
            continue;
          }
        }

        additions.push(`${entry.quantity}x ${entry.name}`);
        wanted.set(entry.key, (wanted.get(entry.key) || 0) + entry.quantity);
      }

      if (!additions.length) {
        status.textContent = skipped
          ? "No cards were added; the duplicate cards were skipped."
          : "There are no needed cards to add.";
        return;
      }

      const updated = formatOwnedList([current, ...additions].filter(Boolean).join("\n"));
      localStorage.setItem(WANTED_CARDS_KEY, updated);
      renderDeckResults();
      const historyRecorded = recordResultAction("Move to wanted", before);
      const addedCopies = additions.reduce((total, entry) => {
        const match = entry.match(/^(\d+)\s*x\s/i);
        return total + (match ? Number(match[1]) : 0);
      }, 0);
      if (historyRecorded) {
        status.textContent =
          `Moved ${addedCopies} card${addedCopies === 1 ? "" : "s"} to your wanted list` +
          (skipped ? `; skipped ${skipped} duplicate${skipped === 1 ? "" : "s"}.` : ".");
      }
    } catch (error) {
      status.textContent = `Could not move cards to your wanted list: ${error.message}`;
    }
  }

  document.querySelector("#moveOtherToWanted")
    .addEventListener("click", moveCardsToWanted);

  document.querySelector("#removeFromWanted").addEventListener("click", () => {
    const removeKeys = parseNeededCards(wantedOutput.value).map(entry => entry.key);
    if (!removeKeys.length) {
      status.textContent = "No card entries found in this needed-card list.";
      return;
    }

    try {
      const before = captureResultActionState(localStorage);
      const current = localStorage.getItem(WANTED_CARDS_KEY) || "";
      const { text, removedCount } = removeWantedCards(current, removeKeys);
      if (!removedCount) {
        status.textContent = "No matching cards were found in your wanted list.";
        return;
      }

      localStorage.setItem(WANTED_CARDS_KEY, text);
      renderDeckResults();
      if (recordResultAction("Remove from wanted", before)) {
        status.textContent =
          `Removed ${removedCount} card${removedCount === 1 ? "" : "s"} from your wanted list.`;
      }
    } catch (error) {
      status.textContent = `Could not remove cards from your wanted list: ${error.message}`;
    }
  });

  // The special add choice creates a custom manual format, not a selectable API format.
  formatSelect.addEventListener("change", () => {
    if (formatSelect.value === "__add__") {
      const previous = formatSelect.dataset.current || BUILTIN_FORMATS[0];
      const rawName = prompt("Name this banlist:");
      if (!rawName || !rawName.trim()) {
        setFormatOptions(previous);
        renderFormatControls();
        return;
      }

      const name = rawName.trim();
      const usedNames = [...BUILTIN_FORMATS, ...customFormats]
        .map(format => format.toLocaleLowerCase());
      if (name.toLocaleLowerCase() === "__add__" ||
          usedNames.includes(name.toLocaleLowerCase())) {
        status.textContent = "A banlist with that name already exists.";
        setFormatOptions(previous);
        renderFormatControls();
        return;
      }

      customFormats.push(name);
      texts[name] = "";
      maps[name] = new Map();
      manualDrafts[name] = "";
      try {
        persistBanlists();
      } catch {
        customFormats.pop();
        delete texts[name];
        delete maps[name];
        delete manualDrafts[name];
        status.textContent = "Could not save the new banlist.";
        setFormatOptions(previous);
        renderFormatControls();
        return;
      }
      setFormatOptions(name);
      formatSelect.dataset.current = name;
      renderFormatControls();
      if (deckCards.length) renderDeckResults();
      status.textContent = `Created the "${name}" banlist.`;
      return;
    }

    formatSelect.dataset.current = formatSelect.value;
    renderFormatControls();
    if (deckCards.length) renderDeckResults();
  });
  formatSelect.dataset.current = formatSelect.value;

  manualBanlistBox.addEventListener("input", () => {
    manualDrafts[formatSelect.value] = manualBanlistBox.value;
  });
  document.querySelector("#saveManualBanlist").addEventListener("click", () => {
    const format = formatSelect.value;
    let parsed;
    try {
      parsed = parseManualBanlist(manualBanlistBox.value);
    } catch (error) {
      status.textContent = `Could not save the ${format} banlist: ${error.message}`;
      return;
    }

    texts[format] = manualBanlistBox.value;
    manualDrafts[format] = manualBanlistBox.value;
    maps[format] = parsed;
    try {
      persistBanlists();
    } catch {
      status.textContent = `Could not save the ${format} banlist in browser storage.`;
      if (deckCards.length) renderDeckResults();
      return;
    }
    if (deckCards.length) renderDeckResults();
    status.textContent = `Saved the ${format} banlist.`;
  });
  // Remove a custom format while restoring its in-memory state if saving fails.
  deleteBanlistButton.addEventListener("click", () => {
    const format = formatSelect.value;
    const index = customFormats.indexOf(format);
    if (index < 0 || !window.confirm(`Delete the "${format}" banlist?`)) return;

    const previousText = texts[format];
    const previousMap = maps[format];
    const previousDraft = manualDrafts[format];
    customFormats.splice(index, 1);
    delete texts[format];
    delete maps[format];
    delete manualDrafts[format];
    try {
      persistBanlists();
    } catch {
      customFormats.splice(index, 0, format);
      texts[format] = previousText;
      maps[format] = previousMap;
      manualDrafts[format] = previousDraft;
      status.textContent = `Could not delete the "${format}" banlist.`;
      return;
    }

    const nextFormat = BUILTIN_FORMATS[0];
    setFormatOptions(nextFormat);
    formatSelect.dataset.current = nextFormat;
    renderFormatControls();
    if (deckCards.length) renderDeckResults();
    status.textContent = `Deleted the "${format}" banlist.`;
  });
  resultFilter.addEventListener("change", () => {
    applyResultFilter();
    persistDeckSession();
  });
  undoResultActionButton.addEventListener("click", undoResultAction);
  redoResultActionButton.addEventListener("click", redoResultAction);

  function clearDeckResults() {
    deckCards = [];
    missingCardIds = [];
    resultActionHistory.clear();
    updateResultHistoryButtons();
    try {
      sessionStorage.removeItem(DECK_SESSION_KEY);
    } catch {
      status.textContent = "Could not clear the previous deck from this session.";
    }
    output.value = "";
    wantedOutput.value = "";
    updateNeededActionStates();
    conclusion.textContent = "";
    conclusion.hidden = true;
    resultsBody.replaceChildren();
    resultsScroll.hidden = true;
    neededSection.hidden = true;
  }

  // Resolve IDs and names through the card API, then combine duplicate card names.
  async function loadDecklist(text) {
    const { ids, names } = parseDecklistText(text);
    if (!ids.size && !names.size) {
      throw new Error("No card IDs or card names found in the decklist.");
    }

    const requests = [
      ...[...ids].map(([id, quantity]) => ({ type: "id", value: id, quantity })),
      ...[...names].map(([name, quantity]) => ({ type: "name", value: name, quantity }))
    ];
    status.textContent = `Looking up ${requests.length} unique card${requests.length === 1 ? "" : "s"}…`;

    const resolved = new Map();
    const missing = [];
    for (let i = 0; i < requests.length; i += 8) {
      const batch = requests.slice(i, i + 8);
      const responses = await Promise.all(batch.map(async request => {
        const parameter = request.type === "id" ? "id" : "name";
        const url = `https://db.ygoprodeck.com/api/v7/cardinfo.php?${parameter}=` +
          encodeURIComponent(request.value);
        const response = await fetch(url);
        if (!response.ok) return [request, null];

        const data = await response.json();
        const card = request.type === "id"
          ? data.data?.[0]
          : data.data?.find(candidate =>
            normalizeName(candidate.name) === normalizeName(request.value)
          );
        if (!card?.name) return [request, null];

        const limits = Object.fromEntries(
          Object.entries(API_BANLIST_FIELDS).map(([format, field]) => [
            format,
            card.banlist_info?.[field] || "Unlimited"
          ])
        );
        return [request, { name: card.name, limits }];
      }));

      for (const [request, card] of responses) {
        if (card) resolved.set(request, card);
        else missing.push(`${request.type === "id" ? "ID " : ""}${request.value}`);
      }
    }

    const cardsByName = new Map();
    for (const request of requests) {
      const card = resolved.get(request);
      if (!card) continue;
      const key = normalizeName(card.name);
      const existing = cardsByName.get(key);
      if (existing) existing.inDeck += request.quantity;
      else cardsByName.set(key, { ...card, inDeck: request.quantity });
    }
    deckCards = [...cardsByName.values()];
    missingCardIds = missing;
    renderDeckResults();
  }

  // Read supported file types and report parse/API errors in the deck status region.
  async function readDecklistFile(file) {
    clearDeckResults();
    status.textContent = "Reading decklist…";
    try {
      const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
      const text = isPdf
        ? await extractPdfDecklist(new Uint8Array(await file.arrayBuffer()))
        : await file.text();
      await loadDecklist(text);
    } catch (error) {
      status.textContent = `Could not read decklist: ${error.message}`;
    }
  }

  fileInput.addEventListener("change", () => {
    const file = fileInput.files[0];
    if (file) readDecklistFile(file);
  });

  document.querySelector("#readDecklistText").addEventListener("click", async () => {
    clearDeckResults();
    status.textContent = "Reading pasted decklist…";
    try {
      await loadDecklist(decklistText.value);
    } catch (error) {
      status.textContent = `Could not read decklist: ${error.message}`;
    }
  });

  for (const textarea of [output, wantedOutput]) {
    textarea.addEventListener("input", () => {
      updateNeededActionStates();
      renderIndividualNeededEntries(ownedGroups);
    });
  }
  for (const button of listOptionButtons) {
    button.addEventListener("click", async () => {
      const textarea = listOutput(button.dataset.list);
      const filename = button.dataset.list === "wanted"
        ? "needed-cards-already-wanted.txt"
        : "needed-cards-not-on-wanted.txt";
      if (button.dataset.listAction === "copy") {
        try {
          await navigator.clipboard.writeText(textarea.value);
          status.textContent = "Copied this needed-card list.";
        } catch {
          status.textContent = "Could not copy the cards. Check clipboard permissions.";
        }
      } else {
        downloadNeededList(textarea.value, filename);
      }
    });
  }

  function downloadNeededList(text, filename) {
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
  setFormatOptions(formatSelect.value);
  const savedSelectionRead = renderNeededGroupOptions(ownedGroups);
  renderIndividualNeededEntries(ownedGroups);
  if (!savedSelectionRead) {
    status.textContent = "Could not read the last selected owned list.";
  }
  const restoredDeck = restoreDeckSession();
  renderFormatControls();
  if (restoredDeck) renderDeckResults();
}


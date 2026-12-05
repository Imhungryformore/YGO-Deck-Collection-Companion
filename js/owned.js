// Wire collection management, card-list editing, search, and drag/drop behavior.
function initOwnedPage() {
  const status = document.querySelector("#ownedStatus");
  const ownedBox = document.querySelector("#owned");
  const categoriesContainer = document.querySelector("#groupCategories");
  const ownedEditor = document.querySelector("#ownedEditor");
  const cardSearch = document.querySelector("#ownedCardSearch");
  const cardSearchResults = document.querySelector("#ownedCardSearchResults");
  const groups = loadGroups(status);
  const nameItemDialog = document.querySelector("#nameItemDialog");
  const nameItemForm = document.querySelector("#nameItemForm");
  const nameItemInput = document.querySelector("#nameItemInput");
  const deleteItemDialog = document.querySelector("#deleteItemDialog");
  let nameItemAction = "";
  let nameItemCollection = "";
  let deleteItemAction = null;
  const notice = sessionStorage.getItem(PAGE_NOTICE_KEY);
  if (notice) {
    status.textContent = notice;
    sessionStorage.removeItem(PAGE_NOTICE_KEY);
  }
  let savedSelection;
  try {
    savedSelection = JSON.parse(localStorage.getItem(ACTIVE_GROUP_KEY) || "null");
  } catch {
    status.textContent = "Could not restore the last selected card list.";
  }
  const requestedGroup = new URLSearchParams(location.search).get("group");
  let { category: activeCategory, group: activeGroup } =
    getInitialOwnedGroupSelection(groups, CATEGORIES, requestedGroup, savedSelection);
  ownedBox.value = activeGroup ? groups[activeCategory][activeGroup] : "";
  let savedGroupsSnapshot = JSON.stringify({ categories: CATEGORIES, groups });

  function saveGroups() {
    saveActiveGroup();
    localStorage.setItem(GROUPS_KEY, JSON.stringify(groups));
    localStorage.setItem(GROUP_CATEGORIES_KEY, JSON.stringify(CATEGORIES));
    savedGroupsSnapshot = JSON.stringify({ categories: CATEGORIES, groups });
  }

  function saveActiveGroup() {
    if (activeGroup && Object.hasOwn(groups[activeCategory], activeGroup)) {
      groups[activeCategory][activeGroup] = ownedBox.value;
    }
  }

  function selectFirstGroup() {
    ({ category: activeCategory, group: activeGroup } =
      getDefaultOwnedGroupSelection(groups, CATEGORIES));
    ownedBox.value = activeGroup ? groups[activeCategory][activeGroup] : "";
  }

  // Show matching card entries and focus the exact source line when one is selected.
  function renderCardSearchResults() {
    const query = cardSearch.value;
    const matches = findOwnedCardEntries(groups, CATEGORIES, query);
    cardSearchResults.replaceChildren();
    cardSearchResults.hidden = !normalizeName(query);
    if (!cardSearchResults.hidden && !matches.length) {
      const emptyMessage = document.createElement("p");
      emptyMessage.textContent = "No matching cards found.";
      cardSearchResults.appendChild(emptyMessage);
      return;
    }

    for (const match of matches) {
      const result = document.createElement("button");
      result.type = "button";
      result.className = "owned-search-result";
      result.textContent = `${match.cardName} — ${match.groupName} (${match.category})`;
      result.addEventListener("click", () => {
        saveActiveGroup();
        activeCategory = match.category;
        activeGroup = match.groupName;
        ownedBox.value = groups[match.category][match.groupName];
        renderGroups();

        const lines = ownedBox.value.split(/\r?\n/);
        const lineStart = lines.slice(0, match.lineIndex)
          .reduce((offset, line) => offset + line.length + 1, 0);
        const cursor = lineStart + lines[match.lineIndex].length;
        ownedBox.focus();
        ownedBox.setSelectionRange(cursor, cursor);
      });
      cardSearchResults.appendChild(result);
    }
  }

  // Reorder collection names without losing the active editor state.
  function moveCollection(category, offset) {
    const index = CATEGORIES.indexOf(category);
    const destination = index + offset;
    if (destination < 0 || destination >= CATEGORIES.length) return;

    saveActiveGroup();
    [CATEGORIES[index], CATEGORIES[destination]] =
      [CATEGORIES[destination], CATEGORIES[index]];
    try {
      saveGroups();
      renderGroups();
      status.textContent = `Moved "${category}" ${offset < 0 ? "up" : "down"}.`;
    } catch {
      [CATEGORIES[index], CATEGORIES[destination]] =
        [CATEGORIES[destination], CATEGORIES[index]];
      status.textContent = "Could not save the collection order.";
    }
  }

  // Remove a collection only after preserving enough state to roll back storage failures.
  function deleteCollection(category) {
    if (CATEGORIES.length <= 1) {
      status.textContent = "Keep at least one collection.";
      return;
    }
    saveActiveGroup();
    const index = CATEGORIES.indexOf(category);
    const previousCategory = activeCategory;
    const previousGroup = activeGroup;
    const previousValue = ownedBox.value;
    const removedGroups = groups[category];
    CATEGORIES.splice(index, 1);
    delete groups[category];
    if (activeCategory === category) selectFirstGroup();

    try {
      saveGroups();
      renderGroups();
      status.textContent = `Deleted the "${category}" collection.`;
    } catch {
      CATEGORIES.splice(index, 0, category);
      groups[category] = removedGroups;
      activeCategory = previousCategory;
      activeGroup = previousGroup;
      ownedBox.value = previousValue;
      status.textContent = "Could not delete the collection from browser storage.";
    }
  }

  // Delete an individual card list and keep at least one list available.
  function deleteCardList(category, name) {
    if (groupCount(groups) <= 1) {
      status.textContent = "Keep at least one card list.";
      return;
    }

    const previousCategory = activeCategory;
    const previousGroup = activeGroup;
    const previousValue = ownedBox.value;
    const deletedText = groups[category][name];
    delete groups[category][name];
    if (activeCategory === category && activeGroup === name) selectFirstGroup();

    try {
      saveGroups();
      renderGroups();
      status.textContent = `Deleted the "${name}" card list.`;
    } catch {
      groups[category][name] = deletedText;
      activeCategory = previousCategory;
      activeGroup = previousGroup;
      ownedBox.value = previousValue;
      status.textContent = "Could not save the change.";
    }
  }

  // Configure the shared naming dialog for creating or renaming an item.
  function openNameItemDialog(action, collection = activeCategory) {
    nameItemAction = action;
    nameItemCollection = collection;
    const title = document.querySelector("#nameItemTitle");
    const description = document.querySelector("#nameItemDescription");
    const saveButton = document.querySelector("#saveNameItem");
    const error = document.querySelector("#nameItemError");
    error.textContent = "";

    if (action === "collection") {
      title.textContent = "Create a collection";
      description.textContent = "Give this collection a name. You can add card lists to it next.";
      nameItemInput.value = "";
      nameItemInput.maxLength = MAX_OWNED_GROUP_NAME_LENGTH;
      saveButton.textContent = "Create collection";
    } else if (action === "list") {
      title.textContent = "Create a card list";
      description.textContent =
        `Add a list to the "${collection}" collection. List names can be up to ` +
        `${MAX_OWNED_GROUP_NAME_LENGTH} characters.`;
      nameItemInput.value = "";
      nameItemInput.maxLength = MAX_OWNED_GROUP_NAME_LENGTH;
      saveButton.textContent = "Create list";
    } else {
      title.textContent = "Rename card list";
      description.textContent =
        `Rename the "${activeGroup}" list. New names can be up to ` +
        `${MAX_OWNED_GROUP_NAME_LENGTH} characters.`;
      nameItemInput.value = activeGroup;
      nameItemInput.maxLength = Math.max(
        MAX_OWNED_GROUP_NAME_LENGTH,
        activeGroup.length
      );
      saveButton.textContent = "Save name";
    }

    nameItemDialog.showModal();
    nameItemInput.focus();
    nameItemInput.select();
  }

  // Explain the impact before deleting a collection or card list.
  function openDeleteItemDialog(action) {
    deleteItemAction = action;
    const title = document.querySelector("#deleteItemTitle");
    const message = document.querySelector("#deleteItemMessage");

    if (action.type === "collection") {
      const count = Object.keys(groups[action.category]).length;
      title.textContent = "Delete collection?";
      message.textContent = count
        ? `Delete "${action.category}" and its ${count} card list${count === 1 ? "" : "s"}? Cards saved in those lists will also be deleted.`
        : `Delete the empty "${action.category}" collection?`;
    } else {
      title.textContent = "Delete card list?";
      message.textContent = `Delete "${action.name}" and the cards saved in this list?`;
    }

    deleteItemDialog.showModal();
  }

  // Rebuild collection cards and attach their ordering, deletion, and drag/drop controls.
  function renderGroups() {
    categoriesContainer.replaceChildren();
    try {
      if (activeGroup) {
        localStorage.setItem(ACTIVE_GROUP_KEY, JSON.stringify({
          category: activeCategory,
          group: activeGroup
        }));
      } else {
        localStorage.removeItem(ACTIVE_GROUP_KEY);
      }
    } catch {
      status.textContent = "Could not remember the selected card list.";
    }

    for (const category of CATEGORIES) {
      const section = document.createElement("section");
      section.className = "group-category";
      const heading = document.createElement("div");
      heading.className = "group-category-heading";
      const title = document.createElement("h2");
      title.textContent = category;
      const orderControls = document.createElement("div");
      orderControls.className = "collection-order-controls";
      for (const [label, offset] of [
        ["Move up", -1],
        ["Move down", 1]
      ]) {
        const orderButton = document.createElement("button");
        orderButton.type = "button";
        orderButton.className = "collection-order-button";
        orderButton.classList.add(offset < 0 ? "move-up" : "move-down");
        const orderIcon = document.createElement("img");
        orderIcon.src = "assets/Arrow.png";
        orderIcon.alt = "";
        orderButton.appendChild(orderIcon);
        orderButton.title = `${label} ${category}`;
        orderButton.setAttribute("aria-label", `${label} ${category} collection`);
        orderButton.disabled =
          CATEGORIES.indexOf(category) + offset < 0 ||
          CATEGORIES.indexOf(category) + offset >= CATEGORIES.length;
        orderButton.addEventListener("click", () => moveCollection(category, offset));
        orderControls.appendChild(orderButton);
      }
      const removeButton = document.createElement("button");
      removeButton.type = "button";
      removeButton.className = "remove-category";
      removeButton.setAttribute("aria-label", `Delete ${category} collection`);
      removeButton.title = `Delete ${category} collection`;
      removeButton.disabled = CATEGORIES.length <= 1;
      const removeIcon = document.createElement("img");
      removeIcon.src = "assets/Remove.png";
      removeIcon.alt = "";
      removeButton.appendChild(removeIcon);
      removeButton.addEventListener("click", () =>
        openDeleteItemDialog({ type: "collection", category })
      );
      heading.append(title, orderControls, removeButton);
      const list = document.createElement("div");
      list.className = "groups";
      list.dataset.category = category;

      list.addEventListener("dragover", event => {
        event.preventDefault();
        section.classList.add("drag-over");
      });
      list.addEventListener("dragleave", event => {
        if (!list.contains(event.relatedTarget)) section.classList.remove("drag-over");
      });
      list.addEventListener("drop", event => {
        event.preventDefault();
        section.classList.remove("drag-over");
        const name = event.dataTransfer.getData("text/plain");
        const sourceCategory = findGroupCategory(groups, name);
        if (!sourceCategory || sourceCategory === category) return;

        saveActiveGroup();
        groups[category][name] = groups[sourceCategory][name];
        delete groups[sourceCategory][name];
        if (activeGroup === name) activeCategory = category;
        try {
          saveGroups();
          renderGroups();
          status.textContent = `Moved "${name}" to the "${category}" collection.`;
        } catch {
          status.textContent = "Could not save the collection change.";
        }
      });

      const names = Object.keys(groups[category]).sort((a, b) =>
        a.localeCompare(b, undefined, { sensitivity: "base" })
      );
      for (const name of names) {
        const button = document.createElement("button");
        button.type = "button";
        button.draggable = true;
        button.textContent = name;
        button.classList.toggle("active", name === activeGroup);
        button.setAttribute("aria-pressed", String(name === activeGroup));
        button.addEventListener("click", () => {
          saveActiveGroup();
          activeCategory = category;
          activeGroup = name;
          ownedBox.value = groups[category][name];
          renderGroups();
        });
        button.addEventListener("dragstart", event => {
          event.dataTransfer.setData("text/plain", name);
          event.dataTransfer.effectAllowed = "move";
        });
        list.appendChild(button);
      }

      const addListButton = document.createElement("button");
      addListButton.type = "button";
      addListButton.className = "add-list";
      addListButton.textContent = "+ Add list";
      addListButton.addEventListener("click", () =>
        openNameItemDialog("list", category)
      );
      list.appendChild(addListButton);

      section.append(heading, list);
      categoriesContainer.appendChild(section);
    }

    const addCategoryButton = document.createElement("button");
    addCategoryButton.type = "button";
    addCategoryButton.className = "add-category";
    addCategoryButton.setAttribute("aria-label", "Add collection");
    addCategoryButton.title = "Add collection";
    const addIcon = document.createElement("img");
    addIcon.src = "assets/PlusSign.png";
    addIcon.alt = "";
    addCategoryButton.appendChild(addIcon);
    const addLabel = document.createElement("span");
    addLabel.textContent = "Add collection";
    addCategoryButton.appendChild(addLabel);
    addCategoryButton.addEventListener("click", () => openNameItemDialog("collection"));
    categoriesContainer.appendChild(addCategoryButton);

    document.querySelector("#activeListTitle").textContent = activeGroup || "No card list selected";
    document.querySelector("#activeCollectionName").textContent =
      activeGroup ? `In the "${activeCategory}" collection` : "Create a card list to get started.";
    const hasActiveGroup = Boolean(
      activeGroup && Object.hasOwn(groups[activeCategory], activeGroup)
    );
    for (const selector of ["#renameGroup", "#deleteGroup", "#saveOwned", "#clearOwned"]) {
      document.querySelector(selector).disabled = !hasActiveGroup;
    }
    ownedEditor.classList.toggle("is-hidden", !hasActiveGroup);
    ownedEditor.setAttribute("aria-hidden", String(!hasActiveGroup));
    if (cardSearch.value) renderCardSearchResults();
  }

  cardSearch.addEventListener("input", () => {
    saveActiveGroup();
    renderCardSearchResults();
  });
  ownedBox.addEventListener("input", () => {
    saveActiveGroup();
    if (cardSearch.value) {
      renderCardSearchResults();
    }
  });

  document.querySelector("#saveOwned").addEventListener("click", () => {
    try {
      ownedBox.value = formatOwnedList(ownedBox.value);
      saveActiveGroup();
      saveGroups();
      status.textContent = `Saved the "${activeGroup}" list.`;
    } catch {
      status.textContent = "Could not save cards in browser storage.";
    }
  });

  document.querySelector("#clearOwned").addEventListener("click", () => {
    ownedBox.value = "";
    saveActiveGroup();
    try {
      saveGroups();
      status.textContent = `Cleared the "${activeGroup}" list.`;
    } catch {
      status.textContent = "Could not save the change.";
    }
  });

  document.querySelector("#renameGroup").addEventListener("click", () =>
    openNameItemDialog("rename-list")
  );
  document.querySelector("#deleteGroup").addEventListener("click", () => {
    if (groupCount(groups) <= 1) {
      status.textContent = "Keep at least one card list.";
      return;
    }
    openDeleteItemDialog({
      type: "list",
      category: activeCategory,
      name: activeGroup
    });
  });

  nameItemForm.addEventListener("submit", event => {
    event.preventDefault();
    const name = nameItemInput.value.trim();
    const error = document.querySelector("#nameItemError");
    const isCollection = nameItemAction === "collection";
    const isRename = nameItemAction === "rename-list";
    const targetCollection = nameItemCollection;
    if (!name) {
      error.textContent = "Enter a name to continue.";
      nameItemInput.focus();
      return;
    }
    if (isRename && name === activeGroup) {
      nameItemDialog.close();
      return;
    }
    if (!isCollection && name.length > MAX_OWNED_GROUP_NAME_LENGTH) {
      error.textContent =
        `Card list names must be ${MAX_OWNED_GROUP_NAME_LENGTH} characters or fewer.`;
      nameItemInput.focus();
      nameItemInput.select();
      return;
    }
    const duplicate = isCollection
      ? CATEGORIES.some(category => normalizeName(category) === normalizeName(name))
      : getGroupNames(groups).some(groupName =>
        normalizeName(groupName) === normalizeName(name) &&
        (!isRename || groupName !== activeGroup)
      );
    if (duplicate) {
      error.textContent = `A ${isCollection ? "collection" : "card list"} with that name already exists.`;
      nameItemInput.focus();
      nameItemInput.select();
      return;
    }

    saveActiveGroup();
    const previousCategory = activeCategory;
    const previousGroup = activeGroup;
    const previousValue = ownedBox.value;
    if (isCollection) {
      CATEGORIES.push(name);
      groups[name] = Object.create(null);
      activeCategory = name;
      activeGroup = "";
      ownedBox.value = "";
    } else if (isRename) {
      const previousText = groups[activeCategory][activeGroup];
      groups[activeCategory][name] = previousText;
      delete groups[activeCategory][activeGroup];
      activeGroup = name;
    } else {
      groups[targetCollection][name] = "";
      activeCategory = targetCollection;
      activeGroup = name;
      ownedBox.value = "";
    }

    try {
      saveGroups();
      nameItemDialog.close();
      renderGroups();
      status.textContent = isCollection
        ? `Created the "${name}" collection. Add a card list to get started.`
        : isRename
          ? `Renamed the card list to "${name}".`
          : `Created the "${name}" card list.`;
    } catch {
      if (isCollection) {
        CATEGORIES.pop();
        delete groups[name];
      } else if (isRename) {
        groups[activeCategory][previousGroup] = groups[activeCategory][name];
        delete groups[activeCategory][name];
      } else {
        delete groups[targetCollection][name];
      }
      activeCategory = previousCategory;
      activeGroup = previousGroup;
      ownedBox.value = previousValue;
      error.textContent = "Could not save your changes in browser storage.";
    }
  });

  document.querySelector("#cancelNameItem").addEventListener("click", () =>
    nameItemDialog.close()
  );
  nameItemDialog.addEventListener("close", () => {
    nameItemAction = "";
    document.querySelector("#nameItemError").textContent = "";
  });
  document.querySelector("#cancelDeleteItem").addEventListener("click", () =>
    deleteItemDialog.close()
  );
  document.querySelector("#confirmDeleteItem").addEventListener("click", () => {
    const action = deleteItemAction;
    if (!action) return;
    deleteItemDialog.close();
    deleteItemAction = null;
    if (action.type === "collection") {
      deleteCollection(action.category);
    } else {
      deleteCardList(action.category, action.name);
    }
  });
  deleteItemDialog.addEventListener("close", () => {
    deleteItemAction = null;
  });

  guardUnsavedChanges(() => {
    saveActiveGroup();
    return JSON.stringify({ categories: CATEGORIES, groups }) !== savedGroupsSnapshot;
  });

  renderGroups();
}


// Keep line positions so selecting a search result can focus its exact card entry.
function findOwnedCardEntries(groups, categories, query) {
  const search = normalizeName(query);
  if (!search) return [];

  const matches = [];
  for (const category of categories) {
    for (const [groupName, text] of Object.entries(groups[category])) {
      text.split(/\r?\n/).forEach((rawLine, lineIndex) => {
        const line = rawLine.trim();
        if (!line) return;

        const entry = line.match(/^(-?\d+)\s*x?\s+(.+?)\s*$/i);
        const quantity = entry ? Number(entry[1]) : 1;
        const cardName = entry ? entry[2] : line;
        if (quantity > 0 && normalizeName(cardName).includes(search)) {
          matches.push({ category, groupName, cardName, lineIndex });
        }
      });
    }
  }
  return matches;
}

function getDefaultOwnedGroupSelection(groups, categories) {
  const category = categories.find(name => Object.keys(groups[name]).length) || categories[0];
  const group = Object.keys(groups[category]).sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: "base" })
  )[0] || "";
  return { category, group };
}

function getInitialOwnedGroupSelection(groups, categories, requestedGroup, savedSelection) {
  const requestedCategory = requestedGroup && findGroupCategory(groups, requestedGroup);
  if (requestedCategory) {
    return { category: requestedCategory, group: requestedGroup };
  }
  if (savedSelection && categories.includes(savedSelection.category) &&
      typeof savedSelection.group === "string" &&
      Object.hasOwn(groups[savedSelection.category], savedSelection.group)) {
    return { category: savedSelection.category, group: savedSelection.group };
  }
  return getDefaultOwnedGroupSelection(groups, categories);
}

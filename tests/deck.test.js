const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const projectRoot = path.resolve(__dirname, "..");
const context = vm.createContext({});
vm.runInContext(
  fs.readFileSync(path.join(projectRoot, "js/shared.js"), "utf8"),
  context,
  { filename: "js/shared.js" }
);
vm.runInContext(
  fs.readFileSync(path.join(projectRoot, "js/deck-core.js"), "utf8"),
  context,
  { filename: "js/deck-core.js" }
);
const parseNeededCards = vm.runInContext("parseNeededCards", context);
const removeWantedCards = vm.runInContext("removeWantedCards", context);
const addResultCardsToOwned = vm.runInContext("addResultCardsToOwned", context);
const captureResultActionState = vm.runInContext("captureResultActionState", context);
const restoreResultActionState = vm.runInContext("restoreResultActionState", context);
const resultActionStatesEqual = vm.runInContext("resultActionStatesEqual", context);
const createResultActionHistory = vm.runInContext("createResultActionHistory", context);
const resultActionStorageKeys = vm.runInContext("RESULT_ACTION_STORAGE_KEYS", context);

test("parses only card entries currently present in the needed-cards textbox", () => {
  const entries = parseNeededCards([
    "Already on your wanted list:",
    "2x Ash Blossom & Joyous Spring",
    "",
    "Not on your wanted or owned lists:",
    "3x Ghost Belle & Haunted Mansion",
    "Bystial Saronir",
    "0x No copies",
    "-1x Invalid quantity",
    "Congratulations! You don't need any more cards for this deck."
  ].join("\n"));

  assert.deepEqual(JSON.parse(JSON.stringify(entries)), [
    {
      name: "Ash Blossom & Joyous Spring",
      quantity: 2,
      key: "ash blossom & joyous spring"
    },
    {
      name: "Ghost Belle & Haunted Mansion",
      quantity: 3,
      key: "ghost belle & haunted mansion"
    },
    {
      name: "Bystial Saronir",
      quantity: 1,
      key: "bystial saronir"
    }
  ]);
});

test("keeps repeated textbox entries separate for duplicate decisions", () => {
  const entries = parseNeededCards("2x Card Name\n1x card name");

  assert.deepEqual(
    JSON.parse(JSON.stringify(entries)).map(({ name, quantity, key }) => [
      name,
      quantity,
      key
    ]),
    [
      ["Card Name", 2, "card name"],
      ["card name", 1, "card name"]
    ]
  );
});

test("returns no card entries for empty or informational textbox content", () => {
  const entries = parseNeededCards([
    "Already on your wanted list:",
    "Not on your wanted list:",
    "Not on your wanted or owned lists:",
    "0x Card Name",
    "Congratulations! You don't need any more cards for this deck."
  ].join("\n"));

  assert.deepEqual(JSON.parse(JSON.stringify(entries)), []);
});

test("removes all wanted-list lines for selected cards and preserves other entries", () => {
  const result = removeWantedCards(
    "2x Ash Blossom\n1x Ghost Belle\n1x ash blossom",
    ["ash blossom"]
  );

  assert.deepEqual(JSON.parse(JSON.stringify(result)), {
    text: "1x Ghost Belle",
    removedCount: 1
  });
});

test("adding from the wanted results list also removes those cards from wanted storage", () => {
  const groups = { "My cards": { Owned: "" } };
  const additions = parseNeededCards("2x Card wanted");
  const result = addResultCardsToOwned(
    groups,
    "My cards",
    "Owned",
    additions,
    "2x Card wanted\n1x Keep wanted"
  );

  assert.equal(result.groups["My cards"].Owned, "2x Card wanted");
  assert.deepEqual(JSON.parse(JSON.stringify(result.wantedUpdate)), {
    text: "1x Keep wanted",
    removedCount: 1
  });
});

test("adds separate needed entries to independently selected owned lists", () => {
  const groups = {
    "My cards": {
      Deck: "",
      Binder: ""
    }
  };
  const cards = parseNeededCards("2x Card One\n1x Card Two");

  addResultCardsToOwned(groups, "My cards", "Deck", [cards[0]]);
  addResultCardsToOwned(groups, "My cards", "Binder", [cards[1]]);

  assert.equal(groups["My cards"].Deck, "2x Card One");
  assert.equal(groups["My cards"].Binder, "1x Card Two");
});

test("restores owned and wanted storage snapshots, including keys that were absent", () => {
  const values = new Map([[resultActionStorageKeys[2], "1x Wanted Card"]]);
  const storage = {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key)
  };
  const before = captureResultActionState(storage);
  storage.setItem(resultActionStorageKeys[0], '{"list":"1x Owned Card"}');
  storage.setItem(resultActionStorageKeys[2], "");

  restoreResultActionState(storage, before);

  assert.equal(resultActionStatesEqual(captureResultActionState(storage), before), true);
});

test("undo and redo history clears redo entries after a new action", () => {
  const history = createResultActionHistory();
  const firstAction = { label: "first" };
  const nextAction = { label: "next" };

  history.record(firstAction);
  history.commitUndo();
  assert.equal(history.canUndo, false);
  assert.equal(history.canRedo, true);
  assert.equal(history.peekRedo(), firstAction);

  history.record(nextAction);
  assert.equal(history.peekUndo(), nextAction);
  assert.equal(history.canRedo, false);
});

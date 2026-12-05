const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const sharedScript = fs.readFileSync(
  path.resolve(__dirname, "../js/shared.js"),
  "utf8"
);

function createContext(initialStorage = {}) {
  const storage = new Map(Object.entries(initialStorage));
  const localStorage = {
    getItem(key) {
      return storage.has(key) ? storage.get(key) : null;
    },
    setItem(key, value) {
      storage.set(key, String(value));
    }
  };
  const context = vm.createContext({ localStorage });
  vm.runInContext(sharedScript, context, { filename: "js/shared.js" });
  return { context, storage };
}

test("keeps saved collections and card lists instead of replacing them with defaults", () => {
  const savedGroups = {
    Generic: { "Hand traps": "3x Ash Blossom" },
    Engines: { Bystial: "1x Bystial Saronir" },
    Decks: { Crystron: "1x Crystron Citree" }
  };
  const { context, storage } = createContext({
    ydkToCardmarketOwnedGroups: JSON.stringify(savedGroups)
  });

  const groups = vm.runInContext('loadGroups({ textContent: "" })', context);

  assert.deepEqual(
    JSON.parse(storage.get("ygoCompanionOwnedCategories")),
    ["Generic", "Engines", "Decks"]
  );
  assert.deepEqual(JSON.parse(JSON.stringify(groups)), savedGroups);
});

test("uses the single My cards collection only when there is no saved collection data", () => {
  const { context, storage } = createContext();

  const groups = vm.runInContext('loadGroups({ textContent: "" })', context);

  assert.deepEqual(
    JSON.parse(storage.get("ygoCompanionOwnedCategories")),
    ["My cards"]
  );
  assert.deepEqual(JSON.parse(JSON.stringify(groups)), {
    "My cards": { Cards: "" }
  });
});

test("preserves existing card-list names longer than the creation limit", () => {
  const longName = "Existing collection list ".repeat(4);
  const { context } = createContext({
    ydkToCardmarketOwnedGroups: JSON.stringify({
      "My cards": { [longName]: "1x Ash Blossom" }
    })
  });

  const groups = vm.runInContext('loadGroups({ textContent: "" })', context);

  assert.equal(groups["My cards"][longName], "1x Ash Blossom");
});

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const projectRoot = path.resolve(__dirname, "..");
const context = vm.createContext({});
for (const script of ["js/shared.js", "js/owned-core.js"]) {
  vm.runInContext(
    fs.readFileSync(path.join(projectRoot, script), "utf8"),
    context,
    { filename: script }
  );
}
const findOwnedCardEntries = vm.runInContext("findOwnedCardEntries", context);
const getInitialOwnedGroupSelection =
  vm.runInContext("getInitialOwnedGroupSelection", context);

test("finds partial case-insensitive matches across collections and preserves line positions", () => {
  const groups = {
    Generic: {
      Staples: "\n3x Ash Blossom & Joyous Spring\n0x Ash Blossom\n1x D.D. Crow"
    },
    Decks: {
      "Test Deck": "1x Ash Blossom & Joyous Spring"
    }
  };
  const matches = findOwnedCardEntries(
    groups,
    ["Generic", "Decks"],
    "ash blossom"
  );

  assert.deepEqual(JSON.parse(JSON.stringify(matches)), [
    {
      category: "Generic",
      groupName: "Staples",
      cardName: "Ash Blossom & Joyous Spring",
      lineIndex: 1
    },
    {
      category: "Decks",
      groupName: "Test Deck",
      cardName: "Ash Blossom & Joyous Spring",
      lineIndex: 0
    }
  ]);
});

test("returns no matches for a blank query", () => {
  const matches = findOwnedCardEntries(
    { Generic: { Staples: "1x Ash Blossom" } },
    ["Generic"],
    "  "
  );

  assert.deepEqual(JSON.parse(JSON.stringify(matches)), []);
});

test("restores the last selected list and otherwise defaults to the first alphabetical list", () => {
  const groups = {
    First: { Zebra: "", alpha: "" },
    Second: { "Other list": "" }
  };
  const categories = ["First", "Second"];

  assert.deepEqual(
    JSON.parse(JSON.stringify(
      getInitialOwnedGroupSelection(groups, categories, null, {
        category: "Second",
        group: "Other list"
      })
    )),
    { category: "Second", group: "Other list" }
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(
      getInitialOwnedGroupSelection(groups, categories, null, null)
    )),
    { category: "First", group: "alpha" }
  );
});

test("ignores a saved list that no longer exists", () => {
  const selection = getInitialOwnedGroupSelection(
    { First: { Zebra: "", alpha: "" } },
    ["First"],
    null,
    { category: "First", group: "Deleted list" }
  );

  assert.deepEqual(JSON.parse(JSON.stringify(selection)), {
    category: "First",
    group: "alpha"
  });
});

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const projectRoot = path.resolve(__dirname, "..");

function createEventTarget(properties = {}) {
  const listeners = new Map();
  return {
    ...properties,
    addEventListener(type, listener) {
      const callbacks = listeners.get(type) || [];
      callbacks.push(listener);
      listeners.set(type, callbacks);
    },
    async dispatch(type, event) {
      for (const listener of listeners.get(type) || []) {
        await listener(event);
      }
    }
  };
}

function setupImportPage(confirm) {
  const controls = new Map([
    ["#dataStatus", { textContent: "" }],
    ["#exportData", createEventTarget()],
    ["#importDataButton", createEventTarget()],
    ["#importDataFile", createEventTarget({ files: [], value: "" })]
  ]);
  const context = vm.createContext({
    document: { querySelector: selector => controls.get(selector) },
    window: { confirm }
  });

  for (const script of ["js/shared.js", "js/data.js"]) {
    vm.runInContext(
      fs.readFileSync(path.join(projectRoot, script), "utf8"),
      context,
      { filename: script }
    );
  }
  context.initDataPage();
  return {
    fileInput: controls.get("#importDataFile"),
    status: controls.get("#dataStatus")
  };
}

test("canceling a backup import prevents the file from being read", async () => {
  let wasRead = false;
  const { fileInput, status } = setupImportPage(() => false);
  fileInput.files = [{
    async text() {
      wasRead = true;
      return "{}";
    }
  }];
  fileInput.value = "backup.json";

  await fileInput.dispatch("change");

  assert.equal(wasRead, false);
  assert.equal(status.textContent, "Saved data import canceled.");
  assert.equal(fileInput.value, "");
});

test("confirms before reading an imported backup", async () => {
  const order = [];
  const { fileInput } = setupImportPage(() => {
    order.push("confirm");
    return true;
  });
  fileInput.files = [{
    async text() {
      order.push("read");
      return "invalid JSON";
    }
  }];

  await fileInput.dispatch("change");

  assert.deepEqual(order, ["confirm", "read"]);
});

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const sharedScript = fs.readFileSync(
  path.resolve(__dirname, "../js/shared.js"),
  "utf8"
);

function createEventTarget() {
  const listeners = new Map();
  return {
    addEventListener(type, listener) {
      const callbacks = listeners.get(type) || [];
      callbacks.push(listener);
      listeners.set(type, callbacks);
    },
    dispatch(type, event) {
      for (const listener of listeners.get(type) || []) listener(event);
    }
  };
}

function setupGuard(links, confirmResponse) {
  const window = createEventTarget();
  window.confirm = () => confirmResponse.value;
  const document = {
    querySelectorAll: () => links
  };
  const context = vm.createContext({ window, document });
  vm.runInContext(sharedScript, context, { filename: "js/shared.js" });
  return { window, guard: context.guardUnsavedChanges };
}

test("navigation prompts for unsaved edits and allows canceling", () => {
  const link = createEventTarget();
  const response = { value: false };
  const { guard } = setupGuard([link], response);
  guard(() => true);

  let prevented = false;
  link.dispatch("click", {
    preventDefault() {
      prevented = true;
    }
  });

  assert.equal(prevented, true);
});

test("confirmed navigation bypasses a duplicate beforeunload prompt", () => {
  const link = createEventTarget();
  const response = { value: true };
  const { window, guard } = setupGuard([link], response);
  guard(() => true);
  link.dispatch("click", { preventDefault() {} });

  let prevented = false;
  const unloadEvent = {
    preventDefault() {
      prevented = true;
    }
  };
  window.dispatch("beforeunload", unloadEvent);

  assert.equal(prevented, false);
  assert.equal(unloadEvent.returnValue, undefined);
});

test("beforeunload warns when changes have not been saved", () => {
  const { window, guard } = setupGuard([], { value: false });
  guard(() => true);

  let prevented = false;
  const unloadEvent = {
    preventDefault() {
      prevented = true;
    }
  };
  window.dispatch("beforeunload", unloadEvent);

  assert.equal(prevented, true);
  assert.equal(unloadEvent.returnValue, "");
});

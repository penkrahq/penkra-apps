import { test } from "node:test";
import assert from "node:assert/strict";

const registered = new Map();
const controllerHandlers = new Map();
const store = new Map();

globalThis.penkra = {
  operations: {
    handle(key, handler) {
      registered.set(key, handler);
      return () => {};
    },
  },
  controller: {
    handle(name, handler) {
      controllerHandlers.set(name, handler);
      return () => {};
    },
  },
  secrets: {
    async get(name) {
      return store.has(name) ? store.get(name) : null;
    },
    async set(name, value) {
      store.set(name, value);
    },
    async delete(name) {
      store.delete(name);
    },
  },
};

await import("./operations.js");

test("accounts.add stores metadata and a vault password; list hides it", async () => {
  await registered.get("accounts.add")({
    email: "owner@example.com",
    password: "secret",
    imap: { host: "mail.example.com", port: 993, secure: true },
    smtp: { host: "mail.example.com", port: 465, secure: true },
  });
  const result = await registered.get("accounts.list")({});
  assert.equal(result.accounts.length, 1);
  assert.equal(result.accounts[0].id, "owner-example-com");
  assert.equal(result.accounts[0].hasPassword, true);
  assert.equal(result.accounts[0].password, undefined);
  assert.equal(store.get("password-owner-example-com"), "secret");
});

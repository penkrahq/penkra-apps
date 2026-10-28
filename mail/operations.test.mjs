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

const PUBLIC_KEYS = [
  "accounts.list",
  "accounts.add",
  "accounts.remove",
  "accounts.test",
  "folders.list",
  "messages.search",
  "messages.read",
  "messages.send",
  "messages.reply",
  "messages.forward",
  "messages.move",
  "messages.mark",
  "messages.delete",
];

test("registers every public operation", () => {
  for (const key of PUBLIC_KEYS) assert.ok(registered.has(key), `missing operation ${key}`);
});

test("registers the private tab handlers", () => {
  for (const name of ["accounts.list", "accounts.save", "accounts.remove", "accounts.test"]) {
    assert.ok(controllerHandlers.has(name), `missing controller handler ${name}`);
  }
});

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

test("accounts.remove deletes the account and its password secret", async () => {
  await registered.get("accounts.remove")({ id: "owner-example-com" });
  const result = await registered.get("accounts.list")({});
  assert.equal(result.accounts.length, 0);
  assert.equal(store.has("password-owner-example-com"), false);
});

test("accounts.add strips a port typed into the host field", async () => {
  await registered.get("accounts.add")({
    email: "porting@example.com",
    password: "pw3",
    imap: { host: "mail.example.com:993", port: 993, secure: true },
    smtp: { host: "mail.example.com:465", port: 465, secure: true },
  });
  const result = await registered.get("accounts.list")({});
  const account = result.accounts.find((a) => a.id === "porting-example-com");
  assert.equal(account.imap.host, "mail.example.com");
  assert.equal(account.smtp.host, "mail.example.com");
});

test("accounts.add cleans trailing commas and ports from hosts", async () => {
  await registered.get("accounts.add")({
    email: "messy@example.com",
    password: "pw4",
    imap: { host: "mail.example.com:993,", port: 993, secure: true },
    smtp: { host: "mail.example.com,", port: 465, secure: true },
  });
  const result = await registered.get("accounts.list")({});
  const account = result.accounts.find((a) => a.id === "messy-example-com");
  assert.equal(account.imap.host, "mail.example.com");
  assert.equal(account.smtp.host, "mail.example.com");
});

test("the tab save handler writes through the same store", async () => {
  await controllerHandlers.get("accounts.save")({
    email: "second@example.com",
    password: "pw2",
    imap: { host: "mail.example.com", port: 993, secure: true },
    smtp: { host: "mail.example.com", port: 465, secure: true },
  });
  const result = await registered.get("accounts.list")({});
  assert.ok(result.accounts.some((a) => a.email === "second@example.com"));
});

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  accountId,
  defaultsFor,
  validateAccountForm,
  formatServers,
  escapeHtml,
} from "./mail-model.mjs";

test("accountId normalises an email into a stable id", () => {
  assert.equal(accountId("Owner@Example.COM"), "owner-example-com");
  assert.equal(accountId("  a.b+tag@x.io "), "a-b-tag-x-io");
  assert.equal(accountId(""), "");
});

test("defaultsFor maps TLS choice to conventional ports", () => {
  assert.deepEqual(defaultsFor(true), { imapPort: 993, smtpPort: 465 });
  assert.deepEqual(defaultsFor(false), { imapPort: 143, smtpPort: 587 });
});

test("validateAccountForm accepts a complete form and normalises it", () => {
  const result = validateAccountForm({
    email: "owner@example.com",
    password: "secret",
    label: "",
    imapHost: "mail.example.com",
    imapPort: "993",
    smtpHost: "mail.example.com",
    smtpPort: "465",
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.value.imap, { host: "mail.example.com", port: 993, secure: true });
  assert.deepEqual(result.value.smtp, { host: "mail.example.com", port: 465, secure: true });
  assert.equal(result.value.id, "owner-example-com");
});

test("validateAccountForm rejects missing and malformed fields", () => {
  const result = validateAccountForm({
    email: "nope",
    password: "",
    imapHost: "",
    imapPort: "70000",
    smtpHost: "",
    smtpPort: "abc",
  });
  assert.equal(result.ok, false);
  assert.ok(result.errors.email);
  assert.ok(result.errors.password);
  assert.ok(result.errors.imapHost);
  assert.ok(result.errors.imapPort);
  assert.ok(result.errors.smtpHost);
  assert.ok(result.errors.smtpPort);
  assert.equal(result.value, null);
});

test("defaultsFor port defaults line up with a fresh form", () => {
  const { imapPort, smtpPort } = defaultsFor(true);
  assert.equal(imapPort, 993);
  assert.equal(smtpPort, 465);
});

test("formatServers summarises hosts", () => {
  assert.equal(
    formatServers({ imap: { host: "a", port: 993 }, smtp: { host: "b", port: 465 } }),
    "IMAP a:993 · SMTP b:465",
  );
  assert.equal(formatServers({}), "");
});

test("escapeHtml neutralises markup", () => {
  assert.equal(escapeHtml('<img src=x onerror="1">'), "&lt;img src=x onerror=&quot;1&quot;&gt;");
});

// Mail App — Node operation controller.
//
// Owns the IMAP/SMTP connections and the account store. Accounts and passwords
// live in the host vault via `runtime.secrets`; nothing is written to disk.
// Agents act through the public operations; the App tab configures through the
// private `controller.handle` channel.

import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { ImapFlow, simpleParser, nodemailer } from "./vendor/mail-runtime.mjs";
import { messageText } from "./mail-model.mjs";

const runtime = globalThis.penkra;

if (!runtime?.operations) throw new Error("Mail requires the Penkra App runtime.");

const ACCOUNTS_SECRET = "accounts";
const passwordSecretName = (id) => `password-${id}`;

// ---------------------------------------------------------------------------
// Account store (vault-backed)
// ---------------------------------------------------------------------------

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

// Hosts get pasted with trailing punctuation or a ":port" from provider docs.
// Keep the field forgiving: trim, drop trailing separators, drop a typed port.
function cleanHost(host) {
  return String(host ?? "")
    .trim()
    .replace(/[\s,;]+$/, "")
    .replace(/:\d+$/, "")
    .trim();
}

// The host serializes operation results as JSON; guarantee only JSON values cross
// the boundary (undefined/NaN/functions/Sets would be rejected).
function toPlain(value) {
  return value === undefined ? null : JSON.parse(JSON.stringify(value));
}

function normaliseServer(server) {
  if (!server || typeof server !== "object") throw new Error("A server host is required.");
  const host = cleanHost(server.host);
  if (host.length === 0) throw new Error("Server host is required.");
  const port = Number(server.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Server port is invalid.");
  return { host, port, secure: server.secure !== false };
}

function accountId(email) {
  return email.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function publicAccount(account, hasPassword) {
  return {
    id: account.id,
    email: account.email,
    label: account.label ?? account.email,
    imap: { ...account.imap, host: cleanHost(account.imap.host) },
    smtp: { ...account.smtp, host: cleanHost(account.smtp.host) },
    hasPassword,
  };
}

async function readAccounts() {
  const raw = await runtime.secrets.get(ACCOUNTS_SECRET);
  if (!raw) return [];
  try {
    const value = JSON.parse(raw);
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

async function writeAccounts(list) {
  await runtime.secrets.set(ACCOUNTS_SECRET, JSON.stringify(list));
}

async function listAccounts() {
  const accounts = await readAccounts();
  const result = [];
  for (const account of accounts) {
    const password = await runtime.secrets.get(passwordSecretName(account.id));
    result.push(publicAccount(account, isNonEmptyString(password)));
  }
  return result;
}

async function resolveAccount(selector) {
  const accounts = await readAccounts();
  if (accounts.length === 0) {
    throw new Error("No mail accounts are configured. Add one in the Mail app first.");
  }
  if (!selector) {
    if (accounts.length === 1) return accounts[0];
    throw new Error(
      `Several accounts are configured (${accounts.map((a) => a.email).join(", ")}). Name one with the account option.`,
    );
  }
  const needle = String(selector).trim().toLowerCase();
  const match = accounts.find((a) => a.id === needle || a.email.toLowerCase() === needle);
  if (!match) throw new Error(`No configured account matches "${selector}".`);
  return match;
}

async function accountPassword(account) {
  const password = await runtime.secrets.get(passwordSecretName(account.id));
  if (!isNonEmptyString(password)) {
    throw new Error(`No password is stored for ${account.email}. Open Mail and add it.`);
  }
  return password;
}

async function saveAccount(input) {
  const value = input && typeof input === "object" ? input : {};
  const email = isNonEmptyString(value.email) ? value.email.trim() : null;
  if (!email) throw new Error("An email address is required.");
  const password = isNonEmptyString(value.password) ? value.password : null;
  const imap = normaliseServer(value.imap);
  const smtp = normaliseServer(value.smtp);
  const id = isNonEmptyString(value.id) ? value.id.trim() : accountId(email);
  const label = isNonEmptyString(value.label) ? value.label.trim() : email;

  // Write the password first so a rejected secret name cannot leave a
  // half-saved account that lists with no password.
  if (password) await runtime.secrets.set(passwordSecretName(id), password);
  const accounts = await readAccounts();
  const next = accounts.filter((a) => a.id !== id);
  next.push({ id, email, label, imap, smtp });
  next.sort((a, b) => a.email.localeCompare(b.email));
  await writeAccounts(next);
  return { id };
}

async function removeAccount(input) {
  const id = isNonEmptyString(input?.id) ? input.id.trim() : input?.id;
  if (!id) throw new Error("An account id is required.");
  const accounts = await readAccounts();
  const next = accounts.filter((a) => a.id !== id);
  if (next.length === accounts.length) throw new Error(`No account has id "${id}".`);
  await writeAccounts(next);
  await runtime.secrets.delete(passwordSecretName(id));
  return { id };
}

// ---------------------------------------------------------------------------
// IMAP / SMTP
// ---------------------------------------------------------------------------

async function withImap(account, fn) {
  const password = await accountPassword(account);
  const client = new ImapFlow({
    host: cleanHost(account.imap.host),
    port: account.imap.port,
    secure: account.imap.secure,
    auth: { user: account.email, pass: password },
    logger: false,
  });
  // A socket error after the operation ends would otherwise be an unhandled
  // 'error' event and crash the controller.
  client.on("error", () => {});
  try {
    await client.connect();
  } catch (error) {
    // ImapFlow's message is a bare "Command failed"; the server's reason is in responseText.
    if (error?.responseText) throw new Error(`IMAP: ${error.responseText}`);
    throw error;
  }
  try {
    return await fn(client);
  } finally {
    try {
      await client.logout();
    } catch {
      /* socket may already be gone */
    }
  }
}

function smtpTransport(account, password) {
  return nodemailer.createTransport({
    host: cleanHost(account.smtp.host),
    port: account.smtp.port,
    secure: account.smtp.secure,
    auth: { user: account.email, pass: password },
  });
}

async function withSmtp(account, fn) {
  const password = await accountPassword(account);
  const transport = smtpTransport(account, password);
  try {
    return await fn(transport);
  } finally {
    transport.close();
  }
}

function addressList(value) {
  if (!value) return undefined;
  const list = Array.isArray(value) ? value : [value];
  return list.map((item) => String(item).trim()).filter(Boolean).join(", ");
}

function buildSearchQuery(input) {
  const filters = input?.filters && typeof input.filters === "object" ? input.filters : input ?? {};
  const query = {};
  if (filters.unread === true) query.seen = false;
  if (filters.read === true) query.seen = true;
  if (filters.flagged === true) query.flagged = true;
  if (isNonEmptyString(filters.from)) query.from = filters.from;
  if (isNonEmptyString(filters.to)) query.to = filters.to;
  if (isNonEmptyString(filters.subject)) query.subject = filters.subject;
  if (isNonEmptyString(filters.body) || isNonEmptyString(filters.text)) query.body = filters.body || filters.text;
  if (isNonEmptyString(filters.since)) query.since = new Date(filters.since);
  if (isNonEmptyString(filters.before)) query.before = new Date(filters.before);
  if (Object.keys(query).length === 0) query.all = true;
  return query;
}

function envelopeAddress(list) {
  if (!Array.isArray(list) || list.length === 0) return "";
  return list
    .map((entry) => (entry.name ? `${entry.name} <${entry.address}>` : entry.address))
    .filter(Boolean)
    .join(", ");
}

function summariseMessage(message, accountEmail) {
  const envelope = message.envelope ?? {};
  const flags = message.flags;
  const seen = flags && typeof flags.has === "function" ? flags.has("\\Seen") === true : false;
  const date = envelope.date ? new Date(envelope.date) : null;
  return {
    account: String(accountEmail ?? ""),
    folder: message.folder == null ? null : String(message.folder),
    uid: Number(message.uid),
    subject: String(envelope.subject ?? "(no subject)"),
    from: envelopeAddress(envelope.from),
    to: envelopeAddress(envelope.to),
    date: date && !Number.isNaN(date.getTime()) ? date.toISOString() : null,
    seen,
    messageId: envelope.messageId == null ? null : String(envelope.messageId),
  };
}

// ---------------------------------------------------------------------------
// Operations — accounts
// ---------------------------------------------------------------------------

async function opAccountsList() {
  return { accounts: await listAccounts() };
}

async function opAccountsAdd(input) {
  const { id } = await saveAccount(input);
  return { id };
}

async function opAccountsRemove(input) {
  return removeAccount(input);
}

async function opAccountsTest(input) {
  const account = await resolveAccount(input?.account ?? input?.id ?? input?.email);
  const result = { id: account.id, email: account.email, imap: false, smtp: false };
  await withImap(account, async () => {
    result.imap = true;
  });
  await withSmtp(account, async (transport) => {
    await transport.verify();
    result.smtp = true;
  });
  return result;
}

// ---------------------------------------------------------------------------
// Operations — folders + messages
// ---------------------------------------------------------------------------

async function opFoldersList(input) {
  const account = await resolveAccount(input?.account);
  return withImap(account, async (client) => {
    const boxes = await client.list();
    return {
      account: account.email,
      folders: boxes.map((box) => ({
        path: box.path,
        name: box.name,
        specialUse: box.specialUse ?? null,
        delimiter: box.delimiter ?? "/",
      })),
    };
  });
}

async function opMessagesSearch(input) {
  const account = await resolveAccount(input?.account);
  const folder = isNonEmptyString(input?.folder) ? input.folder : "INBOX";
  const limit = Number.isInteger(input?.limit) ? Math.min(Math.max(input.limit, 1), 100) : 25;
  const query = buildSearchQuery(input);
  return withImap(account, async (client) => {
    const lock = await client.getMailboxLock(folder);
    try {
      const uids = await client.search(query, { uid: true });
      const recent = uids.slice(-limit).reverse();
      const messages = [];
      if (recent.length > 0) {
        for await (const message of client.fetch(
          recent,
          { uid: true, envelope: true, flags: true },
          { uid: true },
        )) {
          messages.push(summariseMessage(message, account.email));
        }
      }
      return { account: account.email, folder, count: messages.length, messages };
    } finally {
      lock.release();
    }
  });
}

async function fetchParsed(account, folder, uid) {
  return withImap(account, async (client) => {
    const lock = await client.getMailboxLock(folder);
    try {
      const message = await client.fetchOne(uid, { uid: true, source: true, envelope: true }, { uid: true });
      if (!message || !message.source) throw new Error(`No message with uid ${uid} in ${folder}.`);
      const parsed = await simpleParser(message.source);
      return { parsed, message };
    } finally {
      lock.release();
    }
  });
}

async function opMessagesRead(input) {
  const account = await resolveAccount(input?.account);
  const folder = isNonEmptyString(input?.folder) ? input.folder : "INBOX";
  const uid = Number(input?.uid);
  if (!Number.isInteger(uid) || uid < 1) throw new Error("A message uid is required.");
  const { parsed } = await fetchParsed(account, folder, uid);
  return {
    account: account.email,
    folder,
    uid,
    subject: parsed.subject ?? "(no subject)",
    from: parsed.from?.text ?? "",
    to: parsed.to?.text ?? "",
    cc: parsed.cc?.text ?? "",
    date: parsed.date ? parsed.date.toISOString() : null,
    messageId: parsed.messageId ?? null,
    text: messageText(parsed),
    attachments: (parsed.attachments ?? []).map((attachment, index) => ({
      index,
      filename: attachment.filename ?? "(unnamed)",
      contentType: attachment.contentType ?? "application/octet-stream",
      size: attachment.size ?? 0,
    })),
  };
}

// Largest attachment handed back inline. The content crosses the boundary as
// base64 JSON, so a ceiling keeps one call from exhausting memory.
const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;

async function opMessagesAttachment(input) {
  const account = await resolveAccount(input?.account);
  const folder = isNonEmptyString(input?.folder) ? input.folder : "INBOX";
  const uid = Number(input?.uid);
  if (!Number.isInteger(uid) || uid < 1) throw new Error("A message uid is required.");
  const index = Number(input?.index ?? 0);
  if (!Number.isInteger(index) || index < 0) throw new Error("The attachment index must be a whole number from 0.");
  const { parsed } = await fetchParsed(account, folder, uid);
  const attachments = parsed.attachments ?? [];
  const attachment = attachments[index];
  if (!attachment) throw new Error(`Message ${uid} has ${attachments.length} attachment(s); there is none at index ${index}.`);
  const size = attachment.content?.length ?? attachment.size ?? 0;
  if (size > MAX_ATTACHMENT_BYTES) throw new Error(`The attachment is ${size} bytes; the limit is ${MAX_ATTACHMENT_BYTES}.`);
  const filename = attachment.filename ?? "(unnamed)";
  const contentType = attachment.contentType ?? "application/octet-stream";
  const base = { account: account.email, folder, uid, index, filename, contentType, size };
  if (!isNonEmptyString(input?.directory)) return { ...base, contentBase64: Buffer.from(attachment.content).toString("base64") };
  if (!path.isAbsolute(input.directory)) throw new Error("The directory must be an absolute path.");
  await mkdir(input.directory, { recursive: true });
  // The name is the sender's: keep only its last segment, and never replace an existing file.
  const clean = path.basename(filename).replace(/[\u0000-\u001f]/g, "").replace(/^\.+/, "") || "attachment";
  const { name, ext } = path.parse(clean);
  for (let n = 0; ; n += 1) {
    const target = path.join(input.directory, n === 0 ? clean : `${name} (${n})${ext}`);
    try {
      await writeFile(target, attachment.content, { flag: "wx" });
      return { ...base, savedTo: target };
    } catch (error) {
      if (error?.code !== "EEXIST") throw error;
    }
  }
}

// Files the user asked to attach, by absolute path. Each must be an existing
// regular file within the same size ceiling as incoming attachments.
async function outgoingAttachments(paths) {
  if (paths === undefined || paths === null) return undefined;
  if (!Array.isArray(paths)) throw new Error("attachments must be a list of absolute file paths.");
  const files = [];
  for (const file of paths) {
    if (!isNonEmptyString(file) || !path.isAbsolute(file)) throw new Error("Each attachment must be an absolute file path.");
    const info = await stat(file).catch(() => null);
    if (!info?.isFile()) throw new Error(`Attachment is not a file: ${file}`);
    if (info.size > MAX_ATTACHMENT_BYTES) throw new Error(`Attachment is ${info.size} bytes; the limit is ${MAX_ATTACHMENT_BYTES}: ${file}`);
    files.push({ filename: path.basename(file), path: file });
  }
  return files;
}

async function opMessagesSend(input) {
  const account = await resolveAccount(input?.account);
  const to = addressList(input?.to);
  if (!to) throw new Error("At least one recipient is required.");
  const subject = isNonEmptyString(input?.subject) ? input.subject : "(no subject)";
  const attachments = await outgoingAttachments(input?.attachments);
  return withSmtp(account, async (transport) => {
    const info = await transport.sendMail({
      from: account.email,
      to,
      cc: addressList(input?.cc),
      bcc: addressList(input?.bcc),
      subject,
      text: input?.text,
      html: input?.html,
      attachments,
    });
    return { account: account.email, messageId: info.messageId, accepted: info.accepted, rejected: info.rejected };
  });
}

async function opMessagesReply(input) {
  const account = await resolveAccount(input?.account);
  const folder = isNonEmptyString(input?.folder) ? input.folder : "INBOX";
  const uid = Number(input?.uid);
  if (!Number.isInteger(uid) || uid < 1) throw new Error("A message uid is required.");
  const { parsed } = await fetchParsed(account, folder, uid);
  const originalFrom = parsed.replyTo?.text || parsed.from?.text || "";
  const to = addressList(input?.to) || originalFrom;
  if (!to) throw new Error("Could not determine a reply recipient.");
  const subject = isNonEmptyString(input?.subject)
    ? input.subject
    : parsed.subject?.toLowerCase().startsWith("re:")
      ? parsed.subject
      : `Re: ${parsed.subject ?? ""}`.trim();
  const references = [parsed.references, parsed.messageId]
    .flat()
    .filter(Boolean)
    .join(" ")
    .trim();
  const attachments = await outgoingAttachments(input?.attachments);
  return withSmtp(account, async (transport) => {
    const info = await transport.sendMail({
      from: account.email,
      to,
      subject,
      text: input?.text,
      html: input?.html,
      attachments,
      inReplyTo: parsed.messageId ?? undefined,
      references: references || undefined,
    });
    return { account: account.email, messageId: info.messageId, to, subject };
  });
}

async function opMessagesForward(input) {
  const account = await resolveAccount(input?.account);
  const folder = isNonEmptyString(input?.folder) ? input.folder : "INBOX";
  const uid = Number(input?.uid);
  if (!Number.isInteger(uid) || uid < 1) throw new Error("A message uid is required.");
  const to = addressList(input?.to);
  if (!to) throw new Error("At least one recipient is required.");
  const { parsed } = await fetchParsed(account, folder, uid);
  const subject = isNonEmptyString(input?.subject)
    ? input.subject
    : parsed.subject?.toLowerCase().startsWith("fwd:")
      ? parsed.subject
      : `Fwd: ${parsed.subject ?? ""}`.trim();
  const header = [
    "---------- Forwarded message ----------",
    `From: ${parsed.from?.text ?? ""}`,
    `Date: ${parsed.date ? parsed.date.toISOString() : ""}`,
    `Subject: ${parsed.subject ?? ""}`,
    `To: ${parsed.to?.text ?? ""}`,
    "",
  ].join("\n");
  const body = `${input?.text ? `${input.text}\n\n` : ""}${header}\n${messageText(parsed)}`;
  return withSmtp(account, async (transport) => {
    const info = await transport.sendMail({ from: account.email, to, subject, text: body });
    return { account: account.email, messageId: info.messageId, to, subject };
  });
}

async function opMessagesMove(input) {
  const account = await resolveAccount(input?.account);
  const from = isNonEmptyString(input?.folder) ? input.folder : "INBOX";
  const to = isNonEmptyString(input?.to) ? input.to : null;
  if (!to) throw new Error("A destination folder is required.");
  const uid = Number(input?.uid);
  if (!Number.isInteger(uid) || uid < 1) throw new Error("A message uid is required.");
  return withImap(account, async (client) => {
    const lock = await client.getMailboxLock(from);
    try {
      await client.messageMove(uid, to, { uid: true });
      return { account: account.email, uid, from, to };
    } finally {
      lock.release();
    }
  });
}

async function opMessagesMark(input) {
  const account = await resolveAccount(input?.account);
  const folder = isNonEmptyString(input?.folder) ? input.folder : "INBOX";
  const uid = Number(input?.uid);
  if (!Number.isInteger(uid) || uid < 1) throw new Error("A message uid is required.");
  const seen = typeof input?.seen === "boolean" ? input.seen : undefined;
  const flagged = typeof input?.flagged === "boolean" ? input.flagged : undefined;
  if (seen === undefined && flagged === undefined) throw new Error("Set seen or flagged.");
  return withImap(account, async (client) => {
    const lock = await client.getMailboxLock(folder);
    try {
      if (seen !== undefined) {
        if (seen) await client.messageFlagsAdd(uid, ["\\Seen"], { uid: true });
        else await client.messageFlagsRemove(uid, ["\\Seen"], { uid: true });
      }
      if (flagged !== undefined) {
        if (flagged) await client.messageFlagsAdd(uid, ["\\Flagged"], { uid: true });
        else await client.messageFlagsRemove(uid, ["\\Flagged"], { uid: true });
      }
      return { account: account.email, uid, folder, seen, flagged };
    } finally {
      lock.release();
    }
  });
}

async function opMessagesDelete(input) {
  const account = await resolveAccount(input?.account);
  const folder = isNonEmptyString(input?.folder) ? input.folder : "INBOX";
  const uid = Number(input?.uid);
  if (!Number.isInteger(uid) || uid < 1) throw new Error("A message uid is required.");
  const permanent = input?.permanent === true;
  return withImap(account, async (client) => {
    const lock = await client.getMailboxLock(folder);
    try {
      if (permanent) await client.messageDelete(uid, { uid: true });
      else await client.messageMove(uid, "Trash", { uid: true });
      return { account: account.email, uid, folder, permanent };
    } finally {
      lock.release();
    }
  });
}

// ---------------------------------------------------------------------------
// Registration
// ---------------------------------------------------------------------------

const OPERATIONS = {
  "accounts.list": opAccountsList,
  "accounts.add": opAccountsAdd,
  "accounts.remove": opAccountsRemove,
  "accounts.test": opAccountsTest,
  "folders.list": opFoldersList,
  "messages.search": opMessagesSearch,
  "messages.read": opMessagesRead,
  "messages.attachment": opMessagesAttachment,
  "messages.send": opMessagesSend,
  "messages.reply": opMessagesReply,
  "messages.forward": opMessagesForward,
  "messages.move": opMessagesMove,
  "messages.mark": opMessagesMark,
  "messages.delete": opMessagesDelete,
};

for (const [key, handler] of Object.entries(OPERATIONS)) {
  runtime.operations.handle(key, async (input) => toPlain(await handler(input)));
}

// Private tab -> controller channel: the App UI configures accounts through
// these handlers so validation and vault writes live in one place.
const TAB_HANDLERS = {
  "accounts.list": async () => ({ accounts: await listAccounts() }),
  "accounts.save": async ({ email, label, password, imap, smtp }) => {
    const email_ = email?.trim?.() ?? email;
    return saveAccount({
      email: email_,
      label,
      password,
      imap: { host: imap?.host, port: Number(imap?.port), secure: imap?.secure !== false },
      smtp: { host: smtp?.host, port: Number(smtp?.port), secure: smtp?.secure !== false },
    });
  },
  "accounts.remove": async (input) => removeAccount(input),
  "accounts.test": async (input) => opAccountsTest({ account: input?.id }),
};

if (runtime.controller?.handle) {
  for (const [name, handler] of Object.entries(TAB_HANDLERS)) {
    runtime.controller.handle(name, async (input) => toPlain(await handler(input)));
  }
}

export { OPERATIONS, buildSearchQuery, envelopeAddress };

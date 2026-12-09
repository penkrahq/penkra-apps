// Pure, framework-free logic for the Mail tab. No runtime or SDK calls here so it
// can be unit-tested with node --test.

export function accountId(email) {
  return String(email ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function defaultsFor(secure) {
  return secure ? { imapPort: 993, smtpPort: 465 } : { imapPort: 143, smtpPort: 587 };
}

function parsePort(value) {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  return port;
}

export function validateAccountForm(form) {
  const errors = {};
  const email = String(form?.email ?? "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "Enter an email address.";

  const password = String(form?.password ?? "");
  if (password.length === 0) errors.password = "Enter the mailbox password.";

  const imapHost = String(form?.imapHost ?? "").trim();
  if (imapHost.length === 0) errors.imapHost = "IMAP host is required.";
  const imapPort = parsePort(form?.imapPort);
  if (imapPort === null) errors.imapPort = "Port must be 1–65535.";

  const smtpHost = String(form?.smtpHost ?? "").trim();
  if (smtpHost.length === 0) errors.smtpHost = "SMTP host is required.";
  const smtpPort = parsePort(form?.smtpPort);
  if (smtpPort === null) errors.smtpPort = "Port must be 1–65535.";

  const ok = Object.keys(errors).length === 0;
  return {
    ok,
    errors,
    value: ok
      ? {
          id: accountId(email),
          email,
          password,
          imap: { host: imapHost, port: imapPort, secure: form?.imapSecure !== false },
          smtp: { host: smtpHost, port: smtpPort, secure: form?.smtpSecure !== false },
        }
      : null,
  };
}

export function formatServers(account) {
  if (!account?.imap || !account?.smtp) return "";
  return `IMAP ${account.imap.host}:${account.imap.port} · SMTP ${account.smtp.host}:${account.smtp.port}`;
}

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => {
    switch (char) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeEntity(match, entity) {
  if (entity[0] !== "#") return ENTITIES[entity.toLowerCase()] ?? match;
  const code = entity[1].toLowerCase() === "x" ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
  return Number.isInteger(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
}

/** Plain text of an HTML body, keeping each link as "label (url)". */
export function htmlToText(html) {
  let s = String(html ?? "");
  s = s.replace(/<!--[\s\S]*?-->/g, "");
  s = s.replace(/<(head|style|script)\b[\s\S]*?<\/\1>/gi, "");
  s = s.replace(/<a\b[^>]*?href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi, (_, a, b, c, label) => {
    const url = (a ?? b ?? c ?? "").trim();
    const text = label.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
    if (!url || url.startsWith("#")) return text;
    return text && text !== url ? `${text} (${url})` : url;
  });
  s = s.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|tr|li|h[1-6]|table)>/gi, "\n");
  s = s.replace(/<[^>]*>/g, "");
  s = s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, decodeEntity);
  return s.split("\n").map((line) => line.replace(/[ \t\u00a0]+/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** The readable body of a parsed message: its text part, or its HTML part as text when it has no text part. */
export function messageText(parsed) {
  const text = (parsed?.text ?? "").trim();
  if (text) return text;
  return parsed?.html ? htmlToText(parsed.html) : "";
}

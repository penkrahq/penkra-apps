// Vendored IMAP/SMTP runtime for the Mail App controller.
// Keep this file dependency-thin: it only re-exports the mail libraries so the
// controller can `import` them from a single committed bundle (see
// scripts/build-vendor.mjs). Package from a clean directory without node_modules.
export { ImapFlow } from "imapflow";
export { simpleParser } from "mailparser";
export { default as nodemailer } from "nodemailer";

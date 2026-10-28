# Mail

Connect your own mailboxes and let a person and their agent read, search, and send
mail over IMAP/SMTP, from inside Penkra.

## What it does

- The **Mail tab** is a one-page place to add and remove mailboxes: email, IMAP
  host/port, SMTP host/port, and the password. Passwords are written to the host
  vault, not to disk.
- **Agent operations** let a thread work the same mailboxes: `mail accounts list`,
  `mail messages search`, `mail messages read`, `mail messages send`, and the rest.
  See `INSTRUCTIONS.md` and `operations/`.

There is no copy of any message on disk. Each operation opens a live IMAP/SMTP
connection to the user's own server.

## Build

```sh
npm install
npm run build:vendor   # bundles vendor-src/ into vendor/mail-runtime.mjs
npm test               # node --test mail-model.test.mjs operations.test.mjs
```

Package from a clean directory without `node_modules`; `vendor/mail-runtime.mjs`
is the committed dependency bundle.

## Manifest

- id: `com.penkra.mail`
- entrypoints: tab `app.html`, controller `operations.js`
- permissions: none (the controller uses ordinary Node networking to reach the
  user's own mail server; no host capability is required)

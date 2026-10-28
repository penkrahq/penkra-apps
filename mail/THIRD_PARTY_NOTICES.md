# Third-party notices

`vendor/mail-runtime.mjs` is a generated bundle (see `scripts/build-vendor.mjs`)
of the following packages, used by the operation controller:

- imapflow — https://github.com/postalsys/imapflow (MIT)
- mailparser — https://github.com/nodemailer/mailparser (MIT)
- nodemailer — https://github.com/nodemailer/nodemailer (MIT)

Rebuild it with `npm install && npm run build:vendor` when the pinned versions in
`package.json` change, and review the generated bundle before packaging.

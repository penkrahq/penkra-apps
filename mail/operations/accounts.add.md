# accounts.add

Add or replace one mailbox and store its password in the host vault.

Prefer the Mail App tab for this: it is the user's own interface for entering a
password, and the password should not pass through the transcript. Use this
operation only when the user has given you the exact credentials and asked you to
connect the mailbox.

- `email`: the full address; also becomes the account id base.
- `imap` / `smtp`: host, port, and whether the connection is implicit TLS
  (`secure: true`, typically IMAP 993 / SMTP 465). For STARTTLS submission use
  `port: 587, secure: false`.
- `password`: the mailbox or app password. It is written to the vault and is never
  returned by any operation.

Adding an existing address replaces its settings. Follow with `accounts.test` to
confirm the connection before relying on it.

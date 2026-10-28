# accounts.list

Return every mailbox configured in Mail, with its IMAP/SMTP hosts and whether a
password is stored. Passwords are never returned.

Use this first when you do not know the account id or email. `accounts.add`,
`accounts.remove`, and every `messages.*` operation that needs a specific mailbox
take the `account` value shown here.

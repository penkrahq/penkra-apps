# accounts.test

Open a real IMAP connection and a real SMTP connection for one mailbox and report
whether each succeeded.

Omit `account` to test the only configured mailbox. Use this after `accounts.add`
or when a `messages.*` call fails with a connection or authentication error, to
tell a wrong host/port from a wrong password.

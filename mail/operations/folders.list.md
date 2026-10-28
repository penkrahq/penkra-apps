# folders.list

List the folders (IMAP mailboxes) of one account. Omit `account` for the only
configured mailbox.

Use the returned `path` values with `messages.search` (`folder`),
`messages.move` (`to`), and the other message operations. Folder names are
server-specific; do not assume "Archive" or "Trash" exist until this lists them.

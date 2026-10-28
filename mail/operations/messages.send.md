# messages.send

Send a new email from one account (omit `account` for the only mailbox).

This is consequential: the message leaves the user's mailbox as them, with no
undo. Write the subject and body the way the user would. There is no draft step in
this operation; if the user wants to review first, put the text in the reply and
let them send it from their mail client instead.

`to`, `cc`, and `bcc` accept a string or an array of addresses. Provide `text`
and/or `html`.

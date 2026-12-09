# messages.forward

Forward one message by `uid` to new recipients, prefixing the original text under
a "Forwarded message" header. `to`, `cc`, and `bcc` accept a string or an array.
A message sent only as HTML is forwarded as text, with each link written as `label (url)`.

Sends immediately and is consequential. Forwarding places the original content in
front of the new recipients, so confirm the destination with the user.

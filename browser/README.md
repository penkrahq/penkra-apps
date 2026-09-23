# Browser

Penkra's active first-party web browsing App. Its implementation uses the ordinary isolated App
runtime and public scoped-browser-session service.

Reserved canonical App ID: `com.penkra.browser`.

Each Browser App tab owns one hosted page. Browser owns its App Bar, while Penkra owns the trusted
panel-tab chrome and the isolated native page renderer below Browser's bar. Opening another page
creates a sibling Browser App tab.

Browser is an ordinary App. Navigation, downloads, file handoff, networking, and
external opening use public web or Penkra permission contracts rather than a private
first-party Browser API. The public `penkra.browser` service is permission-bound,
framework-neutral, and available to any reviewed App that declares `browser-session`.
Agent observation is not implemented by Browser and is not part of that App permission. Penkra's
trusted, provider-neutral tab observer targets Browser's active hosted page just as it targets an
ordinary App renderer.

Run the package checks with:

```sh
node --test browser-model.test.mjs operations.test.mjs
node --check app.js
node --check operations.js
```

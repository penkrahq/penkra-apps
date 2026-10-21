import {
  displayAddress,
  normalizeAddress,
  pageLabel,
} from "./browser-model.mjs";
import { createTabRouteRecorder } from "./tab-route.mjs";

const runtime = globalThis.penkra;
if (!runtime?.browser)
  throw new Error("Browser requires Penkra's hosted browser service.");

const root = document.querySelector("#app");
let state = {
  version: 0,
  open: false,
  page: null,
  lastError: null,
};
let addressDraft = "";
let extensionActions = [];
let toolbarResizeObserver;
let toolbarMeasureFrame = 0;
let lastToolbarHeight = -1;
let presentationKey = null;
const recordTabRoute = createTabRouteRecorder(runtime.tab, (error) =>
  console.warn("Browser tab route could not update.", error),
);

function syncTabPresentation(page) {
  const key = page && page.url !== "about:blank" ? `${page.id}\u0000${pageLabel(page)}` : "";
  if (key === presentationKey) return;
  presentationKey = key;
  void (key
    ? runtime.tab.setPresentation({ title: pageLabel(page), icon: "hosted-page" })
    : runtime.tab.resetPresentation()
  ).catch((error) => console.warn("Browser tab presentation could not update.", error));
}

const activePage = () => state.page;
const escapeHtml = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character],
  );

function iconButton(action, label, symbol, disabled = false) {
  return `<button class="icon-button" data-action="${action}" aria-label="${label}" title="${label}" ${disabled ? "disabled" : ""}>${symbol}</button>`;
}

function render() {
  const page = activePage();
  syncTabPresentation(page);
  const focusedAddress = document.activeElement?.id === "address";
  if (!focusedAddress)
    addressDraft = displayAddress(page?.url ?? "about:blank");
  const extensionButtons = extensionActions.map((action) =>
    `<button class="extension-action" data-extension-action="${escapeHtml(action.id)}" aria-label="${escapeHtml(action.name)}" title="${escapeHtml(action.name)}" ${!page ? "disabled" : ""}>${action.iconDataUrl ? `<img src="${escapeHtml(action.iconDataUrl)}" alt="" />` : "◐"}</button>`,
  ).join("");
  root.innerHTML = `<div class="browser">
    <header class="app-bar" id="browser-toolbar">
      ${iconButton("back", "Back", "‹", !page?.canGoBack)}
      ${iconButton("forward", "Forward", "›", !page?.canGoForward)}
      ${iconButton("reload", page?.isLoading ? "Stop" : "Reload", page?.isLoading ? "×" : "↻", !page)}
      <form class="address-form" id="address-form"><input class="address" id="address" value="${escapeHtml(addressDraft)}" placeholder="Enter a URL or search" autocomplete="off" spellcheck="false" /></form>
      ${iconButton("new", "New tab", "＋")}
      <div class="extension-actions">${extensionButtons}</div>
    </header>
    <main class="viewport" id="viewport">
      ${page?.isLoading ? '<div class="loading-line"></div>' : ""}
      ${!page || page.url === "about:blank" ? '<div class="start"><img class="app-logo" src="assets/logo.svg" alt="" /><strong>Browse the web</strong><p>Enter an address or search above. Pages stay isolated inside this Browser tab.</p></div>' : ""}
      ${page?.lastError ? `<div class="status error"><strong>Couldn’t load this page</strong><p>${escapeHtml(page.lastError)}</p></div>` : ""}
    </main>
  </div>`;
  bindEvents();
  observeToolbar();
  if (focusedAddress) {
    const input = document.querySelector("#address");
    input?.focus();
    input?.setSelectionRange(addressDraft.length, addressDraft.length);
  }
}

function observeToolbar() {
  toolbarResizeObserver?.disconnect();
  cancelAnimationFrame(toolbarMeasureFrame);
  const toolbar = document.querySelector("#browser-toolbar");
  const sync = () => {
    if (!toolbar?.isConnected || !root.contains(toolbar)) return;
    const height = Math.round(toolbar.getBoundingClientRect().height);
    if (height <= 0) return;
    if (height === lastToolbarHeight) return;
    lastToolbarHeight = height;
    void runtime.browser.setToolbarHeight(height);
  };
  toolbarResizeObserver = new ResizeObserver(sync);
  if (toolbar) toolbarResizeObserver.observe(toolbar);
  toolbarMeasureFrame = requestAnimationFrame(sync);
}

async function run(action, data) {
  const page = activePage();
  if (action === "new") {
    await runtime.tab.openSibling({ route: "/", state: { url: "about:blank" } });
  }
  if (action === "back" && page) await runtime.browser.back(page.id);
  if (action === "forward" && page) await runtime.browser.forward(page.id);
  if (action === "reload" && page)
    await (page.isLoading
      ? runtime.browser.stop(page.id)
      : runtime.browser.reload(page.id));
  if (action === "extension" && page)
    await runtime.browser.openExtensionAction({ extensionId: data, pageId: page.id });
}

function bindEvents() {
  root
    .querySelectorAll("[data-action]")
    .forEach((button) =>
      button.addEventListener("click", () => void run(button.dataset.action)),
    );
  root.querySelectorAll("[data-extension-action]").forEach((button) =>
    button.addEventListener("click", () =>
      void run("extension", button.dataset.extensionAction),
    ),
  );
  document.querySelector("#address")?.addEventListener("input", (event) => {
    addressDraft = event.target.value;
  });
  document
    .querySelector("#address-form")
    ?.addEventListener("submit", (event) => {
      event.preventDefault();
      const page = activePage();
      const url = normalizeAddress(addressDraft);
      void (page
        ? runtime.browser.navigate({ pageId: page.id, url })
        : runtime.browser.open(url));
    });
}

runtime.browser.onState((next) => {
  state = next;
  recordTabRoute(next.page);
  render();
});
runtime.tab.onNavigate(async ({ state: navigationState }) => {
  if (navigationState?.url)
    await runtime.browser.open(normalizeAddress(navigationState.url));
});

state = await runtime.browser.open();
render();
void runtime.browser.listExtensionActions()
  .then((actions) => {
    extensionActions = actions;
    render();
  })
  .catch((error) => console.warn("Browser extension actions could not load.", error));

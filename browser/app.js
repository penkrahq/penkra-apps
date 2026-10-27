import {
  displayAddress,
  normalizeAddress,
  pageLabel,
} from "./browser-model.mjs";
import { createTabRouteRecorder } from "./tab-route.mjs";
import { downloadDetail, downloadsDrawerOpen, isActive, overallProgress } from "./downloads-model.mjs";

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
// Downloads are owned by Penkra's browser session; the Browser only shows them.
const downloadsApi = runtime.browser.downloads ?? null;
let downloads = [];
let downloadsOpen = false;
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

const ICON_DOWNLOAD = `<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.5v7.5M4.75 6.75 8 10l3.25-3.25M3 13h10"/></svg>`;
const ICON_FILE = `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" aria-hidden="true"><path d="M4 1.75h5L12.25 5v9.25H4z"/><path d="M9 1.75V5h3.25"/></svg>`;
const ICON_FINDER = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><circle cx="7" cy="7" r="4.25"/><path d="m10.25 10.25 3.25 3.25"/></svg>`;
const ICON_PAUSE = `<svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor" aria-hidden="true"><rect x="4" y="3" width="2.75" height="10" rx=".75"/><rect x="9.25" y="3" width="2.75" height="10" rx=".75"/></svg>`;
const ICON_RESUME = `<svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor" aria-hidden="true"><path d="M5 3.2v9.6a.6.6 0 0 0 .9.5l7.6-4.8a.6.6 0 0 0 0-1L5.9 2.7a.6.6 0 0 0-.9.5z"/></svg>`;
const ICON_RETRY = `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 8a5 5 0 1 1-1.6-3.7M13 2.5v2.75h-2.75"/></svg>`;

function downloadsButton() {
  if (!downloadsApi || downloads.length === 0) return "";
  const progress = overallProgress(downloads);
  const active = downloads.some(isActive);
  const ring =
    progress === null
      ? ""
      : `<svg class="download-ring" viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="11" pathLength="100" class="track"/><circle cx="14" cy="14" r="11" pathLength="100" class="fill" style="stroke-dasharray:${Math.round(progress * 100)} 100"/></svg>`;
  const label = active ? "Downloads, in progress" : "Downloads";
  return `<button class="icon-button downloads-button${downloadsOpen ? " open" : ""}" data-action="downloads" aria-label="${label}" aria-expanded="${downloadsOpen}" title="Downloads">${ring}${ICON_DOWNLOAD}</button>`;
}

function rowAction(action, id, label, icon) {
  return `<button class="row-action" data-download-action="${action}" data-download-id="${escapeHtml(id)}" aria-label="${label}" title="${label}">${icon}</button>`;
}

function downloadRow(download) {
  const id = download.id;
  const actions = [];
  if (download.state === "progressing") actions.push(rowAction("pause", id, "Pause", ICON_PAUSE));
  if (download.state === "paused") actions.push(rowAction("resume", id, "Resume", ICON_RESUME));
  if (isActive(download)) actions.push(rowAction("cancel", id, "Cancel", "×"));
  if (download.state === "failed" || download.state === "cancelled")
    actions.push(rowAction("retry", id, "Try again", ICON_RETRY));
  if (download.state === "completed")
    actions.push(rowAction("showInFinder", id, "Show in Finder", ICON_FINDER));
  const progress =
    isActive(download) && download.totalBytes
      ? `<div class="download-bar${download.state === "paused" ? " paused" : ""}"><div style="width:${(download.receivedBytes / download.totalBytes) * 100}%"></div></div>`
      : "";
  const openable = download.state === "completed";
  return `<li class="download-row ${download.state}">
    <${openable ? `button class="download-main" data-download-action="open" data-download-id="${escapeHtml(id)}" title="Open"` : 'div class="download-main"'}>
      <span class="download-file">${ICON_FILE}</span>
      <span class="download-text">
        <span class="download-name">${escapeHtml(download.fileName)}</span>
        <span class="download-detail">${escapeHtml(downloadDetail(download))}</span>
        ${progress}
      </span>
    </${openable ? "button" : "div"}>
    <span class="download-actions">${actions.join("")}</span>
  </li>`;
}

function downloadsDrawer() {
  if (!downloadsApi || !downloadsOpen || downloads.length === 0) return "";
  const finished = downloads.some((download) => !isActive(download));
  return `<section class="downloads" aria-label="Downloads">
    <header class="downloads-head">
      <strong>Downloads</strong>
      ${finished ? '<button class="text-button" data-download-action="clear">Clear finished</button>' : ""}
    </header>
    <ul class="downloads-list">${downloads.map(downloadRow).join("")}</ul>
  </section>`;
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
    <div class="chrome" id="browser-toolbar">
    <header class="app-bar">
      ${iconButton("back", "Back", "‹", !page?.canGoBack)}
      ${iconButton("forward", "Forward", "›", !page?.canGoForward)}
      ${iconButton("reload", page?.isLoading ? "Stop" : "Reload", page?.isLoading ? "×" : "↻", !page)}
      <form class="address-form" id="address-form"><input class="address" id="address" value="${escapeHtml(addressDraft)}" placeholder="Enter a URL or search" autocomplete="off" spellcheck="false" /></form>
      ${downloadsButton()}
      ${iconButton("new", "New tab", "＋")}
      <div class="extension-actions">${extensionButtons}</div>
    </header>
    ${downloadsDrawer()}
    </div>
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
  if (action === "downloads") {
    downloadsOpen = !downloadsOpen;
    render();
  }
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
  root.querySelectorAll("[data-download-action]").forEach((button) =>
    button.addEventListener("click", () => {
      const { downloadAction, downloadId } = button.dataset;
      void (downloadAction === "clear"
        ? downloadsApi.clearFinished()
        : downloadsApi[downloadAction](downloadId)
      ).catch((error) => console.warn(`Download ${downloadAction} failed.`, error));
    }),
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

// A new download opens the drawer, so a click on a download link always shows something.
function applyDownloads(next, change) {
  downloadsOpen = downloadsDrawerOpen(downloadsOpen, downloads, next, change?.revealId);
  downloads = next;
  render();
}
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && downloadsOpen) {
    downloadsOpen = false;
    render();
  }
});
if (downloadsApi) {
  let changes = 0;
  downloadsApi.onChange((next, change) => {
    changes += 1;
    applyDownloads(next, change);
  });
  const initialDownloads = await downloadsApi.list();
  if (changes === 0) downloads = initialDownloads;
}

state = await runtime.browser.open();
render();
void runtime.browser.listExtensionActions()
  .then((actions) => {
    extensionActions = actions;
    render();
  })
  .catch((error) => console.warn("Browser extension actions could not load.", error));

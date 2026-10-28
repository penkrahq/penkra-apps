import { defaultsFor, validateAccountForm, formatServers, escapeHtml } from "./mail-model.mjs";

const runtime = globalThis.penkra;
if (!runtime?.controller?.invoke) throw new Error("Mail requires the Penkra App runtime.");

const root = document.getElementById("app");

function blankForm() {
  const { imapPort, smtpPort } = defaultsFor(true);
  return {
    email: "",
    password: "",
    imapHost: "",
    imapPort,
    imapSecure: true,
    smtpHost: "",
    smtpPort,
    smtpSecure: true,
  };
}

const state = {
  accounts: [],
  form: blankForm(),
  errors: {},
  status: null,
  busy: false,
  showForm: false,
  loaded: false,
};

function field(name, label, value, extra = "") {
  return `<div${extra}><label for="f-${name}">${escapeHtml(label)}</label>
    <input id="f-${name}" data-field="${name}" value="${escapeHtml(value)}" /></div>`;
}

function accountRow(account) {
  const status = account.hasPassword
    ? '<span class="muted">password stored</span>'
    : '<span class="status err">no password</span>';
  return `<li class="account">
    <div class="meta">
      <div class="email">${escapeHtml(account.label || account.email)}</div>
      <div class="servers">${escapeHtml(formatServers(account))}</div>
    </div>
    <div class="actions">
      ${status}
      <button class="ghost" data-action="test" data-id="${escapeHtml(account.id)}" ${state.busy ? "disabled" : ""}>Test</button>
      <button class="ghost" data-action="remove" data-id="${escapeHtml(account.id)}" ${state.busy ? "disabled" : ""}>Remove</button>
    </div>
  </li>`;
}

function formCard() {
  const f = state.form;
  const err = (name) => (state.errors[name] ? `<div class="status err">${escapeHtml(state.errors[name])}</div>` : "");
  return `<section class="card">
    <h3>Add a mailbox</h3>
    <p class="muted">Passwords are stored in the host vault. Nothing is saved to disk.</p>
    <div class="grid">
      <div class="full"><label for="f-email">Email address</label>
        <input id="f-email" data-field="email" value="${escapeHtml(f.email)}" placeholder="you@yourdomain.com" autocomplete="off" />
        ${err("email")}</div>
      <div class="full"><label for="f-password">Mailbox password</label>
        <input id="f-password" data-field="password" type="password" value="${escapeHtml(f.password)}" autocomplete="new-password" />
        ${err("password")}</div>

      <div><label for="f-imapHost">IMAP host</label>
        <input id="f-imapHost" data-field="imapHost" value="${escapeHtml(f.imapHost)}" placeholder="mail.yourdomain.com" />
        ${err("imapHost")}</div>
      <div><label for="f-imapPort">IMAP port</label>
        <input id="f-imapPort" data-field="imapPort" value="${escapeHtml(f.imapPort)}" />
        ${err("imapPort")}</div>

      <div><label for="f-smtpHost">SMTP host</label>
        <input id="f-smtpHost" data-field="smtpHost" value="${escapeHtml(f.smtpHost)}" placeholder="mail.yourdomain.com" />
        ${err("smtpHost")}</div>
      <div><label for="f-smtpPort">SMTP port</label>
        <input id="f-smtpPort" data-field="smtpPort" value="${escapeHtml(f.smtpPort)}" />
        ${err("smtpPort")}</div>

      <label class="check"><input type="checkbox" data-field="imapSecure" ${f.imapSecure ? "checked" : ""} /> IMAP uses TLS (993)</label>
      <label class="check"><input type="checkbox" data-field="smtpSecure" ${f.smtpSecure ? "checked" : ""} /> SMTP uses TLS (465)</label>
    </div>
    <div class="row-end">
      <button class="ghost" data-action="cancel">Cancel</button>
      <button class="primary" data-action="save" ${state.busy ? "disabled" : ""}>Save mailbox</button>
    </div>
    <div class="status ${state.status?.kind ?? ""}">${escapeHtml(state.status?.text ?? "")}</div>
  </section>`;
}

function render() {
  const list = state.accounts.length
    ? `<ul class="accounts">${state.accounts.map(accountRow).join("")}</ul>`
    : '<p class="empty">No mailboxes yet. Add one to let you and your agent read and send mail.</p>';

  root.innerHTML = `<div class="shell">
    <header class="app-bar">
      <span class="title">Mail</span>
      <span class="spacer"></span>
      <button class="primary" data-action="new" ${state.busy || state.showForm ? "disabled" : ""}>Add mailbox</button>
    </header>
    <div class="content">
      ${list}
      ${state.status && !state.showForm ? `<div class="status ${state.status.kind}">${escapeHtml(state.status.text)}</div>` : ""}
      ${state.showForm ? formCard() : ""}
    </div>
  </div>`;
}

async function load() {
  try {
    const result = await runtime.controller.invoke("accounts.list", {});
    state.accounts = result?.accounts ?? [];
  } catch (error) {
    state.status = { kind: "err", text: String(error?.message ?? error) };
  }
  state.loaded = true;
  render();
}

async function save() {
  const { ok, errors, value } = validateAccountForm(state.form);
  state.errors = errors ?? {};
  if (!ok) {
    render();
    return;
  }
  state.busy = true;
  state.status = null;
  render();
  try {
    await runtime.controller.invoke("accounts.save", value);
    state.form = blankForm();
    state.showForm = false;
    state.status = { kind: "ok", text: `Saved ${value.email}.` };
  } catch (error) {
    state.status = { kind: "err", text: String(error?.message ?? error) };
  } finally {
    state.busy = false;
    await load();
  }
}

async function testAccount(id) {
  state.busy = true;
  state.status = { kind: "", text: "Testing…" };
  render();
  try {
    const result = await runtime.controller.invoke("accounts.test", { id });
    const text = `${result.email}: IMAP ${result.imap ? "ok" : "failed"}, SMTP ${result.smtp ? "ok" : "failed"}`;
    state.status = { kind: result.imap && result.smtp ? "ok" : "err", text };
  } catch (error) {
    state.status = { kind: "err", text: String(error?.message ?? error) };
  } finally {
    state.busy = false;
    render();
  }
}

async function removeAccount(id) {
  state.busy = true;
  render();
  try {
    await runtime.controller.invoke("accounts.remove", { id });
    state.status = { kind: "ok", text: "Mailbox removed." };
  } catch (error) {
    state.status = { kind: "err", text: String(error?.message ?? error) };
  } finally {
    state.busy = false;
    await load();
  }
}

root.addEventListener("input", (event) => {
  const field_ = event.target?.dataset?.field;
  if (!field_) return;
  state.form[field_] = event.target.type === "checkbox" ? event.target.checked : event.target.value;
});

root.addEventListener("click", (event) => {
  const action = event.target?.dataset?.action;
  if (!action) return;
  if (action === "new") {
    state.form = blankForm();
    state.errors = {};
    state.status = null;
    state.showForm = true;
    render();
  } else if (action === "cancel") {
    state.showForm = false;
    state.errors = {};
    render();
  } else if (action === "save") {
    save();
  } else if (action === "test") {
    testAccount(event.target.dataset.id);
  } else if (action === "remove") {
    removeAccount(event.target.dataset.id);
  }
});

runtime.tab?.setRoute?.({ route: "/" });
load();

import { createPlaybooksApi, parsePlaybooksReference } from "./playbooks-api.js";

const runtime = globalThis.penkra;
if (!runtime?.operations) throw new Error("Playbooks operations require the Penkra App runtime.");
const api = createPlaybooksApi(runtime);

runtime.operations.handle("open", async ({ url }, context) => {
  const reference = parsePlaybooksReference(url);
  const route = JSON.stringify({
    name: reference.kind === "run" ? "run" : reference.kind,
    id: reference.id,
  });
  if (context.tab) {
    await context.tab.navigate({ route });
    return { tabId: context.tab.id, kind: reference.kind, id: reference.id };
  }
  const tab = await context.tabs.open({ route });
  return { tabId: tab.id, kind: reference.kind, id: reference.id };
});

runtime.operations.handle("search", async (input = {}) => {
  const query = String(input.query ?? "").trim();
  const kind = input.kind ?? "all";
  const limit = Math.min(100, Math.max(1, Number(input.limit ?? 25)));
  const includeProfiles = kind === "all" || kind === "profile";
  const [playbooks, collections, profilePlaybooks, profileCollections] = await Promise.all([
    kind === "collection" || kind === "profile" ? { items: [] } : api.listPlaybooks({ query, view: "explore", limit }),
    kind === "playbook" || kind === "profile" ? { items: [] } : api.listCollections({ query }),
    includeProfiles ? api.listPlaybooks({ query: "", view: "explore", limit: 100 }) : { items: [] },
    includeProfiles ? api.listCollections({ query: "" }) : { items: [] },
  ]);
  const normalizedQuery = query.toLocaleLowerCase();
  const authors = new Map();
  for (const item of [...profilePlaybooks.items, ...profileCollections.items.filter((entry) => entry.visibility === "public")]) {
    if (!item.author.name?.toLocaleLowerCase().includes(normalizedQuery)) continue;
    if (!authors.has(item.author.id)) authors.set(item.author.id, item.author);
  }
  if (kind === "profile") {
    return { items: [...authors.values()].slice(0, limit).map((author) => ({ kind: "profile", ...author })) };
  }
  return {
    items: [
      ...playbooks.items.map((item) => ({ kind: "playbook", ...item })),
      ...collections.items.filter((item) => item.visibility === "public").map((item) => ({ kind: "collection", ...item })),
      ...authors.values().map((author) => ({ kind: "profile", ...author })),
    ].slice(0, limit),
  };
});

runtime.operations.handle("get", async ({ playbook }) => {
  const { id } = parsePlaybooksReference(playbook, "playbook");
  return api.getPlaybook(id);
});

async function listPossibleModels() {
  if (!runtime.models?.listPossible) {
    throw Object.assign(
      new Error("This Penkra host does not expose the possible-model catalog to App operations yet. Update or restart Penkra, then try again."),
      { code: "HOST_UPDATE_REQUIRED" },
    );
  }
  return runtime.models.listPossible();
}

async function assertPossibleModels(models) {
  if (!models?.length) return;
  const possible = await listPossibleModels();
  const catalog = new Map(possible.map((entry) => [`${entry.provider}\u0000${entry.model}`, entry]));
  const invalid = models.filter(({ provider, model }) => !catalog.has(`${provider}\u0000${model}`));
  if (invalid.length) {
    const targets = invalid.map(({ provider, model }) => `${provider}/${model}`).join(", ");
    throw Object.assign(
      new Error(`Unknown Playbook model target${invalid.length === 1 ? "" : "s"}: ${targets}. Read penkra models list --availability possible and use its exact provider and model values.`),
      { code: "INVALID_MODEL_TARGET" },
    );
  }
  for (const preference of models) {
    const descriptor = catalog.get(`${preference.provider}\u0000${preference.model}`);
    for (const [key, value] of Object.entries(preference.options ?? {})) {
      const option = descriptor.options.find((candidate) => candidate.key === key);
      const allowedValues = option?.allowedValues ?? option?.values ?? [];
      const allowsCustomValue = option?.allowsCustomValue ?? option?.values?.length === 0;
      if (
        !option ||
        typeof value !== "string" ||
        (!allowsCustomValue && !allowedValues.includes(value))
      ) {
        throw Object.assign(
          new Error(`Invalid option ${key} for ${preference.provider}/${preference.model}. Read penkra models list --availability possible and use only the declared option keys and values.`),
          { code: "INVALID_MODEL_OPTION" },
        );
      }
    }
  }
}

runtime.operations.handle("create", async (input) => {
  await assertPossibleModels(input.models);
  return api.createPlaybook(input);
});

runtime.operations.handle("update", async ({ playbook, ...patch }) => {
  await assertPossibleModels(patch.models);
  const id = parsePlaybooksReference(playbook, "playbook").id;
  const current = await api.getPlaybook(id);
  return api.updatePlaybook(id, {
    title: patch.title ?? current.title,
    description: patch.description ?? current.description,
    body: patch.body ?? current.body,
    tags: patch.tags ?? current.tags,
    apps: patch.apps ?? current.apps,
    models: patch.models ?? current.models,
    files: patch.files ?? current.files,
  });
});

runtime.operations.handle("set-publication", async ({ playbook, lifecycle }) =>
  api.setPublication(parsePlaybooksReference(playbook, "playbook").id, lifecycle));

runtime.operations.handle("set-visibility", async ({ playbook, visibility }) =>
  api.setVisibility(parsePlaybooksReference(playbook, "playbook").id, visibility));

runtime.operations.handle("delete", async ({ playbook }) =>
  api.deletePlaybook(parsePlaybooksReference(playbook, "playbook").id));

runtime.operations.handle("access.list", async ({ playbook }) =>
  api.listPlaybookGrants(parsePlaybooksReference(playbook, "playbook").id));

runtime.operations.handle("access.grant", async ({ playbook, email, role }) =>
  api.grantPlaybook(parsePlaybooksReference(playbook, "playbook").id, { email, role }));

runtime.operations.handle("access.revoke", async ({ playbook, grant }) =>
  api.revokePlaybookGrant(
    parsePlaybooksReference(playbook, "playbook").id,
    parseGrantId(grant),
  ));

runtime.operations.handle("collections.get", async ({ collection }) => {
  const { id } = parsePlaybooksReference(collection, "collection");
  return api.getCollection(id);
});

runtime.operations.handle("collections.create", async (input) => api.createCollection(input));

runtime.operations.handle("collections.update", async ({ collection, ...patch }) =>
  api.updateCollection(parsePlaybooksReference(collection, "collection").id, patch));

runtime.operations.handle("collections.delete", async ({ collection }) =>
  api.deleteCollection(parsePlaybooksReference(collection, "collection").id));

runtime.operations.handle("collections.add", async ({ collection, playbook, position }) =>
  api.addCollectionItem(parsePlaybooksReference(collection, "collection").id, {
    playbookId: parsePlaybooksReference(playbook, "playbook").id,
    ...(position === undefined ? {} : { position }),
  }));

runtime.operations.handle("collections.remove", async ({ collection, playbook }) =>
  api.removeCollectionItem(
    parsePlaybooksReference(collection, "collection").id,
    parsePlaybooksReference(playbook, "playbook").id,
  ));

runtime.operations.handle("collections.reorder", async ({ collection, playbooks }) =>
  api.reorderCollection(
    parsePlaybooksReference(collection, "collection").id,
    playbooks.map((playbook) => parsePlaybooksReference(playbook, "playbook").id),
  ));

runtime.operations.handle("collections.access.list", async ({ collection }) =>
  api.listCollectionGrants(parsePlaybooksReference(collection, "collection").id));

runtime.operations.handle("collections.access.grant", async ({ collection, email, role }) =>
  api.grantCollection(parsePlaybooksReference(collection, "collection").id, { email, role }));

runtime.operations.handle("collections.access.revoke", async ({ collection, grant }) =>
  api.revokeCollectionGrant(
    parsePlaybooksReference(collection, "collection").id,
    parseGrantId(grant),
  ));

runtime.operations.handle("runs.create", async ({ playbook, label }, context) => {
  const { id } = parsePlaybooksReference(playbook, "playbook");
  return api.createRun({ playbookId: id, threadId: context.invocation.threadId, ...(label ? { label } : {}) });
});

runtime.operations.handle("runs.status", async ({ id }) => api.getRun(parsePlaybooksReference(id, "run").id));
runtime.operations.handle("runs.list", async (input = {}) => api.listRuns({
  ...(input.status ? { status: input.status } : {}),
  ...(input.playbook ? { playbookId: parsePlaybooksReference(input.playbook, "playbook").id } : {}),
  includeDeleted: input.includeDeleted === true,
  limit: input.limit ?? 50,
}));
runtime.operations.handle("runs.needs-input", async ({ id, reason }) => api.runNeedsInput(parsePlaybooksReference(id, "run").id, reason));
runtime.operations.handle("runs.continue", async ({ id, note }) => api.continueRun(parsePlaybooksReference(id, "run").id, note));
runtime.operations.handle("runs.complete", async ({ id, note }) => api.completeRun(parsePlaybooksReference(id, "run").id, note));
for (const action of ["pause", "resume", "delete"]) {
  runtime.operations.handle(`runs.${action}`, async ({ id, outcome, summary }) =>
    api.reportRunAction(parsePlaybooksReference(id, "run").id, action, { outcome, summary }));
}

function parseGrantId(value) {
  const grant = String(value ?? "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(grant)) {
    const error = new Error("Expected a grant ID.");
    error.code = "INVALID_PLAYBOOKS_GRANT";
    throw error;
  }
  return grant.toLowerCase();
}

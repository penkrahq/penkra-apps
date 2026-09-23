const runtime = globalThis.penkra;
if (!runtime?.operations) throw new Error("Browser requires the Penkra App runtime.");

runtime.operations.handle("tab.open", async ({ url }, context) => {
  const tab = await context.tabs.open({ route: "/", state: { url } });
  return { tabId: tab.id };
});

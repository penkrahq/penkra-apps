// Persist only host-confirmed navigation, not an address being loaded.
export function createTabRouteRecorder(tab, onError) {
  let recordedUrl = null;
  return (page) => {
    const url = page?.lastCommittedUrl;
    if (url == null || url === recordedUrl) return;
    recordedUrl = url;
    void tab.setRoute({ route: "/", state: { url } }).catch(onError);
  };
}

// Display rules for the Browser's downloads drawer. The host owns the downloads;
// this module only turns its records into what the drawer shows.

const UNITS = ["B", "KB", "MB", "GB", "TB"];

export function formatBytes(bytes) {
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < UNITS.length - 1) {
    value /= 1000;
    unit += 1;
  }
  return `${unit === 0 ? value : value.toFixed(value < 10 ? 1 : 0)} ${UNITS[unit]}`;
}

export function formatTimeLeft(seconds) {
  if (seconds < 60) return "less than a minute left";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min left`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} hr left` : `${hours} hr ${rest} min left`;
}

/** The detail line under a download's name. */
export function downloadDetail(download) {
  const received = formatBytes(download.receivedBytes);
  const total = download.totalBytes ? formatBytes(download.totalBytes) : null;
  switch (download.state) {
    case "progressing": {
      const amount = total ? `${received} of ${total}` : received;
      return download.secondsLeft === null || download.secondsLeft === undefined
        ? amount
        : `${amount} · ${formatTimeLeft(download.secondsLeft)}`;
    }
    case "paused":
      return total ? `Paused · ${received} of ${total}` : `Paused · ${received}`;
    case "completed":
      return total ?? received;
    case "cancelled":
      return "Cancelled";
    case "failed":
      return "Failed";
  }
}

/** 0–1 across running and paused downloads, or null when none has a known size. */
export function overallProgress(downloads) {
  const active = downloads.filter(
    (download) =>
      (download.state === "progressing" || download.state === "paused") && download.totalBytes,
  );
  if (active.length === 0) return null;
  const total = active.reduce((sum, download) => sum + download.totalBytes, 0);
  const received = active.reduce((sum, download) => sum + download.receivedBytes, 0);
  return received / total;
}

export const isActive = (download) =>
  download.state === "progressing" || download.state === "paused";

/** An explicit reveal is distinct from ordinary progress for an existing item. */
export function downloadsDrawerOpen(currentlyOpen, previous, next, revealId) {
  if (next.length === 0) return false;
  if (revealId && next.some((download) => download.id === revealId)) return true;
  const known = new Set(previous.map((download) => download.id));
  return currentlyOpen || next.some((download) => !known.has(download.id));
}

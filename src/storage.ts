// Best scores and settings stay in this browser. Some frames block storage, so every access may fail;
// the game then remembers them until the page closes.
const KEY = "penny-fathom";

export interface Saved {
  best: Record<string, number>;
  muted: boolean;
  level: string | null;
  coached: boolean;
}

const saved: Saved = { best: {}, muted: false, level: null, coached: false };

try {
  const data: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
  if (data && typeof data === "object") {
    const { best, muted, level, coached } = data as Partial<Saved>;
    if (best && typeof best === "object") {
      for (const [id, score] of Object.entries(best)) if (Number.isFinite(score) && score > 0) saved.best[id] = score;
    }
    saved.muted = muted === true;
    saved.level = typeof level === "string" ? level : null;
    saved.coached = coached === true;
  }
} catch { /* keep the defaults */ }

export function load(): Readonly<Saved> {
  return saved;
}

export function save(change: Partial<Saved>) {
  Object.assign(saved, change);
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch { /* storage is blocked or full */ }
}

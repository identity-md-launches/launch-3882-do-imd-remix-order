import { useEffect, useRef } from "react";
import type { LevelEntry } from "../../tools/level-rules.mjs";
import { SoundOff, SoundOn } from "./icons.tsx";

interface Props {
  levels: LevelEntry[] | null; // null while the list loads
  broken: ReadonlySet<string>;
  chosen: string | null;
  best: Readonly<Record<string, number>>;
  problem: string | null;
  busy: boolean;
  muted: boolean;
  onChoose(id: string): void;
  onStart(): void;
  onRetry(): void;
  onMute(): void;
  onWaterline(y: number, word: { right: number; height: number }): void;
}

export function Menu(p: Props) {
  const below = useRef<HTMLSpanElement>(null);
  const root = useRef<HTMLElement>(null);
  const { onWaterline } = p;

  // The sea behind the title sits exactly between "Penny" and "Fathom", also while the menu scrolls.
  useEffect(() => {
    const place = () => {
      const box = below.current?.getBoundingClientRect();
      if (box) onWaterline(box.top + box.height * 0.1, box);
    };
    place();
    const node = root.current!;
    const watcher = new ResizeObserver(place);
    watcher.observe(node);
    watcher.observe(below.current!);
    node.addEventListener("scroll", place, { passive: true });
    void document.fonts?.ready.then(place);
    return () => {
      watcher.disconnect();
      node.removeEventListener("scroll", place);
    };
  }, [onWaterline]);

  return (
    <main className="menu" ref={root}>
      <button type="button" className="icon-button menu-sound" onClick={p.onMute} aria-label={p.muted ? "Turn sound on" : "Turn sound off"}>
        {p.muted ? <SoundOff /> : <SoundOn />}
      </button>
      <div className="menu-grid">
        <div className="menu-lead">
          <h1 className="title">
            <span>Penny</span> <span ref={below}>Fathom</span>
          </h1>
          <p className="based">Based on Sub below</p>
          <p className="intro">Point your submarine at enemy ships and submarines, fire, and move slowly so they can’t hear you. Collect floating coins, and clear every wave to finish the level.</p>
          {p.problem && <p className="problem" role="alert">{p.problem}</p>}
          {p.problem && !p.levels?.length ? (
            <button type="button" className="button primary" onClick={p.onRetry}>Load levels again</button>
          ) : (
            <button type="button" className="button primary" onClick={p.onStart} disabled={p.busy || !p.chosen}>Start</button>
          )}
        </div>
        {p.levels && p.levels.length > 0 && (
          <fieldset className="levels">
            <legend>Choose a level</legend>
            {p.levels.map((level) => {
              const broken = p.broken.has(level.id);
              const best = p.best[level.id];
              return (
                <label key={level.id} className="level">
                  <input type="radio" name="level" value={level.id} checked={p.chosen === level.id} disabled={broken} onChange={() => p.onChoose(level.id)} />
                  <span className="level-name">{level.name}</span>
                  <span className="level-best">{best ? `Best ${best.toLocaleString("en")}` : ""}</span>
                  <span className="level-summary">{broken ? "This level has an error and can’t be played." : level.summary}</span>
                </label>
              );
            })}
          </fieldset>
        )}
      </div>
    </main>
  );
}

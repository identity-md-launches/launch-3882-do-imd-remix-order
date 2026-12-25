import { useCallback, useEffect, useRef, useState } from "react";
import type { Level, LevelEntry } from "../../tools/level-rules.mjs";
import { Session, type Hud as HudNumbers } from "../game/session.ts";
import type { GameEvent, Result } from "../game/world.ts";
import { loadIndex, loadLevel } from "../levels.ts";
import { load, save } from "../storage.ts";
import { Dialog } from "./Dialog.tsx";
import { Hud } from "./Hud.tsx";
import { CoinIcon, TaskIcon } from "./icons.tsx";
import { Menu } from "./Menu.tsx";

type Screen = "menu" | "play" | "paused" | "over";

const coarse = () => window.matchMedia("(pointer: coarse)").matches;
const OFFLINE = "Unable to load the levels. Check your connection and try again.";

function time(seconds: number) {
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const session = useRef<Session | null>(null);
  const [screen, setScreen] = useState<Screen>("menu");
  const [levels, setLevels] = useState<LevelEntry[] | null>(null);
  const [broken, setBroken] = useState<ReadonlySet<string>>(new Set());
  const [chosen, setChosen] = useState<string | null>(null);
  const [level, setLevel] = useState<Level | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [muted, setMuted] = useState(load().muted);
  const [touch, setTouch] = useState(coarse);
  const [hud, setHud] = useState<HudNumbers | null>(null);
  const [result, setResult] = useState<(Result & { best: number; record: boolean }) | null>(null);
  const [notice, setNotice] = useState<{ text: string; key: number } | null>(null);
  const noticeTimer = useRef(0);
  const told = useRef(new Set<string>());

  const tell = useCallback((text: string, seconds = 2.6) => {
    window.clearTimeout(noticeTimer.current);
    setNotice({ text, key: performance.now() });
    noticeTimer.current = window.setTimeout(() => setNotice(null), seconds * 1000);
  }, []);

  const fetchIndex = useCallback(async () => {
    setProblem(null);
    try {
      const list = await loadIndex();
      setLevels(list);
      if (!list.length) return setProblem("There are no levels to play. Add one to levels/index.json.");
      setChosen(list.find((l) => l.id === load().level)?.id ?? list[0]!.id);
    } catch (error) {
      console.warn(error);
      setLevels([]);
      setProblem(OFFLINE);
    }
  }, []);

  // What the running game tells the interface. Kept in a ref so the session never needs replacing.
  const handle = useRef({ event: (_: GameEvent) => {}, end: (_: Result) => {} });
  handle.current = {
    event(e) {
      const once = (key: string, text: string) => {
        if (told.current.has(key)) return false;
        told.current.add(key);
        tell(text, 5);
        return true;
      };
      if (e.kind === "wave") {
        if (e.number === 1 && !load().coached) {
          save({ coached: true });
          tell(touch ? "Drag to steer and aim. Tap Fire when a target has brackets." : "Steer with the arrow keys or the mouse. Fire with Space or a click.", 7);
        } else if (e.number === 1 && level?.layer != null && once("layer", "Ships above the wavy line hardly hear you below it.")) return;
        else if (e.total === null && e.round > 0 && (e.number - 1) % (level?.waves.length ?? 1) === 0) tell(`Wave ${e.number}. The enemy is faster now.`);
        else tell(e.number === e.total ? "Last wave. Get your coins before you sink the last enemy." : `Wave ${e.number}`, e.number === e.total ? 5 : undefined);
      } else if (e.kind === "heard") once("heard", "They heard you. Slow down, or drop a decoy.");
      else if (e.kind === "task") tell(level?.endless ? `Task done: all ${level.waves.length} waves cleared` : "Task done: level finished", 4);
      else if (e.kind === "cleared") {
        // After the last wave of an endless level the finished task is the bigger news.
        if (!level?.endless || (hud && hud.wave % level.waves.length !== 0)) tell(`Wave cleared, ${e.bonus} points`);
      }
      else if (e.kind === "crate") once("crate", "Repair crate coming down. Pick it up to mend your hull.");
      else if (e.kind === "reinforced") tell("Another escort is on its way");
    },
    end(r) {
      const id = level!.id;
      const before = load().best[id] ?? 0;
      const record = r.score > before;
      if (record) save({ best: { ...load().best, [id]: r.score } });
      setResult({ ...r, best: Math.max(before, r.score), record });
      setNotice(null);
      setScreen("over");
    },
  };

  useEffect(() => {
    const live = new Session(canvas.current!, load().muted, {
      hud: setHud,
      event: (e) => handle.current.event(e),
      end: (r) => handle.current.end(r),
      autoPause: () => setScreen("paused"),
      touch: () => setTouch(true),
    });
    session.current = live;
    void fetchIndex();
    return () => live.destroy();
  }, [fetchIndex]);

  const begin = useCallback((next: Level) => {
    setLevel(next);
    setChosen(next.id);
    save({ level: next.id });
    setResult(null);
    setNotice(null);
    session.current!.play(next);
    setScreen("play");
  }, []);

  /** Starts a level. One that fails the checks is skipped and the next good one in the list starts. */
  const start = useCallback(async (id: string) => {
    if (!levels) return;
    session.current!.sound.unlock();
    session.current!.sound.click();
    setBusy(true);
    setProblem(null);
    try {
      const from = Math.max(0, levels.findIndex((l) => l.id === id));
      const bad = new Set(broken);
      for (const entry of [...levels.slice(from), ...levels.slice(0, from)]) {
        if (bad.has(entry.id)) continue;
        const next = await loadLevel(entry.id);
        if (next) {
          begin(next);
          if (entry.id !== id) tell(`${levels[from]!.name} has an error. Playing ${next.name} instead.`, 5);
          return;
        }
        bad.add(entry.id);
        setBroken(new Set(bad));
      }
      setProblem("None of the levels can be played. Check them with tools/validate-level.mjs.");
      setScreen("menu");
      session.current!.menu();
    } catch (error) {
      console.warn(error);
      setProblem(OFFLINE);
      setScreen("menu");
      session.current!.menu();
    } finally {
      setBusy(false);
    }
  }, [begin, broken, levels, tell]);

  const pause = useCallback(() => {
    session.current!.pause(true);
    setScreen("paused");
  }, []);
  const resume = useCallback(() => {
    session.current!.sound.unlock();
    session.current!.pause(false);
    setScreen("play");
  }, []);
  const restart = useCallback(() => level && begin(level), [begin, level]);
  const toMenu = useCallback(() => {
    session.current!.menu();
    setNotice(null);
    setScreen("menu");
  }, []);
  const toggleMute = useCallback(() => {
    const next = !load().muted;
    save({ muted: next });
    setMuted(next);
    session.current!.sound.unlock();
    session.current!.sound.setMuted(next);
    if (!next) session.current!.sound.click();
  }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === "KeyM") toggleMute();
      else if (screen === "play" && !result && (e.code === "KeyP" || e.code === "Escape")) { e.preventDefault(); pause(); }
      else if (screen === "paused" && e.code === "KeyP") resume();
      else if (screen !== "menu" && e.code === "KeyR") restart();
      else if (screen === "over" && e.code === "Enter" && !(e.target instanceof HTMLButtonElement)) restart();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [screen, result, pause, restart, resume, toggleMute]);

  // After the menu or a dialog is gone. While a dialog is open the canvas cannot take focus.
  useEffect(() => {
    if (screen === "play") canvas.current?.focus({ preventScroll: true });
  }, [screen, level]);

  const place = useCallback((y: number, word: { right: number; height: number }) => session.current?.setWaterline(y, word), []);
  const playable = levels?.filter((l) => !broken.has(l.id)) ?? [];
  const next = result?.won ? playable[playable.findIndex((l) => l.id === level?.id) + 1] : undefined;
  const refocus = () => canvas.current?.focus({ preventScroll: true });

  return (
    <>
      <canvas ref={canvas} className="sea" tabIndex={screen === "play" ? 0 : -1} role="img" aria-label={screen === "menu" ? "A submarine under a calm sea" : "The sea around your submarine"} />
      {screen === "menu" && (
        <Menu
          levels={levels} broken={broken} chosen={chosen} best={load().best} problem={problem} busy={busy} muted={muted}
          onChoose={setChosen} onStart={() => chosen && void start(chosen)} onRetry={() => void fetchIndex()} onMute={toggleMute} onWaterline={place}
        />
      )}
      {screen !== "menu" && hud && (
        <main aria-label="Penny Fathom">
          <h1 className="hidden">Penny Fathom</h1>
          <Hud
            hud={hud} touch={touch} muted={muted} notice={notice}
            onMute={() => { toggleMute(); refocus(); }} onPause={pause}
            onFire={(held) => session.current!.input.holdFire(held)}
            onDecoy={() => { session.current!.input.dropDecoy(); refocus(); }}
          />
        </main>
      )}
      {screen === "paused" && level && (
        <Dialog title="Paused" onEscape={resume}>
          <dl className="keys">
            {touch ? (
              <>
                <div><dt>Steer and aim</dt><dd>Drag anywhere</dd></div>
                <div><dt>Shoot</dt><dd>Hold Fire</dd></div>
                <div><dt>Lose a chaser</dt><dd>Tap Decoy</dd></div>
              </>
            ) : (
              <>
                <div><dt>Steer and aim</dt><dd>Arrow keys, WASD or mouse</dd></div>
                <div><dt>Shoot</dt><dd>Space or click</dd></div>
                <div><dt>Lose a chaser</dt><dd>Shift or right-click</dd></div>
              </>
            )}
            <div><dt>Stay hidden</dt><dd>Keep enemies outside the dashed circle</dd></div>
            <div><dt>Coins</dt><dd>Steer into them</dd></div>
            <div><dt>Task</dt><dd>{level.endless ? `Clear ${level.waves.length} waves in a row` : `Finish the level: clear all ${level.waves.length} waves`}</dd></div>
            <div><dt>Double points</dt><dd>Sink an enemy that hasn’t heard you</dd></div>
          </dl>
          <div className="dialog-actions">
            <button type="button" className="button primary" onClick={resume}>Resume</button>
            <button type="button" className="button" onClick={restart}>Restart</button>
            <button type="button" className="button" onClick={toMenu}>Choose a level</button>
          </div>
        </Dialog>
      )}
      {screen === "over" && result && level && (
        <Dialog title={result.won ? `${level.name} cleared` : "Your submarine was sunk"}>
          <p className="final"><span className="final-score">{result.score.toLocaleString("en")}</span> points</p>
          <p className="final-best">{result.record ? "New best score" : result.best ? `Best score ${result.best.toLocaleString("en")}` : "Sink one enemy to set a best score"}</p>
          <dl className="haul">
            <div><dt>Coins</dt><dd><CoinIcon />{result.coins}</dd></div>
            <div><dt>Tasks</dt><dd><TaskIcon />{level.endless ? result.tasks : `${result.tasks} of 1`}</dd></div>
          </dl>
          <dl className="keys">
            <div><dt>Enemies sunk</dt><dd>{result.sunk}</dd></div>
            <div><dt>{result.won ? "Time" : "Reached"}</dt><dd>{result.won ? time(result.time) : `Wave ${result.wave}`}</dd></div>
            {result.won && <div><dt>Hull bonus</dt><dd>{result.hullBonus.toLocaleString("en")}</dd></div>}
            {result.won && <div><dt>Time bonus</dt><dd>{result.timeBonus.toLocaleString("en")}</dd></div>}
          </dl>
          <div className="dialog-actions">
            {next && <button type="button" className="button primary" onClick={() => void start(next.id)}>Play {next.name}</button>}
            <button type="button" className={next ? "button" : "button primary"} onClick={restart}>Play again{!touch && <kbd>R</kbd>}</button>
            <button type="button" className="button" onClick={toMenu}>Choose a level</button>
          </div>
        </Dialog>
      )}
    </>
  );
}

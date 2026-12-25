import type { Hud as Numbers } from "../game/session.ts";
import { PLAYER } from "../game/world.ts";
import { CoinIcon, HullPip, PauseIcon, SoundOff, SoundOn, TaskIcon, TorpedoPip } from "./icons.tsx";

interface Props {
  hud: Numbers;
  touch: boolean;
  muted: boolean;
  notice: { text: string; key: number } | null;
  onMute(): void;
  onPause(): void;
  onFire(held: boolean): void;
  onDecoy(): void;
}

function Pips({ label, value, max, kind }: { label: string; value: number; max: number; kind: "hull" | "torpedo" }) {
  return (
    <div className="gauge">
      <span className="gauge-label">{label}</span>
      <span className={`pips ${kind}`} role="img" aria-label={`${value} of ${max}`}>
        {Array.from({ length: max }, (_, i) => (
          <span key={i} className={i < value ? "pip" : "pip spent"}>{kind === "hull" ? <HullPip /> : <TorpedoPip />}</span>
        ))}
      </span>
    </div>
  );
}

export function Hud({ hud, touch, muted, notice, onMute, onPause, onFire, onDecoy }: Props) {
  const ready = hud.decoy >= 10;
  const wave = hud.wave === 0 ? "Get ready" : hud.waves ? `Wave ${hud.wave} of ${hud.waves}` : `Wave ${hud.wave}`;
  return (
    <div className="hud" data-touch={touch || undefined}>
      <div className="hud-top">
        <div className="panel">
          <div className="gauge score">
            <span className="gauge-label">Score</span>
            <span className="score-value">{hud.score.toLocaleString("en")}</span>
          </div>
          <div className="gauge">
            <span className="gauge-label">{wave}</span>
            <span className="gauge-value">{hud.targets === 0 ? "All clear" : `${hud.targets} left`}</span>
          </div>
          <Pips label="Hull" value={hud.hull} max={hud.maxHull} kind="hull" />
          <Pips label="Torpedoes" value={hud.tubes} max={PLAYER.tubes} kind="torpedo" />
          <div className="gauge coins">
            <span className="gauge-label">Coins</span>
            <span className="gauge-value"><CoinIcon />{hud.coins}</span>
          </div>
          <div className="gauge tasks">
            <span className="gauge-label">Tasks</span>
            <span className="gauge-value"><TaskIcon />{hud.waves ? `${hud.tasks} of 1` : hud.tasks}</span>
          </div>
        </div>
        <div className="hud-buttons">
          <button type="button" className="icon-button" onClick={onMute} aria-label={muted ? "Turn sound on" : "Turn sound off"}>
            {muted ? <SoundOff /> : <SoundOn />}
          </button>
          <button type="button" className="icon-button" onClick={onPause} aria-label="Pause">
            <PauseIcon />
          </button>
        </div>
      </div>
      <p className="notice" role="status" data-shown={notice ? "" : undefined}>{notice?.text}</p>
      <div className="hud-actions">
        <button type="button" className="action decoy" aria-disabled={!ready} onPointerDown={(e) => { if (touch) { e.preventDefault(); onDecoy(); } }} onClick={() => { if (!touch) onDecoy(); }}>
          <span className="decoy-fill" style={{ transform: `scaleY(${hud.decoy / 10})` }} />
          <span className="action-text">Decoy{!touch && <kbd>Shift</kbd>}</span>
        </button>
        {touch && (
          <button
            type="button"
            className="action fire"
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); onFire(true); }}
            onPointerUp={() => onFire(false)}
            onPointerCancel={() => onFire(false)}
            onContextMenu={(e) => e.preventDefault()}
          >
            <span className="action-text">Fire</span>
          </button>
        )}
      </div>
    </div>
  );
}

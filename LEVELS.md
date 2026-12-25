# Making a level for Penny Fathom

A level is one file, `levels/<id>.json`. The list the first screen shows is `levels/index.json`.
No code changes are needed.

1. Write `levels/<id>.json`. The complete example below is a good start.
2. Check it: `node tools/validate-level.mjs levels/<id>.json`. It prints `ok` and exits with 0, or
   prints each problem and exits with 1. It needs plain Node and no installed packages.
3. Add one entry to `levels/index.json`, at the place where the level should appear:
   `{ "id": "...", "name": "...", "summary": "..." }`. Use the same three values as in the level file.
4. Run `npm run build`. It checks all levels and copies them to `dist/levels/`. To add a level to an
   already built site, put the same two files in `dist/levels/`.

The game runs the same checks (`tools/level-rules.mjs`). It leaves out a list entry that does not
pass, and skips a level file that does not pass by starting the next good level.

## Distances and time

`x` runs from 0 at the left edge to `width` at the right edge. `y` and every depth run down from 0 at
the surface. Your submarine is 68 long, moves about 200 per second at full speed, and its torpedoes
reach about 480. Times are in seconds.

## Fields

Every field is required. Unknown fields are refused, so a spelling mistake is found at once.

| Field | Allowed | Meaning |
| --- | --- | --- |
| `id` | 1 to 32 characters: `a-z`, `0-9`, single hyphens between them. Not `index` | The file name without `.json`. Best scores are stored under it |
| `name` | 1 to 24 characters | Shown in the list and in results |
| `summary` | 1 to 72 characters | One plain sentence for the list |
| `look` | `"dawn"`, `"dusk"`, `"storm"` or `"night"` | Colors and weather. No effect on play |
| `width` | whole number, 1600 to 4800 | Width of the sea |
| `depth` | whole number, 500 to 1200 | Deepest point the view shows |
| `layer` | `null`, or a number from 180 to 1080 that is at most `depth` minus 120 | Depth of the cold layer. Sound that crosses it carries 42% as far. `null` for none |
| `hull` | whole number, 3 to 6 | Hits you can take. A repair crate comes after a wave if you are damaged |
| `challenge` | whole number, 1 to 5 | How well crews hear, move and shoot. The shipped levels use 1 to 4 |
| `par` | whole number, 30 to 900 | Seconds. Each second you finish sooner gives 5 points. Not used in an endless level |
| `endless` | `true` or `false` | `true` starts again after the last wave, faster and with extra enemies, until you lose |
| `start` | `{ "x": number, "y": number }` | Where you begin. `x` from 100 to `width` minus 100. `y` from 60 to 60 above the seabed there |
| `floor` | 2 to 40 points `[x, depth]` | The seabed, joined by straight lines. The first `x` is 0, the last is `width`, and each point is at least 40 to the right of the one before. Depth from 320 to `depth` |
| `mines` | 0 to 30 of `{ "x": number, "y": number }` | Moored mines. `x` from 0 to `width`, `y` from 80 to 20 above the seabed there, at least 200 away from `start`. Use `[]` for none |
| `waves` | 1 to 12 of `{ "units": [ ... ] }` | Played in order. The next wave comes when every unit of this one is sunk |

### Units

Each wave has 1 to 10 units.

| Field | Allowed | Meaning |
| --- | --- | --- |
| `type` | see the next table | What comes |
| `from` | `"left"` or `"right"` | The edge it enters from |
| `after` | number, 0 to 40 | Seconds after the start of the wave |
| `depth` | number, 90 to 60 above the seabed at that edge | Patrol depth. Required for `hunter` and `stalker`, not allowed for ships |

| Type | Hits | Points | What it does |
| --- | --- | --- | --- |
| `freighter` | 1 | 100 | Unarmed. Speeds up when it hears you |
| `tanker` | 3 | 200 | Unarmed, slow and long |
| `escort` | 1 | 150 | Fast. Steams over you and drops one depth charge at a time |
| `destroyer` | 3 | 300 | Drops three depth charges at a time |
| `hunter` | 1 | 200 | Submarine. Comes to your depth and fires straight torpedoes |
| `stalker` | 2 | 350 | Submarine. Fires slower torpedoes that follow you, or a decoy |

## Coins and the task

Coins need no fields. The game lays 100 of them in trails, a few more in each wave, and keeps them clear of mines and
the seabed (`src/game/coins.ts`). Clearing the last wave finishes the level, which is its one task. In an endless level
each time all waves are cleared counts as one.

## Advice

- Begin with a wave of freighters, so players can find their feet.
- Bring units in from both sides, a few seconds apart. Five or six at once is already busy.
- A wave that lasts longer than 55 seconds calls in an extra escort, and then one every 25 seconds.
- Mines also sink enemy submarines, so place some where hunters pass.
- A seabed point near 320 makes a ridge that splits the sea. Leave room to pass above it, without mines.

## Complete example

Save as `levels/quiet-bay.json`.

```json
{
  "id": "quiet-bay",
  "name": "Quiet Bay",
  "summary": "A short patrol over a shallow bay with two mines.",
  "look": "dawn",
  "width": 2200,
  "depth": 700,
  "layer": 340,
  "hull": 4,
  "challenge": 2,
  "par": 90,
  "endless": false,
  "start": { "x": 1100, "y": 420 },
  "floor": [
    [0, 620],
    [500, 660],
    [1100, 700],
    [1600, 560],
    [2200, 640]
  ],
  "mines": [
    { "x": 600, "y": 300 },
    { "x": 1650, "y": 380 }
  ],
  "waves": [
    { "units": [
      { "type": "freighter", "from": "left", "after": 0 },
      { "type": "tanker", "from": "right", "after": 4 }
    ] },
    { "units": [
      { "type": "hunter", "from": "right", "after": 0, "depth": 400 },
      { "type": "escort", "from": "left", "after": 3 },
      { "type": "freighter", "from": "right", "after": 6.5 }
    ] }
  ]
}
```

And its entry in `levels/index.json`:

```json
{ "id": "quiet-bay", "name": "Quiet Bay", "summary": "A short patrol over a shallow bay with two mines." }
```

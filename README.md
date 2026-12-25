# Penny Fathom

A remix of [Sub Below](https://github.com/identity-md-launches/launch-3880-do-imd-game-order).

A browser game. You command an attack submarine: collect floating coins, sink the enemy ships and submarines, and
get away before they find you. It is one static page with no server, accounts, ads, tracking or outside requests.

![An orange submarine heading for a ring of gold coins while an enemy submarine gives chase](public/cover.webp)

## How to play

Sink every enemy in every wave. You lose when your hull is gone.

| | Keyboard | Mouse | Touch |
| --- | --- | --- | --- |
| Steer and aim | Arrow keys or WASD | Move the pointer | Drag anywhere |
| Fire | Space | Left button | Fire |
| Drop a decoy | Shift or E | Right button, or Decoy | Decoy |
| Pause | P or Escape | Pause button | Pause button |
| Restart | R | Restart in the pause window | Restart in the pause window |
| Sound on or off | M | Sound button | Sound button |

- Torpedoes leave from the nose. Brackets show the target the next one will steer toward. You have four
  tubes, and they reload one at a time.
- The dashed circle is how far you can be heard. Speed and firing make it bigger. It turns pink when a
  crew has heard you, and armed crews that know where you are show an exclamation mark.
- An enemy that has not heard you is worth double. Kills within six seconds of each other build a chain.
- In some levels a wavy line marks the cold layer. Sound hardly crosses it, so dive below it to hide from ships.
- A decoy draws crews and homing torpedoes away. Enemy torpedoes, depth charges and mines also sink enemies.
- Damaged submarines get a repair crate after a wave.

- Floating coins lie in trails. Steer into them to pick them up. Each wave brings new ones, and a gold arrow points to
  the nearest when none is in view. The round ends with the last enemy, so get your coins first.
- Finishing a level is the task of a round. In Long Night, which has no end, each time all five waves are cleared
  counts as one task.

There are three levels with an end and one endless level. The best score of each level stays in this browser.

## Coins, tasks and the arcade

The game counts coins and tasks and shows both during play and on the end screen. They do not change the score. A level
has 100 coins and one task. The game holds no money, address or token amount. If the page around it provides
`window.PlayToEarn`, the game reports what happens (`src/arcade.ts`):

| Call | When |
| --- | --- |
| `start()` | A round starts, also after a restart |
| `coin()` | One coin was picked up |
| `task()` | A level was finished, or all waves of an endless level were cleared |
| `end()` | The round was won, lost, left for the menu, or given up by a restart |

Every `start()` gets exactly one `end()`. Without the object nothing is called and the game plays the same.

## Install, preview and rebuild

You need Node 22.18 or newer.

```sh
npm ci             # install
npm run dev        # play while editing
npm run build      # typecheck, check all levels, write dist/
npm run preview    # serve dist/ locally
npm test           # rules, coins, level tool and simulation
```

`dist/` is the finished site and is committed. All paths in it are relative, so it can be served from any
folder. It has to be served over HTTP: browsers block modules and level files on a page opened from disk.

## Levels

Levels are data: one file each in `levels/`, listed in `levels/index.json`. [LEVELS.md](LEVELS.md) explains
every field. Check a file with `node tools/validate-level.mjs levels/first-patrol.json`.

## Where things are

| Path | What |
| --- | --- |
| `src/game/world.ts` | The rules of the game, without any browser code |
| `src/game/coins.ts` | Where the coins are laid |
| `src/arcade.ts` | The four calls to the arcade |
| `src/game/render.ts`, `craft.ts`, `looks.ts` | Drawing |
| `src/game/sound.ts`, `input.ts`, `session.ts` | Sound, controls, frame loop |
| `src/ui/`, `src/styles.css` | First screen, status, dialogs |
| `tools/level-rules.mjs` | Level checks, shared by the game and the command line tool |
| `tests/` | Tests, with an automatic captain that proves the levels can be won |

Last check: `npm run build` passed, `npm test` 22 of 22, and full rounds were won in a browser with mouse and touch.

[DESIGN.md](DESIGN.md) documents the look. [VALIDATION.md](VALIDATION.md) lists what was checked, with results
and limits.

## License

MIT, see [LICENSE](LICENSE). The fonts Barlow and Big Shoulders Stencil are under the SIL Open Font License, with
the texts in `src/fonts/`. Everything else, art and sound included, is made in code for this game.

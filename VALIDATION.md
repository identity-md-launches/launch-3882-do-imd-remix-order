# Validation

Checked on 25 December 2026 against the built `dist/`, served from a subfolder over HTTP, in headless Chromium 161 on
Linux with software rendering. The scripts that drove the browser were temporary and are not part of the repository.
`npm test` and `npm run build` are.

## Scope

What the remix changed (coins, tasks, calls to the arcade, name, first screen, status panel, end screen, cover), and that
a round still starts, plays and ends. The original game's own checks, such as difficulty, bad level files and blocked
storage, were not repeated in the browser. Its automated tests still pass.

## Commands

| Command | Result |
| --- | --- |
| `npm run build` | Pass: `tsc --noEmit` clean, `ok: 4 levels`, Vite build |
| `npm test` | 22 of 22 pass: the 13 of the original and 9 for coins and tasks |
| Design probe `taste.mjs` (320, 390, 1440 wide, reduced motion) | 16 of 16 pass |

## A round

A level has 100 coins and one task, so a full round is 1050 by the arcade's count, just over its limit of 1000. A simulated
captain who also collects coins won First Patrol and Cold Layer in all 20 rounds each. Those rounds were worth 890 to 1050 and
took 112 and 185 seconds on average. People will usually get less. Waiting on any level gave no coins and no task.

Coins use their own random numbers, so the enemy does the same as in the original.

## Played in the browser

A script chose the moves and sent real mouse, key and touch events. A recorder stood in for `window.PlayToEarn`.

| Round | Result | Calls |
| --- | --- | --- |
| First Patrol, mouse, 1280x800 | Won in 2:09, 100 coins | 1 start, 100 coin, 1 task, 1 end |
| First Patrol, mouse, in a frame, three rounds | All won, 91, 100 and 100 coins | Matched the end screen each time |
| First Patrol, touch, 390x844 | Won in 6:30, 100 coins | 1 start, 100 coin, 1 task, 1 end |
| First Patrol, keyboard, 1280x800 | Lost in wave 1, 18 coins | 1 start, 18 coin, 1 end |
| Cold Layer, mouse, in a frame, without `PlayToEarn` | Played 110 seconds, not finished | None, no errors |
| Broken Ridge, fast-forwarded in the page | Won, 100 coins | 1 start, 100 coin, 1 task, 1 end |
| Long Night, fast-forwarded in the page | Five waves cleared, then left for the menu | 1 start, 100 coin, 1 task, 1 end |

- The first, third, fourth and fifth rounds were played before the last layout and color fixes. The three framed rounds and the
  fast-forwarded ones used the final build. The rules of the game did not change in between.
- `task` always came before `end`. Restart from pause, R right after a loss, the next level and leaving for the menu each gave
  one `end` for one `start`. The first screen gave no calls.
- No console errors and no requests outside the site.
- One further framed round stopped at 22 coins and its script did not record why. The script probably clicked Pause while
  aiming at a ship behind it: a click there does pause the round, and Resume continues it. It did not happen again in nine more
  browser rounds, or in 900 simulated rounds of that level.
- **Sizes viewed:** 320x568, 390x844, 600x900, 740x360, 844x390, 667x375, 864x700, 1000x1000, 1152x1000, 1280x800, 1440x900.
  Also measured for overlap: 360x640, 1024x768, 390x700, 700x600. With a score of 123,450 and 100 coins the status panel touched no button.

## Better Interface review

| Domain | Status | Evidence |
| --- | --- | --- |
| Accessibility | Checked | Coins and tasks are text beside icons hidden from assistive tools. New numbers are not announced one by one. Coins stand still with reduced motion |
| Layout | Checked | Sizes above. Start is on the first screen at each of them |
| Writing | Checked | New labels and messages read in the source. "Coins" and "Tasks" everywhere |
| Typography | Checked | No new sizes except a 68px title on phones held sideways |
| Colors | Checked | Contrast measured, below |
| UI | Checked | Panel, pause window, end screens and notices viewed. Forced colors not viewed |

### Contrast

Lowest ratio, sampled from the canvas behind the text at 320, 390, 740, 864, 1280 and 1440 wide.

| Text | Lowest ratio |
| --- | --- |
| "Based on Sub below" | 5.52 |
| Intro sentences | 6.01 |
| "Choose a level", on its strip | 10.98 |

### Findings, all fixed

| Severity | Where | Finding | Fix |
| --- | --- | --- | --- |
| High | `src/styles.css` `.hud-buttons` | At 320 wide the wider status panel pushed Pause off the screen | The two buttons stand above each other under 36rem |
| High | `src/styles.css` `.title` | At 740x360 Start was below the first screen | Smaller title on phones held sideways |
| Medium | `src/styles.css` `.levels legend` | The wave line ran behind "Choose a level", contrast 1.37 | A dark strip behind it |
| Medium | `src/game/render.ts` `drawMenu` | The submarine covered the last letter of the longer title | It keeps clear of the measured word |
| Medium | `src/styles.css` `.title` | The "y" ran into the word below | More line height |
| Medium | `src/styles.css` `.notice` | Notices lay over the status panel on phones held sideways | One row of gauges, or a lower notice |
| Low | `src/game/looks.ts` `coinDark` | Coins had a weak edge on bright water | Darker rim |

## Not checked

- The arcade itself. Only a recorder with the same four functions was used.
- Real phones, Safari, Firefox, a screen reader session, and native 200% zoom.
- Sound was not listened to.
- Frame rate on real graphics hardware.
- `og:image` is a relative address, because the site's final address is not known. Some link previews need a full one.

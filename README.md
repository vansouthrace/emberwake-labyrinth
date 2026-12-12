# Emberwake Labyrinth

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/vansouthrace/emberwake-labyrinth/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/vansouthrace/emberwake-labyrinth/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

A lantern-lit maze game built for the make.fun bounty
[Make the best maze game](https://make.fun/bounty/best-maze-game-20261212-1200).

You are the last lamp-keeper of a sunken vault. Carry your ember lantern through
flooded stone corridors, hunt down brass keys for the barred gates, pocket the
tide-gems hidden in dead ends, dodge the time-stealing wisps that patrol the
deep halls, and reach the golden Tide Door before your run gets too expensive.
Every corridor you walk is inked onto your parchment map, so the vault slowly
reveals itself as you explore.

## How to play

- **Move:** arrow keys or WASD (hold to keep walking), or click any corridor
  and the lamp-keeper pathfinds there; hovering previews the route.
- **Goal:** reach the golden Tide Door. Barred gates need a brass key each —
  keys hide in side passages, so detours are mandatory, not optional.
- **Tide-gems** in dead ends are worth score. **Spike grates** add 5 seconds
  to your clock. **Wisps** patrol the halls; touching one costs 10 seconds and
  knocks you back.
- **Run HUD:** elapsed time, move count, gems, keys, score, and a compass
  needle that always points toward the Tide Door.
- **Levels:** each vault is bigger than the last, with more gates, traps and
  wisps. Finish a vault to unlock the next; stars reward fast, lean routes.
- **Difficulties:** Story, Standard and Brutal change maze size, loops, trap
  density and wisp speed.
- **Keys:** `P` pause, `R` restart vault, `M` mute, `Enter` confirm.

## Run it

Static files, no build step, no network. Serve the `game/` folder with any
static server and open it in desktop Chrome:

```sh
python3 -m http.server 8080 --directory game
# then open http://localhost:8080
```

Optional URL parameters: `?seed=1234` for a deterministic vault (same seed,
same labyrinth, every time), `?level=3` to start deeper, `?diff=story|standard|brutal`,
and screenshot states `?shot=title|play|deep|win` that stage real game states
for the renders in `screenshots/`.

## Why it plays well

- **Detours are mandatory:** barred gates sit on the true route and their keys
  hide in dead-end side passages, so the shortest line is never the whole run.
- **The map is earned:** halls start as blank parchment and ink in around your
  lantern, while the compass needle keeps the Tide Door findable.
- **Wrong turns cost:** the clock and move counter never stop, spike grates add
  5 seconds, and wisps patrolling the true route steal 10 on touch.
- **Two ways to walk:** hold WASD/arrows for direct control, or hover to preview
  a dotted route and click to pathfind there.

## Layout

- `game/index.html` — page shell, HUD, overlays, styling
- `game/src/rng.js` — seeded random generator
- `game/src/maze-gen.js` — vault generation, keys/gates/gems/traps placement, pathfinding
- `game/src/sound.js` — WebAudio effects and ambient drone, no audio files
- `game/src/render.js` — canvas rendering: stone, lantern light, fog, minimap
- `game/src/game.js` — state, input (keyboard + mouse), timer, scoring, levels
- `main.ts` — copies `game/` + `screenshots/` to `/output` and writes `dossier.json`
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged
- `screenshots/` — real browser renders of the game

## License

MIT — see [LICENSE](LICENSE).

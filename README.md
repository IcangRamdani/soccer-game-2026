# Pitch Fever

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/IcangRamdani/soccer-game-2026/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/IcangRamdani/soccer-game-2026/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

A fast, family-friendly 2D top-down 5v5 arcade soccer game built with HTML5 Canvas, vanilla ES modules, and synthesized WebAudio (zero external assets or network requests).

Entry for the make.fun bounty: https://make.fun/bounty/best-soccer-game-20261207-1600

## Features

- **5v5 Matchplay**: Crimson FC (Red) vs Azure Utd (Blue) with distinct numbered kits and reactive diving goalkeepers.
- **Full Stadium & Pitch**: Marked touchlines, halfway line, centre circle, penalty boxes, 6-yard goal areas, penalty spots/arcs, corner arcs, mowed stripes, perimeter boards, and rippling goal nets.
- **Tactical Controls & Physics**: Auto-switch to the nearest player, WASD/Arrows movement, Shift sprint with stamina drain and recovery, Space/X lead passing with visual passing-lane preview (or tackle on defense), and Z hold-to-charge rising shots with 2.5D arc, ground shadow separation, velocity trail, and post bounces.
- **5v5 AI & Atmosphere**: Teammates make supporting runs while opponents press, mark, and track back. Animated stadium stands react to danger and erupt with confetti, screen shake, goal banners, and WebAudio whistle/kick/cheer effects.
- **Match Flow**: 2-minute clock or first to 3 goals, kickoff resets after every goal, pause (`P`), mute (`M`), and full-time result screen with match stats and Play Again.

## Run Locally

```bash
node serve.ts
# Open http://localhost:8080
```

Build the submission dossier locally:

```bash
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Project Structure

- `game/index.html`, `game/style.css` — Page shell and menu/pause/result overlays
- `game/src/pitch.js` — Pitch geometry, markings, goalposts, and bounds
- `game/src/physics.js` — 2.5D ball physics, friction, loft/bounce, post collisions, and goal detection
- `game/src/players.js` — 5v5 rosters, formations, stamina, dribbling, lead passes, shots, and auto-switching
- `game/src/ai.js` — Pressing, marking, off-ball runs, passing/shooting, and diving goalkeeper AI
- `game/src/input.js` — Keyboard controls, shot charging, pause, and mute
- `game/src/crowd.js` — Animated stadium crowd, confetti, particles, net ripple, screen shake, and banners
- `game/src/audio.js` — Procedural WebAudio referee whistles, kicks, post clangs, saves, and crowd cheers
- `game/src/render.js` — Day-match stadium, pitch, player, ball, scoreboard, and FX canvas renderer
- `game/src/main.js` — Match state machine, clock, stats tracking, and fixed-step game loop
- `screenshots/` — Live browser captures (`1-cover.jpg` through `4-result.jpg`)
- `main.ts`, `vendor/makefun-game.ts` — Deterministic submission dossier entrypoint

# Pitch Fever: Winter Cup — tournament, penalties & through-balls, first to 3

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/IcangRamdani/soccer-game-2026/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/IcangRamdani/soccer-game-2026/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

A fast, floodlit night-match 2D top-down 5v5 arcade soccer game built with HTML5 Canvas, vanilla ES modules, and synthesized WebAudio (zero external assets or network requests).

Entry for the make.fun bounty: https://make.fun/bounty/best-soccer-game-20261207-1600

## Features

- **Night-Match Winter Cup Atmosphere**: Four corner floodlight towers with volumetric beams, subtle falling winter snow, animated club-colored stadium crowd, perimeter LED boards, and 8 original clubs with distinct kit patterns (vertical stripes, solid chevrons, hoops, sash, and halves) led by Redcrest FC vs Glacier Utd.
- **Through-Balls with Visible Lane**: Press `C` or `E` to thread a lead pass into open space ahead of a sprinting teammate, complete with an animated cyan through-ball lane preview, open-space reticle, and runner sprint boost.
- **8-Team Winter Cup Tournament**: Play through a full Quarter-Final → Semi-Final → Winter Cup Final knockout bracket from the menu, tracking scores, penalty tie-breakers, and advancing to lift the trophy.
- **Interactive Penalty Shootout**: Best-of-5 (+ sudden death) penalty shootouts available directly from the menu or automatically triggered after a draw at full time, featuring an aim target reticle, power bar, and interactive goalkeeping dive zones.
- **Set Pieces (Corners & Free Kicks)**: Defender/keeper deflections over the endline award Corner Kicks and heavy attacking-half fouls award Direct Free Kicks complete with a 2-player defensive wall, spray line, and steerable curved delivery arc.
- **Tactical 5v5 Matchplay & Physics**: Auto-switch to the nearest player, WASD/Arrows movement, Shift sprint with stamina, `X`/`Space` lead passes/tackles, `Z` hold-to-charge rising shots with 2.5D arc, diving goalkeepers, post bounces, rippling nets, pause (`P`), mute (`M`), and full-time stats.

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

- `game/index.html`, `game/style.css` — Page shell and menu, tournament bracket, pause, and result overlays
- `game/src/pitch.js` — Pitch geometry, markings, goalposts, and bounds
- `game/src/physics.js` — 2.5D ball physics, friction, loft/bounce, post collisions, corners, and goal detection
- `game/src/players.js` — 5v5 rosters, formations, stamina, dribbling, lead passes, through-balls, shots, and fouls
- `game/src/ai.js` — Pitch-wide tactical spacing, through-ball runs, pressing, marking, and diving goalkeeper AI
- `game/src/tournament.js` — 8-club Winter Cup identities, kit patterns, knockout bracket, and round simulation
- `game/src/penalties.js` — Best-of-5 + sudden death penalty shootout state machine and keeper dives
- `game/src/setpieces.js` — Corner kicks and direct free kicks with defensive wall and steerable aim arc
- `game/src/input.js` — Keyboard controls, through-ball trigger, shot charging, pause, and mute
- `game/src/crowd.js` — Night-match stadium crowd, winter snow flecks, confetti, particles, net ripple, and banners
- `game/src/audio.js` — Procedural WebAudio referee whistles, kicks, post clangs, saves, and crowd cheers
- `game/src/render.js` — Floodlit night-match stadium, patterned kits, through-ball lanes, set-piece/penalty HUDs
- `game/src/main.js` — Match, tournament, shootout, and set-piece orchestrator and fixed-step loop
- `screenshots/` — Live browser captures (`1-cover.jpg` through `4-result.jpg`)
- `main.ts`, `vendor/makefun-game.ts` — Deterministic submission dossier entrypoint

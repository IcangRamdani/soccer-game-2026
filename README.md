# Pitch Fever: Winter Cup — 8 clubs, 3 formations, penalties, golden goal, 3 difficulties, first to 3

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/IcangRamdani/soccer-game-2026/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/IcangRamdani/soccer-game-2026/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

A fast, floodlit night-match 2D top-down 5v5 arcade soccer game built with HTML5 Canvas, vanilla ES modules, and synthesized WebAudio (zero external assets or network requests).

Entry for the make.fun bounty: https://make.fun/bounty/best-soccer-game-20261207-1600

## Features

- **11-Player Named Squads (8 Clubs)**: Every Winter Cup club carries a full 11-player original squad (#1–11 across GK/DEF/MID/FWD) viewable on the Team Sheet screen, with 5v5 starters drawn from the squad and live player names displayed in the active HUD chip (`YOU: R. Calder #9`), goal banners, and full-time scorers list.
- **Winter Snow & Wind Gust Physics**: Floodlit `-2C` night matches with falling snow, accumulating pitch-edge snow drifts, a live weather & wind direction HUD, and periodic `WIND GUST!` surges that slant the snow and push free/airborne balls laterally in `physics.js`.
- **Club & Formation Selection (`4-4-2`, `4-3-3`, `3-5-2`)**: Pick any of the 8 Winter Cup clubs and choose between `4-4-2` Balanced, `4-3-3` Attacking, and `3-5-2` Midfield shapes — changing 5v5 starter selection, home positions, and AI runs on the pitch and on the 8-team knockout bracket screen.
- **Instant Goal Replays**: A 10 Hz ring buffer records live match frames and automatically plays a ~3 s broadcast goal replay (`REPLAY` tag, scorer caption, progress bar, skippable via key/click) after every goal without altering the match clock or score.
- **Complete Winter Cup v2 Suite Intact**: 8-team Quarter-Final → Semi-Final → Final knockout bracket, Golden Goal sudden death, Best-of-5 (+ sudden death) Penalty Shootout, through-balls with visible dashed lane & Tactical Radar mini-map, Amateur/Pro/World Class difficulty, corners & direct free kicks, stamina, diving keepers, and crowd/confetti.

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

- `game/index.html`, `game/style.css` — Page shell and menu, club/formation select, 11-player team sheet, tournament bracket, pause, and result overlays
- `game/src/names.js` — 11-player squads for all 8 clubs and 5v5 formation mappings (`4-4-2`, `4-3-3`, `3-5-2`)
- `game/src/weather.js` — `SNOW -2C` weather state, wind indicator, periodic gusts, real ball wind force, and edge snow drifts
- `game/src/replay.js` — 10 Hz ring buffer, smooth goal replay interpolation, and broadcast `REPLAY` overlay
- `game/src/pitch.js` — Pitch geometry, markings, goalposts, and bounds
- `game/src/physics.js` — 2.5D ball physics with wind force integration, loft/bounce, post collisions, corners, and goal detection
- `game/src/players.js` — 5v5 squad instantiation, formations, stamina, dribbling, lead passes, through-balls, shots, and fouls
- `game/src/ai.js` — Formation-aware 5v5 AI with Amateur/Pro/World Class scaling and diving goalkeepers
- `game/src/radar.js` — Tactical corner radar mini-map and open through-ball lane ticker
- `game/src/tournament.js` — 8-club Winter Cup identities, kit patterns, knockout bracket, and round simulation
- `game/src/penalties.js` — Best-of-5 + sudden death penalty shootout state machine and keeper dives
- `game/src/setpieces.js` — Corner kicks and direct free kicks with defensive wall and steerable aim arc
- `game/src/input.js` — Keyboard controls, replay skip consumption, through-ball trigger, shot charging, pause, and mute
- `game/src/crowd.js` — Night-match stadium crowd, wind-slanted snow, confetti, particles, net ripple, and banners
- `game/src/audio.js` — Procedural WebAudio referee whistles, kicks, post clangs, saves, and crowd cheers
- `game/src/render.js` — Floodlit night-match stadium, active player chip, weather/replay overlays, kits, and scoreboard
- `game/src/main.js` — Match, replay, weather, tournament, shootout, and set-piece orchestrator and fixed-step loop
- `screenshots/` — Live browser captures (`1-cover.jpg` through `4-result.jpg`)
- `main.ts`, `vendor/makefun-game.ts` — Deterministic submission dossier entrypoint

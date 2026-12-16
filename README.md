# Dota Statusline

A Dota 2 themed pixel-art animation for Claude Code. Two heroes (Axe and Necrophos so far) walk along a lane between the Radiant and Dire ancients, kill each other in a chain, and react to what Claude is doing through Claude Code hooks. It is drawn in a terminal with half-block truecolor characters. This is a personal fan project: the sprites are hand-built fan pixel art, not Valve assets, and the project is not meant for distribution.

## What it looks like

- Radiant marble-temple ancient on the left, Dire spiked-fortress ancient on the right, with a tower in front of each. Creeps wear each tower down over 16 s, it collapses to rubble and regrows (24 s cycle).
- Kill chain, 16 s cycle: one hero walks in, the other strikes, the first buckles, lies down and fades, and the killer walks off and becomes the next walker.
- When Claude is idle, the two heroes stand in place and trade harmless bolts.
- When Claude needs a permission, the chain freezes and a blinking "?" bubble appears.

## Requirements

- Windows. The installer is a Windows program and the paths assume `%USERPROFILE%\.claude`.
- Node.js 18 or newer on PATH (the pane and the hooks run with `node`).
- A terminal with 24-bit colour that is at least 26 rows tall and 90 columns wide. It was developed in an Antigravity integrated terminal (a VS Code fork). A VS Code terminal should behave the same. If the terminal is shorter than 26 rows the pane prints "make this panel taller".
- To build the installer: the C# compiler `csc.exe` that ships with Windows (.NET Framework 4). No SDK is needed.

## Build the installer

```
updator\build.cmd
```

This writes `bin\updator.exe`. The `bin\` folder is gitignored.

## Install, update, uninstall

```
bin\updator.exe install
bin\updator.exe update
bin\updator.exe uninstall
```

Options: `--dry-run` (show what would change, write nothing), `--src <project folder>` (default: found by walking up from the exe), `--home <user folder>` (default: your user profile, useful for testing).

What it does:
- install and update do the same work. They copy `src\pane.js` and `src\hook.js` to `~\.claude\dota\` and mirror `sprites\` into `~\.claude\dota\sprites\`, deleting stale files there. Run `update` after you change anything in `src\` or `sprites\`.
- They add six hook entries to `~\.claude\settings.json`. Only entries whose command contains `dota/hook.js` are treated as the tool's own; other hooks are left alone and the tool's entries are replaced on every run.
- Before every change to `settings.json` it writes a backup named `settings.json.bak-dota-<timestamp>` next to it. If `settings.json` cannot be parsed as a JSON object, the tool stops and does not touch it.
- uninstall removes only its own hook entries and deletes `~\.claude\dota`. Backups are kept.
- It does not set a `statusLine`; there is no statusline mode yet.

## Run the pane

In a terminal that is at least 26 rows tall:

```
node "%USERPROFILE%\.claude\dota\pane.js"
```

The pane loads sprites from a `sprites\` folder next to `pane.js`, so running `src\pane.js` straight from a checkout does not work; use the installed copy. Press Ctrl+C to quit; the terminal is restored.

Environment variables for testing:
- `DOTA_STATE=working|tool|permission|idle` forces a state regardless of the state file.
- `DOTA_FPS=<n>` forces a fixed frame rate instead of the adaptive one.
- `DOTA_SECS=<n>` quits after n seconds.
- `DOTA_DUMP=<file.html>` writes the last frame as an HTML canvas on exit.
- `DOTA_SIM=1` headless mode with no alternate screen, used for CPU measurement.

## How hooks map to states

`hook.js <state>` writes `"<state> <epoch>"` to `~\.claude\dota\state`, atomically, and always exits 0. The pane reads that file every 300 ms.

| Claude Code event | State | Scene |
|---|---|---|
| UserPromptSubmit | working | kill chain advances, 30 fps |
| PostToolUse | working | same |
| PreToolUse | tool | same, with spark effects, 30 fps |
| PermissionRequest | permission | chain frozen, blinking "?" bubble, 8 fps |
| Notification (permission_prompt) | permission | same |
| Stop | idle | heroes trade bolts in place, 5 fps |

If the state file is missing the pane shows idle.

## Regenerate the sprites

The frames in `sprites\` are generated, not drawn by hand pixel by pixel.

```
node gen\heroes.js               # rewrites sprites\<hero>\*.txt and palette.json
node gen\sheet.js sheet.html     # HTML contact sheet of every frame of every hero
```

`gen\rig.js` is the renderer (shaded ellipses, tapered capsules, polygons, five-step colour ramps, selective outline, one global colour-to-letter palette). `gen\heroes.js` holds each hero's pose numbers. Each frame file is a text grid with one palette letter per pixel and `.` for transparent; the frames per hero are `idle`, `walkA`, `walkB`, `atk1`, `atk2`, `die1`, `die2`. Valve portraits used for colour and gear reference are kept in `assets-src\`, which is gitignored and must never be committed.

## Repository layout

```
src/pane.js         the pane (scene, simulation, renderer)
src/hook.js         hook writer
sprites/            generated hero frames and palettes
gen/                sprite generator, contact sheet, grid preview, terminal probe
updator/            installer source and build.cmd
docs/superpowers/   design spec and step 1 build plan
bin/                built updator.exe (gitignored)
assets-src/         reference images (gitignored)
```

## Performance

The pane writes only the terminal cells that changed, caches the static background, and replays a pre-rendered 24 s loop of the environment (towers, creeps, crystals). Frame rate adapts to the state: 30 fps while working or running a tool, 8 while waiting for permission, 5 while idle. Measured on a 12-thread machine at 130 columns, counting only this project's process: about 0.22 to 0.26% of the whole PC while working, 0.21% in tool, 0.13% in permission and idle. The original target was 0.1%; the owner accepted about 0.22% while working. Setting `DOTA_FPS=15` lowers it. The terminal's own drawing cost is not included.

## Limitations

- Only two heroes, Axe and Necrophos. Heroes do not use their abilities yet; the kill chain is a basic strike with a coloured bolt. Ability and item effects (Blink Dagger, Eul's Scepter and others) are planned.
- The pane is the only view. Claude Code's chat panel in Antigravity does not show a `statusLine` (hooks do fire from it), and a statusline mode for the `claude` CLI is not built.
- Windows only. The installer is a Windows exe and the hook command is registered as `node "<path>"`.
- The pane needs at least 26 rows and 90 columns. Width is capped at 240 columns.
- Working-state CPU is above the original 0.1% target (see Performance).
- Only the four states above exist. Camel-style states (finished, error, rate limit) are not built.
- The installer's final message still says "18+ rows"; the real requirement is 26.
- There are no automated tests. Checked by running the pane and measuring by hand.
- The sprites are personal fan art. Do not redistribute the project with Valve's reference images.

## Design documents

- `docs/superpowers/specs/2026-12-15-dota-statusline-design.md`
- `docs/superpowers/plans/2026-12-15-dota-statusline-step1-plan.md`

# Dota Statusline: design

Status: draft for approval. Nothing is built yet.

## Intent

A pixel-art Dota 2 scene for Claude Code, in the spirit of https://github.com/MichaelHakkinen/camel-statusline (the owner's own project; use it as the architectural reference). Dota heroes walk left to right along a colorful lane while creeps fight in the background. Heroes kill each other with their real abilities in a chain: Axe walks, Necrophos kills Axe, Necrophos walks, the next hero kills him, repeat. The scene reacts to what Claude is doing, as camel does. It is a personal fan project for the owner only.

## Goals

1. Statusline view under Claude's prompt, redrawn by Claude Code at 1 fps (`refreshInterval: 1`).
2. Smooth view at 30 fps in a second terminal pane. Same art, same scene logic.
3. Every Dota 2 hero eventually, with walk, idle, attack, death and every ability animated, plus items (Blink Dagger, Eul's Scepter and others). All hand-drawn pixel art, delivered in steps.
4. Total CPU under 0.4% of the whole PC in Task Manager (12 threads, so about 4.8% of one core), for the statusline and the pane together. Measured, not estimated.
5. Looks like the real game: art is based on official Dota 2 reference images.

## Non-goals

- No distribution, no sale. Not a public product.
- No mouse interaction. A statusline cannot take clicks. "Interactive" means reacting to Claude through hooks.
- No auto-generated final art. Pipeline tools help, but a human-quality pass is required per frame.
- Not all heroes in v1.

## Anti-goals

- A version that is pretty but breaks the CPU budget.
- Committing Valve's reference images to git.
- A statusline that wraps, flickers, or leaves artifacts at the edge of the window.

## Constraints (measured on the owner's machine, Windows 11, 12 threads)

- Tools present: node, perl (Git Bash), bash, python. No Go, Rust, or C compiler.
- CPU per process launch: perl about 21 ms, bash about 23 ms, node about 45 ms, small .NET exe about 35 ms. Timing resolution is coarse, roughly ±15 ms.
- Floor for the statusline: launching a process costs about 21 ms. At 1 redraw per second that is about 2.3% of one core, about 0.2% of the whole PC. A larger `refreshInterval` lowers it.
- Claude Code reruns the statusline command on new messages and, with `refreshInterval` (minimum 1 second), on a timer. Output is shown only after exit code 0. Updates are debounced at 300 ms. A running script is cancelled when a new update fires. ANSI colors and multiple lines work. Keep the line at least 4 columns narrower than `COLUMNS`.
- The statusline cannot animate faster than its redraw rate, so 30 fps needs the separate pane.
- Terminal needs 24-bit color (Windows Terminal, Git Bash mintty).
- Not measured: the terminal app's own drawing CPU.

## Decisions made with the owner

- Hero height: 32 px (16 terminal rows, half-block `▀`, truecolor). Total scene height 18 rows, the same as camel (owner's decision, 2026-12-15): 16 hero rows, 1 ground row, 1 label row. Background lane and creeps are drawn behind the hero inside those rows, with no separate sky rows. The owner's Antigravity terminal showed all 26 probe rows, so height is not a constraint; 18 is chosen to match camel and to keep the CPU and screen cost low.
- Rendering: half-block pixels, as camel does.
- Scene: colorful lane, creeps fighting in the background, heroes fighting.
- Reaction to Claude via hooks, as camel does:
  - working: the kill chain advances, heroes walk and fight;
  - tool running: current hero casts an ability;
  - permission needed: hero stops, "?" bubble;
  - idle: skirmish plays in place;
  - finished and other states: owner's judgment during build, following camel's table.
- Step 1 scope: engine, lane background with creeps, idle mode, hooks, installer, Axe and Necrophos fully drawn with all of their abilities. Then CPU measurement. Then heroes in batches of about 10, with items such as Blink and Eul's early.
- Definition of done for step 1:
  1. the install script sets it up and the statusline shows the scene;
  2. Axe and Necrophos play the full kill chain using every one of their abilities;
  3. hooks drive the four states;
  4. measured CPU is under 0.4% of the whole PC for both views.
- Official Dota art is allowed as reference, for personal use only. It is stored in `assets-src/`, which is gitignored. Only the hand-drawn pixel grids are committed.
- Repository: this folder, `origin` is `https://github.com/MichaelHakkinen/dota-statusline.git`. Nothing is pushed until the owner says so. Layout: `sprites/` (pixel grids), `gen/` (build and measurement scripts), `docs/` (specs), installer and uninstaller for `~/.claude`.

## Builder's calls (owner has not agreed to these; they may overrule)

- Language: perl for the statusline hot path and the pane, in one program. Measured launch cost is about equal to bash and it removes the bash-to-perl hop. Camel's bash fast path (cached frame files read with builtins) is the reference design. Fall back to following camel exactly if perl proves slower in measurement.
- Frame cache: pre-render each frame of the animation cycle once to a cache file, then replay it, as camel does.
- Art authoring: each frame is a text pixel grid (one letter per palette color, 32 rows) in a data file, with one palette per hero. A build script packs grids into render-ready data.
- Reference pipeline: a script downloads or ingests official images into `assets-src/`, downsamples them to 32 px with a palette fit, and writes a draft grid to edit by hand. Official art is portraits and renders, not walk cycles, so poses are drawn by hand.

## Owner's answers after the builder check

- CPU budget: the statusline must pass 0.4% of the whole PC. Counted: our own processes only (perl, bash, state writes). The terminal's drawing cost and Claude Code's own cost are not measured. The pane aims for 30 fps and lowers its fps until it fits the budget; it is not allowed to break the budget.
- Step-1 ability scope for Axe and Necrophos: base abilities and ultimate as of the current patch, plus walk, idle, attack and death frames. Aghanim's Scepter and Shard upgrades and talents come in later batches. A kill may use any one of the killer's abilities, and every ability must appear in the chain over time.

## CPU budget change (owner, 2026-12-15, replaces every earlier "0.4%")

The ceiling is now **0.1% of the whole PC** in Task Manager terms: 1.2% of one core on the owner's 12 threads. Counted: our own processes only (the pane player, any statusline launches, hook launches). Not counted: the terminal's drawing cost and Claude Code's own cost.

Consequences, from measurements on the owner's machine:
- A process launch costs about 21 ms of CPU. The statusline mode fits only at `refreshInterval` of 3 s or more (about 0.06%); at 1 s it costs about 0.2% and breaks the budget. The owner runs the chat panel, which is not expected to show the statusline, so the pane is the main view and the statusline mode is secondary.
- The pane's worst case (every cell redrawn every frame) measured 0.39% at 100 columns and 30 fps, over the new budget. The engine must send only changed cells, skip repeated colour codes, and replay cached frames. The pane lowers its fps until the measured total is under 0.1%, and runs at a few fps while Claude is idle. A pane that cannot meet 0.1% at any reasonable fps is reported to the owner, not shipped quietly.
- Step-1 done criterion 4 now reads: measured CPU under 0.1% of the whole PC for the pane (working and idle) and for the statusline at its chosen refresh interval.

## Installer (owner, 2026-12-15)

One tool, `updator.exe`, with `install`, `update` and `uninstall` subcommands, replaces the separate `install.sh` and `uninstall.sh`. Built from C# source with the .NET Framework compiler that ships with Windows; the built exe is gitignored (`bin/`). Hero art: the heroes are original characters drawn for this project, built around each role and its abilities (builder's call, replaces the earlier "official art as reference" note).

## Owner's environment (added after approval, 2026-12-15)

- The owner runs Claude Code as the chat panel inside the Antigravity IDE (a VS Code fork), on Windows. The docs do not say the chat panel shows a `statusLine`, so it is assumed not to. Hooks are shared with the CLI and are assumed to fire from the chat panel (to be verified in Phase 0).
- Main view: the 30 fps pane running in an Antigravity integrated terminal (xterm.js, truecolor). The statusline mode is kept as a secondary view for anyone running the `claude` CLI in a terminal. Both use the same engine.
- Layout: the scene width scales to the terminal width, as camel does (minus a small margin). The height is fixed (18 rows), so the terminal panel must be at least that tall. If it is shorter, the pane shows a one-line "make this panel taller" message and does not draw a broken scene.
- Antigravity's own drawing cost (Electron renderer) is outside the 0.4% measurement, like any terminal's.

## Builder-check answers (builder's calls, marked as such)

- Scene state: a deterministic function of the clock plus a small hook-written state file per session, as camel does. No daemon. The pane and the statusline run the same engine and read the same state file, so they show the same scene at the same moment. A run cancelled mid-write must not corrupt state: write to a temp file, then rename.
- The statusline at 1 fps is one frame per second and looks jumpy. That is accepted. The pane is the smooth view.
- Height: camel's statusline is 18 rows and works. The scene is now 18 rows, the same as camel, so the statusline mode has a known-working height. The owner's Antigravity terminal shows at least 26 rows, so the pane fits. Scene width follows `COLUMNS`, minus the 6-column margin camel uses.
- Install target: Git Bash on Windows, as camel supports. The installer backs up `~/.claude/settings.json`, merges its own `statusLine` and hooks, and keeps the owner's other hooks. Camel is not installed on this machine and no `statusLine` is set, so nothing conflicts today.
- Camel repo: cloned locally for reading. Camel's hook-to-state table, frame cache and fast path are the reference. For "finished" and other states, follow camel's table with Dota actions (finished: hero stands victorious or sits at the fountain; error: hero stunned; rate limit: hero rests at the fountain).
- "Four states" in the done criteria means working, tool running, permission needed and idle. The other states follow camel but are not part of step-1 acceptance.
- Reference art source: the Dota 2 wiki and Valve's public image servers are assumed fetchable by the pipeline. If a fetch fails, the owner is asked to drop images into `assets-src/`. The pipeline script is part of step 1.

## Left to the builder

- Exact lane artwork, creep designs, color palette, and effects shapes.
- Exact animation timings, kill-chain pacing, hero order in the chain, ability pick order.
- Hook event mapping details, state file format, installer details.
- How to compare the pane's cost against the budget, and what to cut if it does not fit.

## Open risks

- 30 fps with a busy battlefield may break the budget, since most rows change every frame. Mitigation: send only changed rows, cache frames, cap the frame rate, or lower the pane's fps. The statusline must meet the budget. The pane lowers its fps until it does. Step 1 exists to test this.
- Windows process startup is slow, so the statusline floor is about 0.2% of the whole PC at 1 fps. Stays within 0.4%.
- Scale: about 125 heroes and 500+ abilities is thousands of hand-drawn frames, so delivery is in batches over a long time.

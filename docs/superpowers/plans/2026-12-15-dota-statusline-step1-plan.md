# Dota Statusline, step 1: build plan

Spec: `docs/superpowers/specs/2026-12-15-dota-statusline-design.md` (approved 2026-12-15).
Reference implementation to read before each phase: a local clone of `MichaelHakkinen/camel-statusline` (clone it into the scratchpad or `assets-src/camel/`; do not commit it).

Step 1 is done when all four hold (from the spec):
1. `bash install.sh` sets it up and the statusline shows the scene.
2. Axe and Necrophos play the full kill chain using every base ability and ultimate of theirs.
3. Hooks drive the four states: working, tool running, permission needed, idle.
4. Measured CPU is under 0.1% of the whole PC (1.2% of one core) for the pane, working and idle, and for the statusline at a refresh interval of 3 s or more. The pane lowers its fps until it fits. See the spec's "CPU budget change".

Rule for every task: stop at the end of each phase, show the owner the result (terminal screenshot or measurement), and wait before the next phase. No push to GitHub without the owner saying so.

## Repository layout

```
sprites/<hero>/<frame>.txt     hand-drawn 32-row pixel grids, one palette letter per pixel
sprites/<hero>/palette.txt     palette per hero
sprites/world/                 lane tiles, creeps, effects, bubbles
gen/                           build, reference-fetch, measure scripts
src/dota.pl                    the single program: statusline mode and pane mode
src/hook.sh                    tiny hook writer (state file)
install.sh / uninstall.sh
docs/
assets-src/                    gitignored: official reference images, camel clone
```

## Phase 0: verify the unknowns (no product code)

Throwaway scripts only, kept in the scratchpad.

- 0.1 Height and rendering in the owner's environment. The owner uses the Claude chat panel in Antigravity, so the main view is a pane in an integrated terminal. The owner runs a probe (`phase0/probe.pl`, 26 numbered rows) in an Antigravity terminal and reports how many rows and columns fit, and whether the half-block colors render correctly. Separately, optionally, install a temporary `statusLine` to see whether the chat panel shows it at all (expected: no). Output: the real usable row count. If a 22-row scene does not fit in a normal panel size, stop and ask the owner to choose a smaller sprite height before going on.
- 0.1b Hooks check: install a temporary hook that appends a line to a file, and confirm it fires from the chat panel for UserPromptSubmit, PreToolUse and Stop. Remove it afterwards.
- 0.2 Runtime check: confirm the command runs under Git Bash with `perl` and `bash` on PATH. Time a perl script that reads one cache file and prints 22 rows of truecolor. Record CPU per launch with the PowerShell measurement used earlier.
- 0.3 Pane check: perl writing a full 22-row frame to Windows Terminal at 30 fps. Record our process CPU. This is the first estimate of whether 30 fps fits.

Exit: a short results note appended to the spec's Open risks section, and the owner confirms the height.

## Phase 1: reference art pipeline

- 1.1 `gen/fetch_refs.*`: fetch Axe and Necrophos reference images (portraits and ability icons) from the Dota 2 wiki or Valve's public image servers into `assets-src/`. If a fetch fails, ask the owner to place images there.
- 1.2 `gen/draft_grid.*`: downsample a reference image to 32 px tall and fit it to a per-hero palette of at most 24 colors, writing a draft grid to `sprites/<hero>/draft.txt` for hand editing.
- 1.3 Preview tool (kept from the earlier spike idea): render any grid file to the terminal and to an HTML page, side by side with the reference.

Exit: Axe and Necrophos each have a palette and a reviewed idle frame. Owner signs off on the look before animation work.

## Phase 2: the engine

Read camel's `camel-lib.sh`, `statusline.sh`, `camel-hook.sh` and `camel-player.pl` first.

- 2.1 Grid format and packer: `gen/pack.*` converts grids into render-ready cell data (half-block `▀`, fg top pixel, bg bottom pixel), so runtime does no parsing of text grids.
- 2.2 Scene model: a pure function of (time, state file) giving a list of sprites with positions and frame ids. Contents: lane, creeps, heroes, effects. The kill chain is a scripted sequence picked by a seeded sequence, so the statusline and the pane agree.
- 2.3 Renderer: composites the scene into rows, with a frame cache keyed by cycle phase, as camel does. Only changed rows are sent in pane mode.
- 2.4 Statusline mode: reads stdin JSON (session id, model), reads the state file, prints the cached frame. Honors `COLUMNS` minus the margin. Exits 0 always.
- 2.5 State file: written atomically (temp file, then rename). Fields: state name, timestamp, current chain index.
- 2.6 Pane mode: alternate screen, wrap off, absolute cursor positions, synchronized updates, 30 fps target with a settable lower cap.

Exit: a placeholder scene (colored boxes) animates in both modes at the right size. Measure CPU here, before any art exists, to catch engine problems early.

## Phase 3: the lane and creeps

- 3.1 Lane background: colorful ground, trees, a tower silhouette, with tiling that scrolls with the camera.
- 3.2 Creeps: Radiant and Dire melee and ranged creeps, each with walk and attack frames, fighting in the background in pairs.
- 3.3 Idle skirmish: a background loop of creeps (and later heroes) trading blows in place.

Exit: the lane and creeps run in both modes. Measure CPU.

## Phase 4: Axe

- 4.1 Frames: walk, idle, attack, death.
- 4.2 Abilities, one set of frames and effects each: Berserker's Call, Battle Hunger, Counter Helix, Culling Blade.
- 4.3 Verify each ability against the real game (references from phase 1) for color, shape, and timing.

## Phase 5: Necrophos

- 5.1 Frames: walk, idle, attack, death.
- 5.2 Abilities: Death Pulse, Ghost Shroud, Heartstopper Aura, Reaper's Scythe.
- 5.3 Verify against references.

Phases 4 and 5 may be delegated in parallel only if frame formats from phase 2 are frozen. Each frame still needs an owner-visible preview.

## Phase 6: kill chain and Claude reactions

- 6.1 Kill chain sequencer: Axe walks, Necrophos kills Axe with a randomly picked ability, Necrophos walks, a second slot kills him. With only two heroes the chain alternates Axe and Necrophos killing each other. Every ability must appear over time; the sequencer cycles abilities so none is skipped.
- 6.2 Hook writer `src/hook.sh`: maps hook events to state, following camel's table: working (UserPromptSubmit, PostToolUse), tool running (PreToolUse), permission needed (PermissionRequest and permission_prompt notification), idle (Stop). Extra states from camel get Dota actions but are not part of acceptance: finished (hero stands victorious or sits at the fountain), error (hero stunned), rate limit (hero rests at the fountain).
- 6.3 Scene behavior per state: working advances the chain, tool running makes the current hero cast an ability, permission needed freezes the hero with a "?" bubble, idle plays the in-place skirmish.

## Phase 7: install and measure

- 7.1 `updator.exe` (owner's request, replaces separate install and uninstall scripts): one Windows program with subcommands `install`, `update` and `uninstall`. Source in `tools/updator/Updator.cs`, built with the .NET Framework C# compiler already on this PC (`csc.exe`, no extra install) by `gen/build_updator.*` into `bin/updator.exe` (gitignored). It copies files to `~/.claude/dota/`, backs up `~/.claude/settings.json`, merges the `statusLine` (refresh interval 3 s or more) and hooks, keeps unrelated hooks, and replaces older dota hooks. `update` re-copies the files and re-merges the config without touching the owner's other settings. `uninstall` removes only what it added, using the backup and an ownership marker on its own hook entries.
- 7.2 Measurement script: samples our processes with Windows CPU time over several minutes in three conditions (statusline idle, statusline while Claude works, pane at its chosen fps). Reports percent of one core and percent of the whole PC (divide by 12 threads).
- 7.3 Tune: if the pane is over budget, lower its fps cap or send fewer rows until it fits. If the statusline is over, raise nothing without asking the owner. Record final numbers in the spec.
- 7.4 Demo script that cycles through every state, as camel's does.

Exit: all four step-1 criteria checked and shown to the owner with numbers and screenshots.

## Phase 8: hand-off for step 2

- 8.1 Write the batch recipe: how to add a hero (fetch refs, draft grid, palette, frames, abilities, verify) and the per-hero checklist.
- 8.2 Propose the first batch of about 10 heroes, with Blink Dagger and Eul's Scepter, and ask the owner to approve the list.

## Risks to watch while building

- Scene height is 18 rows (camel's height). Phase 0 confirmed the owner's Antigravity terminal shows 26 rows. Layout budget is tight: 16 hero rows + ground + label, so the lane and creeps must live behind the hero inside those rows.
- Pane over budget at 30 fps: caught in phase 2 with placeholders, before art is drawn.
- Drawing quality: a 32 px sprite cannot copy a portrait. Expect to redraw by hand and iterate with the owner at phase 1.
- Valve images must never reach git: `assets-src/` is gitignored. Check `git status` before every commit.

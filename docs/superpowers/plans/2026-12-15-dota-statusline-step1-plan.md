# Dota Statusline, step 1: build plan

Spec: `docs/superpowers/specs/2026-12-15-dota-statusline-design.md` (approved 2026-12-15, updated 2026-12-16 to match what was built).
Reference implementation to read before each phase: a local clone of `MichaelHakkinen/camel-statusline` (clone it into the scratchpad or `assets-src/camel/`; do not commit it).

## Status (2026-12-16)

Done:
- Phase 0, verify the unknowns. Antigravity shows 26 rows and truecolor half-blocks; the chat panel shows no statusLine; hooks fire from it.
- Phase 2, the engine, in the form of the pane (`src/pane.js`): pixel buffer, cell-level diff, cached static layer, pre-rendered 24 s environment loop, adaptive fps, hook-driven state.
- Phase 3, the lane and creeps: lane, hills, ancients (Radiant temple, Dire fortress), towers that wear down and regrow, creeps fighting, idle skirmish.
- Phase 7.1, the installer `updator.exe`.
- Hero art for Axe and Necrophos at 48 px: idle, walkA, walkB, atk1, atk2, die1, die2, from `gen/rig.js` and `gen/heroes.js`.
- Phase 6.2 and 6.3 for the four states (hook writer and scene behaviour for working, tool, permission, idle).

Partial:
- Phase 1, art pipeline. The hand-built shading renderer replaced the fetch, downsample and draft-grid idea. Reference portraits are fetched by hand into `assets-src/` for colour only. A contact sheet (`gen/sheet.js`) exists; the side by side comparison with the reference does not.
- Phases 4 and 5, Axe and Necrophos. Walk, idle, attack and death frames exist. The ability animations and effects do not.
- Phase 6.1, kill chain. The chain runs and alternates the two heroes with a basic strike and a bolt. It does not yet use their abilities.
- Phase 7.2 and 7.3, measurement and tuning. Numbers were measured by hand (see the spec's "CPU budget"); there is no committed measurement script. The owner accepted about 0.22% while working instead of the 0.1% ceiling.

Open:
- Phase 2.4, statusline mode (CLI), and any shared statusline path. Not built.
- Phase 7.4, a demo script that cycles every state. Only the env variables `DOTA_STATE`, `DOTA_FPS`, `DOTA_SECS`, `DOTA_DUMP` and `DOTA_SIM` exist for testing.
- Phase 8, hand-off for step 2.
- Ability and item effects (Blink Dagger, Eul's Scepter, all hero abilities), more heroes, camel-style extra states.

## Step 1 done criteria (revised)

1. `updator.exe install` sets up the pane and the hooks. Done.
2. Axe and Necrophos play the kill chain. Done for the chain with basic strike and bolt; using every base ability and ultimate is moved to the next step.
3. Hooks drive the four states: working, tool running, permission needed, idle. Done.
4. Measured pane CPU is recorded. The original ceiling was 0.1% of the whole PC (1.2% of one core). The pane measures about 0.22 to 0.26% working, 0.21% tool, 0.13% permission and idle at 130 columns. The owner accepted about 0.22% while working. See the spec's "CPU budget".

Rule for every task: stop at the end of each phase, show the owner the result (terminal screenshot or measurement), and wait before the next phase. No push to GitHub without the owner saying so.

## Repository layout

```
src/pane.js                    the pane: scene, simulation, renderer (deployed to ~/.claude/dota/pane.js)
src/hook.js                    tiny hook writer (state file)
sprites/<hero>/<frame>.txt     generated 48-row pixel grids, one palette letter per pixel
sprites/<hero>/palette.json    palette per hero
gen/rig.js                     shading renderer used to draw heroes
gen/heroes.js                  hero poses and frame generator
gen/sheet.js                   HTML contact sheet of all frames
gen/preview_grid.js            preview one grid file
gen/probe.js                   phase 0 terminal size and colour probe
updator/updator.cs, build.cmd  installer source and build script (output bin/updator.exe, gitignored)
docs/
assets-src/                    gitignored: Valve reference images for colour, camel clone
```

Earlier drafts listed `src/dota.pl`, `src/hook.sh`, `install.sh`, `uninstall.sh`, `sprites/world/` and `palette.txt`. None of these exist; the world art (lane, ancients, towers, creeps, bubble, bolts) is drawn in code inside `src/pane.js`.

## Phase 0: verify the unknowns (no product code) - DONE

Throwaway scripts only.

- 0.1 Height and rendering in the owner's environment. Result: the Antigravity integrated terminal shows all 26 probe rows (`gen/probe.js`, node version) with correct half-block colours, so the scene height is limited only by the choice of sprite size. The chat panel does not show a `statusLine`.
- 0.1b Hooks check. Result: hooks fire from the chat panel (verified).
- 0.2 Runtime check. Result: node is the runtime (the perl idea was dropped, see the spec).
- 0.3 Pane check: a full frame at 30 fps was measured and found over the original budget when every cell is redrawn, which led to the cell-level diff and the cached layers in phase 2.

Exit: results recorded in the spec; the owner confirmed the height, later raised from 32 px to 48 px.

## Phase 1: art pipeline - CHANGED, PARTIAL

The original phase (fetch official images, downsample them to a palette, hand edit the draft) was replaced by a generator. Official images are used only as colour and gear reference, kept in the gitignored `assets-src/`.

- 1.1 Reference portraits for Axe and Necrophos fetched by hand into `assets-src/`. Never committed.
- 1.2 `gen/rig.js` and `gen/heroes.js` generate the frames from pose numbers, with a global colour-to-letter palette allocator. Replaces `draft_grid`.
- 1.3 `gen/sheet.js <out.html>` and `gen/preview_grid.js` for review. A side by side view against the reference is not built.

Exit: Axe and Necrophos each have a palette and reviewed frames. Owner signs off on the look before animation work. Done for the current frames.

## Phase 2: the engine - DONE (as the pane)

Camel's `camel-lib.sh`, `statusline.sh`, `camel-hook.sh` and `camel-player.pl` were the reference.

- 2.1 Grid format: text grids loaded by the pane into per-frame pixel lists at start. No separate packer was needed; the earlier `gen/pack.*` step was dropped.
- 2.2 Scene model: a function of the clock and the state file, in `frame()`. The kill chain is a fixed 16 s sequence that alternates the heroes.
- 2.3 Renderer: RGB buffer to half-block cells, cell-level diff against the previous frame, synchronized updates.
- 2.4 Statusline mode: NOT BUILT.
- 2.5 State file: written atomically by `src/hook.js` ("<state> <epoch>"). The earlier idea of a chain index field was dropped.
- 2.6 Pane mode: alternate screen, wrap off, absolute cursor positions, synchronized updates, adaptive fps (working and tool 30, permission 8, idle 5).

Exit: measured CPU early, and the engine reworked until it was close to the budget.

## Phase 3: the lane and creeps - DONE

- 3.1 Lane background: sky gradient, two hill layers, grass edge and dirt lane. The ancients and towers sit at both ends.
- 3.2 Creeps: Radiant and Dire melee creeps, with a swing frame, fighting in front of the towers.
- 3.3 Idle skirmish: the two heroes trade harmless bolts in place.
- Beyond the original plan: Radiant marble-temple ancient and Dire spiked-fortress ancient with pulsing crystals; towers that wear down over 16 s, collapse to rubble, and regrow, on a 24 s cycle; a pre-rendered 24 s environment loop.

## Phase 4: Axe - PARTIAL

- 4.1 Frames: walk (two), idle, attack (two), death (two). Done, 48 px.
- 4.2 Abilities: Berserker's Call, Battle Hunger, Counter Helix, Culling Blade. DONE (`ABIL.axe` in `src/pane.js`).
- 4.3 Verify each ability against the real game for color, shape, and timing. Open.

## Phase 5: Necrophos - PARTIAL

- 5.1 Frames: as for Axe. Done. The sprite folder is `sprites/necrolyte` (the game's internal name).
- 5.2 Abilities: Death Pulse, Ghost Shroud, Heartstopper Aura, Reaper's Scythe. DONE (`ABIL.necrolyte`).
- 5.3 Verify against references. Open.

## Phase 6: kill chain and Claude reactions - PARTIAL

- 6.1 Kill chain sequencer: done for two heroes alternating with a basic strike and a coloured bolt. Done for the 32-hero roster (`sprites/roster.json`): each killer finishes the walker with one of its four abilities, and Blink Dagger and Eul's Scepter appear on some cycles.
- 6.2 Hook writer `src/hook.js`: UserPromptSubmit and PostToolUse give working, PreToolUse gives tool, PermissionRequest and Notification(permission_prompt) give permission, Stop gives idle. Done. Extra states from camel (finished, error, rate limit) are not built.
- 6.3 Scene behavior per state: working advances the chain, tool adds sparks (the hero does not yet cast an ability), permission freezes the chain with a blinking "?" bubble, idle plays the in-place skirmish. Done, including ability casting while a tool runs.

## Phase 7: install and measure - PARTIAL

- 7.1 `updator.exe`: DONE. Source `updator/updator.cs`, built by `updator\build.cmd` into `bin\updator.exe` (gitignored). It copies `pane.js`, `hook.js` and mirrors `sprites/` into `~/.claude/dota/`, merges only its own hook entries (marker `dota/hook.js`), backs up `settings.json` to `settings.json.bak-dota-*` on every change, and refuses a `settings.json` it cannot parse. `--dry-run`, `--src` and `--home` are supported. It does not set a `statusLine`.
- 7.2 Measurement script: partial. Numbers were taken by sampling CPU time of the pane process by hand; the headless `DOTA_SIM` mode exists for measurement but no script is committed.
- 7.3 Tune: done for the pane through the cell diff and the cached layers. Result recorded in the spec. The owner accepted about 0.22% while working.
- 7.4 Demo script that cycles through every state: open. `DOTA_STATE=<state> node src/pane.js` forces a state.

## Phase 8: hand-off for step 2 - OPEN

- 8.1 Write the batch recipe: how to add a hero (reference portraits for colour, pose numbers in `gen/heroes.js`, palette, frames, abilities, verify) and the per-hero checklist.
- 8.2 Propose the first batch of about 10 heroes, with Blink Dagger and Eul's Scepter, and ask the owner to approve the list.

## Status 2026-12-18

Abilities for all 32 heroes and Blink Dagger and Eul's Scepter are built and every effect has been viewed as rendered frames. Heroes added: Pudge, Sven, Crystal Maiden, Juggernaut, Lina, Sniper (batch 1); Drow Ranger, Earthshaker, Phantom Assassin, Zeus (batch 2); Tidehunter, Bristleback, Luna, Rubick (batch 3); Kunkka, Windranger, Ogre Magi, Shadow Fiend (batch 4); Lich, Slark, Doom, Dragon Knight (batch 5); Anti-Mage, Mirana, Sand King, Clockwerk (batch 6); Invoker, Vengeful Spirit, Templar Assassin, Warlock (batch 7). The batch recipe (phase 8.1) is: add a spec to `gen/heroes_batch1.js` (materials, weapon, body, head), a `poses()` line and a `build()` call, add a roster entry, add `ABIL.<id>` in `src/pane.js`, render frames with `gen/sheet.js`, then run `bin\updator.exe update`.

## Next steps (owner's order)

1. More heroes in batches; polish weak faces and thin effects.
2. (done) ability and item effects.
3. CLI statusline mode, `refreshInterval` of 3 s or more.
4. Camel-style extra states.

## Risks to watch while building

- Pane CPU: about 0.22 to 0.26% while working versus the original 0.1% ceiling, accepted by the owner. Effects and more heroes will add cost. Levers if needed: cap working fps near 15, cheaper per-hero compositing.
- The pane needs 26 rows and at least 90 columns; a smaller panel shows only a message.
- Drawing quality: a 48 px sprite cannot copy a portrait. Expect to iterate with the owner on every hero.
- Valve images must never reach git: `assets-src/` is gitignored. Check `git status` before every commit.

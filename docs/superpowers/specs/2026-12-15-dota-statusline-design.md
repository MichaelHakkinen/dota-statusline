# Dota Statusline: design

Status: step 1 is largely built (updated 2026-12-16). The pane, hooks, installer, scene and two heroes exist. Ability and item effects, the statusline mode and more heroes are not built. See the plan's Status section for the phase by phase state.

## Intent

A pixel-art Dota 2 scene for Claude Code, in the spirit of https://github.com/MichaelHakkinen/camel-statusline (the owner's own project; use it as the architectural reference). Dota heroes walk left to right along a colorful lane while creeps fight in the background. Heroes kill each other in a chain: Axe walks, Necrophos kills Axe, Necrophos walks, the next hero kills him, repeat. The scene reacts to what Claude is doing, as camel does. It is a personal fan project for the owner only.

## Goals

1. A smooth pane (30 fps while Claude works) in an integrated terminal. This is the primary view and it is built.
2. A statusline view under Claude's prompt, redrawn by Claude Code on a timer (`refreshInterval` of 3 s or more). Same art, same scene logic. Not built yet.
3. Every Dota 2 hero eventually, with walk, idle, attack, death and every ability animated, plus items (Blink Dagger, Eul's Scepter and others). All hand-drawn pixel art, delivered in steps.
4. Low CPU, measured, not estimated. See "CPU budget" below for the ceiling, the measured numbers and the accepted deviation.
5. Looks like the real Dota 2 heroes: Axe and Necrophos are the real heroes, drawn as personal fan pixel art, with colours and gear taken from the in-game look.

## Non-goals

- No distribution, no sale. Not a public product.
- No mouse interaction. A statusline cannot take clicks. "Interactive" means reacting to Claude through hooks.
- No auto-generated final art. Sprites are built with a shading renderer from hand-chosen pose numbers and palettes, then reviewed by eye. They are never converted from official images.
- Not all heroes in v1.

## Anti-goals

- A version that is pretty but silently breaks the CPU budget.
- Committing Valve's reference images to git.
- A statusline that wraps, flickers, or leaves artifacts at the edge of the window.

## Constraints (measured on the owner's machine, Windows 11, 12 threads)

- Tools present: node, bash and python. No Go, Rust, or C compiler. The C# compiler `csc.exe` that ships with Windows is used for the installer. The runtime is node (the earlier idea of perl was dropped; see "Language").
- CPU per process launch: bash about 23 ms, node about 45 ms, small .NET exe about 35 ms. Timing resolution is coarse, roughly ±15 ms.
- Floor for a statusline launched by Claude Code: launching a process costs tens of milliseconds. At 1 redraw per second that is about 0.2% of the whole PC or more. A larger `refreshInterval` lowers it, so the statusline mode must use 3 s or more.
- Claude Code reruns the statusline command on new messages and, with `refreshInterval` (minimum 1 second), on a timer. Output is shown only after exit code 0. Updates are debounced at 300 ms. A running script is cancelled when a new update fires. ANSI colors and multiple lines work. Keep the line at least 4 columns narrower than `COLUMNS`.
- The statusline cannot animate faster than its redraw rate, so 30 fps needs the separate pane.
- Terminal needs 24-bit color (Windows Terminal, Git Bash mintty, Antigravity's xterm.js).
- Not measured: the terminal app's own drawing CPU.

## Decisions made with the owner

- Hero height: 48 px (24 terminal rows, half-block `▀`, truecolor). This replaces the earlier 32 px figure. The pane is 26 terminal rows: 24 hero rows, 1 ground row, 1 label row, which is 50 pixel rows (`PH = 50`). The lane background, ancients, towers and creeps are drawn behind and beside the heroes inside those rows, with no separate sky rows. Width follows the terminal width (minimum 90 columns, maximum 240), and the spacing assumes heroes about 44 px wide. If the terminal is shorter than 26 rows the pane shows a "make this panel taller" message instead of a broken scene.
- Rendering: half-block pixels, as camel does.
- Heroes: the real Dota 2 heroes, Axe and Necrophos first. They are personal fan pixel art, not official art. The earlier decision to use original characters (Brawler, Blightcaster) is obsolete and those sprites were removed.
- Scene: Radiant marble-temple ancient on the left, Dire spiked-fortress ancient on the right, a tower in front of each. Each tower is worn down by creeps over 16 s, collapses to rubble, regrows, on a 24 s cycle. Creeps fight in front of the towers. Heroes fight in the foreground.
- Kill chain, 16 s cycle: the walker walks in, the killer strikes, the walker buckles, lies down and fades, then the killer walks off and becomes the next walker. With two heroes they alternate.
- Reaction to Claude via hooks (see "Hooks and state"):
  - working: the kill chain advances, heroes walk and fight;
  - tool running: the same chain with spark effects (ability casting comes with the effects work, not built yet);
  - permission needed: the chain freezes and a blinking "?" bubble appears;
  - idle: the two heroes stand and trade harmless bolts in place;
  - finished and other states: not built. Owner's judgment later, following camel's table.
- Official Dota art is allowed as reference, for personal use only. Portraits fetched for colour and gear reference live in `assets-src/`, which is gitignored and never committed. Only the generated pixel grids and the scripts that make them are committed.
- Repository: this folder, `origin` is `https://github.com/MichaelHakkinen/dota-statusline.git`. Nothing is pushed until the owner says so. Layout: `src/` (pane and hook), `sprites/` (pixel grids), `gen/` (sprite generator, contact sheet, probe), `updator/` (installer source), `docs/`.
- Step 1 scope: engine, scene (lane, ancients, towers, creeps), idle mode, hooks, installer, Axe and Necrophos drawn with walk, idle, attack and death frames. Their ability and item effects, the statusline mode and the full ability kill chain were part of the first scope and are now moved to the next steps. See "Next steps".
- Definition of done for step 1, as revised:
  1. `updator.exe install` sets up the pane and the hooks;
  2. Axe and Necrophos play the kill chain (with basic attack and death animations; ability effects are next steps);
  3. hooks drive the four states;
  4. measured CPU for the pane is recorded and either meets the budget or the deviation is accepted by the owner (see "CPU budget").

## Language and rendering design (builder's calls, revised after building)

- Language: node, in one file for the pane (`src/pane.js`) and one tiny file for the hook (`src/hook.js`). The earlier plan to use perl was dropped because the owner's setup runs everything through node, and one long-running pane process makes launch cost irrelevant. Node's launch cost only matters for the hook, which runs once per event.
- Scene state: a function of the clock plus a small state file written by the hooks. No daemon. The hook writes the file atomically (temp file, then rename) so a run cancelled mid-write cannot corrupt it.
- The pane renders to an RGB pixel buffer (`PH` rows by `W` columns) and then to half-block cells.
- Cell-level diff: the previous frame's cell values are kept, and only cells whose top or bottom pixel changed are written, with a cursor move only when the next changed cell is not adjacent and colour codes only when they change. Each frame is wrapped in a synchronized-update sequence.
- Cached static layer: sky, hills, lane and the two ancient bodies are drawn once per terminal size into a static buffer.
- Pre-rendered environment loop: towers, creeps and the ancient crystals depend only on `T mod 24` seconds, so they are drawn once per 0.1 s step (240 steps) the first time each step is needed, cached, and replayed as a buffer copy. Only the heroes, bolts, bubbles and sparks are composited per frame.
- Adaptive fps: working and tool 30, permission 8, idle 5. `DOTA_FPS` overrides it with a fixed value.
- Art authoring: each frame is a text grid, one palette letter per pixel, `.` for transparent, in `sprites/<hero>/<frame>.txt`, with one `palette.json` per hero. The frames are `idle`, `walkA`, `walkB`, `atk1`, `atk2`, `die1`, `die2`. The grids are generated by `gen/rig.js` and `gen/heroes.js` (see "Art pipeline") and loaded by the pane at start.

## Art pipeline

`gen/rig.js` is a small renderer: shaded ellipses, tapered capsules and polygons painted back to front, quantised to a five-step ramp per material, with a 2x2 ordered dither and a selective outline. A global allocator maps every distinct colour to one palette letter. `gen/heroes.js` describes each hero as a function of pose numbers (bob, lean, hip height, hand and foot positions, weapon angle) and writes the seven frames per hero plus `palette.json`. `gen/sheet.js <out.html>` builds an HTML contact sheet of every frame of every hero for review. The canvas is up to 64 wide and 48 tall so swinging weapons fit; heroes are about 44 px wide in the scene.

Valve portraits are fetched only as colour and gear reference into `assets-src/` and are not read by any script. Frames are not traced or converted from official images.

## Hooks and state

`src/hook.js <state>` writes `"<state> <epoch seconds>"` to `~/.claude/dota/state` atomically and always exits 0. The installer registers these hook events, each running `node "<home>/.claude/dota/hook.js" <state>` as an async command:

| Event | Matcher | State |
|---|---|---|
| UserPromptSubmit | none | working |
| PreToolUse | none | tool |
| PostToolUse | none | working |
| PermissionRequest | none | permission |
| Notification | permission_prompt | permission |
| Stop | none | idle |

The pane re-reads the state file every 300 ms. If the file is missing the pane shows idle.

## Owner's environment

- The owner runs Claude Code as the chat panel inside the Antigravity IDE (a VS Code fork), on Windows. Verified in phase 0: the chat panel does not show a `statusLine`, but hooks do fire from it.
- Main view: the pane, `node ~/.claude/dota/pane.js`, in an Antigravity integrated terminal (xterm.js, truecolor). The terminal must be at least 26 rows tall. The probe (`gen/probe.js`) printed 26 numbered rows there and all were visible.
- Statusline mode is a secondary view for anyone running the `claude` CLI in a terminal. It is NOT built yet. Both views are meant to share one engine.
- Antigravity's own drawing cost (Electron renderer) is outside the CPU measurement, like any terminal's.

## CPU budget

Original ceiling (owner, 2026-12-15, replacing an earlier 0.4%): **0.1% of the whole PC** in Task Manager terms, which is 1.2% of one core on the owner's 12 threads. Counted: our own processes only (the pane, hook launches, any statusline launches). Not counted: the terminal's drawing cost and Claude Code's own cost.

Measured for the pane at 48 px, 130 columns:

| State | fps | CPU, percent of whole PC |
|---|---|---|
| working | 30 | about 0.22 to 0.26 |
| tool | 30 | about 0.21 |
| permission | 8 | about 0.13 |
| idle | 5 | about 0.13 |

Accepted deviation: the owner explicitly accepted about 0.22% of the whole PC while working, which is over the original 0.1% ceiling. Idle and permission, at about 0.13%, are also slightly over it. The budget text from earlier in this document ("must pass 0.1%", "lowers its fps until it fits") is therefore relaxed for the working state only by the owner's decision, and the numbers above are the record.

Known levers, optional future work if the owner wants the cost lower:
- cap the working fps near 15 instead of 30;
- cheaper per-hero compositing (for example blit pre-flattened frames instead of per-pixel `put`);
- lower the idle fps below 5.

Statusline mode, when built, must use `refreshInterval` of 3 s or more; a process launch costs about 21 ms of CPU, so 3 s is about 0.06% and 1 s is about 0.2%.

## Installer

`updator\updator.exe` (C#, source in `updator/updator.cs`) has `install`, `update` and `uninstall`, and the options `--dry-run`, `--src <project folder>` and `--home <user folder>`. It replaces the earlier idea of `install.sh` and `uninstall.sh`. It is built by `updator\build.cmd` with the `csc.exe` that ships with Windows; the output `bin\updator.exe` is gitignored.

- install and update (they do the same work): copy `src/pane.js` and `src/hook.js` to `~/.claude/dota/`, mirror `sprites/` into `~/.claude/dota/sprites/` (removing stale files there), and merge its hook entries into `~/.claude/settings.json`. It removes only hook commands containing the marker `dota/hook.js` before adding the current ones, so other hooks are kept.
- uninstall: removes only entries containing the marker, prunes events and the `hooks` key left empty, and deletes `~/.claude/dota`.
- Every change to `settings.json` first makes a timestamped backup `settings.json.bak-dota-*`.
- It refuses to touch a `settings.json` it cannot parse as a JSON object.
- It warns if `node` is not on PATH. It does not set a `statusLine` (statusline mode is not built).

## Roster and status (2026-12-18)

Thirty-two heroes, in kill-chain order (each killer becomes the next walker). Each has idle, two walk, two attack and two death frames at 48 px, and a four-ability kit in `src/pane.js` (`ABIL.<id>`). `sprites/roster.json` lists them and is the source of truth for chain order; `gen/heroes.js` (Axe, Necrophos) and `gen/heroes_batch1.js` (the rest) draw them.

| # | Hero (folder) | Abilities |
|---|---|---|
| 1 | Axe (`axe`) | Berserker's Call, Battle Hunger, Counter Helix, Culling Blade |
| 2 | Necrophos (`necrolyte`) | Death Pulse, Ghost Shroud, Heartstopper Aura, Reaper's Scythe |
| 3 | Pudge (`pudge`) | Meat Hook, Rot, Flesh Heap, Dismember |
| 4 | Sven (`sven`) | Storm Hammer, Great Cleave, Warcry, God's Strength |
| 5 | Crystal Maiden (`crystal_maiden`) | Crystal Nova, Frostbite, Arcane Aura, Freezing Field |
| 6 | Juggernaut (`juggernaut`) | Blade Fury, Healing Ward, Blade Dance, Omnislash |
| 7 | Lina (`lina`) | Dragon Slave, Light Strike Array, Fiery Soul, Laguna Blade |
| 8 | Sniper (`sniper`) | Shrapnel, Headshot, Take Aim, Assassinate |
| 9 | Drow Ranger (`drow_ranger`) | Frost Arrows, Gust, Multishot, Marksmanship |
| 10 | Earthshaker (`earthshaker`) | Fissure, Enchant Totem, Aftershock, Echo Slam |
| 11 | Phantom Assassin (`phantom_assassin`) | Stifling Dagger, Phantom Strike, Blur, Coup de Grace |
| 12 | Tidehunter (`tidehunter`) | Gush, Kraken Shell, Anchor Smash, Ravage |
| 13 | Bristleback (`bristleback`) | Viscous Nasal Goo, Quill Spray, Bristleback, Warpath |
| 14 | Luna (`luna`) | Lucent Beam, Moon Glaive, Lunar Blessing, Eclipse |
| 15 | Rubick (`rubick`) | Telekinesis, Fade Bolt, Arcane Supremacy, Spell Steal |
| 16 | Kunkka (`kunkka`) | Torrent, Tidebringer, X Marks the Spot, Ghostship |
| 17 | Windranger (`windrunner`) | Shackleshot, Powershot, Windrun, Focus Fire |
| 18 | Ogre Magi (`ogre_magi`) | Fireblast, Ignite, Bloodlust, Multicast |
| 19 | Shadow Fiend (`nevermore`) | Shadowraze, Necromastery, Presence of the Dark Lord, Requiem of Souls |
| 20 | Lich (`lich`) | Frost Blast, Frost Shield, Sinister Gaze, Chain Frost |
| 21 | Slark (`slark`) | Dark Pact, Pounce, Essence Shift, Shadow Dance |
| 22 | Doom (`doom_bringer`) | Devour, Scorched Earth, Infernal Blade, Doom |
| 23 | Dragon Knight (`dragon_knight`) | Breathe Fire, Dragon Tail, Dragon Blood, Elder Dragon Form |
| 24 | Anti-Mage (`antimage`) | Mana Break, Blink, Counterspell, Mana Void |
| 25 | Mirana (`mirana`) | Starstorm, Sacred Arrow, Leap, Moonlight Shadow |
| 26 | Sand King (`sand_king`) | Burrowstrike, Sand Storm, Caustic Finale, Epicenter |
| 27 | Clockwerk (`rattletrap`) | Battery Assault, Power Cogs, Rocket Flare, Hookshot |
| 28 | Invoker (`invoker`) | Cold Snap, Tornado, Sun Strike, Chaos Meteor |
| 29 | Vengeful Spirit (`vengefulspirit`) | Magic Missile, Wave of Terror, Vengeance Aura, Nether Swap |
| 30 | Templar Assassin (`templar_assassin`) | Refraction, Meld, Psi Blades, Psionic Trap |
| 31 | Warlock (`warlock`) | Fatal Bonds, Shadow Word, Upheaval, Chaotic Offering |
| 32 | Zeus (`zuus`) | Arc Lightning, Lightning Bolt, Heavenly Jump, Thundergod's Wrath |

Items: Blink Dagger and Eul's Scepter appear on some cycles. A cycle picks the killer's ability as `floor(k / N) % 4`, so every ability shows over N x 4 cycles (16 s each).

Art method: sprites are drawn from pose numbers by `gen/rig.js` (shaded ellipses, capsules and polygons, 5-shade ramps). Valve portraits, fetched into the gitignored `assets-src/`, are colour and gear reference only. A hero may use at most 62 distinct colours across all frames (the palette letter pool); flat materials count as one colour each.

Measured CPU with 32 heroes (130 columns, whole PC, runs vary by about 40%): working 0.20 to 0.28%, tool about 0.23%, permission about 0.11%, idle about 0.20 to 0.23%. Idle heroes cast abilities at each other, which keeps idle close to working. The owner accepted about 0.22% while working; a profile (node --cpu-prof, 25 s) showed 98% of the time idle, with the sprite file reads at startup as the main non-idle cost.

Known weak spots: faces are a few pixels; thin effects are Dismember, Laguna Blade, Shrapnel, Shackleshot, Tidebringer, Moon Glaive, Sacred Arrow, Starstorm and Magic Missile; Omnislash's teleport reads weakly; Earthshaker's head blends into the body; Sand King is a flat tan mass with its tail merged in; Ogre Magi's second head reads as an orange blob; Doom's horns clip at the top edge; Chaotic Offering's golem is hidden by the fire pillar.

## Builder-check answers

- The statusline at a few seconds per frame would look jumpy. That is accepted. The pane is the smooth view.
- Camel's hook-to-state table is the reference. For other states, follow camel's table with Dota actions when they are built (finished: hero stands victorious or sits at the fountain; error: hero stunned; rate limit: hero rests at the fountain).
- "Four states" in the done criteria means working, tool running, permission needed and idle.
- Camel repo: cloned locally for reading only, never committed.

## Next steps (owner's order)

1. Ability and item effects: Blink Dagger, Eul's Scepter, and every hero's abilities hand-drawn. For Axe and Necrophos that means base abilities and the ultimate as of the current patch (Axe: Berserker's Call, Battle Hunger, Counter Helix, Culling Blade; Necrophos: Death Pulse, Ghost Shroud, Heartstopper Aura, Reaper's Scythe). Aghanim's Scepter, Shard and talents come in later batches.
2. Heroes in batches (batches 1 to 7 done: 32 heroes; about 93 to go).
3. A CLI statusline mode with `refreshInterval` of 3 s or more, sharing the pane's engine.
4. Camel-style extra states (finished, error, rate limit).

## Left to the builder

- Exact creep designs, color palette, and effects shapes.
- Exact animation timings, kill-chain pacing, hero order in the chain, ability pick order.
- How to compare the pane's cost against the budget, and what to cut if it does not fit.

## Open risks

- Pane CPU is above the original 0.1% ceiling while working (accepted, see "CPU budget"). Adding ability effects and more heroes will raise it, so measure again after each step.
- Windows process startup is slow, so a statusline launched every second would cost about 0.2% of the whole PC. Use 3 s or more.
- Scale: about 125 heroes and 500+ abilities is thousands of hand-drawn frames, so delivery is in batches over a long time.
- Not verified here: the pane's behaviour on a terminal other than Antigravity's, and Windows Terminal rendering of the half-block characters at 26 rows.

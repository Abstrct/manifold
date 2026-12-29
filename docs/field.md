# Manifold · Tactile field

Open **Feel Manifold.command** on a Mac with the Swift toolchain and macOS SDK installed. The launcher compiles a temporary AppKit viewer. First launch can take a little while. Press **P** to try 33 synthetic hands. Press **N** to cycle through 64, 128, 8 and 33. Practice is labeled throughout and sends no orders.

## Connect a real watch

Start the optional [night companion](night-companion.md) from the project directory with the field explicitly enabled.

```sh
node scripts/night-companion.mjs --hours 8 --field
```

Open **Feel Manifold.command** and leave practice with **P** if needed. **Linked** identifies the most recent anonymous companion reading on this Mac. It works while Dreaming is dark and can also display the final saved reading after wake. Closing the viewer has no effect on the watch.

Press **B** for a spoken and visual tally of hands in reach, hands with credit, extraction and refining steps, arriving visitors and gaps. The tally follows the selected reading. **Morning** and **Stopped** describe a saved point in time. **Interrupted** or **Last signal** means later changes may be missing.

To stop the companion and open the matching recording in the linked browser, use **Wake Manifold.command**. In the browser press **M** if sound is off, then **B** for a short recap or **R** to hear every hand. For a quiet stop without opening a window use **Control+C** in the companion terminal.

## Follow your hands

The central count is how many hands answered. The outer numbers mark groups of eight. A diamond is extraction, a double ring is refining and a square is an unfinished frame. A star marks credit. A ring is readiness and a dot is rest. A triangle indicates a visitor, a cross indicates a block and a broken gray circle indicates a hand out of reach. Below 128 hands, a hollow position marked **+** holds the next empty place. It issues no command.

The highlighted thread and the reading beside it stay with your focus. Available watts are the last observed capacity minus demand, rounded down. Credits count steps. A step can move a streak without yielding ore or Alpha.

| Key or gesture                           | Effect                                                                        |
| ---------------------------------------- | ----------------------------------------------------------------------------- |
| Left and right arrows, or click a marker | Move one hand or choose a bearing                                             |
| Up and down arrows                       | Move eight places                                                             |
| **F**                                    | Focus the strongest change, falling back to a hand needing attention          |
| **A**                                    | Request a spoken summary, including hands out of reach                        |
| **B**                                    | Show and speak the night tally, or return to an individual hand               |
| **S**                                    | Toggle spoken changes and focus readings                                      |
| **H**                                    | Toggle trackpad cues. Strong alerts use a different tap on supported hardware |
| **Space**                                | Pause or follow the latest reading                                            |
| **[** and **]**, or click a history mark | Step among changes observed while this viewer was running                     |
| **R**                                    | Replay those readings at three seconds per change. Press again to pause       |
| **M** and **C**                          | Toggle motion and high contrast independently                                 |
| **P** and **N**                          | Enter or leave practice and change its scale                                  |
| **Q** or **Escape**                      | Leave the viewer                                                              |

Automatic speech and touch begin off. **A** and **B** request one spoken reading using an installed English system voice when available. Trackpad support depends on the hardware and current Mac settings. Keep the viewer in focus for cues. Strong changes take precedence over routine ones. Each cue summarizes one reading. VoiceOver can read the current field, focused hand or tally. The initial motion and contrast choices follow macOS preferences. Controls change only this view.

## Scope and gaps

The viewer reads just `~/Library/Application Support/Structs Echo/Night/field.json`. The companion creates this private file only for a watch with `--field`. Each update replaces the previous one. It contains watch timing, phase and a list of hand states, available watts when known, credit counts, visits and gaps. Positions are local to one watch. The file carries no account or fleet identifiers, locations, names, stop command or free text. The viewer has no network or browser integration.

The companion polls game checkpoints every five seconds. Dreaming saves on recorded changes and periodically, so a short task may fall between readings. The viewer keeps up to 64 distinct readings in memory. It compares adjacent samples, prioritizing visitors, lost contact, power deficits and recovery. It cannot show the order of simultaneous changes or recover activity between checkpoints. A missing projection, backwards clock or heartbeat over 90 seconds old marks a running field **Last signal**. Stale snapshots lose their moving pulses. A new watch begins a fresh history. Use **Last dream** in the normal launcher for the full in-profile morning.

## Repeat the offscreen checks

From the project directory on macOS, compile into a temporary directory and run the synthetic checks.

```sh
OUT="$(mktemp -d)"
swiftc -O -module-cache-path "$OUT/cache" native/Field.swift -o "$OUT/Field"
node native/field-check.mjs "$OUT/Field"
"$OUT/Field" --render "$OUT/preview.png" 33
"$OUT/Field" --render-tally "$OUT/tally.png" 33
```

The checks cover anonymous data exchange, malformed readings, selection wrap, pause and follow, retained history, heartbeat expiry, three wake states and 33- and 128-hand offscreen renders. These checks never open an interactive window. Speech intelligibility, tactile response and keyboard use still need an interactive Mac playtest.

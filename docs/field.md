# Manifold · Tactile field

Open **Feel Manifold.command** on a Mac with the Swift toolchain and macOS SDK installed. The launcher compiles a temporary AppKit viewer. First launch can take a little while. Press **P** to try 33 synthetic hands. Press **N** to cycle through 64, 128, 8 and 33. Practice is labeled throughout and sends no orders.

## Fall asleep to a real watch

Open **Dream and Feel.command** on a Mac with the Swift toolchain, Chrome and the existing linked Chorus installation. Use the [ordinary launcher prerequisites](night-companion.md#start). Finish any running watch and close the linked window normally before opening the pair. The first launch compiles the viewer and may take a little while.

1. In Chrome, check for **My hands** and choose **Sound** at a comfortable level. Try **Shape the sound** and **Listen for 20 s**. The separate field waits until the watch begins.
2. Start with one minute. **Listen only** follows existing work. **Work & dream** lets one or two workers take turns. The [later hands option](dreaming.md#invite-later-hands) can extend that rotation through hand 128 for this watch. The launcher leaves every choice to you.
3. In the other window, **Window · Listening** or **Window · Dreaming** identifies this watch. Press **T** to mark the current reading before you close your eyes. Switch back to Chrome and choose **Go dark**. Chrome keeps the sound.
4. Keep the window and Terminal open, with the Mac powered and the lid up. If you choose **Keep Mac awake**, check that Dreaming reports success. The display can sleep. A failed hold, lid closure, lost power or system sleep can interrupt the watch. There is no wake alarm.
5. On returning, press **D** in the field to see what changed and **A** to hear it. In Chrome, tap to reveal the page. Choose **Wake now** if still working, then **Under a minute** or **Sunrise**.

The paired viewer follows only the watch started in that linked window. A public chorus, preview, temporary unsaved memory or older replay cannot start the field. **Q** closes just the field. To pair it again, finish this watch, close the browser normally and relaunch the pair. Closing the paired tab closes its field. Any orders already sent can still resolve.

### A reading to return to

**T** keeps one reading in this viewer’s memory. **D** compares it with the selected reading, even after the rolling timeline has moved past your mark. Copper strokes beside a hand identify new extraction steps. Mint strokes mean new refining steps. The centre counts hands with new credits. **F** takes you to the hand that gained the most steps. Ties go to the first position. **B** still gives the entire night.

The comparison measures recorded counters between two readings. A missing stretch stays unknown. No credit means no new step was observed. A reading from before the mark cannot be compared. Press **T** again to clear it. Changing the watch, leaving its field, entering practice or closing the viewer also clears the mark. The full recording stays in Chrome.

## Follow a silent companion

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
| **T** and **D**                          | Keep or clear a live reading, then compare changes since that reading         |
| **F**                                    | Find the strongest change, or the most new steps during a comparison          |
| **A**                                    | Speak the comparison if open, otherwise the overall summary                   |
| **B**                                    | Show and speak the night tally, or return to an individual hand               |
| **S**                                    | Toggle spoken changes and focus readings                                      |
| **H**                                    | Toggle trackpad cues. Strong alerts use a different tap on supported hardware |
| **Space**                                | Pause or follow the latest reading                                            |
| **[** and **]**, or click a history mark | Step among changes observed while this viewer was running                     |
| **R**                                    | Replay those readings at three seconds per change. Press again to pause       |
| **M** and **C**                          | Toggle motion and high contrast independently                                 |
| **P** and **N**                          | Enter or leave practice and change its scale                                  |
| **Q** or **Escape**                      | Leave the viewer                                                              |

Automatic speech and touch begin off. **A** and **B** request one spoken reading using an installed English system voice when available. Trackpad support depends on the hardware and current Mac settings. Keep the viewer in focus for cues. Switching away from the paired viewer or letting the display sleep turns its speech and touch switches off. The browser mix stays yours. Strong changes take precedence over routine ones. Each cue summarizes one reading. VoiceOver can read the current field, focused hand or tally. The initial motion and contrast choices follow macOS preferences. Controls change only this view.

## Scope and gaps

**Dream and Feel** passes anonymous readings directly to its viewer through a private pipe. It samples the open page’s saved Dream approximately every 2.5 seconds. The projection leaves no extra file behind. The field has no channel back to the game, no network access and no way to issue a command. The normal Dream recording and its privacy controls stay in the linked browser.

**Feel Manifold** uses only `~/Library/Application Support/Structs Echo/Night/field.json`. The silent companion creates this private file for a watch with `--field`. Each update replaces the previous one. The two sources stay separate. Both provide timing, phase, ordered hand states, available watts when known, credit counts, visits and gaps. Positions are local to one watch. Neither carries account or fleet identifiers, locations, names, stop commands or free text.

The silent companion polls every five seconds. Dreaming saves on recorded changes and periodically, so a short task may fall between readings. The viewer keeps up to 64 distinct readings and one optional mark in memory. It compares adjacent samples, prioritizing visitors, lost contact, power deficits and recovery. It cannot show the order of simultaneous changes or recover activity between checkpoints. A missed signal, backwards clock or heartbeat over 90 seconds old marks a running field **Last signal**. Stale snapshots lose their moving pulses. A new watch begins a fresh history. Use **Last dream** in the normal launcher for the full in-profile morning.

## Repeat the offscreen checks

From the project directory on macOS, compile into a temporary directory and run the synthetic checks.

```sh
OUT="$(mktemp -d)"
swiftc -O -module-cache-path "$OUT/cache" native/Field.swift -o "$OUT/Field"
node --test --test-concurrency=1 tests/night-window.spec.mjs tests/night-companion.spec.mjs
node native/field-check.mjs "$OUT/Field"
"$OUT/Field" --render "$OUT/preview.png" 33
"$OUT/Field" --render-tally "$OUT/tally.png" 33
"$OUT/Field" --render-since "$OUT/marked.png" 128
```

The checks cover anonymous file and pipe exchange, malformed readings, selection wrap, pause and follow, a mark across 496 changes, heartbeat expiry, wake states and 33- and 128-hand offscreen renders. These checks never open an interactive window. Audio through display sleep, speech intelligibility, tactile response and keyboard use still need an interactive Mac playtest.

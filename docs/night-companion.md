# Keep Dreaming on Mac

**Keep Dreaming.command** starts one silent, eight-hour work watch on Mac. **Wake Manifold.command** ends a running companion watch and opens its recording. The two commands use the same linked hands and local morning memory as **Dream with Manifold.command**. The display can sleep. Terminal and its background Chrome process must stay alive, with the Mac powered and its lid up. The static site works without either command.

For sound and a companion you can touch, open [Dream and Feel.command](field.md#fall-asleep-to-a-real-watch) instead. The ordinary game window plays your Dream. Mark a reading in the second window with **T**, then press **D** to feel how things have changed since you closed your eyes.

## Start

Use a Mac with the existing Chorus installation, Google Chrome and the project's Node dependencies. After updating the source, run `npm run build` to include the linked-watch and morning controls in `dist`. Open **Dream with Manifold.command** and look for **My hands**. Public chorus is observation only.

1. Wake any active Dream and finish or stop outstanding work in the ordinary launcher. Close that window normally. The companion will leave a busy or recovering Chrome installation alone.
2. Double-click **Keep Dreaming.command** to grant one eight-hour watch. From Terminal in the project directory, `node scripts/night-companion.mjs --hours 4` selects a different duration. Accepted whole-hour choices are 1, 4, 6, 8, 10 and 12, matching the Dream menu.
3. Leave Terminal running. An idle-sleep assertion applies only while this watch runs. A closed lid, empty battery or OS restart can still interrupt it.

### When the Mac cannot hold off sleep

If the Mac refuses the idle-sleep request, check **Last dream** for any work before trying again. For a supervised hour while using your Mac, run `node scripts/night-companion.mjs --hours 1 --while-awake`. This leaves idle sleep alone. You can pair it with `--field`. The Mac needs to stay awake for work to continue. A clock gap can end the watch early. The normal launcher never selects this mode on its own.

The launcher waits up to two minutes for every saved hand to reconnect and answer. Manifold checks the original order and identity of each completed hand inside the browser. An unfinished awakening does not count. The companion sees only the count. If a hand is missing, the companion tries **Reach again** once, then waits for the complete list. It cannot start on a smaller group, a changed list, more than 128 hands or an older build without the roster check. Rebuild the local site after updating.

Once every hand answers, the launcher presses **Work & dream** once and checks the saved checkpoint. The [Dream controller](instinct.md#a-production-dream) rotates at most two workers over the first 33 linked hands. It can book and complete extraction or refining and finish existing frames. It cannot start new frames, patrols, fuel burns or replication. A hand with an ambiguous outcome waits for review. Observing more hands never raises the worker limit.

In the ordinary launcher a partial return still lets you play with the hands that answered. Look for the notice showing how many linked. When idle, choose **Reach again** to reconnect just the missing hands and restore their original positions. If the list changed while reconnecting, open **Review hands** to check it. For a private morning you need all the hands in that recording.

## Wake and hear the night

Double-click **Wake Manifold.command** or run `node scripts/night-companion.mjs --wake`. During an active companion watch this requests an early wake and waits up to about 45 seconds for the final reading and Chrome to close. After a completed watch it opens the recording directly. It never stops an ordinary launcher session. A second watch starting during handoff is left alone.

Manifold waits up to two minutes for the link and opens **First light** only for the start time in the companion report. It looks through **Last dream** and **Nights in memory** in the linked installation, including a retained older watch. Opening a recording marks it seen. Playback waits for you.

- Press **M** if Sound is off.
- Press **B** for **Under a minute** or **R** for Sunrise through every hand.
- Choose **Feel the night** to follow remembered changes in sequence.

If Chorus is already open, return to that window, press **Z** and choose **Nights in memory**. Match the start time printed by Wake. If there is no matching report, open **Dream with Manifold.command** and check the same history. A failed new start can replace the companion status without deleting an earlier recording. The app shows a private night only when all its hands are linked. Missing, forgotten or expired recordings cannot be reconstructed from the summary.

## Stop or inspect

To stop without opening a window, press **Control+C** in the companion terminal. Alternatively, from the project directory in another terminal, run `node scripts/night-companion.mjs --status`. Copy the displayed `--stop` command for that specific watch. The request creates a private stop file with a unique watch ID. An obsolete request cannot stop a later watch. Under normal conditions the companion sees it within five seconds. Wait for wake and the final memory check before reopening the regular launcher.

Stopping withdraws unsent work. Earlier orders may still resolve, and booked rigs can remain on. If Terminal or Chrome dies abruptly, the last checkpoint may be all that survived. A lost heartbeat over 90 seconds, a backwards clock or failed checkpoint verification marks the companion report interrupted. It never restarts work automatically. A stale process lock can be cleared only with the exact `--clear-stale` command from `--status`, after its process has exited. The command leaves Chrome and its own profile locks untouched.

If a previous Dream has no closing record, inspect **Last dream** in the ordinary launcher after its writer has closed. A recovered reading stays read-only. The companion refuses to overwrite an unfinished checkpoint. With the same first linked hand, a short **Listen only** watch moves the interrupted reading into local history. Wake that watch normally before returning to the companion. If the first linked hand has changed, reconnect the original roster in its previous order before doing this. Missing intervals stay unknown.

## Privacy and the tactile field

The launcher uses the existing `Structs Echo/Chorus` installation under this Mac account’s Application Support directory. It copies no profiles. It serves a frozen local build at the launcher's usual `http://127.0.0.1:5173` origin inside its own browser context without opening a listening port. The live game still uses its ordinary services. There is no daemon, autostart, remote control endpoint, screen capture or transcript of individual orders.

The ordinary launcher and companion share a startup lock. Chrome keeps exclusive use of that user data directory while open. A regular Chrome profile, manifold.you, Iris and other devices have separate storage and locks. Leave independent sessions controlling these same hands idle during this watch.

The game keeps the morning memory, including per-hand totals and up to 768 recent moments, under its usual local retention limits. The companion writes only aggregate status, timestamps, a random watch ID and its temporary process and stop files in the private sibling folder `Structs Echo/Night`.

For an optional read-only desktop view, run `node scripts/night-companion.mjs --hours 8 --field` and open **Feel Manifold.command**. That flag also publishes one local `field.json` snapshot with ordered hand states, available watts when known, credits, visits and gaps. It contains no names, game identifiers, locations, stop IDs or sign-in material. The snapshot remains through dawn until the next launch or local removal. [Using the tactile field](field.md) covers the keyboard controls and access features.

## Isolated verification

Run `node --test tests/night-companion.spec.mjs tests/linked-recovery.spec.mjs` for the synthetic clock, restoration, file ownership, privacy and interruption checks. With Chrome installed, `node scripts/night-check.mjs` starts a synthetic 33-hand page, verifies exclusive use of its temporary profile, wakes it early and reopens the same memory as a recent and archived recording. It also checks refusal of public and missing readings. These checks never use the linked installation or issue game orders.

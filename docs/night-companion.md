# Keep Dreaming on Mac

**Keep Dreaming.command** starts one silent, eight-hour work watch in a private headless Chrome window. It uses the same linked hands and morning memory as **Dream with Manifold.command**. A normal browser window can stay closed. The Terminal process and its headless browser must stay alive, and the Mac needs power with its lid up. This is an optional local tool. The static site works without it.

## Start

Use a Mac with the existing Chorus installation, Google Chrome and the project's Node dependencies. Build the local site with `npm run build` after changing the source. This tool loads the build already in `dist`. A page or identity linked at manifold.you in a different browser is separate.

1. Wake any active Dream and finish or stop outstanding work in the ordinary launcher. Close that window normally. The companion will leave a busy or recovering Chrome installation alone.
2. Double-click **Keep Dreaming.command** to grant one eight-hour watch. From Terminal in the project directory, `node scripts/night-companion.mjs --hours 4` selects a different duration. Accepted whole-hour choices are 1, 4, 6, 8, 10 and 12, matching the Dream menu.
3. Leave Terminal running. It shows the short command to wake this instance from another terminal. The display may sleep. An idle-sleep assertion applies only while this watch runs. A closed lid, empty battery or OS restart can still interrupt it.
4. In the morning open **Dream with Manifold.command**, then choose **Last dream** or **Nights in memory**. The ordinary replay and per-hand totals are available in the same local profile.

The launcher waits up to two minutes for the full linked roster to answer. It presses **Work & dream** once and checks the saved checkpoint. The existing Dream controller rotates at most two workers over the first 33 linked hands. It can book and complete extraction or refining and finish existing frames. It cannot start new frames, patrols, fuel burns or replication. A hand with an ambiguous outcome waits for review. Observing more hands never raises the worker limit.

## Stop or inspect

Press **Control+C** to wake early. From the project directory in another terminal, run `node scripts/night-companion.mjs --status`. Copy the displayed `--stop` command for that specific watch. The request creates a private stop file with a unique watch ID. An obsolete request cannot stop a later watch. Under normal conditions the companion sees it within five seconds. Wait for wake and the final memory check before reopening the regular launcher.

Stopping withdraws unsent work. Earlier orders may still resolve, and booked rigs can remain on. If Terminal or Chrome dies abruptly, the last checkpoint may be all that survived. A lost heartbeat over 90 seconds, a backwards clock or failed checkpoint verification marks the companion report interrupted. It never restarts work automatically. A stale process lock can be cleared only with the exact `--clear-stale` command from `--status`, after its process has exited. The command leaves Chrome and its own profile locks untouched.

If a previous Dream has no closing record, inspect **Last dream** in the ordinary launcher. A short **Listen only** watch moves the interrupted reading into local history. Wake that watch normally before returning to the companion. Missing intervals stay unknown.

## Privacy and the tactile field

The launcher uses the existing `Structs Echo/Chorus` installation under this Mac account’s Application Support directory. It copies no profiles. It serves a frozen local build inside its own browser context without opening a listening port. The live game still uses its ordinary services. There is no daemon, autostart, remote control endpoint, screen capture or transcript of individual orders.

The game keeps the morning memory, including per-hand totals and up to 768 recent moments, under its usual local retention limits. The companion writes only aggregate status, timestamps, a random watch ID and its temporary process and stop files in the private sibling folder `Structs Echo/Night`.

For an optional read-only desktop view, run `node scripts/night-companion.mjs --hours 8 --field` and open **Feel Manifold.command**. That flag also publishes one local `field.json` snapshot with ordered hand states, available watts when known, credits, visits and gaps. It contains no names, game identifiers, locations, stop IDs or sign-in material. The snapshot remains through dawn until the next launch or local removal. [Using the tactile field](field.md) covers the keyboard controls and access features.

## Isolated verification

Run `node --test tests/night-companion.spec.mjs` for the synthetic clock, file ownership, privacy and interruption checks. With Chrome installed, `node scripts/night-check.mjs` tests a synthetic local Dream page, wakes it early and reopens its memory in a throwaway profile. These checks never use the linked installation or issue game orders.

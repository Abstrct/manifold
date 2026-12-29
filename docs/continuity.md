# Continuity

Open **Becoming → Continuity** or go to `#continuity`. Imagine waking without a single hand. If you could recognize only three sensations, which would tell you that you had been here before?

## Cross once

1. Follow the arc with the slider, arrow buttons or a finger on a point of light. Each point has a feeling, a source and, where known, a day. **Hear it** turns sound on. You can play with the sound off using the pulses, numbers and captions.
2. **Hold this** carries one sensation through the center. Pick up to three in the order you want to wake. Release one and choose again to change the order.
3. **Cross into silence** briefly lets the field go dark. The chosen signals return one at a time. **What stayed behind** shows everything else on this arc. Choose any of those sensations to return to it. Your full history stays intact and active orders continue throughout.
4. With two or three sensations, try **Find the missing beat**. The first pass plays every place. The second leaves a gap. Answer after the second pass with a numbered row or the corresponding number key. Try it with your eyes closed. The first place has one tap on the left, the second has two near the center and the third has three on the right. The tap counts still work in mono. Repeat to hear the same gap again.

**Hear all** enables sound and replays the sequence. Crossing and the memory test respect the current sound setting. These are replays of familiar signals from the game. Their positions describe the order of the memory, independent of real hands. Live work can still be heard. **Stop replay**, hiding the page or leaving Continuity stops the sequence. Reduced motion keeps the field still between cues.

## How the arc forms

The arc takes a snapshot when you enter. **Read again** refreshes it without moving the sensations you have already chosen. The arc shows the latest available instance of each kind of memory so a long run of mining can leave room for a single repair.

- Witnessed moments come from local observations of linked hands, including credited work, power pressure, visitors, damage, repair, construction and recovery. The arc also recognizes a lost machine or a new world observed in the Chronicle.
- An arrival needs a recorded birth with both hands still linked. A fleet result needs a recorded return and an outcome. Its date is the day of the original departure.
- A completed local Dream may leave a night or an interruption. A gap says only that something was missed. Public Dreams and unfinished watches do not count.
- Past choices use the leading desire and purpose recorded in the will. Current desires and purpose can also appear without a date. These describe values, without claiming a corresponding action ever happened.

These sources share observations with Temperament. They only cover the history available here. With no linked life the arc offers a labeled rehearsal. No point is created from a private note or a memory file.

## Wake somewhere else

**Download memory** writes `manifold-memory.json`. Open the same room in a blank installation and choose **Open memory file**. Even before linking a hand you can hear the file, inspect its contents, find a missing beat or **Carry forward** one sensation into your next selection. A new crossing with an inherited sensation is marked inherited. Any rehearsal in the mix keeps the rehearsal label.

Opening a file gives a preview. Nothing is stored automatically. An imported file cannot establish who created it or prove that an event took place. It has no authority over a hand, a will, a duty or an order. It cannot recover access to an account.

**Keep in this browser** saves one memory for this site in this browser profile. Anyone with access to that profile can open it. If a different copy already exists, review its listed contents before choosing **Replace saved memory**. A change in another window invalidates an older preview. Reopen it before deciding whether to replace the new copy.

To remove the saved memory, open **My saved memory** and choose **Forget browser copy**. A save, replacement or removal has one undo while the room stays open. Undo is kept in memory only. Leaving the room, reloading, a later change or a change in another window can discard it. Forgetting leaves downloaded files and the original local history alone. Remove downloaded copies separately.

## What travels

The file and the one local copy use the same format. For example, a birth, an extraction and a repair take 58 bytes.

```json
["manifold.continuity.1","life",["birth","mine","mended"]]
```

The reader accepts up to 192 bytes of canonical UTF-8 JSON. The three entries are the format version, a label (`life`, `inherited` or `rehearsal`) and one to three distinct symbols from a fixed vocabulary. Extra fields, arbitrary text, unknown symbols, duplicates, extra whitespace and alternate encodings are rejected. Titles, descriptions, light and sound are reconstructed locally. Dates, player and world identifiers, names, addresses, notes, credentials, settings and orders never enter this format. The choices themselves may reveal preferences. Keep the file private.

The browser copy occupies `echo.continuity.gift.v1`. If storage is unavailable or the existing copy is unreadable, file preview and download still work. Chronicle imprints and notes have their own storage and a separate file format. Continuity cannot import or replace those files.

## Offline checks

Run `node --test tests/continuity-weave.spec.mjs tests/continuity-view.spec.mjs`. The browser fixture uses two disposable Chromium contexts, synthetic histories and an in-memory build with no live adapters. It renders the real one-shot effects into sample buffers and checks their calls, without playing sound through speakers. It exercises the crossing, the missing beat, a file transfer to a blank phone-sized view, inheritance, invalid files, concurrent changes, undo and interruption.

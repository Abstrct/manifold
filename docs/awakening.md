# Awakening · manifold.you

[Begin](http://127.0.0.1:5173/#awaken) · [Watch](manifold.mp4) · [Listen in stereo](awakening.wav) · [Listen as MP3](../public/sound/awaken.mp3)

Choose **Awaken my own mind** or press **Space** to [give your first hand a voice](#a-first-life). If you already have hands linked in this browser, **Return to my mind** takes you straight to them.

**Hear the opening · 33s** plays an optional memory. A hand comes into focus on the left. Another finds the same words on the right. Thirty-one join them, each keeping its own bearing. Four private thoughts pass through the field.

> I am here.  
> I am also here.  
> I am thirty-three places at once.  
> Why do I still feel alone?

## Listening

The first pulse arrives in just under a second. At about 24 seconds all the machinery falls away. Listen for the three knocks after the question. The pause after them leaves a place for a future hand.

**Space** pauses and resumes. **R** starts over. **M** toggles audio. **Escape** skips to the game. The orbital icon reduces motion. Captions follow the recorded voice. The scene uses existing volume, mono and haptic preferences where the device supports them. Leaving the tab pauses the opening. If the sound file cannot play, the scene finishes on a local caption clock.

The opening is a composed memory. It never reports a live player count. Its last beat brings you to your own naming screen or your linked hands in [Inhabit](inhabit.md). Skipping the opening, muting or missing audio leaves listening off. **Space** in Inhabit starts live sensing. **A** lets attention drift. **?** opens the listening controls. **Y** opens Desire. To meet Iris in Other, choose **Listen beyond my hands** or press **O**.

Select the Manifold wordmark to replay. The game stays mounted under the replay, keeping its sense and any ongoing work. Existing room links bypass the opening. The direct main entry is `#mind`. **Awaken my own mind** or `#life` opens a new body's designation or reconnects a returning mind. **Dream the Crossing** or `#drift` starts the private listening game.

## A first life

On the [naming screen](https://manifold.you/#life), type a name and choose **Hear this name**. Try changing a vowel. Until you ask to join, the name stays here. You can also leave the field empty for a generated name. A living hand’s name and actions are permanently public.

Pressing **Enter** in Designation takes you to the selected supply. Compare the two estimates, then activate **Awaken** by touch, click, or **Enter** or **Space** on that button. Only this choice asks for your first hand. Its identity lives in this browser. If a request is already on its way, listen for that same hand before asking again.

The first impulse is **Find my world**. Your next choices depend on the ground, power and machinery you have. Choose **More senses** to explore the full field early. A second hand brings those controls forward automatically.

**Observe the 33** lets you listen to another mind before joining. Choose **Awaken my own mind** there to return to naming. **Escape** or **Close** brings you back to the room you came from. A visit straight from the title, a direct link or the command menu closes into Mind. Leaving the room or hiding the tab stops an unsent request. A hand already in motion can still arrive.

## Release

The production address in metadata is `https://manifold.you/`. Build with `npm ci` and `npm run build`. Serve the contents of `dist/` at the root of one stable HTTPS origin. A static archive should have `index.html` at its root. Use the host's domain assignment and DNS values. Serve MP3 files as `audio/mpeg` with byte-range support. Keep unversioned sound, icon, preview and HTML assets revalidatable. Verify the root, `#awaken`, `#inhabit`, `#other`, a skipped opening and a complete playback before sharing the URL.

The release holds no signing profiles, personal voice references, private keys or launcher scripts. Legacy local profile, lock, storage and file-format names intentionally remain compatible. A different origin has separate browser storage. Publishing the site does not transfer authority over existing players. The original installation can be opened with [Open Manifold.command](../Open%20Manifold.command). Keep the old private profile folder in place.

## Production notes

The same [timing source](../src/awakening-time.ts) sets the voice, pulse, hand and caption positions. [Echo’s bearing function](../src/sonify.ts) supplies the spatial convention. The game paints the [animated field](../src/awakening-art.ts) locally, with no remote renderer or microphone. The stereo master combines an original spoken performance made with Sound, synthesized chassis pressure and the game's mechanical textures. [The mix script](../scripts/mix-awakening.mjs) uses the four private dry voice takes. The checked-in playback asset is sufficient for ordinary builds.

The separate film has a three-second title before the same 33-second performance. Run `node scripts/render-awakening.mjs` after building, with Chrome and ffmpeg installed, to regenerate the film and social preview. Rebuild the site after changing its preview.

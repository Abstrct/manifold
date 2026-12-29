# Native season experiment

The Mac prototype draws the 32-body rehearsal with Swift, AppKit, Core Graphics and Core Text. It reads the same twelve incidents in [season.json](../src/season.json) as the browser. This separate experiment runs offline and has no account, service, audio or order layer.

## Run locally

From the repository root on macOS with the Swift toolchain and macOS SDK installed, compile into a temporary directory. No app bundle or binary belongs in the project.

```sh
OUT="$(mktemp -d)"
swiftc -O -module-cache-path "$OUT/cache" native/Season.swift -o "$OUT/Season"
node native/check.mjs "$OUT/Season"
"$OUT/Season" --bench
"$OUT/Season"
```

The parity check uses the project's installed TypeScript dependency. The renderer itself needs only system frameworks and the recording. When starting outside the project root, append an absolute path to `src/season.json`.

The window advances at 60×. Click a body to inspect its branch and reserve. Space pauses, plays or restarts. The arrow keys step through incidents. **R** changes automatic rest, **D** disconnects or restores Delta, **M** toggles moving pulses and **Q** quits. All controls affect the rehearsal alone.

## Headless results

One optimized arm64 run on macOS 15.8.4 with Apple Swift 6.1.2 used a reusable 500 × 500 pixel, 1× RGBA bitmap. Each configuration warmed up once per incident. It then drew ten consecutive frames per incident for 120 measured frames, computing the 32 bodies and painting the complete spatial scene every time. Each row shows elapsed milliseconds per iteration, with p95 at sorted sample 114.

| Condition | Mean | Median | p95 | Maximum |
| --- | ---: | ---: | ---: | ---: |
| Automatic rest, all feeds, pulses | 8.603 | 8.508 | 9.332 | 12.578 |
| Manual care, all feeds, pulses | 8.401 | 8.402 | 9.068 | 9.949 |
| Automatic rest, Delta cut, pulses | 9.526 | 9.450 | 10.161 | 13.011 |
| Automatic rest, all feeds, reduced motion | 8.595 | 8.371 | 9.205 | 30.779 |

The p95 draw times fit a 16.67 ms frame budget in this sample. Reduced motion still produced a 30.779 ms outlier. The benchmark uses a monotonic clock around model construction, painting and bitmap flush. Window controls, display scaling, compositing, vertical synchronization and input delivery are outside the timer. Actual on-screen frame rate and end-to-end latency remain unmeasured. Browser frame intervals include different work. These measurements alone cannot establish which client is faster.

## Model check and limits

`native/check.mjs` executes the browser's pure `episode` function and compares the Swift `--states` output for every incident, with automatic rest on or off and the last branch connected or cut. All 48 scene states and 1,536 body readings matched, including missing readings, charge-independent power margins, visitor precedence, returns and decision counts. Recheck after changing either implementation.

The native loop mirrors the event rules in Swift. The shared input is the recording. Core Graphics approximates the web view's gradients, markers and traveling pulses. The parity check covers the model. It does not compare pixels. The interactive window was compiled. Verification used headless rendering and state comparison. The prototype has no live game integration, deployment target or distribution workflow.

## Browser timing on the same recording

Run `npm run build` followed by `node tests/season-benchmark.mjs`. The offline harness uses headless Chrome 159.0.8154.113, a 1440 × 960 viewport, 1× scaling and a 500 px scene. It changes the playhead on every warm-up frame for twelve frames and then every ten frames for 120 measured intervals. It leaves audio unstarted. The last condition also selects the muted exercise and reduced motion. The intervals below are measured between animation callbacks, in milliseconds.

| Condition | Initial p95 | Initial max | Initial over 34 ms | Second p95 | Second max | Second over 34 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Automatic rest | 66.7 | 83.4 | 13 | 33.3 | 116.6 | 6 |
| Manual care | 16.8 | 133.4 | 5 | 50.1 | 199.9 | 8 |
| Delta cut | 50.1 | 116.7 | 9 | 50.1 | 100.1 | 8 |
| Reduced motion, muted | 16.8 | 50.0 | 1 | 49.9 | 250.1 | 8 |

The second run followed changes that paused background animation and reduced traveling pulses. The median in all four second-run configurations was 16.7 ms. The default p95 improved in this sample while the manual and reduced-motion samples regressed. The two short runs cannot isolate the effect of these changes. The largest observed gap was a quarter of a second. Repeat under controlled load and profile frame stalls before drawing a renderer conclusion. Native offscreen drawing and browser callback intervals cover different work.

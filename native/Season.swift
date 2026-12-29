// An offline mirror of season.ts and nerve.tsx. No game services or credentials.
import AppKit
import CoreText

struct Incident: Decodable {
  let second: Int, source: Int
  let kind: String, title: String, cause: String, action: String, why: String
}

let names =
  "Vesper Caelum Mira Ember Leto Lyra Sable Io Pale Nadir Dawn Reef Altair Cinder Lumen Umbra Tide Sol Terra Eos Orchid Cobalt Aeon Salt Iris Flint Noctis Ariel Zephyr Oriel Keel Vale"
  .components(separatedBy: " ")
let feeds = ["Aster", "Boreal", "Copper", "Delta"]
let args = CommandLine.arguments
let path = args.first(where: { $0.hasSuffix(".json") }) ?? "src/season.json"
let scenes: [Incident]
do {
  scenes = try JSONDecoder().decode(
    [Incident].self, from: Data(contentsOf: URL(fileURLWithPath: path)))
} catch {
  fputs("Open the project root or pass the path to src/season.json.\n", stderr)
  exit(1)
}
guard
  scenes.map({ $0.kind }) == [
    "steady", "work", "power", "cascade", "lost", "alliance", "visitor", "empty", "restore", "race",
    "result", "end",
  ],
  scenes.allSatisfy({ (0..<4).contains($0.source) })
else {
  fputs("The recording changed. Review the Season model first.\n", stderr)
  exit(1)
}

struct Body: Encodable {
  let slot: Int, live: Bool, load: Int?, free: Int?, cue: String, detail: String
  var branch: Int { slot % 4 }
  init(_ n: Int, _ index: Int, care: Bool, cut: Bool) {
    slot = n
    let group = n % 4
    let affected = group == 0 && index >= 2 || group == 1 && index >= 3
    live = !(n == 1 && (4..<8).contains(index) || cut && group == 3)
    let pause = care && affected
    let draw = pause ? 575 : 1075
    let spare = (affected && index < 8 ? 900 : 1350) - draw
    free = live ? spare : nil
    load = live ? draw : nil
    let visitor = n == 0 && (index == 6 || index == 7)
    if !live {
      cue = "lost"
      detail = "Out of reach"
    } else if visitor {
      cue = "visitor"
      detail = "Visitor in orbit"
    } else if spare < 0 {
      cue = "power"
      detail = "175 W short"
    } else if n == 1 && index == 9 {
      cue = "fleet"
      detail = "Opening reserved"
    } else if n == 1 && index == 10 {
      cue = "arrival"
      detail = "4 ore returned"
    } else {
      cue = pause ? "steady" : "ready"
      detail =
        n == 0 && index >= 8 ? "Vein depleted" : pause ? "Extractor resting" : "Both rigs online"
    }
  }
}

struct Episode: Encodable {
  let bodies: [Body], exposed: Int, silent: Int, asks: Int
  init(_ i: Int, care: Bool, cut: Bool) {
    let rows = (0..<32).map { Body($0, i, care: care, cut: cut) }
    bodies = rows
    exposed = rows.filter { ($0.free ?? 0) < 0 }.count
    silent = rows.filter { !$0.live }.count
    var decisions = 0
    for j in 2...10 where j <= i {
      if j <= 3 {
        if !care && !(cut && scenes[j].source == 3) { decisions += 8 }
      } else {
        decisions += 1
      }
    }
    asks = decisions
  }
}

func ink(_ c: Int, _ a: CGFloat = 1) -> CGColor {
  CGColor(
    red: CGFloat((c >> 16) & 255) / 255, green: CGFloat((c >> 8) & 255) / 255,
    blue: CGFloat(c & 255) / 255, alpha: a)
}
let turn = CGFloat.pi * 2
let colors = [0xff9757, 0x6cdbce, 0xb795ed, 0xe7cd7c]
let angles: [CGFloat] = (0..<32).map { n in
  let ring = 1 << Int(log2(Double(max(1, n))))
  let ratio = n == 0 ? 0.0 : Double(2 * (n - ring) + 1) / Double(ring)
  return .pi + 0.32 + .pi * ratio
}
func point(_ angle: CGFloat, _ radius: CGFloat) -> CGPoint {
  CGPoint(x: cos(angle) * radius, y: sin(angle) * radius)
}
func box(_ p: CGPoint, _ r: CGFloat) -> CGRect {
  CGRect(x: p.x - r, y: p.y - r, width: r * 2, height: r * 2)
}
func text(_ ctx: CGContext, _ value: String, _ p: CGPoint, _ size: CGFloat, _ color: CGColor) {
  let font = CTFontCreateWithName("Menlo" as CFString, size, nil)
  let attrs: [NSAttributedString.Key: Any] = [
    .init(kCTFontAttributeName as String): font,
    .init(kCTForegroundColorAttributeName as String): color,
  ]
  let line = CTLineCreateWithAttributedString(NSAttributedString(string: value, attributes: attrs))
  let w = CTLineGetTypographicBounds(line, nil, nil, nil)
  ctx.textMatrix = CGAffineTransform(scaleX: 1, y: -1)
  ctx.textPosition = CGPoint(x: p.x - w / 2, y: p.y + size * 0.35)
  CTLineDraw(line, ctx)
}

let glow = CGGradient(
  colorsSpace: CGColorSpaceCreateDeviceRGB(),
  colors: [ink(0x713b20), ink(0x14292d), ink(0x0c1217)] as CFArray, locations: [0, 0.39, 1])!
func paint(
  _ c: CGContext, _ model: Episode, _ seconds: Int, _ selected: Int, _ elapsed: Double,
  _ motion: Bool
) {
  c.saveGState()
  c.setFillColor(ink(0x0c1217))
  c.fill(CGRect(x: 0, y: 0, width: 500, height: 500))
  c.translateBy(x: 250, y: 250)
  c.scaleBy(x: 500 / 540, y: 500 / 540)
  c.drawRadialGradient(
    glow, startCenter: .zero, startRadius: 0, endCenter: .zero, endRadius: 268, options: [])
  for (i, r) in [86, 96, 136, 175, 207, 232, 252].enumerated() {
    c.setStrokeColor(ink(0x88b8b8, i == 6 ? 0.54 : 0.19))
    c.setLineDash(phase: 0, lengths: i == 6 ? [1, 6] : (i % 2 == 1 ? [3, 7] : []))
    c.setLineWidth(i == 6 ? 7 : 1)
    c.strokeEllipse(in: box(.zero, CGFloat(r)))
  }
  c.setLineWidth(1)
  c.setLineDash(phase: 0, lengths: [])
  for i in 0..<48 {
    let angle = CGFloat(i) * turn / 48
    c.setStrokeColor(ink(0xbed0d0, i % 3 == 0 ? 0.45 : 0.18))
    c.strokeLineSegments(between: [point(angle, 247), point(angle, i % 3 == 0 ? 233 : 241)])
  }
  c.setLineDash(phase: 0, lengths: [2, 6])
  for g in 0..<4 {
    c.setStrokeColor(ink(colors[g], g == selected % 4 ? 0.36 : 0.08))
    c.move(to: point(angles[g], 230))
    for n in stride(from: g + 4, to: 32, by: 4) {
      c.addQuadCurve(to: point(angles[n], 230), control: .zero)
    }
    c.strokePath()
  }
  for b in model.bodies {
    let a = angles[b.slot]
    let p = point(a, 230)
    let active = selected == b.slot
    let tone = !b.live ? 0xb4bdc8 : (b.free ?? 0) < 0 ? 0xff7364 : colors[b.branch]
    let emphasis = b.branch == selected % 4
    c.setLineDash(phase: 0, lengths: b.live ? [] : [4, 8])
    for bend: CGFloat in [-0.12, 0, 0.09] {
      c.setStrokeColor(ink(tone, (emphasis ? 1.0 : 0.18) * (bend == 0 ? 0.74 : 0.45)))
      c.setLineWidth(bend == 0 && emphasis ? 2 : 0.8)
      let origin = point(a - 0.24, 68)
      let first = point(a - 0.7 + bend, 119)
      let last = point(a + 0.24 + bend, 128)
      c.move(to: origin)
      c.addCurve(to: p, control1: first, control2: last)
      c.strokePath()
      if motion && b.live && bend == 0 {
        let t = ((elapsed + Double(b.slot) * 0.57) / 3.9).truncatingRemainder(dividingBy: 1)
        let u = 1 - t
        func cubic(_ x: CGFloat, _ y: CGFloat, _ z: CGFloat, _ w: CGFloat) -> CGFloat {
          u * u * u * x + 3 * u * u * t * y + 3 * u * t * t * z + t * t * t * w
        }
        let mark = CGPoint(
          x: cubic(origin.x, first.x, last.x, p.x), y: cubic(origin.y, first.y, last.y, p.y))
        c.setFillColor(ink(tone, emphasis ? 1 : 0.25))
        c.fillEllipse(in: box(mark, active ? 3 : 1.7))
      }
    }
    c.setLineDash(phase: 0, lengths: b.live ? [] : [3, 3])
    c.setFillColor(ink(0x091216))
    c.fillEllipse(in: box(p, 17))
    let color = ink(tone, emphasis ? 1 : 0.65)
    c.setLineWidth(active ? 2 : 1)
    c.setStrokeColor(color)
    c.strokeEllipse(in: box(p, 14))
    if let load = b.load, let free = b.free {
      c.addArc(
        center: p, radius: 17, startAngle: a,
        endAngle: a + turn * min(1, CGFloat(load) / CGFloat(load + free)), clockwise: false)
      c.strokePath()
    }
    if active { c.strokeEllipse(in: box(p, 20)) }
    if b.cue == "visitor" {
      c.setStrokeColor(ink(0xffe88b))
      c.strokeEllipse(in: box(point(a, 241), 13))
    }
    text(c, b.live ? String(format: "%02d", b.slot + 1) : "×", p, 12, color)
  }
  c.setStrokeColor(ink(0xff9757))
  c.setLineWidth(2)
  c.setLineDash(phase: 0, lengths: [48, 11, 3, 8])
  c.strokeEllipse(in: box(.zero, 66))
  c.setLineDash(phase: 0, lengths: [1, 3])
  c.strokeEllipse(in: box(.zero, 72))
  text(
    c, String(format: "%02d:%02d", seconds / 60, seconds % 60), CGPoint(x: 0, y: -8), 26,
    ink(0xfff2e9))
  let status =
    model.silent > 0
    ? "\(model.silent) SILENT" : model.exposed > 0 ? "\(model.exposed) STRAINED" : "IN REACH"
  text(c, status, CGPoint(x: 0, y: 18), 11, ink(0xdcc4b7))
  c.restoreGState()
}

func benchmark(care: Bool, cut: Bool, motion: Bool) {
  let canvas = CGContext(
    data: nil, width: 500, height: 500, bitsPerComponent: 8, bytesPerRow: 2000,
    space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  canvas.translateBy(x: 0, y: 500)
  canvas.scaleBy(x: 1, y: -1)
  var times = [Double]()
  for frame in -12..<120 {
    let i = frame < 0 ? frame + 12 : frame / 10
    let scene = scenes[i]
    let start = DispatchTime.now().uptimeNanoseconds
    autoreleasepool {
      let state = Episode(i, care: care, cut: cut)
      paint(canvas, state, scene.second, scene.source, Double(frame + 12) / 60, motion)
      canvas.flush()
    }
    let elapsed = DispatchTime.now().uptimeNanoseconds - start
    if frame >= 0 { times.append(Double(elapsed) / 1e6) }
  }
  times.sort()
  let mean = times.reduce(0, +) / 120
  print(
    "care=\(care) cut=\(cut) motion=\(motion) 500x500 x120  "
      + String(
        format: "mean %.3f ms · p50 %.3f · p95 %.3f · max %.3f", mean, (times[59] + times[60]) / 2,
        times[113], times[119]))
}

final class Lens: NSView {
  override var isFlipped: Bool { true }
  override var acceptsFirstResponder: Bool { true }
  var care = true, cut = false, playing = true, motion = true
  var second = 0.0, last = ProcessInfo.processInfo.systemUptime
  var selection: Int?
  var index: Int { scenes.lastIndex { Double($0.second) <= second } ?? 0 }
  @objc func tick() {
    let now = ProcessInfo.processInfo.systemUptime
    defer { last = now }
    guard playing else { return }
    let before = index
    second = min(1800, second + (now - last) * 60)
    if before != index { selection = nil }
    if second == 1800 { playing = false }
    needsDisplay = true
  }
  override func draw(_ dirty: NSRect) {
    let state = Episode(index, care: care, cut: cut)
    let scene = scenes[index]
    let n = selection ?? scenes[index].source
    let body = state.bodies[n]
    let c = NSGraphicsContext.current!.cgContext
    c.setFillColor(ink(0x0c1217))
    c.fill(bounds)
    paint(c, state, Int(second), n, second / 60, motion)
    let selected =
      "\(names[n]) · \(feeds[body.branch]) · \(body.detail)"
      + (body.free.map { " · \($0) W free" } ?? "")
    text(c, selected, CGPoint(x: 250, y: 506), 12, ink(colors[body.branch]))
    text(c, scene.title, CGPoint(x: 250, y: 536), 17, ink(0xe8f5f2))
    text(c, scene.action, CGPoint(x: 250, y: 560), 14, ink(0xff9757))
    text(
      c, "\(state.asks) decisions  ·  \(state.exposed) overloaded  ·  \(state.silent) silent",
      CGPoint(x: 250, y: 592), 12, ink(0xadc1cd))
    let keys =
      "Space \(playing ? "pause" : "play")   ← → step   R \(care ? "auto" : "manual")   D \(cut ? "cut" : "linked")   M motion"
    text(c, keys, CGPoint(x: 250, y: 625), 11, ink(0xa3b3bc))
  }
  override func mouseDown(with event: NSEvent) {
    let p = convert(event.locationInWindow, from: nil)
    let x = p.x - 250
    let y = p.y - 250
    if abs(hypot(x, y) - 230 * 500 / 540) < 21 {
      let angle = atan2(y, x)
      selection = angles.indices.max { cos(angles[$0] - angle) < cos(angles[$1] - angle) }
    } else {
      selection = nil
    }
    needsDisplay = true
  }
  override func keyDown(with event: NSEvent) {
    switch event.keyCode {
    case 123, 124:
      playing = false
      second = Double(scenes[min(11, max(0, index + (event.keyCode == 123 ? -1 : 1)))].second)
      selection = nil
    case 49:
      if second == 1800 {
        second = 0
        selection = nil
      }
      playing.toggle()
    case 53: NSApp.terminate(nil)
    default:
      switch event.charactersIgnoringModifiers?.lowercased() {
      case "m": motion.toggle()
      case "d": cut.toggle()
      case "r": care.toggle()
      case "q": NSApp.terminate(nil)
      default: super.keyDown(with: event)
      }
    }
    needsDisplay = true
  }
}

if args.contains("--states") {
  let sets = [true, false].flatMap { care in
    [false, true].flatMap { cut in scenes.indices.map { Episode($0, care: care, cut: cut) } }
  }
  FileHandle.standardOutput.write(try! JSONEncoder().encode(sets))
} else if args.contains("--bench") {
  benchmark(care: true, cut: false, motion: true)
  benchmark(care: false, cut: false, motion: true)
  benchmark(care: true, cut: true, motion: true)
  benchmark(care: true, cut: false, motion: false)
} else {
  let app = NSApplication.shared
  app.setActivationPolicy(.regular)
  let lens = Lens(frame: NSRect(x: 0, y: 0, width: 500, height: 650))
  let window = NSWindow(
    contentRect: lens.frame, styleMask: [.titled, .closable, .miniaturizable], backing: .buffered,
    defer: false)
  window.isReleasedWhenClosed = false
  window.title = "Manifold · A season in parallel"
  window.contentView = lens
  window.center()
  window.makeKeyAndOrderFront(nil)
  window.makeFirstResponder(lens)
  let _ = NotificationCenter.default.addObserver(
    forName: NSWindow.willCloseNotification, object: window, queue: .main
  ) { _ in NSApp.terminate(nil) }
  Timer.scheduledTimer(
    timeInterval: 1.0 / 60, target: lens, selector: #selector(Lens.tick), userInfo: nil,
    repeats: true)
  app.activate(ignoringOtherApps: true)
  app.run()
}

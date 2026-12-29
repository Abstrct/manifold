import AVFoundation
// A local, read-only lens. Only a bounded anonymous projection crosses from
// Dreaming. There are no web views, networking, game orders or identity APIs.
import AppKit
import CoreText
import Darwin
import ImageIO
import UniformTypeIdentifiers

enum Signal: String, Codable {
  case mine, refine, build, rest, ready, blocked, lost, visitor, credit
  var title: String {
    switch self {
    case .mine: return "Extracting"
    case .refine: return "Refining"
    case .build: return "Forming"
    case .rest: return "Resting"
    case .ready: return "Ready"
    case .blocked: return "Blocked"
    case .lost: return "Out of reach"
    case .visitor: return "Visitor"
    case .credit: return "Credited"
    }
  }
  var tone: Int {
    switch self {
    case .mine: return 0xffb074
    case .refine: return 0x6ff3dc
    case .build: return 0xb8adff
    case .rest: return 0x7b9ca5
    case .ready: return 0x91c7e0
    case .blocked, .visitor: return 0xff817c
    case .lost: return 0x6e7b86
    case .credit: return 0xffdf84
    }
  }
}

struct Hand: Codable, Equatable {
  let state: Signal, watts: Int?, mine: Int, refine: Int, gaps: Int, visits: Int
  var active: Bool { state == .mine || state == .refine || state == .build }
  var alarming: Bool {
    state == .visitor || state == .lost || state == .blocked || (watts ?? 0) < 0
  }
  var power: String {
    guard let w = watts else { return "Power unknown" }
    if abs(w) > 999999 { return w < 0 ? "Power deficit" : "Over 999 kW free" }
    return w < 0 ? "\(abs(w)) W short" : "\(w) W free"
  }
  var valid: Bool {
    [mine, refine, gaps, visits].allSatisfy { (0...1_000_000).contains($0) }
      && (-1_000_000_000_000...1_000_000_000_000).contains(watts ?? 0)
      && (state != .lost || watts == nil)
  }
}

enum Phase: String, Codable {
  case dreaming, stopped, dawn, interrupted
}

enum WindowMode: String, Codable {
  case listen, work
}

struct Reading: Codable, Equatable {
  let version: Int, state: Phase, started: Int, last: Int, until: Int, ended: Int?
  let field: [Hand]
  var mode: WindowMode? = nil
  var valid: Bool {
    guard version == 1, (1...128).contains(field.count), field.allSatisfy(\.valid),
      started > 0, started <= last, last <= until, until < 5_000_000_000_000
    else { return false }
    if mode != nil {
      guard [1, 15, 30, 60, 240, 360, 480, 600, 720].contains(where: { $0 * 60_000 == until - started })
      else { return false }
    } else if !(3_600_000...43_200_000).contains(until - started) { return false }
    if let end = ended, !(last...until).contains(end) { return false }
    switch state {
    case .dreaming: return ended == nil
    case .dawn: return ended == until
    case .stopped: return ended != nil
    case .interrupted: return true
    }
  }
  var reach: Int { field.filter { $0.state != .lost }.count }
  var work: Int { field.filter(\.active).count }
  var attention: Int { field.filter(\.alarming).count }
  var credits: Int { field.reduce(0) { $0 + $1.mine + $1.refine } }
  var mining: Int { field.reduce(0) { $0 + $1.mine } }
  var refining: Int { field.reduce(0) { $0 + $1.refine } }
  var gaps: Int { field.reduce(0) { $0 + $1.gaps } }
  var visits: Int { field.reduce(0) { $0 + $1.visits } }
  var credited: Int { field.filter { $0.mine + $0.refine > 0 }.count }
  var summary: String {
    "\(reach) of \(field.count) hands in reach. \(work) working. \(credits) credits. \(attention) need attention."
  }
  func stale(_ now: Int) -> Bool {
    state == .interrupted
      || (state == .dreaming && (now < last - 1000 || now - last > 90_000 || now > until))
  }
}

func parse(_ data: Data, paired: Bool = false) -> Reading? {
  guard data.count <= 32768, let value = try? JSONDecoder().decode(Reading.self, from: data),
    value.valid, (value.mode != nil) == paired
  else { return nil }
  return value
}

// A paired window has no file fallback and no outbound channel. Read only
// from a pipe created for this launch. Never touch a terminal's flags.
final class WindowFeed {
  enum Result { case open, closed, invalid }
  private var pending = Data()
  private(set) var current: Reading?
  private(set) var clears = 0
  private(set) var missing = false
  init?() {
    var info = stat()
    let flags = fcntl(STDIN_FILENO, F_GETFL)
    guard flags >= 0, fstat(STDIN_FILENO, &info) == 0,
      [S_IFIFO, S_IFSOCK].contains(info.st_mode & S_IFMT),
      fcntl(STDIN_FILENO, F_SETFL, flags | O_NONBLOCK) == 0
    else { return nil }
  }
  func poll() -> Result {
    var chunk = [UInt8](repeating: 0, count: 8192)
    for _ in 0..<8 {
      let count = Darwin.read(STDIN_FILENO, &chunk, 8192)
      if count < 0 { return errno == EAGAIN || errno == EINTR ? .open : .invalid }
      if count == 0 { return pending.isEmpty ? .closed : .invalid }
      pending.append(contentsOf: chunk.prefix(count))
      while let newline = pending.firstIndex(of: 10) {
        let row = pending.prefix(upTo: newline)
        guard row.count < 32768 else { return .invalid }
        if row == Data("{\"signal\":\"clear\"}".utf8) {
          current = nil
          missing = false
          clears += 1
        } else if row == Data("{\"signal\":\"missing\"}".utf8) {
          missing = true
        } else if let reading = parse(row, paired: true) {
          current = reading
          missing = false
        } else {
          return .invalid
        }
        pending.removeSubrange(...newline)
      }
      if pending.count >= 32768 { return .invalid }
    }
    return .open
  }
}

func privateReading() -> Reading? {
  let url = FileManager.default.homeDirectoryForCurrentUser
    .appendingPathComponent("Library/Application Support/Structs Echo/Night/field.json")
  let fd = open(url.path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC)
  guard fd >= 0 else { return nil }
  defer { close(fd) }
  var info = stat()
  guard fstat(fd, &info) == 0, info.st_uid == getuid(), info.st_mode & S_IFMT == S_IFREG,
    info.st_mode & 0o077 == 0, info.st_size > 0, info.st_size <= 32768
  else { return nil }
  let source = FileHandle(fileDescriptor: fd, closeOnDealloc: false)
  guard let bytes = try? source.read(upToCount: 32769) else { return nil }
  return parse(bytes)
}

// A deliberately synthetic current. It has no persistence and never fills a
// missing interval in an observed record.
func practice(_ n: Int, _ step: Int) -> Reading {
  let hands = (0..<n).map { i -> Hand in
    let cycle = (i * 13 + step) % 37
    let state: Signal
    switch cycle {
    case 0: state = .visitor
    case 1: state = .lost
    case 2: state = .blocked
    case 3...5: state = .build
    case 6...11: state = .refine
    case 12...23: state = .mine
    case 24: state = .credit
    case 25...27: state = .ready
    default: state = .rest
    }
    let watts =
      state == .lost ? nil : (state == .blocked ? -75 : (state == .rest ? 525 : 25 + 25 * (i % 7)))
    let visits = (step + i * 13 % 37) / 37 + (i * 13 % 37 == 0 ? 1 : 0)
    return Hand(
      state: state, watts: watts, mine: (i + step) / 24, refine: (step + 2 * i) / 48,
      gaps: (i * 13 + step + 35) / 37, visits: visits)
  }
  return Reading(
    version: 1, state: .dreaming, started: 1000, last: 1000 + step * 3000, until: 43_201_000,
    ended: nil, field: hands)
}

struct Change {
  let slot: Int, rank: Int, description: String
}

func changes(_ previous: Reading?, _ next: Reading) -> [Change] {
  guard let previous, previous.started == next.started, previous.mode == next.mode,
    previous.field.count == next.field.count
  else { return [] }
  var result: [Change] = []
  for i in next.field.indices {
    let a = previous.field[i]
    let b = next.field[i]
    guard a != b else { continue }
    func add(_ rank: Int, _ text: String) {
      result.append(Change(slot: i, rank: rank, description: text))
    }
    if b.state != a.state && b.state == .visitor {
      add(9, "A visitor arrived")
    } else if b.state != a.state && b.state == .lost {
      add(8, "The signal went quiet")
    } else if let w = b.watts, w < 0, (a.watts ?? 0) >= 0 {
      add(7, b.power)
    } else if a.state == .lost && b.state != .lost {
      add(6, "The signal returned")
    } else if b.refine > a.refine {
      add(5, "Refining credit")
    } else if b.mine > a.mine {
      add(5, "Extraction credit")
    } else if b.visits > a.visits {
      add(4, "A visit was recorded")
    } else if b.gaps > a.gaps {
      add(4, "A gap in the reading")
    } else if b.state != a.state {
      add(3, b.state.title)
    } else if b.watts != a.watts {
      add(1, b.power)
    }
  }
  return result.sorted { $0.rank == $1.rank ? $0.slot < $1.slot : $0.rank > $1.rank }
}

// A single voluntary mark outlasts the moving history. Compare only recorded
// counters in the same watch. Never manufacture events in a blind interval.
struct SinceMark {
  let earlier: Reading, later: Reading
  let credited: Int, leader: Int?
  var mining: Int { later.mining - earlier.mining }
  var refining: Int { later.refining - earlier.refining }
  var visits: Int { later.visits - earlier.visits }
  var gaps: Int { later.gaps - earlier.gaps }
  var elapsed: Int { later.last - earlier.last }
  init?(_ a: Reading?, _ b: Reading?) {
    guard let a, let b, a.started == b.started, a.until == b.until, a.mode == b.mode,
      a.field.count == b.field.count, a.last <= b.last else { return nil }
    var hands = 0, best = 0, index: Int?
    for i in a.field.indices {
      let old = a.field[i], new = b.field[i]
      guard new.mine >= old.mine, new.refine >= old.refine, new.visits >= old.visits,
        new.gaps >= old.gaps else { return nil }
      let gained = new.mine - old.mine + new.refine - old.refine
      if gained > 0 { hands += 1 }
      if gained > best {
        best = gained
        index = i
      }
    }
    earlier = a
    later = b
    credited = hands
    leader = index
  }
}

struct Tape {
  var frames: [Reading] = []
  var mark: Reading?
  var comparing = false
  var following = true
  var index = 0
  var current: Reading? { frames.isEmpty ? nil : frames[index] }
  var deltas: [Change] { index > 0 ? changes(frames[index - 1], frames[index]) : [] }
  @discardableResult mutating func accept(_ next: Reading) -> Bool {
    if let prev = frames.last {
      if next.started != prev.started || next.mode != prev.mode || next.field.count != prev.field.count {
        self = Tape()
      } else if next.last < prev.last {
        return false
      } else if next.field == prev.field && next.state == prev.state {
        frames[frames.count - 1] = next
        return false
      }
    }
    frames.append(next)
    if frames.count > 64 {
      frames.removeFirst()
      index = max(0, index - 1)
    }
    if following { index = frames.count - 1 }
    return true
  }
  mutating func select(_ n: Int) {
    guard !frames.isEmpty else { return }
    index = min(max(n, 0), frames.count - 1)
    following = false
  }
  mutating func toggle() {
    following.toggle()
    if following { index = max(0, frames.count - 1) }
  }
}
func number(_ index: Int) -> String { String(format: "%02d", index + 1) }
func epoch() -> Int { Int(Date().timeIntervalSince1970 * 1000) }
func stamp(_ ms: Int) -> String {
  let s = max(0, ms / 1000)
  return String(format: "%02d:%02d:%02d", s / 3600, s % 3600 / 60, s % 60)
}

struct Scene {
  var tape = Tape(), focus = 0
  var paired = false
  var practicing = false, missing = false, motion = true, contrast = false, voice = false,
    taps = false
  var practiceCount = 33, practiceStep = 4
  var replaying = false
  var tally = false
  var selected: Hand? {
    guard let row = tape.current, row.field.indices.contains(focus) else { return nil }
    return row.field[focus]
  }
  var canMark: Bool { status == "Dreaming" || status == "Practice" }
  var interval: SinceMark? { SinceMark(tape.mark, tape.current) }
  var markedSummary: String {
    guard let span = interval else { return "I cannot compare this reading with the mark." }
    let hands = span.credited == 1 ? "one hand" : "\(span.credited) hands"
    let minutes = span.elapsed / 60000
    let time = minutes == 0 ? "under one minute" : (minutes == 1 ? "one minute" : "\(minutes) minutes")
    let count = "\(span.mining) extraction and \(span.refining) refining credits across \(hands)."
    let visits = "\(span.visits) visits. \(span.gaps) hand gaps."
    let limits = status == "Interrupted" || status == "Last signal" ? " Later changes are unknown." : ""
    return "\(source). Since the marked reading, \(time). \(count) \(visits)\(limits)"
  }
  mutating func mark() {
    if tape.mark != nil {
      tape.mark = nil
      tape.comparing = false
    } else if canMark {
      tape.mark = tape.current
    }
  }
  mutating func compare() {
    guard tape.mark != nil else { return }
    tally = false
    tape.comparing.toggle()
  }
  var status: String {
    if replaying { return practicing ? "Practice replay" : "Replay" }
    if practicing { return tape.following ? "Practice" : "Practice paused" }
    guard let frame = tape.current else { return "Waiting" }
    if !tape.following { return "Replay" }
    if frame.state == .interrupted { return "Interrupted" }
    if missing || frame.stale(epoch()) { return "Last signal" }
    switch frame.state {
    case .dreaming: return "Dreaming"
    case .stopped: return "Stopped"
    case .dawn: return "Morning"
    case .interrupted: return "Interrupted"
    }
  }
  var source: String {
    if practicing { return status }
    if paired {
      return "Window · " + (status == "Dreaming" && tape.current?.mode == .listen ? "Listening" : status)
    }
    return tape.current == nil ? status : "Linked · " + status
  }
  var summary: String {
    guard let frame = tape.current else {
      if paired {
        return "Waiting for this Chrome window. Begin a private Dream there or press P to practice."
      }
      return "Waiting. Start a linked watch with the field option or press P to practice."
    }
    if status == "Dreaming" || status == "Practice" { return source + ". " + frame.summary }
    return
      "\(source). At this reading \(frame.reach) of \(frame.field.count) hands were in reach and \(frame.work) were working. \(frame.credits) credits. \(frame.attention) alerts."
  }
  var recap: String {
    guard let frame = tape.current else { return summary }
    let minutes = (frame.last - frame.started) / 60_000
    let span = minutes == 0 ? "Under one minute." :
      (minutes == 1 ? "One minute since the start." : "\(minutes) minutes since the start.")
    let details =
      "\(frame.mining) extraction and \(frame.refining) refining credits across \(frame.credited) hands. \(frame.visits) visits. \(frame.gaps) hand gaps."
    let result =
      "\(source). \(span) At this reading \(frame.reach) of \(frame.field.count) hands were in reach. \(details)"
    if practicing { return result + " These hands are simulated." }
    if status == "Dreaming" {
      if paired { return result + " Return to Chrome and choose Wake now to hear this night." }
      return result + " Open Wake Manifold to end this watch and hear the night."
    }
    if status == "Morning" || status == "Stopped" {
      if paired { return result + " Return to Dreaming in Chrome for the full memory." }
      return result + " Open Wake Manifold for the full memory."
    }
    return result + " Later changes are unknown from this reading."
  }
  var detail: String {
    guard let h = selected else { return summary }
    return
      "\(source). Hand \(focus+1). \(h.state.title). \(h.power). \(h.mine) extraction and \(h.refine) refining credits. \(h.visits) visits. \(h.gaps) gaps."
  }
  mutating func train(_ count: Int) {
    practicing = true
    tape = Tape()
    practiceCount = count
    practiceStep = 4
    for step in 0...practiceStep { tape.accept(practice(count, step)) }
    focus = min(focus, count - 1)
  }
  mutating func move(_ direction: Int) {
    guard let n = tape.current?.field.count else { return }
    focus = ((focus + direction) % n + n) % n
  }
}

let canvas = CGSize(width: 1136, height: 760)
let center = CGPoint(x: 337, y: 352)
let tau = CGFloat.pi * 2
let ice = 0x80e8d5
let pearl = 0xe3f6f3
let ash = 0x87a7b0
let copper = 0xffb47a
func ink(_ n: Int, _ opacity: CGFloat = 1) -> CGColor {
  CGColor(
    red: CGFloat(n >> 16 & 255) / 255, green: CGFloat(n >> 8 & 255) / 255,
    blue: CGFloat(n & 255) / 255, alpha: opacity)
}
func rect(_ p: CGPoint, _ r: CGFloat) -> CGRect {
  CGRect(x: p.x - r, y: p.y - r, width: 2 * r, height: 2 * r)
}
func polar(_ a: CGFloat, _ r: CGFloat) -> CGPoint { CGPoint(x: cos(a) * r, y: sin(a) * r) }
func at(_ n: Int, _ count: Int) -> CGFloat {
  let total = count + (count < 128 ? 1 : 0)
  let fraction =
    (CGFloat(n) + 0.44 * CGFloat(n / 8)) / (CGFloat(total) + 0.44 * ceil(CGFloat(total) / 8))
  return -.pi / 2 + 0.09 + tau * fraction
}
func path(_ c: CGContext, _ a: CGPoint, _ b: CGPoint, _ width: CGFloat, _ color: CGColor) {
  c.setLineWidth(width)
  c.setStrokeColor(color)
  c.move(to: a)
  c.addLine(to: b)
  c.strokePath()
}
func line(
  _ c: CGContext, _ x: CGFloat, _ y: CGFloat, _ xx: CGFloat, _ yy: CGFloat, _ color: CGColor
) {
  path(c, CGPoint(x: x, y: y), CGPoint(x: xx, y: yy), 1, color)
}
func disk(_ c: CGContext, _ point: CGPoint, _ r: CGFloat, _ color: CGColor) {
  c.setFillColor(color)
  c.fillEllipse(in: rect(point, r))
}
func circle(_ c: CGContext, _ point: CGPoint, _ r: CGFloat, _ color: CGColor, _ width: CGFloat = 1)
{
  c.setStrokeColor(color)
  c.setLineWidth(width)
  c.strokeEllipse(in: rect(point, r))
}
func shade(_ c: CGContext, _ p: CGPoint, _ r: CGFloat, _ color: Int, _ alpha: CGFloat) {
  let stops = [ink(color, alpha), ink(color, alpha * 0.32), ink(color, 0)] as CFArray
  if let gradient = CGGradient(
    colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: stops, locations: [0, 0.38, 1])
  {
    c.drawRadialGradient(
      gradient, startCenter: p, startRadius: 0, endCenter: p, endRadius: r, options: [])
  }
}
enum Face: String {
  case mono = "Menlo"
  case regular = "AvenirNext-Regular"
  case bold = "AvenirNext-DemiBold"
  case thin = "AvenirNext-UltraLight"
}
func label(
  _ c: CGContext, _ value: String, _ x: CGFloat, _ y: CGFloat, _ size: CGFloat, _ color: CGColor,
  _ face: Face = .mono, _ align: CGFloat = 0, _ spacing: CGFloat = 0
) {
  let font = CTFontCreateWithName(face.rawValue as CFString, size, nil)
  let attrs: [NSAttributedString.Key: Any] = [
    .init(kCTFontAttributeName as String): font,
    .init(kCTForegroundColorAttributeName as String): color,
    .init(kCTKernAttributeName as String): spacing,
  ]
  let row = CTLineCreateWithAttributedString(NSAttributedString(string: value, attributes: attrs))
  let width = CTLineGetTypographicBounds(row, nil, nil, nil)
  c.textMatrix = CGAffineTransform(scaleX: 1, y: -1)
  c.textPosition = CGPoint(x: x - width * align, y: y + size * 0.34)
  CTLineDraw(row, c)
}
func glyph(_ c: CGContext, _ h: Hand, _ p: CGPoint, _ r: CGFloat, _ tint: Int) {
  let color = ink(tint)
  disk(c, p, r + 1, ink(0x050e13))
  c.saveGState()
  c.translateBy(x: p.x, y: p.y)
  c.setLineWidth(1.5)
  c.setStrokeColor(color)
  switch h.state {
  case .mine:
    c.rotate(by: .pi / 4)
    c.stroke(rect(.zero, r * 0.75))
    disk(c, .zero, 1.6, color)
  case .refine:
    circle(c, .zero, r, color, 1.6)
    disk(c, .zero, r * 0.52, color)
  case .build:
    c.stroke(rect(.zero, r * 0.8))
  case .visitor:
    c.move(to: CGPoint(x: 0, y: -r - 2))
    c.addLine(to: CGPoint(x: r + 1, y: r))
    c.addLine(to: CGPoint(x: -r - 1, y: r))
    c.closePath()
    c.strokePath()
  case .blocked:
    path(c, CGPoint(x: -r, y: -r), CGPoint(x: r, y: r), 2, color)
    path(c, CGPoint(x: r, y: -r), CGPoint(x: -r, y: r), 2, color)
  case .lost:
    c.setLineDash(phase: 0, lengths: [2, 3])
    circle(c, .zero, r, color, 1.5)
  case .credit:
    for j in 0..<4 {
      let a = CGFloat(j) * tau / 8
      path(c, polar(a, -r - 1), polar(a, r + 1), 1.6, color)
    }
  case .rest: disk(c, .zero, r * 0.54, color)
  case .ready: circle(c, .zero, r * 0.84, color, 1.4)
  }
  c.restoreGState()
}
func bezier(_ p: CGPoint, _ a: CGPoint, _ b: CGPoint, _ q: CGPoint, _ t: CGFloat) -> CGPoint {
  let u = 1 - t
  func mix(_ p: CGFloat, _ a: CGFloat, _ b: CGFloat, _ q: CGFloat) -> CGFloat {
    let first = u * u * u * p + 3 * t * u * u * a
    let last = 3 * u * t * t * b + t * t * t * q
    return first + last
  }
  return CGPoint(x: mix(p.x, a.x, b.x, q.x), y: mix(p.y, a.y, b.y, q.y))
}
func paintLattice(_ c: CGContext, _ scene: Scene, _ time: CGFloat) {
  c.saveGState()
  c.translateBy(x: center.x, y: center.y)
  let sample = scene.tape.current
  let span = scene.tape.comparing ? scene.interval : nil
  let n = sample?.field.count ?? 0
  let live = scene.status == "Dreaming" || scene.status == "Practice"
  let t = live && scene.motion ? time : 0
  let strong = scene.contrast
  let dim: CGFloat = strong ? 0.76 : 0.32
  let gold = scene.selected?.state.tone ?? ice
  if !strong {
    shade(c, .zero, 310, 0x164454, 0.45)
    shade(c, .zero, 185, gold, 0.09)
  }
  for i in 0..<180 {
    let a = tau * CGFloat(i) / 180
    let major = i % 5 == 0
    path(
      c, polar(a, 251), polar(a, major ? 261 : 254), major ? 1.2 : 0.7,
      ink(ice, major ? dim : dim * 0.62))
  }
  for r: CGFloat in [87, 167, 219, 246] {
    c.setLineDash(phase: 0, lengths: r == 246 ? [] : [1, 5])
    circle(c, .zero, r, ink(0x7dd1c9, dim * 0.6))
  }
  c.setLineDash(phase: 0, lengths: [])
  if let reading = sample {
    let count = n > 64 ? 3 : 7
    let r: CGFloat = n > 84 ? 4.0 : n > 48 ? 5.4 : 7
    // Angles increase outwards in a flipped drawing context. Ribbons retain
    // their handedness as the observer moves between seats.
    for i in reading.field.indices {
      let hand = reading.field[i]
      let a = at(i, n)
      let focused = scene.focus == i
      let tint = hand.state.tone
      let power: CGFloat = focused ? 0.95 : (hand.active ? 0.52 : 0.25)
      let gain = strong ? 1 : power
      if hand.state == .lost {
        c.setLineDash(phase: 0, lengths: [2, 10])
        path(c, polar(a, 174), polar(a, 230), 1, ink(tint, 0.9))
        c.setLineDash(phase: 0, lengths: [])
        continue
      }
      let strands = focused ? count + 3 : count
      for k in 0..<strands {
        let seed = CGFloat(i * 41 + k * 13 + 8)
        let wobble = sin(seed * 1.7 + t * 0.19) * 0.09
        let p = polar(a - 1.65 + wobble, 74 + sin(seed) * 4)
        let b = polar(a - 0.56 + wobble + sin(seed) * 0.22, 118 + cos(seed) * 27)
        let d = polar(a - 0.24 + sin(seed * 2) * 0.15, 204 + sin(seed * 1.34) * 33)
        let q = polar(a, 232)
        c.setStrokeColor(ink(tint, gain * (k == 0 ? 0.92 : 0.22)))
        c.setLineWidth(k == 0 && focused ? 2 : 0.7)
        c.move(to: p)
        c.addCurve(to: q, control1: b, control2: d)
        c.strokePath()
        if (hand.active || hand.state == .credit) && k < 2 {
          let speed: CGFloat = hand.state == .refine ? 0.13 : 0.18
          let x = (t * speed + seed * 0.713).truncatingRemainder(dividingBy: 1)
          let spark = bezier(p, b, d, q, x)
          if !strong { disk(c, spark, 4, ink(tint, 0.15)) }
          disk(c, spark, k == 0 ? 1.8 : 1.2, ink(0xf6ffff, 0.95))
        }
      }
    }
    for i in reading.field.indices {
      let hand = reading.field[i]
      let a = at(i, n)
      let p = polar(a, 232)
      let focused = i == scene.focus
      if hand.active && !strong { shade(c, p, 22, hand.state.tone, 0.42) }
      glyph(c, hand, p, r, hand.state.tone)
      if let span {
        let mark = span.earlier.field[i]
        if hand.mine > mark.mine {
          path(c, polar(a, 191), polar(a, 203), 3.6, ink(copper))
        }
        if hand.refine > mark.refine {
          path(c, polar(a, 209), polar(a, 217), 3.6, ink(ice))
        }
      }
      if focused {
        circle(c, p, r + 5, ink(pearl), 1.3)
        path(c, polar(a, 246), polar(a, 264), 1.5, ink(pearl))
        let dot = polar(a, 272)
        disk(c, dot, 3, ink(pearl))
      }
      if i % 8 == 0 {
        let offset = polar(a, 287)
        label(
          c, number(i), offset.x, offset.y, 12, ink(focused ? pearl : (strong ? pearl : ash)),
          .mono, 0.5)
      }
    }
    if n < 128 {
      let a = at(n, n)
      let p = polar(a, 232)
      c.setLineDash(phase: 0, lengths: [3, 4])
      circle(c, p, r + 2, ink(ice, 0.7 + sin(t) * 0.2), 1.8)
      c.setLineDash(phase: 0, lengths: [])
      let signal = polar(a, 281)
      label(c, "+", signal.x, signal.y, 15, ink(ice), .mono, 0.5)
    }
  }
  let breath: CGFloat = sin(t * 0.75)
  disk(c, .zero, 76, ink(strong ? 0 : 0x06181e))
  if !strong { shade(c, .zero, 77, gold, 0.18) }
  circle(c, .zero, 76 + breath * 2, ink(gold, 0.68), 1.3)
  circle(c, .zero, 60, ink(gold, 0.2))
  for i in 0..<96 {
    let a = tau * CGFloat(i) / 96
    let pulse = i % 8 == 0 ? 6.0 : 2.0
    path(c, polar(a, 65), polar(a, 65 + pulse), 1, ink(gold, 0.35))
  }
  let total = span?.credited ?? sample?.reach
  label(c, total.map(String.init) ?? "—", 0, -8, n > 99 ? 42 : 52, ink(pearl), .regular, 0.5)
  label(c, span != nil ? "CREDITED" : "IN REACH", 0, 27, 10, ink(gold), .mono, 0.5, 1.6)
  c.restoreGState()
}

func paint(_ c: CGContext, _ scene: Scene, _ time: Double) {
  let base = scene.contrast ? 0x000000 : 0x061015
  let dim = ink(scene.contrast ? pearl : ash)
  let fine = ink(scene.contrast ? ash : 0x25404a)
  let text = ink(pearl)
  c.setFillColor(ink(base))
  c.fill(CGRect(origin: .zero, size: canvas))
  if !scene.contrast {
    shade(c, CGPoint(x: 340, y: 318), 510, 0x1d5059, 0.29)
    shade(c, CGPoint(x: 1110, y: 38), 305, 0x103242, 0.24)
  }
  c.setLineCap(.round)
  for r: CGFloat in [4, 9, 14] {
    circle(c, CGPoint(x: 56, y: 36), r, ink(ice, 1.24 - r * 0.055), 1.5)
  }
  label(c, "MANIFOLD", 84, 35, 15, text, .bold, 0, 4)
  label(c, "TACTILE FIELD", 240, 36, 11, dim, .mono, 0, 2.4)
  let current = scene.tape.current
  let status = scene.status
  let tone = status == "Dreaming" ? ice : status == "Last signal" ? 0xff817c : copper
  disk(c, CGPoint(x: 677, y: 36), 4, ink(tone))
  label(c, scene.source.uppercased(), 695, 36, 12, ink(tone), .mono, 0, 1.7)
  if let state = current {
    label(
      c, stamp(state.last - state.started) + "   /   " + stamp(state.until - state.started), 1080,
      36, 12, dim, .mono, 1)
  }
  paintLattice(c, scene, time)
  line(c, 674, 80, 1080, 80, fine)
  if scene.tape.comparing && scene.interval == nil {
    label(c, "SINCE MY MARK", 674, 116, 13, dim, .mono, 0, 2)
    label(c, "Out of reach", 671, 171, 47, text, .regular)
    label(c, "I can’t compare this reading with my mark.", 674, 225, 18, dim, .regular)
    label(c, "D   Return to one hand", 674, 282, 16, ink(ice), .mono)
  } else if let frame = current, scene.tally || scene.tape.comparing {
    let span = scene.tape.comparing ? scene.interval : nil
    let credited = span?.credited ?? frame.credited
    let mining = span?.mining ?? frame.mining
    let refining = span?.refining ?? frame.refining
    label(c, span == nil ? "NIGHT TALLY" : "SINCE MY MARK", 674, 116, 13, dim, .mono, 0, 2)
    if let span {
      label(c, "+" + stamp(span.elapsed), 1080, 116, 13, ink(ice), .mono, 1)
      let steps = mining + refining
      let title = steps == 1 ? "One new step" : "\(steps) new steps"
      label(c, title, 671, 171, steps > 99999 ? 34 : 47, text, .regular)
    } else {
      label(c, "\(frame.reach) answered", 671, 171, 47, text, .regular)
    }
    label(
      c, "\(credited) of \(frame.field.count) hands earned credit.", 674, 225, 18, ink(ice),
      .regular)
    for (i, pair) in [
      ("Extraction steps", mining), ("Refining steps", refining),
      ("Arriving visitors", span?.visits ?? frame.visits), ("Gaps across hands", span?.gaps ?? frame.gaps),
    ].enumerated() {
      let y = CGFloat(291 + i * 55)
      line(c, 674, y - 27, 1080, y - 27, fine)
      label(c, pair.0, 674, y, 18, text, .regular)
      label(c, String(pair.1), 1080, y, 24, ink(i == 0 ? copper : i == 1 ? ice : pearl), .mono, 1)
    }
    line(c, 674, 482, 1080, 482, fine)
    let live = status == "Dreaming"
    let saved = status == "Morning" || status == "Stopped"
    if let span {
      let uncertain = status == "Interrupted" || status == "Last signal"
      let guidance = uncertain ? "Later changes may be missing." :
        (span.leader == nil ? "No new steps reached this reading." : "F   Find the hand with the most new steps")
      label(c, guidance, 674, 526, 17, uncertain ? ink(copper) : dim, .regular)
      label(c, "A   Hear these changes", 674, 558, 17, ink(ice), .regular)
    } else if scene.practicing {
      label(c, "These hands are simulated.", 674, 526, 17, dim, .regular)
      label(c, "P   Return to the linked field", 674, 558, 16, ink(ice), .regular)
    } else if live || saved {
      label(
        c, live ? "Wake early and hear this watch" : "Hear the full memory in Dreaming", 674, 526,
        17, dim, .regular)
      let origin = scene.paired
        ? (live ? "In Chrome, choose Wake now" : "Return to Dreaming in Chrome")
        : "Open Wake Manifold.command"
      label(c, origin, 674, 558, 17, ink(ice), .regular)
    } else {
      label(c, "Only this reading is known here.", 674, 526, 17, dim, .regular)
      label(c, "Later changes may be missing.", 674, 558, 17, ink(copper), .regular)
    }
    label(c, (span == nil ? "B" : "D") + "   Return to one hand", 674, 600, 14, text, .mono)
  } else if let frame = current, let selected = scene.selected {
    let tint = ink(selected.state.tone)
    label(
      c, "HAND  " + number(scene.focus) + "   /   " + String(frame.field.count), 674, 116, 13, dim,
      .mono, 0, 2)
    label(c, selected.state.title, 671, 171, 50, text, .regular)
    glyph(c, selected, CGPoint(x: 684, y: 225), 8, selected.state.tone)
    label(c, selected.power, 705, 225, 18, tint, .regular)
    line(c, 674, 261, 1080, 261, fine)
    for (i, pair) in [
      ("EXTRACT", selected.mine), ("REFINE", selected.refine), ("VISITS", selected.visits),
      ("GAPS", selected.gaps),
    ].enumerated() {
      let x = 674 + CGFloat(i) * 109
      label(c, pair.0, x, 296, 11, dim, .mono, 0, 1.6)
      label(c, String(pair.1), x, 337, pair.1 > 9999 ? 18 : 30, text, .regular)
    }
    line(c, 674, 382, 1080, 382, fine)
    label(
      c, (status == "Dreaming" || status == "Practice") ? "ALL HANDS" : "LAST READING", 674, 414,
      12, dim, .mono, 0, 1.6)
    label(
      c, "\(frame.work) at work   ·   \(frame.credits) credits   ·   \(frame.attention) alerts",
      674, 453, 18, text, .regular)
    let events = scene.tape.deltas
    let recent = scene.tape.index == 0 ? "FIRST READING" : "WHAT CHANGED"
    label(c, recent, 674, 503, 12, dim, .mono, 0, 1.6)
    if events.isEmpty {
      label(
        c, status == "Dreaming" ? "Listening for a change." : "One reading held in memory.",
        674, 545, 17, text, .regular)
    }
    for (j, delta) in events.prefix(3).enumerated() {
      let y: CGFloat = 543 + 32 * CGFloat(j)
      label(c, number(delta.slot), 674, y, 14, ink(frame.field[delta.slot].state.tone))
      label(c, delta.description, 718, y, 17, text, .regular)
    }
  } else {
    label(c, "No reading yet", 671, 164, 46, text, .regular)
    if scene.paired {
      label(c, "Begin a Dream in the paired Chrome window.", 674, 226, 18, dim, .regular)
      label(c, "Choose Listen only or Work & dream.", 674, 260, 18, ink(ice), .regular)
      label(c, "Only linked hands can reach this field.", 674, 332, 17, text, .regular)
      label(c, "Chrome holds the sound and every order.", 674, 365, 17, text, .regular)
    } else {
      label(c, "Keep Dreaming needs the --field option.", 674, 226, 18, dim, .regular)
      label(c, "For sound, open Dream and Feel.command.", 674, 260, 18, ink(ice), .regular)
      label(c, "This view can listen, pause and replay.", 674, 332, 17, text, .regular)
      label(c, "It cannot give an order.", 674, 365, 17, text, .regular)
    }
    label(c, "Press P to practice with 33 synthetic hands.", 674, 440, 18, ink(copper), .regular)
  }
  if let mark = scene.tape.mark {
    label(c, "T  clear " + stamp(mark.last - mark.started), 48, 617, 13, dim)
    label(c, scene.tape.comparing ? "D  return" : "D  since my mark", 48, 641, 13, ink(ice))
  } else if scene.canMark {
    label(c, "T  mark this reading", 48, 641, 13, ink(ice))
  }
  line(c, 48, 663, 1080, 663, fine)
  let frames = scene.tape.frames
  if !frames.isEmpty {
    for i in frames.indices {
      let x: CGFloat = 674 + CGFloat(i) * min(20, 406 / CGFloat(max(1, frames.count - 1)))
      let selected = i == scene.tape.index
      line(c, x, 650, x, selected ? 632 : 642, selected ? ink(ice) : dim)
      if selected { disk(c, CGPoint(x: x, y: 632), 2.4, ink(ice)) }
    }
  }
  let voice = scene.voice ? "on" : "off"
  let tap = scene.taps ? "on" : "off"
  label(
    c,
    "← →  hand     ↑ ↓  eight     [ ]  changes     Space  "
      + (scene.tape.following ? "pause" : "follow") + "     R  replay     F  focus change", 48, 692,
    13, text)
  label(
    c, "A  summary    B  night tally    S  voice " + voice + "    H  touch " + tap, 48, 724, 13,
    ink(ice))
  label(
    c, "M  motion     C  contrast     P  practice     N  scale     Q  quit", 1080, 724, 13, dim,
    .mono, 1)
  label(
    c,
    String(frames.isEmpty ? 0 : scene.tape.index + 1) + " / " + String(frames.count) + " readings",
    1080, 692, 13, dim, .mono, 1)
}

func render(_ path: String, _ count: Int, _ mode: String) throws {
  let scale: CGFloat = 1.5
  guard
    let c = CGContext(
      data: nil, width: Int(canvas.width * scale), height: Int(canvas.height * scale),
      bitsPerComponent: 8,
      bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
  else { throw CocoaError(.coderInvalidValue) }
  c.translateBy(x: 0, y: canvas.height * scale)
  c.scaleBy(x: scale, y: -scale)
  var scene = Scene()
  scene.paired = mode == "--render-window"
  if !scene.paired { scene.train(count) }
  if mode == "--render-since" {
    scene.mark()
    scene.tape.accept(practice(count, 14))
    scene.compare()
  }
  scene.tally = mode == "--render-tally"
  scene.focus = min(6, count - 1)
  paint(c, scene, 5)
  let data = NSMutableData()
  guard let image = c.makeImage(),
    let sink = CGImageDestinationCreateWithData(data, UTType.png.identifier as CFString, 1, nil)
  else { throw CocoaError(.fileWriteUnknown) }
  CGImageDestinationAddImage(sink, image, nil)
  guard CGImageDestinationFinalize(sink) else { throw CocoaError(.fileWriteUnknown) }
  try (data as Data).write(to: URL(fileURLWithPath: path), options: .withoutOverwriting)
}

final class FieldView: NSView {
  override var acceptsFirstResponder: Bool { true }
  override var isFlipped: Bool { true }
  private var scene = Scene()
  private var lastSample = 0.0, lastStep = 0.0, lastCue = 0.0
  private var status = ""
  private var stream: WindowFeed?, clears = 0
  private var screenAsleep = false
  private var speaking: AVSpeechSynthesizer?
  private var speech: AVSpeechSynthesizer {
    if let speaking { return speaking }
    let synth = AVSpeechSynthesizer()
    speaking = synth
    return synth
  }
  private lazy var speaker = AVSpeechSynthesisVoice.speechVoices().first {
    $0.identifier.hasPrefix("com.apple.") && $0.language.hasPrefix("en")
  }
  var scale: CGFloat { min(bounds.width / canvas.width, bounds.height / canvas.height) }
  var origin: CGPoint {
    CGPoint(
      x: (bounds.width - canvas.width * scale) / 2, y: (bounds.height - canvas.height * scale) / 2)
  }
  func start(practice: Bool, feed: WindowFeed?) {
    stream = feed
    scene.paired = feed != nil
    let center = NotificationCenter.default
    center.addObserver(self, selector: #selector(inactive), name: NSWindow.didResignKeyNotification, object: window)
    center.addObserver(self, selector: #selector(inactive), name: NSApplication.didResignActiveNotification, object: nil)
    center.addObserver(self, selector: #selector(exposure), name: NSWindow.didChangeOcclusionStateNotification, object: window)
    let workspace = NSWorkspace.shared.notificationCenter
    workspace.addObserver(self, selector: #selector(rest), name: NSWorkspace.screensDidSleepNotification, object: nil)
    workspace.addObserver(self, selector: #selector(returning), name: NSWorkspace.screensDidWakeNotification, object: nil)
    scene.motion = !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
    scene.contrast = NSWorkspace.shared.accessibilityDisplayShouldIncreaseContrast
    setAccessibilityElement(true)
    setAccessibilityRole(.group)
    setAccessibilityLabel("Manifold tactile field")
    setAccessibilityHelp(
      "A speaks the summary. B speaks a night tally. T marks the latest reading or clears the mark. D compares changes since the mark. A speaks the comparison. S toggles speech. H toggles touch. Arrows move between hands. F finds the strongest change or most new steps. Brackets step through readings. R replays. Space pauses or follows. P toggles practice."
    )
    if practice { scene.train(33) }
    tick()
    present()
  }
  private var canCue: Bool {
    !screenAsleep && NSApp.isActive && window?.isKeyWindow == true &&
      window?.occlusionState.contains(.visible) == true
  }
  private func quiet() {
    if let speaking, speaking.isSpeaking { speaking.stopSpeaking(at: .immediate) }
    if scene.paired && (scene.voice || scene.taps) {
      scene.voice = false
      scene.taps = false
      present()
    }
  }
  @objc private func inactive(_ note: Notification) { quiet() }
  @objc private func exposure(_ note: Notification) {
    if !canCue { quiet() }
  }
  @objc private func rest(_ note: Notification) {
    screenAsleep = true
    quiet()
  }
  @objc private func returning(_ note: Notification) {
    screenAsleep = false
    present()
  }
  private func announce(_ value: String, spoken: Bool = false, interrupt: Bool = true) {
    guard canCue else { return }
    if spoken || scene.voice, let speaker {
      if speech.isSpeaking {
        if !interrupt { return }
        speech.stopSpeaking(at: .immediate)
      }
      let line = AVSpeechUtterance(string: value)
      line.voice = speaker
      line.rate = 0.53
      speech.speak(line)
    } else {
      NSAccessibility.post(
        element: self, notification: .announcementRequested,
        userInfo: [
          .announcement: value, .priority: NSAccessibilityPriorityLevel.medium.rawValue,
        ])
    }
  }
  private func touch(_ alert: Bool = false) {
    if scene.taps && canCue {
      NSHapticFeedbackManager.defaultPerformer.perform(
        alert ? .levelChange : .alignment, performanceTime: .now)
    }
  }
  private func present() {
    guard !screenAsleep else { return }
    needsDisplay = true
    let marker = scene.tape.mark == nil ? "" : " Reading marked. D compares changes."
    let plain = scene.tally ? scene.recap : scene.summary + " " + scene.detail
    setAccessibilityValue(scene.tape.comparing ? scene.markedSummary : plain + marker)
  }
  private func notice(_ now: Double) {
    if let first = scene.tape.deltas.first, now - lastCue >= 2.5 {
      let phrase = "Hand \(first.slot+1). " + first.description
      if scene.voice { announce(phrase, interrupt: first.rank > 6) }
      touch(first.rank > 6)
      lastCue = now
    }
  }
  @objc func tick() {
    let now = ProcessInfo.processInfo.systemUptime
    var changed = false
    if now - lastSample >= (scene.practicing ? 3 : 1) {
      lastSample = now
      if let stream {
        guard stream.poll() == .open else {
          quiet()
          NSApp.terminate(nil)
          return
        }
        if clears != stream.clears {
          clears = stream.clears
          if !scene.practicing && scene.tape.current != nil {
            quiet()
            scene.tape = Tape()
            scene.focus = 0
            scene.tally = false
            scene.replaying = false
          }
        }
      }
      if scene.practicing {
        if scene.tape.following {
          scene.practiceStep = (scene.practiceStep + 1) % 14_399
          if scene.practiceStep == 0 { scene.train(scene.practiceCount) }
          changed = scene.tape.accept(practice(scene.practiceCount, scene.practiceStep))
        }
      } else if let next = scene.paired ? stream?.current : privateReading() {
        scene.missing = stream?.missing ?? false
        changed = scene.tape.accept(next)
        scene.focus = min(scene.focus, next.field.count - 1)
      } else {
        scene.missing = true
      }
      if scene.source != status {
        if !status.isEmpty {
          if scene.voice { announce(scene.summary) }
          touch(scene.missing)
        }
        status = scene.source
      } else if changed && scene.tape.following {
        notice(now)
      }
      present()
    }
    if scene.replaying && now - lastStep >= 3 {
      lastStep = now
      if scene.tape.index + 1 < scene.tape.frames.count {
        scene.tape.select(scene.tape.index + 1)
        notice(now)
      } else {
        scene.replaying = false
      }
      present()
    }
    if !screenAsleep && scene.motion && scene.tape.following && window?.occlusionState.contains(.visible) == true
      && (scene.status == "Dreaming" || scene.status == "Practice")
    {
      needsDisplay = true
    }
  }
  override func draw(_ dirtyRect: NSRect) {
    guard let c = NSGraphicsContext.current?.cgContext else { return }
    c.setFillColor(ink(0x061015))
    c.fill(bounds)
    c.saveGState()
    c.translateBy(x: origin.x, y: origin.y)
    c.scaleBy(x: scale, y: scale)
    paint(c, scene, ProcessInfo.processInfo.systemUptime)
    c.restoreGState()
  }
  private func seek(_ index: Int) {
    scene.replaying = false
    scene.tape.select(index)
    touch()
    if let first = scene.tape.deltas.first {
      announce("Hand \(first.slot+1). " + first.description)
    } else {
      announce(scene.summary)
    }
    present()
  }
  private func focus(_ value: Int) {
    scene.tally = false
    scene.tape.comparing = false
    scene.focus = value
    present()
    touch(scene.selected?.alarming == true)
    announce(scene.detail)
  }
  override func mouseDown(with event: NSEvent) {
    guard let frame = scene.tape.current else { return }
    let point = convert(event.locationInWindow, from: nil)
    let x = (point.x - origin.x) / scale
    let y = (point.y - origin.y) / scale
    if (620...662).contains(y), x >= 665 {
      let step = min(20, 406 / CGFloat(max(1, scene.tape.frames.count - 1)))
      seek(Int(((x - 674) / step).rounded()))
      return
    }
    if abs(hypot(x - center.x, y - center.y) - 232) < 24 {
      let a = atan2(y - center.y, x - center.x)
      let n = frame.field.count
      if let nearest = frame.field.indices.max(by: { cos(at($0, n) - a) < cos(at($1, n) - a) }) {
        focus(nearest)
      }
    }
  }
  override func keyDown(with event: NSEvent) {
    let key = event.charactersIgnoringModifiers?.lowercased()
    if key == "q" || event.keyCode == 53 {
      NSApp.terminate(nil)
      return
    }
    if event.modifierFlags.contains(.command) || event.modifierFlags.contains(.control) {
      super.keyDown(with: event)
      return
    }
    switch event.keyCode {
    case 123, 124, 125, 126:
      let distance = [123: -1, 124: 1, 125: 8, 126: -8][Int(event.keyCode)]!
      scene.move(distance)
      focus(scene.focus)
      return
    case 49:
      if scene.replaying { scene.replaying = false } else { scene.tape.toggle() }
      announce(scene.tape.following ? "Following. " + scene.summary : "Paused.")
    default:
      if event.isARepeat && !(key == "[" || key == "]") { return }
      switch key {
      case "[":
        seek(scene.tape.index - 1)
        return
      case "]":
        seek(scene.tape.index + 1)
        return
      case "a": announce(scene.tape.comparing ? scene.markedSummary : scene.summary, spoken: true)
      case "t": scene.mark()
      case "d": scene.compare()
      case "b":
        scene.tape.comparing = false
        if scene.tape.current != nil { scene.tally.toggle() }
        if scene.tally || scene.tape.current == nil {
          announce(scene.recap, spoken: true)
        } else {
          if speech.isSpeaking { speech.stopSpeaking(at: .immediate) }
          announce(scene.detail)
        }
      case "s":
        scene.voice.toggle()
        if scene.voice && speaker == nil {
          scene.voice = false
          announce("No installed English voice.")
        } else if scene.voice {
          announce(scene.summary)
        } else {
          speech.stopSpeaking(at: .immediate)
        }
      case "h":
        scene.taps.toggle()
        touch()
        announce(scene.taps ? "Touch on." : "Touch off.")
      case "m":
        scene.motion.toggle()
        announce(scene.motion ? "Motion on." : "Motion off.")
      case "c":
        scene.contrast.toggle()
        announce(scene.contrast ? "High contrast." : "Normal contrast.")
      case "p":
        scene.replaying = false
        scene.tally = false
        scene.focus = 0
        if scene.practicing {
          scene.practicing = false
          scene.tape = Tape()
          lastSample = 0
          tick()
        } else {
          scene.train(33)
          lastSample = ProcessInfo.processInfo.systemUptime
        }
        announce(scene.summary)
      case "n":
        guard scene.practicing else {
          announce("Scaling is available in practice.")
          return
        }
        scene.replaying = false
        scene.train([8: 33, 33: 64, 64: 128, 128: 8][scene.practiceCount] ?? 33)
        announce(scene.summary)
      case "f":
        if scene.tape.comparing {
          if let leader = scene.interval?.leader { focus(leader) }
        } else if let first = scene.tape.deltas.first {
          focus(first.slot)
        } else if let alert = scene.tape.current?.field.firstIndex(where: \.alarming) {
          focus(alert)
        } else {
          announce(scene.summary)
        }
      case "r":
        guard !scene.tape.frames.isEmpty else { return }
        scene.replaying.toggle()
        if scene.replaying {
          scene.tape.select(0)
          lastStep = ProcessInfo.processInfo.systemUptime
          announce("Replay. " + scene.summary)
        } else {
          announce("Replay paused.")
        }
      default:
        super.keyDown(with: event)
        return
      }
    }
    present()
  }
}

func inspect(_ tally: Bool) {
  guard let data = try? FileHandle.standardInput.read(upToCount: 32769),
    let value = parse(data)
  else { exit(2) }
  if tally {
    var scene = Scene()
    scene.tape.accept(value)
    print(scene.recap)
  } else {
    print(value.summary)
  }
}
// Offline protocol check. Never opens an app or consults the file source.
func inspectWindow() {
  guard let input = WindowFeed() else { exit(2) }
  for _ in 0..<500 {
    switch input.poll() {
    case .invalid: exit(2)
    case .open: usleep(10_000)
    case .closed:
      var scene = Scene()
      scene.paired = true
      scene.missing = input.missing
      if let final = input.current { scene.tape.accept(final) }
      print(scene.recap)
      return
    }
  }
  exit(2)
}
func exercise() {
  for count in [1, 8, 33, 64, 128] {
    var scene = Scene()
    scene.train(count)
    precondition(scene.tape.current!.valid)
    scene.move(-1)
    precondition(scene.focus == count - 1)
    scene.move(1)
    precondition(scene.focus == 0)
    scene.mark()
    precondition(scene.tape.mark == scene.tape.current)
    scene.tape.select(1)
    precondition(scene.tape.index == 1 && !scene.tape.following)
    scene.compare()
    precondition(scene.tape.comparing && scene.interval == nil)
    for i in 5...500 { scene.tape.accept(practice(count, i)) }
    precondition(scene.tape.frames.count == 64)
    scene.tape.toggle()
    precondition(scene.tape.following && scene.tape.index == 63)
    let span = scene.interval!
    precondition(span.elapsed == (500 - 4) * 3000 && span.credited == count && span.leader != nil)
    precondition(span.mining == scene.tape.current!.mining - practice(count, 4).mining)
    precondition(span.refining == scene.tape.current!.refining - practice(count, 4).refining)
    precondition(scene.markedSummary.contains("Since the marked reading"))
    scene.mark()
    precondition(scene.tape.mark == nil && !scene.tape.comparing && !scene.voice && !scene.taps)
    scene.mark()
    scene.train(count)
    precondition(scene.tape.mark == nil)
    precondition(scene.tape.current!.stale(90_001 + scene.tape.current!.last))
  }
  print("Verified wrapping, a mark across 496 changes, bounded history, pause, follow and stale detection for 1–128 hands.")
}
let args = Array(CommandLine.arguments.dropFirst())
if args == ["--inspect"] || args == ["--inspect-tally"] {
  inspect(args == ["--inspect-tally"])
} else if args == ["--inspect-window"] {
  inspectWindow()
} else if args == ["--exercise"] {
  exercise()
} else if args.count == 3 && ["--render", "--render-tally", "--render-window", "--render-since"].contains(args[0]),
  let count = Int(args[2]),
  (1...128).contains(count)
{
  do { try render(args[1], count, args[0]) } catch {
    fputs("Cannot create preview. Choose a new local filename.\n", stderr)
    exit(2)
  }
} else if args.isEmpty || args == ["--practice"] || args == ["--window"] {
  let feed = args == ["--window"] ? WindowFeed() : nil
  if args == ["--window"] && feed == nil { exit(2) }
  let app = NSApplication.shared
  app.setActivationPolicy(.regular)
  let lens = FieldView(frame: CGRect(origin: .zero, size: canvas))
  let window = NSWindow(
    contentRect: lens.frame, styleMask: [.titled, .closable, .miniaturizable, .resizable],
    backing: .buffered, defer: false)
  window.isReleasedWhenClosed = false
  window.title = feed == nil ? "Manifold · Tactile field" : "Manifold · This Dream"
  window.contentAspectRatio = canvas
  window.contentMinSize = CGSize(width: 852, height: 570)
  window.contentView = lens
  window.center()
  if feed == nil { window.makeKeyAndOrderFront(nil) } else { window.orderFront(nil) }
  window.makeFirstResponder(lens)
  lens.start(practice: args == ["--practice"], feed: feed)
  let _ = NotificationCenter.default.addObserver(
    forName: NSWindow.willCloseNotification, object: window, queue: .main
  ) { _ in NSApp.terminate(nil) }
  Timer.scheduledTimer(
    timeInterval: 1 / 24, target: lens, selector: #selector(FieldView.tick), userInfo: nil,
    repeats: true)
  app.run()
} else {
  fputs("Use --practice to try the synthetic field.\n", stderr)
  exit(1)
}

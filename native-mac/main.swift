// Parachute's Mac helper. Reads one JSON command per line on stdin, answers one JSON line on stdout.
// It only ever types into the text box inside Skydive's own panel, and says what it saw happen, never what it hoped.
// It never catches or holds back anything you do: it listens for clicks only to learn where you were looking, and passes nothing on.
import AppKit
import ApplicationServices
import Security

setvbuf(stdout, nil, _IOLBF, 0)
let selfParent = getppid()
func send(_ d: [String: Any]) {
    guard let j = try? JSONSerialization.data(withJSONObject: d), let s = String(data: j, encoding: .utf8) else { return }
    print(s)
}
func attr(_ e: AXUIElement, _ k: String) -> AnyObject? {
    var v: AnyObject?
    return AXUIElementCopyAttributeValue(e, k as CFString, &v) == .success ? v : nil
}
func element(_ v: AnyObject?) -> AXUIElement? {
    guard let v = v, CFGetTypeID(v) == AXUIElementGetTypeID() else { return nil }
    return (v as! AXUIElement)
}
func app(_ bundle: String) -> NSRunningApplication? {
    NSRunningApplication.runningApplications(withBundleIdentifier: bundle).first { !$0.isTerminated }
}
func axApp(_ pid: pid_t) -> AXUIElement {
    let a = AXUIElementCreateApplication(pid); AXUIElementSetMessagingTimeout(a, 0.4); return a
}
let textRoles: Set<String> = ["AXTextField", "AXTextArea", "AXComboBox", "AXSearchField"]
func focusedPid() -> pid_t {
    let sys = AXUIElementCreateSystemWide(); AXUIElementSetMessagingTimeout(sys, 0.4)
    if let a = element(attr(sys, kAXFocusedApplicationAttribute)) { var p: pid_t = 0; if AXUIElementGetPid(a, &p) == .success { return p } }
    return NSWorkspace.shared.frontmostApplication?.processIdentifier ?? 0
}
if let i = CommandLine.arguments.firstIndex(of: "watch") { watch(CommandLine.arguments.count > i + 1 ? CommandLine.arguments[i + 1] : "com.openai.sky.dive") }
let source = CGEventSource(stateID: .privateState)
func key(_ code: CGKeyCode, _ flags: CGEventFlags = [], to pid: pid_t = 0) {
    for down in [true, false] {
        guard let e = CGEvent(keyboardEventSource: source, virtualKey: code, keyDown: down) else { return }
        e.flags = flags; if pid > 0 { e.postToPid(pid) } else { e.post(tap: .cghidEventTap) }; usleep(12_000)
    }
}
/// Types into one app and no other: the key presses are delivered to `pid`, whatever is in front.
func typeText(_ s: String, to pid: pid_t) {
    var chunk: [UniChar] = []
    func flush() {
        for down in [true, false] {
            guard let e = CGEvent(keyboardEventSource: source, virtualKey: 0, keyDown: down) else { return }
            e.flags = []; e.keyboardSetUnicodeString(stringLength: chunk.count, unicodeString: chunk); e.postToPid(pid)
        }
        chunk = []; usleep(14_000)
    }
    for c in s { let u = Array(String(c).utf16); if chunk.count + u.count > 12 { flush() }; chunk += u } // whole characters, so emoji are never cut in half
    if !chunk.isEmpty { flush() }
}
let trusted = { AXIsProcessTrusted() }

func frame(_ w: AXUIElement) -> CGRect? {
    guard let p = attr(w, kAXPositionAttribute), let s = attr(w, kAXSizeAttribute) else { return nil }
    var o = CGPoint.zero, z = CGSize.zero
    AXValueGetValue(p as! AXValue, .cgPoint, &o); AXValueGetValue(s as! AXValue, .cgSize, &z)
    return CGRect(origin: o, size: z)
}
// MARK: Skydive's panel. Skydive has no public way to send it work or ask how it is doing, so this reads the
// same labelled controls a screen reader would: the box, "Stop Skydive", "Mute microphone" and the Session menu.
func spin(_ ms: Int) { RunLoop.current.run(until: Date().addingTimeInterval(Double(ms) / 1000)) }
func waitFor(_ ms: Int, _ f: () -> Bool) -> Bool { let end = Date().addingTimeInterval(Double(ms) / 1000); repeat { if f() { return true }; spin(60) } while Date() < end; return f() }
func name(_ e: AXUIElement) -> String { for k in [kAXTitleAttribute, kAXDescriptionAttribute, kAXHelpAttribute] { if let s = attr(e, k) as? String, !s.isEmpty { return s } }; return "" }
struct Panel { var box: AXUIElement?; var expand: AXUIElement?; var win: AXUIElement?; var stop: AXUIElement?; var stopWidth = 0.0; var muted = false; var busy = false; var listening = false; var starting = false; var setup = false; var asks = ""; var note = "" }
/// Buttons that mean Skydive is waiting for you. Parachute tells you which one, and never presses it.
let asking = ["continue", "allow", "confirm", "approve", "resume", "try again", "retry", "reconnect", "sign in", "log in", "finish setup", "open settings", "upgrade"]
let labels: Set<String> = ["skydive", "instructions", "talk or type", "listening", "working", "starting voice", "skydive launcher", "thinking"]
func panel(_ a: NSRunningApplication) -> Panel {
    var p = Panel(), setup = false; let root = axApp(a.processIdentifier)
    for w in attr(root, kAXWindowsAttribute) as? [AXUIElement] ?? [] {
        if name(w).lowercased().contains("set up"), let f = frame(w), f.width > 300, f.height > 200 { setup = true; continue }
        var q = Panel(), todo: [(AXUIElement, Int)] = [(w, 0)], n = 0; q.win = w
        while let (e, d) = todo.popLast(), n < 160 {
            n += 1; AXUIElementSetMessagingTimeout(e, 0.4); let role = attr(e, kAXRoleAttribute) as? String ?? ""
            if textRoles.contains(role) { if q.box == nil { q.box = e } ; continue }
            if role == "AXButton" {
                let t = name(e).lowercased()
                if t.hasPrefix("stop") && !t.contains("hide") { q.stop = e; q.stopWidth = Double(frame(e)?.width ?? 0) }
                else if t.hasPrefix("expand voice") { q.expand = e; q.listening = true } // while it listens it can shrink to a small button, with no box
                else if t.hasPrefix("mute") { q.listening = true } else if t.hasPrefix("unmute") { q.muted = true }
                else if q.asks.isEmpty, asking.contains(where: { t == $0 || t.hasPrefix($0 + " ") }) { q.asks = name(e) }
                continue
            }
            if role == "AXStaticText" { // what Skydive writes about itself, quoted as it is
                let t = (attr(e, kAXValueAttribute) as? String ?? name(e)).trimmingCharacters(in: .whitespacesAndNewlines), l = t.lowercased()
                if l.hasPrefix("starting voice") { q.starting = true } else if l == "working" || l == "thinking" { q.busy = true } else if !labels.contains(l), t.count >= 8, t.count <= 110, t.contains(" "), t.count > q.note.count { q.note = t }
                continue
            }
            if d < 10 { for c in attr(e, kAXChildrenAttribute) as? [AXUIElement] ?? [] { todo.append((c, d + 1)) } }
        }
        if q.stop != nil { p = q; break }; if q.box != nil && p.box == nil { p = q }
        if p.box == nil && p.asks.isEmpty && !q.asks.isEmpty { p.asks = q.asks; p.note = q.note }
    }
    p.setup = setup && p.box == nil && p.stop == nil; return p
}
/// idle, working, starting or listening (its mic is on, so Stop shows whether or not it is busy), waiting (it wants a button pressed), setup, or hidden.
func state(_ p: Panel) -> String {
    if p.setup { return "setup" }; if p.box == nil && p.stop == nil { return p.asks.isEmpty ? "hidden" : "waiting" }
    if p.listening || p.muted { return "listening" }; if p.starting { return "starting" }
    return p.stop == nil ? "unknown" : p.stopWidth >= 16 ? "working" : "idle"
}
func value(_ e: AXUIElement?) -> String { guard let e = e else { return "" }; return attr(e, kAXValueAttribute) as? String ?? "" }
/// Words or letters that differ between what was meant and what is there (edit distance).
func slips<T: Equatable>(_ a: [T], _ b: [T]) -> Int {
    var row = Array(0...b.count)
    for i in 0..<a.count { var prev = row[0]; row[0] = i + 1; for j in 0..<b.count { let t = row[j + 1]; row[j + 1] = min(t + 1, row[j] + 1, prev + (a[i] == b[j] ? 0 : 1)); prev = t } }
    return row[b.count]
}
func plain(_ s: String) -> String { String(String.UnicodeScalarView(s.lowercased().unicodeScalars.filter { CharacterSet.alphanumerics.contains($0) })) }
/// Is this our text? Skydive may fix spelling as it goes, and that is fine. A changed address, link or number is not.
func agrees(_ got: String, _ want: String) -> Bool {
    let g = plain(got), w = plain(want); if g == w { return !w.isEmpty }; if g.isEmpty || w.isEmpty || abs(g.count - w.count) > max(4, w.count / 6) { return false }
    let bits = { (s: String) in s.split { $0.isWhitespace }.map(String.init) }, have = Set(bits(got).map(plain))
    let exact = bits(want).filter { $0.contains("@") || $0.contains("/") || $0.contains { $0.isNumber } }.map(plain).filter { !$0.isEmpty }
    guard exact.allSatisfy(have.contains) else { return false }
    return slips(Array(g.unicodeScalars), Array(w.unicodeScalars)) <= max(4, w.count / 8)
}
func holds(_ box: AXUIElement?, _ text: String) -> Bool { agrees(value(box), text) }
func isBlank(_ box: AXUIElement?) -> Bool { value(box).trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
/// Does the box have the cursor? Skydive's panel can take typing without being the app in front, so ask both ways.
func hasCursor(_ box: AXUIElement, _ pid: pid_t) -> Bool {
    let sys = AXUIElementCreateSystemWide(); AXUIElementSetMessagingTimeout(sys, 0.4)
    if let f = element(attr(sys, kAXFocusedUIElementAttribute)), CFEqual(f, box) { return true }
    guard focusedPid() == pid, let f = element(attr(axApp(pid), kAXFocusedUIElementAttribute)) else { return false }
    return CFEqual(f, box)
}
/// An item in Skydive's own Session menu.
func session(_ a: NSRunningApplication, _ want: (String) -> Bool) -> AXUIElement? {
    guard let bar = element(attr(axApp(a.processIdentifier), kAXMenuBarAttribute)) else { return nil }
    for m in attr(bar, kAXChildrenAttribute) as? [AXUIElement] ?? [] where name(m) == "Session" {
        for menu in attr(m, kAXChildrenAttribute) as? [AXUIElement] ?? [] { for i in attr(menu, kAXChildrenAttribute) as? [AXUIElement] ?? [] where want(name(i).lowercased()) { return i } }
    }
    return nil
}
func press(_ e: AXUIElement?) -> Bool { guard let e = e else { return false }; return AXUIElementPerformAction(e, kAXPressAction as CFString) == .success }
/// Clicks the box, but only if Skydive is what is really under that point. The pointer goes straight back.
func click(_ box: AXUIElement, _ pid: pid_t) -> Bool {
    guard let r = frame(box), r.width > 20, let was = CGEvent(source: nil)?.location else { return false }
    let at = CGPoint(x: r.minX + r.width * 0.6, y: r.midY); var hit: AXUIElement?, p: pid_t = 0
    guard AXUIElementCopyElementAtPosition(AXUIElementCreateSystemWide(), Float(at.x), Float(at.y), &hit) == .success, let h = hit, AXUIElementGetPid(h, &p) == .success, p == pid else { return false }
    for t in [CGEventType.leftMouseDown, .leftMouseUp] { CGEvent(mouseEventSource: source, mouseType: t, mouseCursorPosition: at, mouseButton: .left)?.post(tap: .cghidEventTap); spin(40) }
    CGEvent(mouseEventSource: source, mouseType: .mouseMoved, mouseCursorPosition: was, mouseButton: .left)?.post(tap: .cghidEventTap); return true
}
enum Way: String { case asIs, focus, click, front }
/// One way of putting the cursor in Skydive's box. Whether it worked is judged by the text appearing there.
func giveCursor(_ a: NSRunningApplication, _ way: Way) -> Bool {
    let p = panel(a), id = a.processIdentifier; guard let box = p.box else { return false }
    switch way {
    case .asIs: return hasCursor(box, id)
    case .focus: AXUIElementSetAttributeValue(box, kAXFocusedAttribute as CFString, kCFBooleanTrue); return waitFor(350) { hasCursor(box, id) }
    case .click: guard click(box, id) else { return false }; spin(250); return true
    case .front:
        a.activate(options: []); AXUIElementSetAttributeValue(axApp(id), kAXFrontmostAttribute as CFString, kCFBooleanTrue)
        if let w = p.win { AXUIElementPerformAction(w, kAXRaiseAction as CFString) }
        AXUIElementSetAttributeValue(box, kAXFocusedAttribute as CFString, kCFBooleanTrue); return waitFor(700) { hasCursor(box, id) }
    }
}
/// Puts text in Skydive's box, sends it, and says what it saw. `trail` says which steps ran, never what was typed.
func hand(_ a: NSRunningApplication, _ text: String, mid: Bool) -> [String: Any] {
    ours = true; defer { ours = false; boxText = "" }
    let id = a.processIdentifier, before = NSWorkspace.shared.frontmostApplication; var trail: [String] = []
    let no = { (why: String) -> [String: Any] in let p = panel(a); return ["ok": false, "why": p.asks.isEmpty || why == "draft" ? why : "waiting", "asks": p.asks, "note": p.note, "trail": trail.joined(separator: " ")] }
    if panel(a).box == nil { let p = panel(a); trail.append("expand:\(press(p.expand) || press(session(a) { $0.hasPrefix("show") }))"); _ = waitFor(3000) { panel(a).box != nil } } // your mic stays as you had it
    guard let first = panel(a).box else { return no(panel(a).setup ? "setup" : "hidden") }
    var typed = holds(first, text) // still there from last time: only Return is missing
    if !typed && !isBlank(first) { return no("draft") }
    let wipe = { key(0, .maskCommand, to: id); key(51, to: id); _ = waitFor(500) { isBlank(panel(a).box) } }
    // While Skydive is working, leave the pointer alone unless nothing else does it: moving it can pause the work.
    let ways: [Way] = mid ? [.asIs, .focus, .front, .click] : [.asIs, .focus, .click, .front]
    if typed { trail.append("kept") }
    for w in ways where !typed {
        guard giveCursor(a, w) else { trail.append("\(w.rawValue):no"); continue }
        typeText(text, to: id); typed = waitFor(1400) { holds(panel(a).box, text) }; trail.append("\(w.rawValue):\(typed)"); if typed { break }
        if !isBlank(panel(a).box) { wipe() } // ours, and not right: never leave it there
        // The keys did not arrive. Put the text in the box directly, and press the last key for real so Skydive notices it.
        if let box = panel(a).box, isBlank(box), let last = text.last {
            AXUIElementSetAttributeValue(box, kAXValueAttribute as CFString, String(text.dropLast()) as CFString)
            if waitFor(400, { !isBlank(panel(a).box) }) { key(124, .maskCommand, to: id); typeText(String(last), to: id); typed = waitFor(900) { holds(panel(a).box, text) } }
            trail.append("set:\(typed)"); if typed { break }; if !isBlank(panel(a).box) { wipe() }
        }
    }
    if !typed { return no(trail.contains { $0.hasSuffix("false") } ? "unseen" : "nocursor") }
    spin(450) // long enough to read it in the box before it goes
    let said = value(panel(a).box); guard holds(panel(a).box, text) else { return no("moved") }
    for go in 0..<4 {
        if go > 0 { let w: Way = [.focus, .click, .front][go - 1]; trail.append("\(w.rawValue):\(giveCursor(a, w))") }
        key(36, to: id); if waitFor(1500, { !holds(panel(a).box, text) }) { trail.append("sent"); break }
    }
    if holds(panel(a).box, text) { return no("unsent") }
    if mid, let f = before, f.processIdentifier != id, NSWorkspace.shared.frontmostApplication?.processIdentifier == id { f.activate(options: []) }
    return ["ok": true, "state": state(panel(a)), "trail": trail.joined(separator: " "), "fixed": plain(said) != plain(text)]
}
func stopWork(_ a: NSRunningApplication) -> Bool {
    let calm = { !["working", "listening", "starting"].contains(state(panel(a))) }
    if calm() { return true }
    _ = press(session(a) { $0.hasPrefix("stop") && !$0.contains("hide") && !$0.contains("voice") }) || press(panel(a).stop); if waitFor(1500, calm) { return true }
    key(53); spin(140); key(53); return waitFor(1500, calm)
}

// MARK: opening Skydive and staying beside it
let realSkydive = "com.openai.sky.dive"
/// Only ever opens OpenAI's own Skydive.
func genuine(_ u: URL) -> Bool {
    var code: SecStaticCode?, need: SecRequirement?
    guard SecStaticCodeCreateWithPath(u as CFURL, [], &code) == errSecSuccess, let c = code, SecRequirementCreateWithString("identifier \"com.openai.sky.dive\" and anchor apple generic and certificate leaf[subject.OU] = \"2DC432GLL2\"" as CFString, [], &need) == errSecSuccess else { return false }
    return SecStaticCodeCheckValidity(c, SecCSFlags(rawValue: kSecCSDoNotValidateResources), need) == errSecSuccess
}
func open(_ bundle: String, link: Bool, _ done: @escaping ([String: Any]) -> Void) {
    let real = bundle == realSkydive
    if link { guard real, let l = URL(string: "codex://skydive"), NSWorkspace.shared.urlForApplication(toOpen: l) != nil else { return done(["ok": false, "why": "missing"]) }; return done(["ok": NSWorkspace.shared.open(l), "how": "link"]) }
    if let a = app(bundle), trusted(), press(session(a) { $0.hasPrefix("show") }) { return done(["ok": true, "how": "shown"]) } // it was only put away
    var places = [app(bundle)?.bundleURL, NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundle)].compactMap { $0 }
    if real { places.append(FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".codex/skydive/Skydive.app")) }
    guard let u = places.first(where: { FileManager.default.fileExists(atPath: $0.path) && (!real || genuine($0)) }) else { return open(bundle, link: true, done) }
    let c = NSWorkspace.OpenConfiguration(); c.activates = true
    NSWorkspace.shared.openApplication(at: u, configuration: c) { a, _ in DispatchQueue.main.async { done(["ok": a != nil, "how": "app"]) } }
}
/// Where Skydive's floating panel is, if you can see it. Needs no permission: macOS tells any app where windows are, not what is in them.
func floating(_ pid: pid_t) -> CGRect? {
    var best: CGRect?
    for w in CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? [] where (w[kCGWindowOwnerPID as String] as? pid_t) == pid && (w[kCGWindowLayer as String] as? Int ?? 0) > 0 && (w[kCGWindowAlpha as String] as? Double ?? 1) > 0.05 {
        guard let d = w[kCGWindowBounds as String] as? NSDictionary, let r = CGRect(dictionaryRepresentation: d), r.width >= 150, r.width <= 900, r.height >= 28, r.height <= 520 else { continue }
        if r.width > (best?.width ?? 0) { best = r }
    }
    return best
}
func beside(_ bundle: String) -> [String: Any] {
    guard let a = app(bundle) else { return ["running": false, "shown": false] }
    guard let r = floating(a.processIdentifier) else { return ["running": true, "shown": false] }
    return ["running": true, "shown": true, "x": Double(r.minX), "y": Double(r.minY), "width": Double(r.width), "height": Double(r.height)]
}
var following: Timer?, lastSpot = NSDictionary()
func follow(_ bundle: String) {
    following?.invalidate(); lastSpot = beside(bundle) as NSDictionary
    let t = Timer(timeInterval: 0.35, repeats: true) { _ in let now = beside(bundle) as NSDictionary; if now != lastSpot { lastSpot = now; var e = now as! [String: Any]; e["event"] = "skydive"; send(e) } }
    t.tolerance = 0.1; RunLoop.main.add(t, forMode: .common); following = t
}
// MARK: what you ask Skydive, and whether it is moving
// The words in Skydive's own box, read only so Parachute can show you the task. They are never stored or logged.
var boxWatch: AXObserver?, boxSeen: AXUIElement?, boxText = "", askedN = 0, askedText = "", ours = false
func noteBox(_ v: String) {
    let t = v.trimmingCharacters(in: .whitespacesAndNewlines); if ours { return }
    if t.isEmpty { if boxText.count > 2 { askedN += 1; askedText = String(boxText.prefix(2000)) }; boxText = "" } else { boxText = t }
}
let boxChanged: AXObserverCallback = { _, e, _, _ in noteBox(value(e)) }
func mindBox(_ box: AXUIElement?, _ pid: pid_t) {
    guard let b = box else { return noteBox("") }; if let s = boxSeen, CFEqual(s, b) { return noteBox(value(b)) }
    if let o = boxWatch { CFRunLoopRemoveSource(CFRunLoopGetMain(), AXObserverGetRunLoopSource(o), .commonModes) }; boxWatch = nil; boxSeen = b; var o: AXObserver?
    if AXObserverCreate(pid, boxChanged, &o) == .success, let o = o, AXObserverAddNotification(o, b, kAXValueChangedNotification as CFString, nil) == .success { CFRunLoopAddSource(CFRunLoopGetMain(), AXObserverGetRunLoopSource(o), .commonModes); boxWatch = o }
    noteBox(value(b))
}
/// Every pointer event says which program sent it, and 0 means your own hand. So Skydive's moves show that it is working, and your clicks show where you were looking.
var inputs: Any?, skyMoved = Date.distantPast, senders: [Int64: Bool] = [:]
func isSkydive(_ pid: Int64, _ bundle: String) -> Bool {
    if let k = senders[pid] { return k }; if senders.count > 200 { senders = [:] }
    var path = [CChar](repeating: 0, count: 4096); proc_pidpath(pid_t(pid), &path, UInt32(path.count))
    let id = NSRunningApplication(processIdentifier: pid_t(pid))?.bundleIdentifier ?? "", k = id == bundle || id.hasPrefix("com.openai.") || String(cString: path).lowercased().contains("skydive"); senders[pid] = k; return k
}
func mindInputs(_ on: Bool, _ bundle: String) {
    if !on { if let m = inputs { NSEvent.removeMonitor(m); inputs = nil }; return }; if inputs != nil { return }
    inputs = NSEvent.addGlobalMonitorForEvents(matching: [.mouseMoved, .leftMouseDown, .leftMouseDragged, .scrollWheel]) { e in
        let from = e.cgEvent?.getIntegerValueField(.eventSourceUnixProcessID) ?? 0
        if from != 0 { if isSkydive(from, bundle) { skyMoved = Date() }; return }
        if e.type == .leftMouseDown, let p = e.cgEvent?.location { send(["event": "click", "x": Double(p.x), "y": Double(p.y)]) }
    }
}
/// Which side Stage Manager keeps its strip on, if you use it. Parachute's icons hang on the other side.
func strip() -> String {
    guard let w = UserDefaults(suiteName: "com.apple.WindowManager"), w.bool(forKey: "GloballyEnabled"), !w.bool(forKey: "AutoHide") else { return "" }
    return UserDefaults(suiteName: "com.apple.dock")?.string(forKey: "orientation") == "left" ? "right" : "left"
}
/// `parachute-helper watch`: the tiny part macOS keeps running so Parachute can open whenever Skydive does. It looks for nothing else.
func watch(_ bundle: String) -> Never {
    let me = URL(fileURLWithPath: Bundle.main.executablePath ?? CommandLine.arguments[0]).resolvingSymlinksInPath(), home = me.deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    guard home.pathExtension == "app", let mine = Bundle(url: home)?.bundleIdentifier else { exit(0) }
    var pid: pid_t = 0, shown = false
    let check = {
        guard FileManager.default.fileExists(atPath: home.path) else { exit(0) } // Parachute was deleted
        let p = app(bundle)?.processIdentifier ?? 0, now = p > 0 && floating(p) != nil
        if p > 0, p != pid || (now && !shown), app(mine) == nil { let c = NSWorkspace.OpenConfiguration(); c.activates = false; c.addsToRecentItems = false; c.arguments = ["--with-skydive"]; NSWorkspace.shared.openApplication(at: home, configuration: c) }
        pid = p; shown = now
    }
    NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didLaunchApplicationNotification, object: nil, queue: .main) { n in if (n.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication)?.bundleIdentifier == bundle { check() } }
    let t = Timer(timeInterval: 1.5, repeats: true) { _ in check() }; t.tolerance = 0.6; RunLoop.main.add(t, forMode: .common); check(); RunLoop.main.run(); exit(0)
}

// MARK: apps
var icons: [String: String] = [:]
func icon(_ a: NSRunningApplication) -> String {
    let k = a.bundleIdentifier ?? "\(a.processIdentifier)"
    if let i = icons[k] { return i }
    guard let img = a.icon, let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: 128, pixelsHigh: 128, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0) else { return "" }
    NSGraphicsContext.saveGraphicsState(); NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    img.draw(in: NSRect(x: 0, y: 0, width: 128, height: 128)); NSGraphicsContext.restoreGraphicsState()
    let s = rep.representation(using: .png, properties: [:])?.base64EncodedString() ?? ""
    icons[k] = s; return s
}
func zOrder() -> [pid_t: Int] {
    var r: [pid_t: Int] = [:]
    let l = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
    for w in l where (w[kCGWindowLayer as String] as? Int) == 0 { if let p = w[kCGWindowOwnerPID as String] as? pid_t, r[p] == nil { r[p] = r.count } }
    return r
}
func title(_ pid: pid_t) -> String {
    guard trusted(), let w = element(attr(axApp(pid), kAXFocusedWindowAttribute)) else { return "" }
    return attr(w, kAXTitleAttribute) as? String ?? ""
}
func list() -> [[String: Any]] {
    let z = zOrder()
    return NSWorkspace.shared.runningApplications.filter { $0.activationPolicy == .regular && !$0.isTerminated && $0.processIdentifier != selfParent }.map {
        ["id": $0.bundleIdentifier ?? "\($0.processIdentifier)", "pid": Int($0.processIdentifier), "name": $0.localizedName ?? "App", "z": z[$0.processIdentifier] ?? 999, "active": $0.isActive, "icon": icon($0)]
    }
}

// MARK: commands
func run(_ c: [String: Any]) -> [String: Any] {
    let s = { (k: String) in c[k] as? String ?? "" }
    switch s("cmd") {
    case "status": return ["trusted": trusted(), "strip": strip()]
    case "askTrust": return ["trusted": AXIsProcessTrustedWithOptions([kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary)]
    case "apps": return ["apps": list()]
    case "front":
        guard let a = NSWorkspace.shared.frontmostApplication else { return ["id": ""] }
        return ["id": a.bundleIdentifier ?? "\(a.processIdentifier)", "pid": Int(a.processIdentifier), "name": a.localizedName ?? "", "title": title(a.processIdentifier)]
    case "activate":
        guard let a = NSRunningApplication(processIdentifier: pid_t(c["pid"] as? Int ?? 0)) else { return ["ok": false] }
        a.unhide(); return ["ok": a.activate(options: [.activateAllWindows])]
    case "look": // what Skydive is doing right now, as its own panel shows it
        guard let a = app(s("bundle")) else { return ["running": false, "shown": false, "state": "closed"] }
        guard trusted() else { return ["running": true, "shown": false, "state": "unknown"] }
        let p = panel(a); mindBox(p.box, a.processIdentifier)
        return ["running": true, "shown": p.box != nil || p.stop != nil, "state": state(p), "busy": p.busy, "moving": Date().timeIntervalSince(skyMoved) < 2.5, "asks": p.asks, "note": p.note, "askedN": askedN, "asked": askedText]
    case "inputs": mindInputs(c["on"] as? Bool ?? false, s("bundle")); return ["ok": inputs != nil]
    case "follow": follow(s("bundle")); return beside(s("bundle"))
    case "show":
        guard let a = app(s("bundle")) else { return ["ok": false] }
        if trusted() { _ = press(session(a) { $0.hasPrefix("show") }) }; return ["ok": a.activate(options: [])]
    case "hand":
        guard trusted() else { return ["ok": false, "why": "permission"] }
        guard let a = app(s("bundle")) else { return ["ok": false, "why": "closed"] }
        return hand(a, s("text"), mid: c["mid"] as? Bool ?? false)
    case "stop":
        guard trusted() else { return ["ok": false, "why": "permission"] }
        guard let a = app(s("bundle")) else { return ["ok": true] }
        return ["ok": stopWork(a)]
    default: return ["error": "unknown command"]
    }
}
NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didActivateApplicationNotification, object: nil, queue: .main) { n in
    guard let a = n.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication else { return }
    send(["event": "front", "id": a.bundleIdentifier ?? "\(a.processIdentifier)", "pid": Int(a.processIdentifier), "name": a.localizedName ?? ""])
}
for n in [NSWorkspace.didLaunchApplicationNotification, NSWorkspace.didTerminateApplicationNotification] {
    NSWorkspace.shared.notificationCenter.addObserver(forName: n, object: nil, queue: .main) { _ in send(["event": "apps"]) }
}
Thread.detachNewThread {
    while let line = readLine() {
        guard let d = line.data(using: .utf8), let c = try? JSONSerialization.jsonObject(with: d) as? [String: Any] else { continue }
        DispatchQueue.main.async {
            let id = c["id_"] as? Int ?? 0
            if c["cmd"] as? String == "hear" { hear(c["on"] as? Bool ?? false) { r in var r = r; r["id_"] = id; send(r) }; return }
            if c["cmd"] as? String == "open" { open(c["bundle"] as? String ?? "", link: c["link"] as? Bool ?? false) { r in var r = r; r["id_"] = id; send(r) }; return }
            var r = run(c); r["id_"] = id; send(r)
        }
    }
    DispatchQueue.main.async { exit(0) } // Parachute has gone: go too
}
NSApplication.shared.setActivationPolicy(.prohibited)
#if TESTS
if #available(macOS 26, *), let i = CommandLine.arguments.firstIndex(of: "hearfile") { hearFile(CommandLine.arguments[i + 1]) }
#endif
NSApplication.shared.run()

// A practice window built like Skydive's panel: a floating panel with one labelled box, a Stop button that grows while it works,
// a mic button, a Session menu, and a box that ignores Return until it has the cursor. Like the real one it says yes to text
// put straight into the box and then ignores it, floats without coming to the front, and has two more buttons that begin with "Stop". Writes what happens to a log.
import AppKit
let args = CommandLine.arguments, log = args.count > 1 ? args[1] : NSTemporaryDirectory() + "standin.log", workFor = args.count > 2 ? Double(args[2])! : 3
func note(_ s: String) {
    if !FileManager.default.fileExists(atPath: log) { FileManager.default.createFile(atPath: log, contents: nil) }
    guard let h = FileHandle(forWritingAtPath: log) else { return }; h.seekToEndOfFile(); h.write((s + "\n").data(using: .utf8)!); try? h.close()
}
class Panel: NSPanel { override var canBecomeKey: Bool { true } }
// Extra words make it awkward in ways the real one has been: "spelling" corrects a word as you type, "deaf" drops quick typing but takes text put straight in, "asks" shows nothing but a Continue button. "mine" is you, asking it for something yourself, and "moves" is the real one moving the pointer.
class Box: NSTextView { var send: () -> Void = {}
    override func keyDown(with e: NSEvent) { if e.keyCode == 36 { send() } else if args.contains("deaf"), (e.characters ?? "").count > 1 { return } else { super.keyDown(with: e) } }
    override func didChangeText() { super.didChangeText(); if args.contains("spelling"), string.contains("recieve ") { string = string.replacingOccurrences(of: "recieve ", with: "receive ") } }
    override func setAccessibilitySelectedText(_ t: String?) { note("IGNORED text put straight in") }
    override func setAccessibilityValue(_ v: Any?) { if args.contains("deaf"), let t = v as? String { string = t } else { note("IGNORED text put straight in") } } }
class D: NSObject, NSApplicationDelegate {
    let w = Panel(contentRect: NSRect(x: 466, y: args.contains("low") ? 130 : 700, width: 509, height: 116), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false), box = Box(frame: NSRect(x: 52, y: 48, width: 360, height: 40))
    let stop = NSButton(frame: .zero), mic = NSButton(frame: NSRect(x: 415, y: 50, width: 24, height: 24)), hide = NSButton(frame: NSRect(x: 30, y: 80, width: 20, height: 20)); var working = false, listening = args.contains("listening"), timer: Timer?
    func button(_ b: NSButton, _ a: Selector) { b.title = ""; b.bezelStyle = .regularSquare; b.target = self; b.action = a; w.contentView!.addSubview(b) }
    func draw() { let on = working || listening; stop.frame = on ? NSRect(x: 447, y: 50, width: 24, height: 24) : NSRect(x: 447, y: 58, width: 8, height: 8); mic.setAccessibilityLabel(listening ? "Mute microphone" : "Speak to Skydive"); voice.title = listening ? "Stop Voice" : "Start Voice"; let small = listening && !open; box.isHidden = small; mic.isHidden = small; big.isHidden = !small }
    let big = NSButton(frame: NSRect(x: 227, y: 30, width: 55, height: 55)); var open = false
    @objc func grow() { open = true; note("EXPANDED"); draw() }
    let voice = NSMenuItem(title: "Start Voice", action: #selector(talk), keyEquivalent: "")
    func applicationDidFinishLaunching(_ n: Notification) {
        w.title = "Skydive Launcher"; w.level = .statusBar; w.backgroundColor = .windowBackgroundColor; box.setAccessibilityLabel("Instructions"); box.isRichText = false; w.contentView!.addSubview(box); button(stop, #selector(halt)); button(mic, #selector(talk)); button(hide, #selector(gone)); button(big, #selector(grow)); big.setAccessibilityLabel("Expand voice input"); hide.setAccessibilityLabel("Stop and hide composer"); stop.setAccessibilityLabel("Stop Skydive")
        box.send = { [self] in guard !box.string.isEmpty else { return }; note("SENT " + box.string); box.string = ""; working = true; draw(); timer?.invalidate(); timer = .scheduledTimer(withTimeInterval: workFor, repeats: false) { _ in self.working = false; self.draw(); note("FINISHED") } }
        let bar = NSMenu(), a = NSMenuItem(), s = NSMenuItem(), sm = NSMenu(title: "Session"); a.submenu = NSMenu(title: "Standin"); s.submenu = sm; s.title = "Session"; let g = NSMenuItem(title: "Stop Skydive and Hide Composer", action: #selector(gone), keyEquivalent: ""); g.target = self; sm.addItem(g); voice.target = self; sm.addItem(voice); let h = NSMenuItem(title: "Stop Skydive", action: #selector(halt), keyEquivalent: ""); h.target = self; sm.addItem(h); bar.addItem(a); bar.addItem(s); NSApp.mainMenu = bar
        if args.contains("asks") { for v in w.contentView!.subviews { v.removeFromSuperview() }; let b = NSButton(title: "Continue", target: self, action: #selector(carryOn)); b.frame = NSRect(x: 380, y: 40, width: 100, height: 30); w.contentView!.addSubview(b); let t = NSTextField(labelWithString: "You have used half of today’s allowance"); t.frame = NSRect(x: 40, y: 44, width: 330, height: 20); w.contentView!.addSubview(t); w.orderFrontRegardless(); return }
        draw(); w.orderFrontRegardless(); w.makeFirstResponder(nil)
        if args.contains("mine") { let t = "Open Calculator and work out 12 × 8"; for (i, n) in [9, 20, t.count].enumerated() { DispatchQueue.main.asyncAfter(deadline: .now() + 1.2 + Double(i) * 0.4) { self.box.string = String(t.prefix(n)) } }; DispatchQueue.main.asyncAfter(deadline: .now() + 2.8) { self.box.send() } }
        if args.contains("moves") { Timer.scheduledTimer(withTimeInterval: 0.3, repeats: true) { _ in if let p = CGEvent(source: nil)?.location { CGEvent(mouseEventSource: nil, mouseType: .mouseMoved, mouseCursorPosition: p, mouseButton: .left)?.post(tap: .cghidEventTap) } } }
    }
    @objc func halt() { timer?.invalidate(); if listening && !working { note("VOICE off") }; if working { note("STOPPED") }; working = false; listening = false; draw() }
    @objc func carryOn() { note("PRESSED Continue") }
    @objc func gone() { note("WRONG BUTTON"); w.orderOut(nil) }
    @objc func talk() { listening.toggle(); open = false; note("VOICE \(listening)"); if listening && args.contains("slow") { voice.title = "Stop Voice"; timer = .scheduledTimer(withTimeInterval: 9, repeats: false) { _ in self.draw() } } else { draw() } } // the real one can take this long to connect
}
let d = D(); NSApplication.shared.delegate = d; NSApp.setActivationPolicy(.regular); NSApp.run()

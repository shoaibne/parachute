// Where would a click land? Asks macOS, for a grid of points, which window is on top there for the mouse. It moves nothing and clicks nothing.
// clicks <pid>: how many of the points belong to that program. A tiny window of our own checks the method first: seen when it takes clicks, not seen when it lets them through.
import AppKit
_ = NSApplication.shared; NSApp.setActivationPolicy(.accessory); let s = NSScreen.main!.frame, pid = Int(CommandLine.arguments.dropFirst().first ?? "") ?? 0
// When the screen is locked, macOS covers everything: look underneath that.
let cover = (CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as! [[String: Any]]).last { ($0["kCGWindowOwnerName"] as? String) == "loginwindow" && ($0["kCGWindowLayer"] as? Int ?? 0) > 1500 }?["kCGWindowNumber"] as? Int ?? 0
func at(_ p: NSPoint) -> Int { NSWindow.windowNumber(at: p, belowWindowWithWindowNumber: cover) }
func settle() { let end = Date().addingTimeInterval(0.3); while Date() < end { if let e = NSApp.nextEvent(matching: .any, until: Date().addingTimeInterval(0.05), inMode: .default, dequeue: true) { NSApp.sendEvent(e) } } }
let w = NSPanel(contentRect: NSRect(x: s.midX, y: s.minY + 160, width: 12, height: 12), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false), mid = NSPoint(x: s.midX + 6, y: s.minY + 166)
w.isOpaque = false; w.hidesOnDeactivate = false; w.backgroundColor = .white; w.level = .screenSaver; w.alphaValue = 0.1; w.orderFrontRegardless(); settle(); let takes = at(mid) == w.windowNumber; w.ignoresMouseEvents = true; settle(); let lets = at(mid) != w.windowNumber; w.orderOut(nil); settle()
var own: [Int: Int] = [:], up: [[String: Any]] = []; for i in CGWindowListCopyWindowInfo([.optionAll], kCGNullWindowID) as! [[String: Any]] { own[i["kCGWindowNumber"] as! Int] = i["kCGWindowOwnerPID"] as? Int; if i["kCGWindowOwnerPID"] as? Int == pid, i["kCGWindowIsOnscreen"] as? Bool == true { up.append(["bounds": i["kCGWindowBounds"]!, "alpha": i["kCGWindowAlpha"]!, "layer": i["kCGWindowLayer"]!]) } }
var n = 0, all = 0; for y in stride(from: 4.0, to: s.height, by: 12) { for x in stride(from: 4.0, to: s.width, by: 12) { all += 1; if own[at(NSPoint(x: s.minX + x, y: s.minY + y))] == pid { n += 1 } } }
print(String(data: try! JSONSerialization.data(withJSONObject: ["works": takes && lets, "locked": cover > 0, "taken": n, "of": all, "windows": up]), encoding: .utf8)!)

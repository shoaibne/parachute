// Parachute Mic: a microphone made of Parachute's own voice, so a task can be spoken to Skydive.
// It takes over the Mac's sound input only while it speaks, then puts yours back.
import AVFoundation
import AppKit
import CoreAudio
import Speech

let micName = "Parachute Mic", micUID = "com.neuremalabs.parachute.mic"
struct Fail: Error { let why: String }
func check(_ s: OSStatus, _ why: String) throws { if s != noErr { throw Fail(why: why) } }

// MARK: Core Audio helpers
let sys = AudioObjectID(kAudioObjectSystemObject)
func addr(_ sel: AudioObjectPropertySelector, _ scope: AudioObjectPropertyScope = kAudioObjectPropertyScopeGlobal) -> AudioObjectPropertyAddress {
    AudioObjectPropertyAddress(mSelector: sel, mScope: scope, mElement: kAudioObjectPropertyElementMain)
}
func deviceIDs() -> [AudioObjectID] {
    var a = addr(kAudioHardwarePropertyDevices), n: UInt32 = 0
    guard AudioObjectGetPropertyDataSize(sys, &a, 0, nil, &n) == noErr else { return [] }
    var ids = [AudioObjectID](repeating: 0, count: Int(n) / MemoryLayout<AudioObjectID>.size)
    guard AudioObjectGetPropertyData(sys, &a, 0, nil, &n, &ids) == noErr else { return [] }
    return ids
}
func audioText(_ id: AudioObjectID, _ sel: AudioObjectPropertySelector) -> String {
    var a = addr(sel), n = UInt32(MemoryLayout<CFString?>.size), v: Unmanaged<CFString>?
    guard AudioObjectGetPropertyData(id, &a, 0, nil, &n, &v) == noErr, let v else { return "" }
    return v.takeRetainedValue() as String
}
func inputChannels(_ id: AudioObjectID) -> Int {
    var a = addr(kAudioDevicePropertyStreamConfiguration, kAudioObjectPropertyScopeInput), n: UInt32 = 0
    guard AudioObjectGetPropertyDataSize(id, &a, 0, nil, &n) == noErr, n > 0 else { return 0 }
    let raw = UnsafeMutableRawPointer.allocate(byteCount: Int(n), alignment: 16); defer { raw.deallocate() }
    guard AudioObjectGetPropertyData(id, &a, 0, nil, &n, raw) == noErr else { return 0 }
    return UnsafeMutableAudioBufferListPointer(raw.assumingMemoryBound(to: AudioBufferList.self)).reduce(0) { $0 + Int($1.mNumberChannels) }
}
func defaultInput() -> AudioObjectID {
    var a = addr(kAudioHardwarePropertyDefaultInputDevice), n = UInt32(4), id = AudioObjectID(0)
    AudioObjectGetPropertyData(sys, &a, 0, nil, &n, &id); return id
}
func setDefaultInput(_ id: AudioObjectID) throws {
    var a = addr(kAudioHardwarePropertyDefaultInputDevice), v = id
    try check(AudioObjectSetPropertyData(sys, &a, 0, nil, 4, &v), "nomic")
}

@available(macOS 14.2, *)
final class ParachuteMic {
    private(set) var tap = AudioObjectID(0), device = AudioObjectID(0)
    init(with own: AudioObjectID) throws { // your own microphone stays in it, so Skydive can still hear you
        var a = addr(kAudioHardwarePropertyTranslatePIDToProcessObject), pid = getpid(), me = AudioObjectID(0), n = UInt32(4)
        try check(AudioObjectGetPropertyData(sys, &a, UInt32(MemoryLayout<pid_t>.size), &pid, &n, &me), "nomic")
        guard me != 0 else { throw Fail(why: "nomic") }
        let d = CATapDescription(stereoMixdownOfProcesses: [me])
        d.name = micName; d.isPrivate = false; d.muteBehavior = .muted     // never comes out of the speakers
        try check(AudioHardwareCreateProcessTap(d, &tap), "nomic")
        let mine = audioText(own, kAudioDevicePropertyDeviceUID)
        let spec: [String: Any] = [kAudioAggregateDeviceSubDeviceListKey: [[kAudioSubDeviceUIDKey: mine]], kAudioAggregateDeviceMainSubDeviceKey: mine, kAudioAggregateDeviceNameKey: micName, kAudioAggregateDeviceUIDKey: micUID, kAudioAggregateDeviceIsPrivateKey: false,
            kAudioAggregateDeviceTapAutoStartKey: false, kAudioAggregateDeviceTapListKey: [[kAudioSubTapUIDKey: d.uuid.uuidString, kAudioSubTapDriftCompensationKey: true]]]
        let s = AudioHardwareCreateAggregateDevice(spec as CFDictionary, &device)
        if s != noErr { AudioHardwareDestroyProcessTap(tap); throw Fail(why: "nomic") }
        usleep(300_000); let c = UInt32(inputChannels(own)); var p = addr(kAudioDevicePropertyPreferredChannelsForStereo, kAudioObjectPropertyScopeInput), pair = [c + 1, c + 2]
        AudioObjectSetPropertyData(device, &p, 0, nil, 8, &pair) // apps that listen to two channels get Parachute's
    }
    func close() {
        if device != 0 { AudioHardwareDestroyAggregateDevice(device); device = 0 }
        if tap != 0 { AudioHardwareDestroyProcessTap(tap); tap = 0 }
    }
}

let memo = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/Parachute/previous-mic")
func remember(_ id: AudioObjectID) throws {
    try FileManager.default.createDirectory(at: memo.deletingLastPathComponent(), withIntermediateDirectories: true)
    try audioText(id, kAudioDevicePropertyDeviceUID).write(to: memo, atomically: true, encoding: .utf8)
}
/// Puts the person's own microphone back and removes ours, also after a crash.
func giveMicBack() {
    if let uid = try? String(contentsOf: memo, encoding: .utf8) {
        if audioText(defaultInput(), kAudioDevicePropertyDeviceUID) == micUID, let old = deviceIDs().first(where: { audioText($0, kAudioDevicePropertyDeviceUID) == uid }) { try? setDefaultInput(old) }
        try? FileManager.default.removeItem(at: memo)
    }
    for d in deviceIDs() where audioText(d, kAudioDevicePropertyDeviceUID) == micUID { AudioHardwareDestroyAggregateDevice(d) }
}
@available(macOS 26, *)
func transcribe(_ url: URL) async throws -> String {
    let t = SpeechTranscriber(locale: Locale(identifier: "en-US"), preset: .transcription)
    let an = SpeechAnalyzer(modules: [t])
    async let words = t.results.reduce(into: "") { $0 += String($1.text.characters) }
    if let last = try await an.analyzeSequence(from: AVAudioFile(forReading: url)) { try await an.finalizeAndFinish(through: last) } else { await an.cancelAndFinishNow() }
    return try await words
}

let speller: NumberFormatter = { let f = NumberFormatter(); f.numberStyle = .spellOut; f.locale = Locale(identifier: "en-US"); return f }()
func words(_ s: String) -> [String] { s.lowercased().replacingOccurrences(of: "\u{2019}", with: "'").components(separatedBy: CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "'")).inverted).filter { !$0.isEmpty }.flatMap { w -> [String] in
    guard let n = Int(w), let t = speller.string(from: NSNumber(value: n)) else { return [w] }     // "12" and "twelve" are the same word
    return t.components(separatedBy: CharacterSet(charactersIn: " -"))
} }
/// Words that differ between what was meant and what was heard (edit distance).
func slips<T: Equatable>(_ a: [T], _ b: [T]) -> Int {
    var row = Array(0...b.count)
    for i in 0..<a.count { var prev = row[0]; row[0] = i + 1; for j in 0..<b.count { let t = row[j + 1]; row[j + 1] = min(t + 1, row[j] + 1, prev + (a[i] == b[j] ? 0 : 1)); prev = t } }
    return row[b.count]
}

let synth = AVSpeechSynthesizer()
func render(_ s: String, rate: Float, voice: String) async throws -> [AVAudioPCMBuffer] {
    let u = AVSpeechUtterance(string: s); u.voice = AVSpeechSynthesisVoice(language: voice); u.rate = rate
    var out: [AVAudioPCMBuffer] = [], finished = false
    synth.write(u) { b in guard let b = b as? AVAudioPCMBuffer else { return }; if b.frameLength == 0 { finished = true } else { out.append(b) } }
    let end = Date().addingTimeInterval(20); while !finished && Date() < end { try await Task.sleep(nanoseconds: 40_000_000) }
    if out.isEmpty { throw Fail(why: "novoice") }; return out
}
/// Some things should be typed, not spoken: addresses, links and codes get misheard, and a long message is quicker to type.
func betterTyped(_ p: String) -> String? {
    if p.contains("@") || p.contains("://") || p.lowercased().contains("www.") || p.contains("/") { return "address" }
    if p.split(whereSeparator: { $0.isWhitespace }).contains(where: { w in w.contains { $0.isNumber } && w.contains { $0.isLetter } }) { return "address" }
    return words(p).count > 70 ? "long" : nil
}
/// Says it privately, listens back on this Mac, and tries other ways until every word lands. A name or a misspelling may come
/// back a little differently, so the clearest try is kept if nearly every word and every number landed. Anything less is typed instead.
@available(macOS 26, *)
func clearVoice(_ p: String) async throws -> [AVAudioPCMBuffer] {
    let want = words(p.replacingOccurrences(of: "×", with: "times")), numbers = { (l: [String]) in l.filter { w in speller.number(from: w) != nil } }; var best: (Double, [AVAudioPCMBuffer])?
    for (rate, voice, pauses) in [(Float(0.48), "en-US", false), (0.44, "en-US", true), (0.46, "en-GB", true), (0.42, "en-IN", true)] {
        let said = pauses ? p.replacingOccurrences(of: ", and ", with: " and ").replacingOccurrences(of: " and ", with: ", and ") : p
        let a = try await render(said, rate: rate, voice: voice), u = FileManager.default.temporaryDirectory.appendingPathComponent("parachute-\(UUID().uuidString).caf"); defer { try? FileManager.default.removeItem(at: u) }
        do { let f = try AVAudioFile(forWriting: u, settings: a[0].format.settings, commonFormat: a[0].format.commonFormat, interleaved: a[0].format.isInterleaved); for b in a { try f.write(from: b) } }
        let got = words(try await transcribe(u).replacingOccurrences(of: "×", with: "times")), off = Double(slips(want, got)) / Double(max(1, want.count))
        if off == 0 { return a }; if numbers(got) == numbers(want), off < (best?.0 ?? 1) { best = (off, a) }
    }
    if let b = best, b.0 <= 0.12 { return b.1 }; throw Fail(why: "unclear")
}
/// Listens to our own microphone while it plays. Silence means macOS has not allowed it.
final class Level { var peak: Float = 0; var skip = 0; private var id: AudioDeviceIOProcID?; private var dev = AudioObjectID(0)
    func start(_ d: AudioObjectID) throws {
        dev = d; try check(AudioDeviceCreateIOProcIDWithBlock(&id, d, nil) { [weak self] _, input, _, _, _ in
            guard let me = self else { return }; var ch = 0 // only Parachute's own channels, not the room
            for b in UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: input)) { let k = max(1, Int(b.mNumberChannels)); defer { ch += k }; guard let p = b.mData?.assumingMemoryBound(to: Float.self) else { continue }; for i in 0..<Int(b.mDataByteSize) / 4 where ch + i % k >= me.skip { let v = abs(p[i]); if v > me.peak { me.peak = v } } }
        }, "nomic"); try check(AudioDeviceStart(d, id), "nomic")
    }
    func stop() { if let i = id { AudioDeviceStop(dev, i); AudioDeviceDestroyIOProcID(dev, i); id = nil } }
}
var speaking = false, hushed = false, nowPlaying: AVAudioPlayerNode?
/// You pressed Pause: say nothing more, even if the Mac's permission question is answered later.
func hush() { hushed = true; nowPlaying?.stop() }
func speak(_ c: [String: Any], _ id: Int) {
    let done = { (r: [String: Any]) in var r = r; r["id_"] = id; send(r) }
    guard #available(macOS 26, *) else { return done(["ok": false, "why": "oldmac"]) }
    guard !speaking else { return done(["ok": false, "why": "busy"]) }
    guard let a = app(c["bundle"] as? String ?? "") else { return done(["ok": false, "why": "closed"]) }
    let text = c["text"] as? String ?? ""; if let why = betterTyped(text) { return done(["ok": false, "why": why]) }
    speaking = true; hushed = false; let going = { () throws in if hushed { throw Fail(why: "cancelled") } }
    Task { @MainActor in
        defer { speaking = false; nowPlaying = nil }
        var began = false // once Skydive is listening because of us, no failure may leave it that way
        do {
            giveMicBack(); let audio = try await clearVoice(text), eng = AVAudioEngine(), player = AVAudioPlayerNode(), old = defaultInput(), level = Level()
            eng.attach(player); eng.connect(player, to: eng.mainMixerNode, format: audio[0].format); try eng.start()
            let mic = try ParachuteMic(with: old); defer { level.stop(); player.stop(); eng.stop(); giveMicBack(); mic.close() }
            level.skip = inputChannels(old); let dev = mic.device
            // macOS holds this call while it asks you about audio recording, so wait off to the side and say what the wait is for
            let asked = Task { @MainActor in try await Task.sleep(nanoseconds: 1_500_000_000); send(["event": "audio", "waiting": true]) }
            let got = await Task.detached { () -> Bool in (try? level.start(dev)) != nil }.value; asked.cancel(); send(["event": "audio", "waiting": false])
            guard got else { throw Fail(why: "silentmic") }; try going(); try remember(old); try setDefaultInput(mic.device)
            var took = false; for _ in 0..<15 { if defaultInput() == mic.device { took = true; break }; try await Task.sleep(nanoseconds: 100_000_000) }
            guard took else { throw Fail(why: "nomic") } // macOS can refuse without saying so
            try going(); _ = stopListening(a); try await Task.sleep(nanoseconds: 300_000_000); send(["event": "voice", "step": "connecting"]) // so it opens the microphone that is in use now
            guard press(session(a) { $0.hasPrefix("start voice") }) else { throw Fail(why: "novoicemode") }; began = true
            var on = false; for _ in 0..<130 { if state(panel(a)) == "listening" { on = true; break }; try going(); // connecting can take Skydive ten seconds or more
                try await Task.sleep(nanoseconds: 150_000_000) }
            guard on else { throw Fail(why: "novoicemode") }
            try await Task.sleep(nanoseconds: 1_200_000_000); try going(); send(["event": "voice", "step": "speaking"]); nowPlaying = player; player.play()
            for x in audio.dropLast() { player.scheduleBuffer(x, completionHandler: nil) }
            await player.scheduleBuffer(audio[audio.count - 1], completionCallbackType: .dataPlayedBack); try await Task.sleep(nanoseconds: 1_200_000_000)
            try going(); if level.peak <= 0.005 { throw Fail(why: "silentmic") }; done(["ok": true, "spoken": true, "state": state(panel(a)), "peak": Double(level.peak)])
        } catch {
            var off = !began // it may still be connecting, so stop it and look again until it stays quiet
            if began { for _ in 0..<4 { _ = press(session(a) { $0.hasPrefix("stop") && !$0.contains("hide") && !$0.contains("voice") }); try? await Task.sleep(nanoseconds: 1_500_000_000); off = state(panel(a)) != "listening"; if off { try? await Task.sleep(nanoseconds: 1_500_000_000); off = state(panel(a)) != "listening"; if off { break } } } }
            done(["ok": false, "why": (error as? Fail)?.why ?? "nomic", "trail": "listening off:\(off)"]) }
    }
}

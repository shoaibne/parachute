// Hears what you tell Skydive, so Parachute can show the task. Only while Skydive itself is listening, and only if you switched it on.
// The words are worked out on this Mac by macOS (26 or later). Sound and words are never stored, logged or sent.
import AVFoundation
import Speech

struct Deaf: Error { let why: String }
@available(macOS 26, *)
@MainActor final class Ears {
    static let one = Ears()
    private var engine: AVAudioEngine?, analyzer: SpeechAnalyzer?, feed: AsyncStream<AnalyzerInput>.Continuation?, words: Task<Void, Never>?, wanted = false, busy = false
    /// Your own language if macOS has it ready, or English.
    static func language() async -> Locale? {
        let have = await SpeechTranscriber.installedLocales, me = Locale.current
        return have.first { $0.identifier(.bcp47) == me.identifier(.bcp47) } ?? have.first { $0.language.languageCode == me.language.languageCode } ?? have.first { $0.language.languageCode?.identifier == "en" }
    }
    func set(_ on: Bool) async throws { wanted = on; if busy { return }; busy = true; defer { busy = false }; if on, engine == nil { try await start() }; if !wanted { await stop() } }
    private func start() async throws {
        guard AVCaptureDevice.authorizationStatus(for: .audio) == .authorized else { throw Deaf(why: "permission") }
        let e = AVAudioEngine(), from = e.inputNode.outputFormat(forBus: 0); guard from.sampleRate > 0, from.channelCount > 0 else { throw Deaf(why: "nomic") }
        let give = try await open(from); e.inputNode.installTap(onBus: 0, bufferSize: 4096, format: from) { b, _ in give(b) }; e.prepare(); engine = e
        do { try e.start() } catch { await stop(); throw Deaf(why: "nomic") }
    }
    /// Everything after the microphone. Tests feed it a recording instead.
    func open(_ from: AVAudioFormat) async throws -> (AVAudioPCMBuffer) -> Void {
        guard let l = await Ears.language() else { throw Deaf(why: "language") }
        let t = SpeechTranscriber(locale: l, transcriptionOptions: [], reportingOptions: [], attributeOptions: []), a = SpeechAnalyzer(modules: [t])
        guard let to = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [t]), let c = AVAudioConverter(from: from, to: to) else { throw Deaf(why: "language") }
        let (stream, f) = AsyncStream<AnalyzerInput>.makeStream(); feed = f; analyzer = a; try await a.start(inputSequence: stream)
        words = Task { do { for try await r in t.results { send(["event": "heard", "text": String(r.text.characters), "final": r.isFinal]) } } catch {} }
        return { b in
            guard let out = AVAudioPCMBuffer(pcmFormat: to, frameCapacity: AVAudioFrameCount(Double(b.frameLength) * to.sampleRate / from.sampleRate) + 64) else { return }
            var given = false; _ = c.convert(to: out, error: nil) { _, s in if given { s.pointee = .noDataNow; return nil }; given = true; s.pointee = .haveData; return b }; if out.frameLength > 0 { f.yield(AnalyzerInput(buffer: out)) }
        }
    }
    func stop() async {
        engine?.inputNode.removeTap(onBus: 0); engine?.stop(); engine = nil; feed?.finish(); feed = nil
        if let a = analyzer { analyzer = nil; try? await a.finalizeAndFinishThroughEndOfInput() }; _ = await words?.value; words = nil
    }
}
func hear(_ on: Bool, _ done: @escaping ([String: Any]) -> Void) {
    guard #available(macOS 26, *) else { return done(["ok": false, "why": "oldmac"]) }
    Task { @MainActor in do { try await Ears.one.set(on); done(["ok": true]) } catch { done(["ok": false, "why": (error as? Deaf)?.why ?? "nomic"]) } }
}
#if TESTS
/// Tests only: `parachute-helper hearfile <recording>` runs a recording through the same path as the microphone.
@available(macOS 26, *)
func hearFile(_ path: String) { Task { @MainActor in
    do { let f = try AVAudioFile(forReading: URL(fileURLWithPath: path)), give = try await Ears.one.open(f.processingFormat)
        while f.framePosition < f.length { guard let b = AVAudioPCMBuffer(pcmFormat: f.processingFormat, frameCapacity: 4096) else { break }; try f.read(into: b); give(b) }
        await Ears.one.stop(); exit(0) } catch { send(["error": "\(error)"]); exit(1) }
} }
#endif

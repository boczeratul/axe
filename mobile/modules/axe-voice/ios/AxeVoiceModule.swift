import ExpoModulesCore
import Speech
import UIKit

public class AxeVoiceModule: Module {
  private let voice = VoiceSession()

  public func definition() -> ModuleDefinition {
    Name("AxeVoice")
    Events("onVoice")
    Function("language") {
      let saved = UserDefaults.standard.string(forKey: "voiceLanguage") ?? ""
      return (VoiceLanguage(rawValue: saved) ?? .preferred).rawValue
    }
    AsyncFunction("begin") { [weak self] (id: Int, key: String, action: String) in
      guard let language = VoiceLanguage(rawValue: key) else { return }
      UserDefaults.standard.set(key, forKey: "voiceLanguage")
      self?.voice.begin(id, language, action) { [weak self] event in
        self?.sendEvent("onVoice", event.merging(["id": id]) { old, _ in old })
      }
    }.runOnQueue(.main)
    AsyncFunction("stop") { (id: Int) in self.voice.stop(id) }.runOnQueue(.main)
    AsyncFunction("transcribe") { (id: Int) in self.voice.transcribe(id) }.runOnQueue(.main)
    AsyncFunction("cancel") { (id: Int) in self.voice.cancel(id) }.runOnQueue(.main)
    OnAppEntersBackground { self.voice.interrupt() }
    OnDestroy { [voice] in DispatchQueue.main.async { voice.interrupt() } }
  }
}

// One owner across all panes. Cancellation invalidates pending permission,
// model and transcript callbacks before releasing the audio session.
private final class VoiceSession {
  private var current: Int?
  private var work: Task<Void, Never>?
  private var emit: (([String: Any]) -> Void)?
  private var recording: Recording?
  private var recognize: ((URL) async throws -> String)?
  private var audio: URL?

  func cancel(_ id: Int) {
    guard current == id else { return }
    current = nil
    work?.cancel()
    work = nil
    emit = nil
    recognize = nil
    audio = nil
    recording?.discard()
    recording = nil
  }

  func interrupt() {
    guard let id = current else { return }
    emit?(["type": "interrupted"])
    cancel(id)
  }

  func begin(
    _ id: Int, _ language: VoiceLanguage, _ action: String,
    emit: @escaping ([String: Any]) -> Void
  ) {
    interrupt()
    current = id
    self.emit = emit
    work = Task { @MainActor [weak self] in
      do {
        let record = action == "record"
        if record {
          let allowed = await Recording.permission()
          try Task.checkCancellation()
          guard allowed else { return emit(["type": "denied", "permission": "Microphone"]) }
        }
        let locale = language.locale
        let recognize: (URL) async throws -> String
        if #available(iOS 26, *) {
          guard let model = try await LocalSpeech.find(locale) else {
            return emit(["type": "model", "status": "unsupported"])
          }
          try Task.checkCancellation()
          if action == "release" {
            await AssetInventory.release(reservedLocale: model.locale)
          } else if action == "download" && model.status != .installed {
            try await model.install { progress in
              emit(["type": "progress", "progress": progress])
            }
          }
          if !record || model.status != .installed {
            try Task.checkCancellation()
            let status = await AssetInventory.status(forModules: [model.module])
            let reserved = await AssetInventory.reservedLocales.contains(model.locale)
            let installed = status == .installed || model.status == .installed
            try Task.checkCancellation()
            emit([
              "type": "model", "removable": reserved,
              "status": installed ? "installed" : status == .downloading ? "downloading" : "available",
            ])
            return
          }
          recognize = model.transcribe
        } else {
          guard LegacySpeech.recognizer(locale) != nil else {
            return emit(["type": "model", "status": "unsupported"])
          }
          guard record else { return emit(["type": "model", "status": "installed"]) }
          guard await LegacySpeech.permission() else {
            return emit(["type": "denied", "permission": "Speech Recognition"])
          }
          recognize = { try await LegacySpeech.transcribe($0, locale: locale) }
        }
        try Task.checkCancellation()
        guard let self, self.current == id else { return }
        self.recognize = { language.formatted(try await recognize($0)) }
        let recording = Recording()
        self.recording = recording
        try recording.start { elapsed, level in
          emit(["type": "meter", "ms": elapsed, "level": level])
        } interrupted: { [weak self] in
          self?.interrupt()
        }
        emit(["type": "recording"])
      } catch {
        guard self?.current == id else { return }
        self?.cancel(id)
        emit(["type": "failed"])
      }
    }
  }

  func stop(_ id: Int) {
    guard id == current, let recording else { return }
    let (url, ms, peak) = recording.stop()
    audio = url
    emit?(["type": "stopped", "ms": ms, "peak": peak])
  }

  func transcribe(_ id: Int) {
    guard id == current, let audio, let recognize, let emit else { return }
    work = Task { @MainActor [weak self] in
      defer { self?.cancel(id) }
      do {
        let text = try await recognize(audio)
        try Task.checkCancellation()
        emit(["type": "result", "text": text])
      } catch let error as NSError where error.domain == "kAFAssistantErrorDomain" && error.code == 1110 {
        emit(["type": "result", "text": ""])
      } catch {
        emit(["type": "failed"])
      }
    }
  }
}

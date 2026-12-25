import AVFoundation
import Speech

enum VoiceLanguage: String {
  case en, zh, yue, ja, ko

  static var preferred: Self {
    let language = Locale.preferredLanguages.first.map { Locale(identifier: $0) }
    if language?.region?.identifier == "HK" && language?.language.languageCode == "zh" { return .yue }
    return Self(rawValue: language?.language.languageCode?.identifier ?? "") ?? .en
  }

  static var traditional: Bool {
    let languages = Locale.preferredLanguages.map { Locale(identifier: $0) }
    let chinese = languages.first { $0.language.languageCode == "zh" || $0.language.languageCode == "yue" }
    return chinese?.language.script == "Hant" || Locale.current.region?.identifier == "TW"
  }

  var locale: Locale {
    switch self {
    case .en: return Locale(identifier: "en-US")
    case .zh: return Locale(identifier: Self.traditional ? "zh-TW" : "zh-CN")
    case .yue: return Locale(identifier: "zh-HK")
    case .ja: return Locale(identifier: "ja-JP")
    case .ko: return Locale(identifier: "ko-KR")
    }
  }

  func formatted(_ text: String) -> String {
    guard self == .zh || self == .yue else { return text }
    let transform = StringTransform(Self.traditional ? "Hans-Hant" : "Hant-Hans")
    return text.applyingTransform(transform, reverse: false) ?? text
  }
}

// Prefer the new transcriber. Use Apple's on-device dictation module if
// already installed or if the hardware doesn't support SpeechTranscriber.
@available(iOS 26, macOS 26, *)
struct LocalSpeech {
  let module: any SpeechModule
  let locale: Locale
  let status: AssetInventory.Status

  private static func candidate(_ module: any SpeechModule, locale: Locale, installed: [Locale]) async
    -> Self?
  {
    // An asset shared by another app can be installed even when this app
    // has no reservation and AssetInventory only reports .supported.
    let status: AssetInventory.Status
    if installed.contains(where: { $0.identifier == locale.identifier }) {
      status = .installed
    } else {
      status = await AssetInventory.status(forModules: [module])
    }
    guard status != .unsupported else { return nil }
    // The simulator can list an installed locale with no usable audio format.
    if status == .installed, await module.availableCompatibleAudioFormats.isEmpty { return nil }
    return Self(module: module, locale: locale, status: status)
  }

  static func find(_ wanted: Locale) async throws -> Self? {
    var speech: Self?
    if SpeechTranscriber.isAvailable,
      let locale = await SpeechTranscriber.supportedLocale(equivalentTo: wanted)
    {
      try Task.checkCancellation()
      speech = await candidate(
        SpeechTranscriber(locale: locale, preset: .transcription),
        locale: locale, installed: SpeechTranscriber.installedLocales)
      if speech?.status == .installed { return speech }
    }
    try Task.checkCancellation()
    if let locale = await DictationTranscriber.supportedLocale(equivalentTo: wanted) {
      let dictation = await candidate(
        DictationTranscriber(locale: locale, preset: .longDictation),
        locale: locale, installed: DictationTranscriber.installedLocales)
      if dictation?.status == .installed || speech == nil { return dictation }
    }
    return speech
  }

  func install(progress: @escaping (Double) -> Void) async throws {
    try Task.checkCancellation()
    guard let request = try await AssetInventory.assetInstallationRequest(supporting: [module]) else {
      return
    }
    let observation = request.progress.observe(\.fractionCompleted, options: [.initial, .new]) {
      value, _ in progress(value.fractionCompleted)
    }
    defer { observation.invalidate() }
    try await withTaskCancellationHandler {
      try Task.checkCancellation()
      try await request.downloadAndInstall()
    } onCancel: {
      request.progress.cancel()
    }
  }

  func transcribe(_ url: URL) async throws -> String {
    guard status == .installed else {
      throw CocoaError(.fileNoSuchFile)
    }
    try Task.checkCancellation()
    let file = try AVAudioFile(forReading: url)
    let analyzer = SpeechAnalyzer(modules: [module])
    return try await withTaskCancellationHandler {
      try await analyzer.start(inputAudioFile: file, finishAfterFile: true)
      var text = ""
      if let speech = module as? SpeechTranscriber {
        for try await result in speech.results where result.isFinal {
          text += String(result.text.characters)
        }
      } else if let dictation = module as? DictationTranscriber {
        for try await result in dictation.results where result.isFinal {
          text += String(result.text.characters)
        }
      }
      return text
    } onCancel: {
      Task { await analyzer.cancelAndFinishNow() }
    }
  }
}

import AVFoundation
import Speech
import UIKit

// All recorder and audio session transitions happen on the main queue.
final class Recording {
  private let session = AVAudioSession.sharedInstance()
  private let url = FileManager.default.temporaryDirectory
    .appendingPathComponent("axe-voice-\(UUID().uuidString).caf")
  private var recorder: AVAudioRecorder?
  private var timer: Timer?
  private var observers: [NSObjectProtocol] = []
  private var active = false
  private var peak = 0.0

  static func permission() async -> Bool {
    if #available(iOS 17, *) {
      return await AVAudioApplication.requestRecordPermission()
    }
    return await withCheckedContinuation { continuation in
      AVAudioSession.sharedInstance().requestRecordPermission { continuation.resume(returning: $0) }
    }
  }

  func start(meter: @escaping (Double, Double) -> Void, interrupted: @escaping () -> Void) throws {
    guard UIApplication.shared.applicationState != .background else { throw CancellationError() }
    try session.setCategory(.record, mode: .default, options: [.allowBluetoothHFP])
    try session.setActive(true)
    active = true
    let recorder = try AVAudioRecorder(
      url: url,
      settings: [
        AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: 16000,
        AVNumberOfChannelsKey: 1, AVLinearPCMBitDepthKey: 16,
      ])
    self.recorder = recorder
    recorder.isMeteringEnabled = true
    // Cap capture even if the JS thread stops consuming meter updates.
    guard recorder.record(forDuration: 300) else { throw CocoaError(.fileWriteUnknown) }
    for name in [
      AVAudioSession.interruptionNotification, AVAudioSession.routeChangeNotification,
      AVAudioSession.mediaServicesWereResetNotification, AVAudioSession.mediaServicesWereLostNotification,
    ] {
      observers.append(
        NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) {
          [weak self] note in
          guard self?.active == true else { return }
          if name == AVAudioSession.routeChangeNotification {
            let reason = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt
            // Setting our own category also posts a route notification.
            if reason == AVAudioSession.RouteChangeReason.categoryChange.rawValue { return }
          }
          interrupted()
        })
    }
    timer = Timer.scheduledTimer(withTimeInterval: 0.08, repeats: true) { [weak self] _ in
      guard let self, let recorder = self.recorder else { return }
      guard recorder.isRecording else { return interrupted() }
      meter(recorder.currentTime * 1000, self.level(recorder))
    }
  }

  private func level(_ recorder: AVAudioRecorder) -> Double {
    recorder.updateMeters()
    // Match Desktop's RMS scale.
    let level = min(1, 4 * pow(10, Double(recorder.averagePower(forChannel: 0)) / 20))
    peak = max(peak, level)
    return level
  }

  func stop() -> (URL, Double, Double) {
    let duration = (recorder?.currentTime ?? 0) * 1000
    if let recorder { _ = level(recorder) }
    timer?.invalidate()
    timer = nil
    observers.forEach { NotificationCenter.default.removeObserver($0) }
    observers.removeAll()
    recorder?.stop()
    recorder = nil
    if active {
      active = false
      try? session.setActive(false, options: .notifyOthersOnDeactivation)
    }
    return (url, duration, peak)
  }

  func discard() {
    _ = stop()
    try? FileManager.default.removeItem(at: url)
  }
}

// Only pre-iOS 26 devices use this path. Both checks are required: the
// request flag alone cannot force a network-only recognizer to run locally.
enum LegacySpeech {
  static func recognizer(_ locale: Locale) -> SFSpeechRecognizer? {
    guard let recognizer = SFSpeechRecognizer(locale: locale),
      recognizer.supportsOnDeviceRecognition
    else { return nil }
    return recognizer
  }

  static func permission() async -> Bool {
    await withCheckedContinuation { continuation in
      SFSpeechRecognizer.requestAuthorization { continuation.resume(returning: $0 == .authorized) }
    }
  }

  static func transcribe(_ url: URL, locale: Locale) async throws -> String {
    guard let recognizer = recognizer(locale) else { throw CocoaError(.featureUnsupported) }
    let request = SFSpeechURLRecognitionRequest(url: url)
    request.requiresOnDeviceRecognition = true
    request.shouldReportPartialResults = false
    let results = AsyncThrowingStream<String, Error> { stream in
      let task = recognizer.recognitionTask(with: request) { result, error in
        if let result, result.isFinal {
          stream.yield(result.bestTranscription.formattedString)
          stream.finish()
        } else if let error {
          stream.finish(throwing: error)
        }
      }
      stream.onTermination = { _ in task.cancel() }
    }
    for try await result in results { return result }
    return ""
  }
}

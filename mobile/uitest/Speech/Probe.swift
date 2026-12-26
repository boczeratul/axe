// Standalone executable. Never linked into the app.
import AVFoundation
import Foundation
import Speech

@main
struct Probe {
  static func main() async {
    do {
      try await run()
    } catch {
      print("Recognition failed", error)
      exit(1)
    }
  }

  static func run() async throws {
    let args = CommandLine.arguments
    let locale = Locale(identifier: args[1])
    print("Checking", args[1], "for", args[2])
    fflush(stdout)
    guard let speech = try await LocalSpeech.find(locale) else {
      print("No on-device model")
      return
    }
    print(type(of: speech.module), speech.locale.identifier, speech.status)
    fflush(stdout)
    if speech.status == .installed {
      let url = URL(fileURLWithPath: args[2])
      print("File", try AVAudioFile(forReading: url).processingFormat)
      print("Compatible formats", await speech.module.availableCompatibleAudioFormats)
      let text = try await speech.transcribe(url)
      print("Recognized", text)
    }
  }
}

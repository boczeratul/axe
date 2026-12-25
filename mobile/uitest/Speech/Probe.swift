// Standalone executable. Never linked into the app.
import Foundation
import Speech

@main
struct Probe {
  static func main() async throws {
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
      let text = try await speech.transcribe(URL(fileURLWithPath: args[2]))
      print("Recognized", text)
    }
  }
}

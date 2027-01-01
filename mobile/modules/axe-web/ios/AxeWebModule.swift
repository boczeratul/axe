import ExpoModulesCore

public class AxeWebModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AxeWeb")

    AsyncFunction("activate") { (server: String, key: String) async throws -> String in
      try await Connection.activate(server, key)
    }
    AsyncFunction("disconnect") { () async throws in
      try await Connection.current?.disconnect()
    }
    AsyncFunction("tunnel") { (id: String, tunnel: String, next: String) async throws -> String in
      try await Connection.active(id).tunnel(tunnel, next: next)
    }

    View(BrowserView.self) {
      Events("onChange", "onLink", "onLeaveCanvas")
      Prop("inCanvas") { (view: BrowserView, active: Bool) in view.inCanvas = active }
      Prop("source") { (view: BrowserView, source: [String: String]) in view.source = source }
      AsyncFunction("command") { (view: BrowserView, action: String) in view.command(action) }
    }
  }
}

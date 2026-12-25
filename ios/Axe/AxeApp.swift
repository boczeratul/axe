import SwiftUI

@main
struct AxeApp: App {
    var body: some Scene {
        WindowGroup { ConnectionView() }
    }
}

extension Color {
    static func quiet(_ light: UInt32, _ dark: UInt32) -> Color {
        Color(uiColor: UIColor { traits in
            let n = traits.userInterfaceStyle == .dark ? dark : light
            return UIColor(red: CGFloat(n >> 16) / 255, green: CGFloat(n >> 8 & 255) / 255,
                           blue: CGFloat(n & 255) / 255, alpha: 1)
        })
    }
    static let nav = quiet(0xf8f8f8, 0x141414)
    static let canvas = quiet(0xffffff, 0x090a0b)
    static let bot = quiet(0xf4f4f4, 0x1b1b1b)
    static let own = quiet(0xe8e8e8, 0x303030)
    static let ink = quiet(0x161719, 0xf5f6f8)
    static let accent = quiet(0x147762, 0x67d4ba)
}

struct ConnectionView: View {
    @Environment(\.scenePhase) private var phase
    @State private var workspace: Workspace?
    @State private var address = ""
    @State private var secret = ""
    @State private var link = ""
    @State private var pairing = false
    @State private var problem: String?
    @State private var busy = false
    @State private var pendingLink: URL?
    @State private var restored = false

    var body: some View {
        Group {
            if let workspace {
                Conversations(store: workspace, disconnect: { disconnect() })
                    .task(id: phase) {
                        if phase == .active { await workspace.run() }
                    }
                    .onChange(of: workspace.expired) {
                        if workspace.expired { disconnect(Failure.key.localizedDescription) }
                    }
            } else { connectForm }
        }
        .tint(.accent)
        .task {
            guard !restored else { return }
            restored = true
            if let saved = Credentials.load() {
                address = saved.base.absoluteString
                workspace = Workspace(client: saved, chats: [])
            }
        }
        .onOpenURL { url in
            if let pair = try? Pairing(url.absoluteString) {
                if workspace == nil {
                    address = pair.server.absoluteString
                    link = url.absoluteString
                    pairing = true
                } else {
                    workspace?.error = "Disconnect first to pair with another server."
                }
            } else if let workspace { workspace.openLink(url) }
            else { pendingLink = url }
        }
    }

    private var connectForm: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                Image(systemName: "bubble.left.and.bubble.right.fill").font(.largeTitle).foregroundStyle(Color.accent)
                Text("Welcome to Axe").font(.largeTitle.bold())
                Text("Connect to your server to see chats and threads.").foregroundStyle(.secondary)
                Picker("Connect with", selection: $pairing) {
                    Text("API Key").tag(false)
                    Text("Pairing link").tag(true)
                }.pickerStyle(.segmented)
                if pairing {
                    SecureField("Paste a pairing link", text: $link).accessibilityIdentifier("link")
                    if let pair = try? Pairing(link) {
                        Text("Connect to \(pair.server.absoluteString)").font(.callout)
                    } else { Text("Use the link from axe token pair.").font(.footnote) }
                } else {
                    TextField("Server URL", text: $address).keyboardType(.URL).accessibilityIdentifier("server")
                    SecureField("API Key", text: $secret).accessibilityIdentifier("key")
                    Label("Stored in Keychain on this device", systemImage: "lock").font(.footnote)
                }
                if (pairing ? (try? Pairing(link).server.scheme) : (try? Client.server(address).scheme)) == "http" {
                    Text("HTTP sends the key and messages without encryption. Use only on a trusted network.")
                        .foregroundStyle(.orange).font(.footnote)
                }
                if let problem { Text(problem).foregroundStyle(.red).accessibilityIdentifier("problem") }
                Button {
                    Task { await connect() }
                } label: {
                    Text(busy ? "Connecting…" : "Connect").frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent).controlSize(.large)
                .disabled(busy || (pairing ? link.isEmpty : address.isEmpty || secret.isEmpty))
                .accessibilityIdentifier("connect")
            }
            .autocorrectionDisabled().textInputAutocapitalization(.never)
            .textFieldStyle(.roundedBorder).controlSize(.large)
            .padding(24).padding(.top, 32).frame(maxWidth: 470)
        }.frame(maxWidth: .infinity).background(Color.nav)
    }

    private func connect() async {
        busy = true
        problem = nil
        defer { busy = false }
        do {
            let client: Client
            if pairing { client = try await Client.redeem(Pairing(link)) }
            else { client = Client(base: try Client.server(address), token: secret.trimmed) }
            let chats = try await client.chats()
            try Credentials.save(client)
            secret = ""
            link = ""
            let store = Workspace(client: client, chats: chats)
            workspace = store
            if let pendingLink { store.openLink(pendingLink); self.pendingLink = nil }
        } catch { problem = error.localizedDescription }
    }

    private func disconnect(_ reason: String? = nil) {
        do {
            try Credentials.clear()
            workspace?.close()
            workspace = nil
            problem = reason
        } catch { workspace?.report(error) }
    }
}

extension Workspace {
    func chatLink(_ url: URL) -> Int? {
        let parts = url.pathComponents.filter { $0 != "/" }
        let thread = URLComponents(url: url, resolvingAgainstBaseURL: false)?
            .queryItems?.first(where: { $0.name == "thread" })?.value.flatMap(Int.init)
        if url.scheme == "chat" { return Int(url.path) }
        if url.scheme == "axe", ["chat", "chats"].contains(url.host), let first = parts.first {
            return thread ?? Int(first)
        }
        if url.host == client.base.host, url.port == client.base.port, parts.count == 2,
           ["chat", "chats"].contains(parts[0]) { return thread ?? Int(parts[1]) }
        return nil
    }

    func openLink(_ url: URL) {
        guard let id = chatLink(url) else { return }
        Task {
            if chat(id) == nil { await refresh() }
            if let destination = chat(id) { select(destination) }
            else { error = "This conversation is unavailable." }
        }
    }
}

import Foundation
import Security

enum Failure: LocalizedError, Equatable {
    case address, pairing, key, keychain, unavailable, malformed, http(Int)
    var errorDescription: String? {
        switch self {
        case .address: return "Enter an HTTPS server URL, or use HTTP on a local network."
        case .pairing: return "Invalid or expired pairing link. Get a fresh link with axe token pair."
        case .key: return "The server rejected the API key. Check it or pair again."
        case .keychain: return "Couldn’t access the Keychain. Unlock this device and try again."
        case .unavailable: return "Can’t reach the server. Check its address and your connection."
        case .malformed: return "Unexpected response. Check that this is an Axe server."
        case .http(413): return "This file exceeds the server’s upload limit."
        case .http(let status): return "The server refused the request (HTTP \(status))."
        }
    }
}

struct Pairing {
    let server: URL
    let code: String

    init(_ input: String) throws {
        guard input.count < 4096, let link = URLComponents(string: input.trimmed),
              ["axe-desktop", "axe-desktop-edge"].contains(link.scheme),
              link.host == "connect", let items = link.queryItems,
              let address = items.first(where: { $0.name == "server" })?.value,
              let value = items.first(where: { $0.name == "pair" })?.value,
              value.wholeMatch(of: /axe_p_[A-Za-z0-9_-]{43}/) != nil else { throw Failure.pairing }
        server = try Client.server(address)
        code = value
    }
}

enum Credentials {
    private static let query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "io.axe-os.mobile",
        kSecAttrAccount as String: "connection"
    ]

    static func save(_ client: Client) throws {
        var attributes: [String: Any] = [
            kSecValueData as String: try JSONEncoder().encode(client),
            kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        ]
        let status = SecItemUpdate(query as CFDictionary, attributes as CFDictionary)
        if status == errSecItemNotFound {
            attributes.merge(query) { _, value in value }
            guard SecItemAdd(attributes as CFDictionary, nil) == errSecSuccess else { throw Failure.keychain }
        } else if status != errSecSuccess { throw Failure.keychain }
    }

    static func load() -> Client? {
        var result: CFTypeRef?
        var lookup = query
        lookup[kSecReturnData as String] = true
        guard SecItemCopyMatching(lookup as CFDictionary, &result) == errSecSuccess,
              let data = result as? Data else { return nil }
        return try? JSONDecoder().decode(Client.self, from: data)
    }

    static func clear() throws {
        let status = SecItemDelete(query as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { throw Failure.keychain }
    }
}

private final class NoRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

struct Client: Codable {
    let base: URL
    private let token: String

    init(base: URL, token: String) {
        self.base = base
        self.token = token
    }

    static func server(_ address: String) throws -> URL {
        let input = address.trimmed
        guard let url = URL(string: input.contains("://") ? input : "https://" + input),
              let host = url.host, !host.isEmpty, ["https", "http"].contains(url.scheme),
              url.user == nil, url.password == nil, url.query == nil, url.fragment == nil,
              url.path.isEmpty || url.path == "/" else { throw Failure.address }
        return url
    }

    static let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.urlCache = nil
        config.httpCookieStorage = nil
        config.urlCredentialStorage = nil
        config.timeoutIntervalForRequest = 20
        return URLSession(configuration: config, delegate: NoRedirects(), delegateQueue: nil)
    }()

    static func stamp(_ key: String) -> [String: Any] {
        ["client": "axe_ios_app", "idempotency_key": key,
         "client_version": Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.0"]
    }

    static func decode<T: Decodable>(_ data: Data) throws -> T {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        do { return try decoder.decode(T.self, from: data) }
        catch { throw Failure.malformed }
    }

    static func redeem(_ link: Pairing) async throws -> Client {
        struct Result: Decodable { let secret: String }
        let guest = Client(base: link.server, token: "")
        do {
            let result: Result = try await guest.request("tokens/pairing/redeem", "POST",
                                                         ["code": link.code, "label": "Axe iOS"])
            return Client(base: link.server, token: result.secret)
        } catch Failure.http(400) { throw Failure.pairing }
    }

    private func makeRequest(_ path: String) throws -> URLRequest {
        guard let url = URL(string: "/api/" + path, relativeTo: base)?.absoluteURL else { throw Failure.address }
        var request = URLRequest(url: url)
        request.setValue("2", forHTTPHeaderField: "X-Axe-Protocol")
        if !token.isEmpty { request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization") }
        return request
    }

    private func fetch(_ request: URLRequest) async throws -> Data {
        let data: Data
        let response: URLResponse
        do { (data, response) = try await Self.session.data(for: request) }
        catch { throw Failure.unavailable }
        guard let http = response as? HTTPURLResponse else { throw Failure.malformed }
        if http.statusCode == 401 { throw Failure.key }
        guard (200..<300).contains(http.statusCode) else { throw Failure.http(http.statusCode) }
        return data
    }

    func request<T: Decodable>(_ path: String, _ method: String = "GET",
                               _ json: [String: Any]? = nil) async throws -> T {
        var request = try makeRequest(path)
        request.httpMethod = method
        if let json {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONSerialization.data(withJSONObject: json)
        }
        return try Self.decode(await fetch(request))
    }

    func upload(_ data: Data, name: String, mime: String) async throws -> Attachment {
        struct Blob: Decodable { let sha256: String }
        var request = try makeRequest("blobs")
        request.httpMethod = "POST"
        request.setValue(mime, forHTTPHeaderField: "Content-Type")
        request.httpBody = data
        let blob: Blob = try Self.decode(await fetch(request))
        return Attachment(sha256: blob.sha256, name: name, mime: mime, size: data.count)
    }

    func download(_ file: Attachment) async throws -> Data {
        guard file.sha256.wholeMatch(of: /[a-f0-9]{64}/) != nil else { throw Failure.malformed }
        return try await fetch(makeRequest("blobs/" + file.sha256))
    }

    func socket(after: Int?) throws -> URLSessionWebSocketTask {
        var request = try makeRequest("chat/ws" + (after.map { "?after=\($0)" } ?? ""))
        guard var url = URLComponents(url: request.url!, resolvingAgainstBaseURL: false) else { throw Failure.address }
        url.scheme = base.scheme == "https" ? "wss" : "ws"
        request.url = url.url
        return Self.session.webSocketTask(with: request)
    }

    func chats() async throws -> [Chat] {
        struct Result: Decodable { let chats: [Chat] }
        let result: Result = try await request("chats?archived=1")
        return result.chats
    }
}

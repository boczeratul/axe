import XCTest

@MainActor
final class ChatTests: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "io.axe-os.mobile")
    private var server = ""

    override func setUpWithError() throws {
        continueAfterFailure = false
        guard let port = ProcessInfo.processInfo.environment["FIXTURE_PORT"].flatMap(Int.init),
              (1024...65535).contains(port) else { throw XCTSkip("Run test-simulator.sh") }
        server = "http://127.0.0.1:\(port)"
    }

    func control(_ id: String) -> XCUIElement {
        app.descendants(matching: .any).matching(identifier: id).firstMatch
    }

    func tap(_ id: String) {
        let item = control(id)
        XCTAssertTrue(item.waitForExistence(timeout: 8), id)
        item.tap()
    }

    func connect() {
        app.launch()
        if control("server").waitForExistence(timeout: 2) {
            tap("server")
            control("server").typeText(server)
            tap("key")
            control("key").typeText("fixture")
            tap("connect")
            XCTAssertTrue(control("Connection").waitForExistence(timeout: 10))
            // Exercise a Keychain restore and put any system password prompt away.
            app.terminate()
            app.launch()
            XCTAssertTrue(control("Connection").waitForExistence(timeout: 10))
        }
    }

    @discardableResult
    func api(_ path: String, _ body: [String: Any]? = nil) async throws -> [String: Any] {
        var request = URLRequest(url: URL(string: server + "/api/" + path)!)
        if let body {
            request.httpMethod = "POST"
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        let (data, response) = try await URLSession.shared.data(for: request)
        XCTAssertTrue((200..<300).contains((response as! HTTPURLResponse).statusCode))
        return try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
    }

    func send(_ text: String, chat: Int) {
        let id = "compose-chat-\(chat)"
        tap(id)
        control(id).typeText(text)
        tap("send-chat-\(chat)")
        XCTAssertTrue(app.staticTexts[text].waitForExistence(timeout: 8))
    }

    func testConversation() async throws {
        if #available(iOS 27.1, *) { XCUIDevice.shared.hinge?.angle = .pi }
        let name = String(UUID().uuidString.prefix(6))
        let direct = try await api("chats/pair", ["with": "cedar"])
        let main = try XCTUnwrap(direct["id"] as? Int)
        connect()
        tap("chat-\(main)")
        send("Hello \(name)", chat: main)
        let text = "New route \(name)"
        let root = try await api("chats/\(main)/messages", ["actor":"bot:cedar","text":text,"client":"fixture"])
        XCTAssertTrue(app.staticTexts[text].waitForExistence(timeout: 8))
        let message = try XCTUnwrap(root["id"] as? Int)
        let result = try await api("chats/\(main)/messages/\(message)/thread", ["title":text])
        let thread = try XCTUnwrap(result["id"] as? Int)
        try await api("chats/\(thread)/messages", ["actor":"bot:cedar","text":"Trail map","client":"fixture"])
        tap("Threads")
        tap("thread-\(thread)")
        send("Reply \(name)", chat: thread)
        if app.frame.width >= 640 {
            for id in [main,thread] {
                XCTAssertTrue(control("compose-chat-\(id)").isHittable)
                try await api("chats/\(id)/messages", ["actor":"bot:cedar","text":"Live \(name) \(id)","client":"fixture"])
            }
            for id in [main,thread] {
                XCTAssertTrue(app.staticTexts["Live \(name) \(id)"].waitForExistence(timeout: 8))
            }
        }
        capture("Chat and thread")
        if #available(iOS 27.1, *), let hinge = XCUIDevice.shared.hinge {
            let left = control("compose-chat-\(main)")
            let right = control("compose-chat-\(thread)")
            left.tap()
            left.typeText("Main draft")
            right.tap()
            right.typeText("Thread draft")
            hinge.angle = 0
            XCTAssertTrue(left.wait(for: \.isHittable, toEqual: false, timeout: 8))
            XCTAssertTrue(right.isHittable)
            right.typeText(" kept")
            capture("Cover draft")
            hinge.angle = .pi
            XCTAssertTrue(left.wait(for: \.isHittable, toEqual: true, timeout: 8))
            XCUIDevice.shared.orientation = .landscapeLeft
            XCTAssertTrue(left.isHittable && right.isHittable)
            XCTAssertEqual(left.value as? String, "Main draft")
            XCTAssertEqual(right.value as? String, "Thread draft kept")
            capture("Landscape drafts")
            XCUIDevice.shared.orientation = .portrait
        }
        tap("Thread actions")
        app.buttons["Archive"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["Archived"].waitForExistence(timeout: 8))
        let archived = try await api("chats/\(thread)")
        XCTAssertNotNil(archived["archived_at"] as? String)
    }
}

import XCTest

@MainActor
final class ChatFlow: XCTestCase {
    private let app = XCUIApplication()
    private var base = ""

    override func setUp() async throws {
        continueAfterFailure = false
        guard let port = ProcessInfo.processInfo.environment["AXE_FIXTURE_PORT"].flatMap(Int.init),
              (1024...65535).contains(port) else {
            throw XCTSkip("Set TEST_RUNNER_AXE_FIXTURE_PORT for the disposable server.")
        }
        base = "http://127.0.0.1:\(port)"
    }

    private func api(_ path: String, _ body: [String: Any]? = nil) async throws -> [String: Any] {
        var request = URLRequest(url: URL(string: base + "/api/" + path)!)
        if let body {
            request.httpMethod = "POST"
            request.httpBody = try JSONSerialization.data(withJSONObject: body)
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        let (data, response) = try await URLSession.shared.data(for: request)
        XCTAssertTrue((200...299).contains((response as! HTTPURLResponse).statusCode))
        return try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
    }

    private func element(_ id: String) -> XCUIElement {
        app.descendants(matching: .any).matching(identifier: id).firstMatch
    }

    private func tap(_ id: String) {
        let target = element(id)
        XCTAssertTrue(target.waitForExistence(timeout: 10), id)
        target.tap()
    }

    private func send(_ text: String, in chat: Int) {
        let field = element("compose-chat-\(chat)")
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        field.tap()
        field.typeText(text)
        tap("send-chat-\(chat)")
        XCTAssertTrue(app.staticTexts[text].waitForExistence(timeout: 10))
    }

    private func connect() {
        app.launch()
        if element("server").waitForExistence(timeout: 2) {
            tap("server")
            element("server").typeText(base)
            tap("key")
            element("key").typeText("fixture")
            tap("connect")
        }
    }

    func testConversationAndThread() async throws {
        let chats = try await api("chats")["chats"] as? [[String: Any]]
        let main = try XCTUnwrap(chats?.first { $0["title"] as? String == "meadow" }?["id"] as? Int)
        let tag = String(UUID().uuidString.prefix(5))
        if #available(iOS 27.1, *), let hinge = XCUIDevice.shared.hinge { hinge.angle = .pi }
        connect()
        tap("chat-\(main)")
        send("Hello \(tag)", in: main)
        let incoming = try await api("chats/\(main)/messages", ["text": "Trail \(tag)", "client": "fixture", "actor": "bot:meadow"])
        XCTAssertTrue(app.staticTexts["Trail \(tag)"].waitForExistence(timeout: 10))
        let root = try XCTUnwrap(incoming["id"] as? Int)
        let thread = try await api("chats/\(main)/messages/\(root)/thread", ["title": "Route \(tag)"])
        let id = try XCTUnwrap(thread["id"] as? Int)
        _ = try await api("chats/\(id)/messages", ["text": "Map \(tag)", "client": "fixture", "actor": "bot:meadow"])
        tap("Threads")
        tap("browser-\(id)")
        send("Reply \(tag)", in: id)
        if app.frame.width >= 640 {
            let chatField = element("compose-chat-\(main)")
            XCTAssertTrue(chatField.isHittable)
            XCTAssertTrue(element("compose-chat-\(id)").isHittable)
            for target in [main, id] {
                _ = try await api("chats/\(target)/messages", ["text": "Live \(tag) \(target)", "client": "fixture", "actor": "bot:meadow"])
            }
            for target in [main, id] {
                XCTAssertTrue(app.staticTexts["Live \(tag) \(target)"].waitForExistence(timeout: 10))
            }
        }
        if #available(iOS 27.1, *), let hinge = XCUIDevice.shared.hinge {
            let mainField = element("compose-chat-\(main)")
            let replyField = element("compose-chat-\(id)")
            mainField.tap()
            mainField.typeText("Main draft")
            replyField.tap()
            replyField.typeText("Thread draft")
            hinge.angle = 0
            // The underlying chat stays mounted to retain its scroll position.
            XCTAssertTrue(mainField.wait(for: \.isHittable, toEqual: false, timeout: 8))
            XCTAssertLessThan(app.frame.width, 640)
            XCTAssertTrue(replyField.isHittable)
            replyField.typeText(" kept")
            hinge.angle = .pi
            XCTAssertTrue(mainField.wait(for: \.isHittable, toEqual: true, timeout: 8))
            XCTAssertGreaterThanOrEqual(app.frame.width, 640)
            XCTAssertEqual(mainField.value as? String, "Main draft")
            XCTAssertEqual(replyField.value as? String, "Thread draft kept")
            XCUIDevice.shared.orientation = .landscapeLeft
            XCTAssertTrue(mainField.isHittable && replyField.isHittable)
            XCUIDevice.shared.orientation = .portrait
        }
        tap("Thread actions")
        app.buttons["Archive"].tap()
        XCTAssertTrue(app.staticTexts["Archived"].waitForExistence(timeout: 10))
        let updated = try await api("chats/\(id)")
        XCTAssertNotNil(updated["archived_at"] as? String)
    }
}

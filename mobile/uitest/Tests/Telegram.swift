import XCTest

extension ChatTests {
    func testTelegramCard() async throws {
        if #available(iOS 27.1, *), let hinge = XCUIDevice.shared.hinge {
            hinge.angle = 0
            XCUIDevice.shared.appearance = .light
        } else {
            XCUIDevice.shared.orientation = .landscapeLeft
            XCUIDevice.shared.appearance = .dark
        }
        let line = try await api("bots/birch/board/items",
            ["text":"<b>Check the trail map</b> &amp; share · card:92", "section":"Decide"])
        let id = try XCTUnwrap(line["id"] as? Int)
        connect()
        if app.frame.width > 900 { tap("chat-2") }
        tap("todos")
        tap("todo-b\(id)")
        XCTAssertTrue(app.staticTexts["Check the trail map & share · card:92"].waitForExistence(timeout:8))
        XCTAssertTrue(control("Copy code").waitForExistence(timeout:8))
        try await Task.sleep(for: .milliseconds(500))
        shot("Trail card")
        try await api("bots/birch/board/items/\(id)/done", ["why":"Checked"])
    }

    // XCTest typeKey drops Return on this runtime. Ask the host to deliver
    // a physical key down/up pair to this simulator and hold Command+Return.
    private func pressReturn(command: Bool) async throws {
        print(command ? "AXE_FIXTURE_KEY send" : "AXE_FIXTURE_KEY newline")
        fflush(stdout)
        try await Task.sleep(for: .milliseconds(1200))
    }

    func testCommandReturn() async throws {
        XCUIDevice.shared.orientation = .landscapeLeft
        let root = try await api("chats/1/messages", ["actor":"bot:cedar","client":"fixture","text":"Route"])
        let mid = try XCTUnwrap(root["id"] as? Int)
        let thread = try await api("chats/1/messages/\(mid)/thread", ["title":"Hike"])
        let tid = try XCTUnwrap(thread["id"] as? Int)
        try await api("chats/\(tid)/messages", ["actor":"bot:cedar","client":"fixture","text":"Trail map"])
        let line = try await api("bots/birch/board/items", ["text":"Reserve a table?", "section":"Decide"])
        let id = try XCTUnwrap(line["id"] as? Int)
        connect()
        tap("chat-1")
        tap("Threads")
        tap("thread-\(tid)")
        let chat = control("compose-chat-1")
        let reply = control("compose-chat-\(tid)")
        tap("compose-chat-1")
        chat.typeText("Trail")
        try await pressReturn(command: false)
        chat.typeText("Map")
        XCTAssertEqual(chat.value as? String, "Trail\nMap")
        reply.tap()
        reply.typeText("Ridge")
        try await pressReturn(command: true)
        XCTAssertTrue(app.staticTexts["Ridge"].waitForExistence(timeout:8))
        try await pressReturn(command: true)
        XCTAssertEqual(chat.value as? String, "Trail\nMap")
        XCTAssertFalse(control("send-chat-\(tid)").exists)
        chat.tap()
        try await pressReturn(command: true)
        XCTAssertTrue(app.staticTexts["Trail\nMap"].waitForExistence(timeout:8))
        if !control("todos").isHittable { tap("Chats") }
        tap("todos")
        tap("todo-b\(id)")
        let todo = control("compose-todo-b\(id)")
        tap("compose-todo-b\(id)")
        todo.typeText("Reserved")
        try await pressReturn(command: true)
        XCTAssertTrue(app.staticTexts["Answered"].waitForExistence(timeout:8))
    }
}

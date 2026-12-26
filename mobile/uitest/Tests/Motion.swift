import XCTest

extension ChatTests {
    func testDrawerRoutes() async throws {
        if #available(iOS 27.1, *) { XCUIDevice.shared.hinge?.angle = .pi }
        XCUIDevice.shared.orientation = .portrait
        let path = "chats/1/messages"
        let root = try await api(path, ["actor":"bot:cedar", "client":"fixture", "text":"Trail conditions"])
        let mid = try XCTUnwrap(root["id"] as? Int)
        let result = try await api("\(path)/\(mid)/thread", ["title":"Crossing"])
        let tid = try XCTUnwrap(result["id"] as? Int)
        try await api("chats/\(tid)/messages", ["actor":"bot:cedar", "client":"fixture", "text":"Dry"])
        connect()
        guard (640..<1000).contains(app.frame.width) else { throw XCTSkip("Requires drawer layout") }
        tap("chat-1")
        func checkClosed(_ chat: Int = 1) {
            XCTAssertTrue(control("Dismiss sidebar").waitForNonExistence(timeout: 3))
            XCTAssertFalse(control("Close list").exists)
            XCTAssertTrue(control("compose-chat-\(chat)").wait(for: \.isHittable, toEqual: true, timeout: 5))
        }
        for route in ["Close list", "Dismiss sidebar", "chat-2", "chat-1"] {
            tap("Chats")
            tap(route)
            checkClosed(route == "chat-2" ? 2 : 1)
        }
        tap("Chats")
        let all = app.buttons.containing(NSPredicate(format: "label CONTAINS 'Filter'")).firstMatch
        XCTAssertTrue(all.waitForExistence(timeout: 5))
        all.tap()
        tap("Close threads")
        checkClosed()
        tap("Chats")
        tap("thread-\(tid)")
        tap("Close thread")
        checkClosed()
        tap("Chats")
        tap("Open Canvas")
        tap("pick-Tasks")
        tap("Back to chats")
        checkClosed()
        tap("Chats")
        tap("Connection")
        app.alerts.buttons["Canvas"].tap()
        tap("Close pane")
        checkClosed()
        tap("Threads")
        capture("Threads open")
        tap("New thread")
        XCTAssertTrue(control("compose-new-1").waitForExistence(timeout: 5))
        XCTAssertTrue(control("compose-chat-1").isHittable)
        tap("Close thread")
        tap("Close threads")
        checkClosed()

        if #available(iOS 27.1, *), let hinge = XCUIDevice.shared.hinge {
            hinge.angle = 0
            defer { hinge.angle = .pi }
            XCTAssertTrue(control("Threads").wait(for: \.isHittable, toEqual: true, timeout: 5))
            XCTAssertFalse(control("New thread").exists)
            capture("Folded chat")
            tap("Threads")
            checkTargets(["Close threads", "New thread", "Include archived"])
            XCTAssertEqual(app.buttons.matching(identifier: "New thread").count, 1)
            capture("Folded threads")
            tap("New thread")
            let draft = control("compose-new-1")
            XCTAssertTrue(draft.wait(for: \.isHittable, toEqual: true, timeout: 5))
            XCTAssertFalse(control("compose-chat-1").isHittable)
            draft.tap()
            draft.typeText("Check the crossing")
            tap("Back to threads")
            tap("New thread")
            XCTAssertEqual(draft.value as? String, "Check the crossing")
            tap("Close thread")
            tap("Close threads")
        }
    }
}

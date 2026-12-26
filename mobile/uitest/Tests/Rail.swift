import XCTest

extension ChatTests {
    func testRail() async throws {
        XCUIDevice.shared.orientation = .landscapeLeft
        let item = try await api("bots/birch/board/items", [
            "text": "Can we reserve the shelter by the lake for Saturday’s picnic?", "section": "Decide"
        ])
        let id = try XCTUnwrap(item["id"] as? Int)
        try await api("chats/1/messages", ["actor":"bot:cedar", "client":"fixture",
            "text":"The coastal path is open. Meet at the lighthouse at ten."])
        connect()
        XCUIDevice.shared.orientation = .landscapeLeft
        tap("chat-1")
        let rail = control("Chats sidebar width")
        let other = control("Threads sidebar width")
        func drag(_ grip: XCUIElement, _ dx: CGFloat) {
            let start = grip.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3))
            start.press(forDuration: 0.1, thenDragTo: start.withOffset(CGVector(dx: dx, dy: 0)))
        }
        func width(_ expected: CGFloat, line: UInt = #line) {
            XCTAssertTrue(rail.waitForExistence(timeout: 6), line: line)
            XCTAssertEqual(rail.frame.midX, expected, accuracy: 2, line: line)
        }
        width(248)
        drag(rail, -110)
        width(220)
        shot("Rail narrow")
        tap("todos")
        drag(rail, 80)
        width(300)
        tap("todo-b\(id)")
        drag(rail, 200)
        width(420)
        XCTAssertTrue(control("compose-todo-b\(id)").isHittable)
        shot("Rail wide")
        app.terminate()
        app.launch()
        width(420)
        tap("chat-1")
        tap("Threads")
        XCTAssertTrue(other.waitForExistence(timeout: 5))
        let portraitLimit = min(420, app.frame.height - 640)
        for orientation in [UIDeviceOrientation.landscapeLeft, .portrait] {
            XCUIDevice.shared.orientation = orientation
            try await Task.sleep(for: .seconds(1))
            let limit = min(420, app.frame.width - 640)
            width(limit)
            if orientation == .portrait {
                shot("Rail portrait")
                // Return without touching the rail to verify the saved value.
                XCUIDevice.shared.orientation = .landscapeLeft
                try await Task.sleep(for: .seconds(1))
                width(420)
                XCUIDevice.shared.orientation = .portrait
                try await Task.sleep(for: .seconds(1))
            }
            drag(rail, -260)
            width(220)
            let before = other.frame.midX
            drag(other, 45)
            XCTAssertEqual(other.frame.midX, before + 45, accuracy: 3)
            width(220)
            drag(rail, 260)
            width(limit)
            // At exactly 640 points there is no remaining travel for the second grip.
            let edge = control("thread-list").frame.minX
            XCTAssertGreaterThanOrEqual(edge - rail.frame.midX, 319)
            XCTAssertGreaterThanOrEqual(app.frame.width - edge, 318)
        }
        XCUIDevice.shared.orientation = .landscapeLeft
        try await Task.sleep(for: .seconds(1))
        let draft = control("compose-chat-1")
        draft.tap()
        draft.typeText("Coast")
        drag(rail, -100)
        width(portraitLimit - 100)
        XCTAssertTrue(app.keyboards.firstMatch.exists)
        draft.typeText(" walk")
        XCTAssertEqual(draft.value as? String, "Coast walk")
        tap("Close threads")
        tap("Open Canvas")
        tap("pick-Tasks")
        XCTAssertTrue(control("Back to chats").waitForExistence(timeout: 6))
        drag(rail, -260)
        width(220)
        XCUIDevice.shared.orientation = .portrait
        try await Task.sleep(for: .seconds(1))
        drag(rail, 260)
        width(app.frame.width - 680)
        rail.doubleTap()
        width(248)
    }
}

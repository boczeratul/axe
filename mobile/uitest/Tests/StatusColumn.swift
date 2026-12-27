import XCTest

extension ChatTests {
    func testStatusColumn() async throws {
        guard #available(iOS 27.1, *), let hinge = XCUIDevice.shared.hinge else {
            throw XCTSkip("Requires a folding simulator")
        }
        hinge.angle = 0
        XCUIDevice.shared.orientation = .portrait
        let root = try await api("chats/1/messages", ["actor":"bot:cedar", "client":"fixture", "text":"Meet at the north trailhead at nine?"])
        let mid = try XCTUnwrap(root["id"] as? Int)
        let thread = try await api("chats/1/messages/\(mid)/thread", ["title":"Saturday hike"])
        let id = try XCTUnwrap(thread["id"] as? Int)
        try await api("chats/\(id)/messages", ["actor":"bot:cedar", "client":"fixture", "text":"I'll bring the map."])
        connect()
        XCTAssertFalse(control("Threads").exists)
        tap("chat-1")
        let threads = control("Threads"), canvas = control("Canvas")
        let editor = control("compose-chat-1")
        func checkColumn(_ content: XCUIElement) {
            checkTargets(["Threads", "Canvas"])
            for item in [threads, canvas] {
                XCTAssertTrue(item.isHittable)
                XCTAssertEqual(app.buttons.matching(identifier: item.identifier).count, 1)
                XCTAssertGreaterThanOrEqual(item.frame.minX, content.frame.maxX)
                XCTAssertLessThanOrEqual(item.frame.maxX, app.windows.firstMatch.frame.maxX)
                for bar in app.statusBars.allElementsBoundByIndex {
                    XCTAssertFalse(item.frame.intersects(bar.frame))
                }
            }
            XCTAssertEqual(threads.frame.midX, canvas.frame.midX, accuracy: 1)
            XCTAssertLessThan(threads.frame.maxY, canvas.frame.minY)
        }
        for folded in [true, false] {
            hinge.angle = folded ? 0 : .pi
            try await Task.sleep(for: .seconds(1))
            XCTAssertTrue(threads.wait(for: \.label, toEqual: "Threads, 1 unread", timeout: 6))
            checkColumn(editor)
            let position = threads.frame
            shot(folded ? "Folded chat" : "Unfolded chat")
            tap("Threads")
            XCTAssertTrue(threads.wait(for: \.isSelected, toEqual: true, timeout: 5))
            XCTAssertTrue(control("thread-\(id)").waitForExistence(timeout: 5))
            checkColumn(control("thread-list"))
            XCTAssertEqual(position, threads.frame)
            XCTAssertFalse(control("Close threads").exists)
            shot(folded ? "Folded Threads" : "Unfolded Threads")
            tap("Threads")
            XCTAssertTrue(control("thread-list").waitForNonExistence(timeout: 5))
            XCTAssertFalse(threads.isSelected)
            tap("Canvas")
            if folded { tap("pick-Tasks") }
            XCTAssertTrue(canvas.wait(for: \.isSelected, toEqual: true, timeout: 6))
            checkColumn(control("Add tab"))
            XCTAssertEqual(position, threads.frame)
            try await Task.sleep(for: .seconds(1))
            shot(folded ? "Folded Canvas" : "Unfolded Canvas")
            tap("Canvas")
            XCTAssertTrue(control("Add tab").waitForNonExistence(timeout: 5))
            XCTAssertFalse(canvas.isSelected)
        }
        editor.tap()
        editor.typeText("Pack a rain jacket")
        hinge.angle = 0
        try await Task.sleep(for: .seconds(1))
        checkColumn(editor)
        XCTAssertLessThanOrEqual(canvas.frame.maxY, app.keyboards.firstMatch.frame.minY)
        editor.typeText(".")
        hinge.angle = .pi
        // Wait for the inner display before rotating. Hinge and keyboard
        // transitions can report the new orientation ahead of the window.
        let window = app.windows.firstMatch
        expectation(for: NSPredicate { _, _ in window.frame.width > window.frame.height }, evaluatedWith: app)
        waitForExpectations(timeout: 8)
        XCUIDevice.shared.orientation = .landscapeLeft
        expectation(for: NSPredicate { _, _ in
            window.frame.width < window.frame.height && threads.isHittable && canvas.isHittable &&
                abs(threads.frame.midY - canvas.frame.midY) < 1 && threads.frame.maxY < editor.frame.minY
        }, evaluatedWith: app)
        waitForExpectations(timeout: 8)
        XCTAssertEqual(editor.value as? String, "Pack a rain jacket.")
        XCUIDevice.shared.orientation = .portrait
    }
}

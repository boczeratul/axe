import XCTest

extension ChatTests {
    func testCollapse() async throws {
        if #available(iOS 27.1, *) { XCUIDevice.shared.hinge?.angle = .pi }
        let path = "chats/1/messages"
        let body = """
        **North ridge survey**

        The morning crew marked the creek crossing and checked the bridge.

        ```sh
        trail inspect --north
        ```

        | Stop | Condition |
        | --- | --- |
        | Bridge | Clear |
        | Summit | Windy |

        """ + "\n" + String(repeating: "Stay on the marked trail.\n", count: 22)
        for _ in 0..<8 {
            try await api(path, ["actor": "bot:cedar", "client": "fixture", "text": "Checking the route."])
        }
        let row = try await api(path, ["actor": "bot:cedar", "text": body, "client": "fixture",
                                       "buttons": [["Publish map", "publish"], ["Hold", "hold"]]])
        let id = try XCTUnwrap(row["id"] as? Int)
        connect()
        tap("chat-1")
        let toggle = control("toggle-\(id)")
        let start = control("time-\(id)")
        let history = control("history-1")
        XCTAssertTrue(toggle.waitForExistence(timeout: 8))
        XCTAssertEqual(toggle.label, "Show more")
        checkTargets(["toggle-\(id)"])
        let top = start.frame.minY
        capture("Collapsed")
        toggle.tap()
        XCTAssertTrue(toggle.wait(for: \.label, toEqual: "Show less", timeout: 4))
        XCTAssertEqual(start.frame.minY, top, accuracy: 3)
        capture("Expanded")
        let thread = try await api("\(path)/\(id)/thread", ["title": "North ridge"])
        let tid = try XCTUnwrap(thread["id"] as? Int)
        try await api("chats/\(tid)/messages", ["actor": "owner", "text": "Looks good.", "client": "fixture"])
        XCTAssertTrue(control("pill-\(tid)").waitForExistence(timeout: 8))
        XCTAssertEqual(toggle.label, "Show less")
        tap("Latest messages")
        XCTAssertTrue(toggle.wait(for: \.isHittable, toEqual: true, timeout: 5))
        XCTAssertLessThan(start.frame.minY, history.frame.minY)
        toggle.tap()
        XCTAssertTrue(toggle.wait(for: \.label, toEqual: "Show more", timeout: 4))
        XCTAssertGreaterThanOrEqual(start.frame.minY, history.frame.minY - 2)
        let action = app.buttons["Publish map"].firstMatch
        XCTAssertTrue(action.isHittable)
        action.tap()
        XCTAssertTrue(app.buttons["✓ Publish map"].firstMatch.waitForExistence(timeout: 5))
        toggle.tap()
        tap("Chats")
        tap("chat-2")
        tap("Chats")
        tap("chat-1")
        XCTAssertTrue(toggle.wait(for: \.label, toEqual: "Show more", timeout: 5))
    }

    func testHistory() async throws {
        if #available(iOS 27.1, *) { XCUIDevice.shared.hinge?.angle = .pi }
        app.terminate()
        let path = "chats/2/messages"
        let body = "North ridge\n\n```sh\ntrail inspect\n```\n\n" + String(repeating: "Check the trail.\n", count: 50)
        let original = try await api(path, ["actor": "bot:birch", "text": body, "client": "fixture"])
        let id = try XCTUnwrap(original["id"] as? Int)
        // Put the quoted row beyond the initial 50-message fetch.
        for i in 1...52 {
            try await api(path, ["actor": "bot:birch", "text": "Waypoint \(i)", "client": "fixture"])
        }
        let response = try await api(path, ["actor": "bot:birch", "text": "Check this route",
                                            "reply_to": id, "client": "fixture"])
        let reply = try XCTUnwrap(response["id"] as? Int)
        func unread() async throws -> Int {
            let chat = try await api("chats/2")
            return try XCTUnwrap(chat["unread"] as? Int)
        }
        func waitUntilRead() async throws {
            for _ in 0..<30 {
                if try await unread() == 0 { return }
                try await Task.sleep(for: .milliseconds(200))
            }
            XCTFail("Newest message was not marked read")
        }
        let initial = try await unread()
        XCTAssertGreaterThan(initial, 50)
        connect()
        tap("chat-2")
        let quote = control("quote-\(reply)")
        XCTAssertTrue(quote.waitForExistence(timeout: 8))
        try await waitUntilRead()
        let toggle = control("toggle-\(id)")
        XCTAssertFalse(toggle.exists)
        quote.tap()
        let highlight = control("highlight-\(id)")
        XCTAssertTrue(highlight.waitForExistence(timeout: 3))
        XCTAssertTrue(highlight.frame.intersects(control("history-2").frame))
        XCTAssertTrue(toggle.isHittable)
        XCTAssertEqual(toggle.label, "Show more")
        capture("Quoted older preview")
        XCTAssertTrue(highlight.waitForNonExistence(timeout: 5))
        try await api(path, ["actor": "bot:birch", "text": "New trail report", "client": "fixture"])
        try await Task.sleep(for: .seconds(1))
        let pending = try await unread()
        XCTAssertEqual(pending, 1)
        tap("Latest messages")
        XCTAssertTrue(app.staticTexts["New trail report"].firstMatch.waitForExistence(timeout: 5))
        try await waitUntilRead()
    }
}

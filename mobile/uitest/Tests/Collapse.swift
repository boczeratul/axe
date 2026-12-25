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
}

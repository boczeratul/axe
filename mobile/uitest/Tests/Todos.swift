import XCTest

extension ChatTests {
    func testTodos() async throws {
        guard #available(iOS 27.1, *), let hinge = XCUIDevice.shared.hinge else {
            throw XCTSkip("Requires a folding simulator")
        }
        hinge.angle = 0
        let root = try await api("chats/1/messages", ["actor":"bot:cedar","client":"fixture","text":"Saturday’s walk"])
        let mid = try XCTUnwrap(root["id"] as? Int)
        let thread = try await api("chats/1/messages/\(mid)/thread", ["title":"Coastal route"])
        let tid = try XCTUnwrap(thread["id"] as? Int)
        let question = "Which trail should we take after lunch?"
        let card = try await api("chats/\(tid)/messages", ["actor":"bot:cedar","client":"fixture","text":question,
            "buttons":[["Cliff path","cliff"],["Beach","beach"]]])
        let id = try XCTUnwrap(card["id"] as? Int)
        let board = try await api("bots/birch/board/items", ["text":"Can I reserve the picnic shelter for six people?", "section":"Decide"])
        let item = try XCTUnwrap(board["id"] as? Int)
        connect()
        let button = control("todos")
        XCTAssertTrue(button.wait(for: \.label, toEqual:"待辦事項, 2", timeout:10))
        checkTargets(["todos"])
        shot("Folded chats")
        tap("todos")
        let row = "todo-m\(id)"
        checkTargets([row,"todo-b\(item)"])
        shot("Folded list")
        tap("Back to Chats")
        hinge.angle = .pi
        try await Task.sleep(for:.seconds(1))
        shot("Open chats")
        tap("todos")
        checkTargets([row])
        shot("Open list")
        hinge.angle = 0
        try await Task.sleep(for:.seconds(1))
        tap(row)
        XCTAssertTrue(control("compose-chat-\(tid)").waitForExistence(timeout:8))
        XCTAssertTrue(app.staticTexts[question].waitForExistence(timeout:8))
        try await Task.sleep(for:.milliseconds(450))
        shot("Question thread")
        tap("Back to 待辦事項")
        XCTAssertTrue(control(row).waitForExistence(timeout:6))
        try await api("chats/\(tid)/messages/\(id)/press", ["data":"beach","client":"fixture"])
        XCTAssertTrue(control(row).waitForNonExistence(timeout:8))
        try await api("bots/birch/board/items/\(item)/done", ["why":"Reserved"])
        XCTAssertTrue(app.staticTexts["Nothing waiting"].waitForExistence(timeout:10))
        shot("Empty list")
        tap("Back to Chats")
        XCTAssertTrue(button.wait(for: \.label, toEqual:"待辦事項", timeout:8))
    }
    func testBoardFailure() async throws {
        guard ProcessInfo.processInfo.environment["FIXTURE_KEY"] != nil else { throw XCTSkip("Use Canvas fixture") }
        if #available(iOS 27.1, *) { XCUIDevice.shared.hinge?.angle = .pi }
        connect()
        tap("todos")
        let failure = control("todo-error")
        XCTAssertTrue(failure.waitForExistence(timeout:10))
        XCTAssertTrue(failure.label.contains("cedar board"))
        XCTAssertFalse(app.staticTexts["Nothing waiting"].exists)
        tap("Back to Chats")
    }
}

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
        let option = "沿著沙灘走到 Beach Café，午後再搭巴士回到遊客中心。"
        let card = try await api("chats/\(tid)/messages", ["actor":"bot:cedar","client":"fixture",
            "text":question + "\n\n1. Follow the cliff signs.\n2. " + option,
            "buttons":[["Cliff path","cliff"],["Beach","beach"]]])
        let id = try XCTUnwrap(card["id"] as? Int)
        for i in 1...55 {
            try await api("chats/\(tid)/messages", ["actor":"owner","client":"fixture","text":"Waypoint \(i)"])
        }
        let line = try await api("bots/cedar/board/items", ["text":"Saturday hike · chat:\(tid)?message=\(id)", "section":"Decide"])
        let decision = try XCTUnwrap(line["id"] as? Int)
        let text = "Can I reserve the picnic shelter for six people? Bring water and a map. Meet at the south entrance at noon."
        let board = try await api("bots/birch/board/items", ["text":text, "section":"Decide"])
        let item = try XCTUnwrap(board["id"] as? Int)
        connect()
        let button = control("todos")
        XCTAssertTrue(button.wait(for: \.label, toEqual:"待辦事項, 2", timeout:12))
        tap("todos")
        let row = "todo-b\(decision)"
        checkTargets([row,"todo-b\(item)"])
        tap("todo-b\(item)")
        XCTAssertTrue(app.staticTexts[text].waitForExistence(timeout:5))
        XCTAssertTrue(control("compose-todo-b\(item)").exists)
        XCTAssertTrue(control("original").label.contains("Open conversation"))
        shot("Folded reply")
        hinge.angle = .pi
        try await Task.sleep(for:.seconds(1))
        shot("Open reply")
        tap("Back to list")
        tap(row)
        XCTAssertTrue(app.staticTexts[question].waitForExistence(timeout:8))
        checkTargets(["Cliff path","Beach","original"])
        func checkQuestion() {
            let bubble = control("bubble-\(id)")
            XCTAssertTrue(bubble.frame.contains(bubble.staticTexts.matching(identifier: option).firstMatch.frame))
            XCTAssertTrue(bubble.frame.contains(control("Beach").frame))
            XCTAssertLessThanOrEqual(bubble.frame.maxY, control("original").frame.minY)
        }
        checkQuestion()
        shot("Open buttons")
        hinge.angle = 0
        try await Task.sleep(for:.seconds(1))
        checkQuestion()
        shot("Folded buttons")
        tap("original")
        let highlight = control("highlight-\(id)")
        XCTAssertTrue(highlight.waitForExistence(timeout:10))
        try await Task.sleep(for:.milliseconds(400))
        XCTAssertTrue(highlight.isHittable)
        shot("Folded highlight")
        tap("Back to 待辦事項")
        let input = "compose-todo-b\(decision)"
        tap(input)
        control(input).typeText("Meet at noon")
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout:5))
        try await Task.sleep(for:.milliseconds(500))
        shot("Folded keyboard")
        hinge.angle = .pi
        try await Task.sleep(for:.seconds(1))
        shot("Open keyboard")
        tap("send-todo-b\(decision)")
        XCTAssertTrue(app.staticTexts["Answered"].waitForExistence(timeout:8))
        let path = "chats/\(tid)/messages"
        let page = try await api(path)
        let messages = try XCTUnwrap(page["messages"] as? [[String:Any]])
        XCTAssertEqual(messages.filter { $0["text"] as? String == "Meet at noon" && $0["reply_to"] as? Int == id }.count,1)
        tap("Beach")
        XCTAssertTrue(app.staticTexts["✓ Beach"].waitForExistence(timeout:8))
        let after = try await api(path)
        let replies = try XCTUnwrap(after["messages"] as? [[String:Any]])
        XCTAssertEqual(replies.filter { ($0["flags"] as? [String:Any])?["press"] != nil }.count,1)
        shot("Open answered")
        tap("original")
        XCTAssertTrue(highlight.waitForExistence(timeout:10))
        try await Task.sleep(for:.milliseconds(450))
        shot("Open highlight")
        tap("Back to 待辦事項")
        hinge.angle = 0
        try await Task.sleep(for:.seconds(1))
        shot("Folded answered")
        tap("Back to list")
        tap("Back to Chats")
        XCTAssertTrue(button.wait(for: \.label, toEqual:"待辦事項, 1", timeout:10))
        try await api("bots/cedar/board/items/\(decision)",["text":"Which route tomorrow?"],method:"PATCH")
        XCTAssertTrue(button.wait(for: \.label, toEqual:"待辦事項, 2", timeout:10))
        try await api("bots/cedar/board/items/\(decision)/done", ["why":"Planned"])
        try await api("bots/birch/board/items/\(item)/done", ["why":"Reserved"])
        XCTAssertTrue(button.wait(for: \.label, toEqual:"待辦事項", timeout:10))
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
        tap("todo-b1")
        XCTAssertTrue(app.staticTexts["Which shelter works best?"].waitForExistence(timeout:8))
        XCTAssertTrue(app.staticTexts["• South"].exists)
        XCTAssertFalse(app.buttons["South"].exists)
        XCTAssertFalse(control("original").exists)
        let field = control("compose-todo-b1")
        field.tap()
        field.typeText("South please")
        try await Task.sleep(for:.milliseconds(550))
        tap("send-todo-b1")
        XCTAssertTrue(control("retry-todo-b1").waitForExistence(timeout:8))
        XCTAssertEqual(field.value as? String, "South please")
        tap("Back to list")
        tap("Back to Chats")
    }
}

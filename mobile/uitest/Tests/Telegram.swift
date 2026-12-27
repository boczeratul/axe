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

    func testComposerReset() async throws {
        let tablet = UIDevice.current.userInterfaceIdiom == .pad
        XCUIDevice.shared.orientation = tablet ? .landscapeLeft : .portrait
        let root = try await api("chats/1/messages", ["actor":"bot:cedar","client":"fixture","text":"Route"])
        let mid = try XCTUnwrap(root["id"] as? Int)
        let thread = try await api("chats/1/messages/\(mid)/thread", ["title":"Hike"])
        let tid = try XCTUnwrap(thread["id"] as? Int)
        try await api("chats/\(tid)/messages", ["actor":"bot:cedar","client":"fixture","text":"Trail map"])
        let line = try await api("bots/birch/board/items", ["text":"Reserve a table?", "section":"Decide"])
        let id = try XCTUnwrap(line["id"] as? Int)
        connect()
        tap("chat-1")
        tap("compose-chat-1")
        // Let UIKit switch from the pairing keyboard to hardware input
        // before measuring the focused editor.
        control("compose-chat-1").typeText("Start")
        try await pressReturn(command: true)
        XCTAssertTrue(app.staticTexts["Start"].waitForExistence(timeout: 8))
        control("compose-chat-1").typeText("Ready")
        try await pressReturn(command: true)
        XCTAssertTrue(app.staticTexts["Ready"].waitForExistence(timeout: 8))
        func exercise(_ target: String, photo: Bool = false) async throws {
            let box = control("composer-" + target)
            let field = control("compose-" + target)
            if photo { field.tap() }
            let empty = box.frame
            let initial = field.frame
            func checkEmpty() {
                XCTAssertFalse(control("send-" + target).exists)
                XCTAssertEqual(box.frame, empty, target)
                XCTAssertEqual(field.frame, initial, target)
            }
            if photo {
                box.buttons["Attach"].tap()
                tap("Photo Library")
                let image = app.images.matching(identifier: "PXGGridLayout-Info").firstMatch
                XCTAssertTrue(image.waitForExistence(timeout: 8))
                image.tap()
                XCTAssertTrue(control("Remove attachment").waitForExistence(timeout: 10))
                field.tap()
                let caption = tablet ? "See the trail map for the meeting point by the river near the bridge." : "We meet at noon by the west gate."
                field.typeText(caption)
                XCTAssertGreaterThan(box.frame.height, empty.height)
                XCTAssertLessThan(box.frame.height, empty.height + 30)
                try await pressReturn(command: true)
                XCTAssertTrue(app.staticTexts[caption].waitForExistence(timeout: 8))
                shot("Thread after photo")
                checkEmpty()
            }
            field.typeText("Map")
            try await pressReturn(command: true)
            checkEmpty()
            let tall = Array(repeating: "Hill", count: 9).joined(separator: "\n")
            field.typeText(tall)
            XCTAssertGreaterThan(box.frame.height, empty.height + 90)
            tap("send-" + target)
            checkEmpty()
            field.typeText("A\nB")
            XCTAssertGreaterThan(box.frame.height, empty.height)
            let multiline = field.frame
            try await pressReturn(command: true)
            XCTAssertTrue(control("retry-" + target).waitForExistence(timeout: 8))
            XCTAssertEqual(field.value as? String, "A\nB")
            XCTAssertEqual(field.frame.height, multiline.height)
            field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 3))
            checkEmpty()
        }
        checkTargets(["Threads", "Canvas"])
        XCTAssertEqual(control("Threads").frame.midY, control("Canvas").frame.midY, accuracy: 1)
        try await exercise("chat-1")
        tap("Threads")
        tap("thread-\(tid)")
        try await exercise("chat-\(tid)", photo: true)
        if !tablet { tap("Close thread") }
        if !control("todos").isHittable { tap("Chats") }
        tap("todos")
        tap("todo-b\(id)")
        let todo = control("composer-todo-b\(id)")
        let before = todo.frame
        tap("compose-todo-b\(id)")
        control("compose-todo-b\(id)").typeText("Table\nreserved")
        try await pressReturn(command: true)
        XCTAssertTrue(app.staticTexts["Answered"].waitForExistence(timeout: 8))
        XCTAssertEqual(todo.frame, before)
    }
}

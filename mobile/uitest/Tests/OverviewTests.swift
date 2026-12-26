import XCTest

extension ChatTests {
    func showing(_ text: String, timeout: TimeInterval = 10) -> Bool {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text))
            .firstMatch.waitForExistence(timeout: timeout)
    }

    func openPage(_ name: String, from: String = "Add tab") {
        tap(from)
        tap("pick-" + name)
        XCTAssertTrue(control("Close picker").waitForNonExistence(timeout: 5))
    }

    func searchCanvas(_ text: String) {
        tap("Add tab")
        let field = app.textFields["Search Canvas"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 5))
        field.tap()
        field.typeText(String(text.prefix(1)))
        field.typeText(String(text.dropFirst()))
        XCTAssertEqual(field.value as? String, text)
    }

    func testStoreWidgets() async throws {
        guard ProcessInfo.processInfo.environment["FIXTURE_WIDGETS"] != nil else { throw XCTSkip("Use --widgets") }
        guard #available(iOS 27.1, *), let hinge = XCUIDevice.shared.hinge else { throw XCTSkip("Use Duo") }
        hinge.angle = 0
        connect()
        if control("Back to chats").exists { tap("Back to chats") }
        tap("chat-1")
        for id in ["axe-pulse", "svcmap"] {
            tap("widget:" + id)
            for folded in [true,false] {
                hinge.angle = folded ? 0 : .pi
                try await Task.sleep(for: .seconds(2))
                let name = id + (folded ? "-folded" : "-unfolded")
                XCUIDevice.shared.appearance = .light
                try await Task.sleep(for: .seconds(1))
                shot(name + "-light")
                XCUIDevice.shared.appearance = .dark
                try await Task.sleep(for: .seconds(1))
                shot(name + "-dark")
                let target = app.webViews.descendants(matching: .any)
                    .matching(NSPredicate(format: "label CONTAINS %@", id == "svcmap" ? "Trail gateway" : "Map the coastal trail")).firstMatch
                XCTAssertTrue(target.waitForExistence(timeout: 10))
                if id == "axe-pulse" && !target.isHittable {
                    for _ in 0..<5 where !target.isHittable { app.webViews.firstMatch.swipeUp() }
                }
                target.tap()
                try await Task.sleep(for: .seconds(1))
                shot(name + "-tap")
                if id == "svcmap" {
                    XCTAssertTrue(showing("Sample reading"))
                    app.webViews.buttons["關閉"].firstMatch.tap()
                } else if showing("Check the trail before Saturday", timeout: 2) {
                    tap("Close preview")
                    if folded { tap("widget:" + id) }
                }
            }
            if control("Close preview").exists { tap("Close preview") }
            hinge.angle = 0
        }
    }

    func testOverviews() async throws {
        guard ProcessInfo.processInfo.environment["FIXTURE_OVERVIEWS"] != nil else { throw XCTSkip("Use --overviews") }
        if #available(iOS 27.1, *) { XCUIDevice.shared.hinge?.angle = 0 }
        XCUIDevice.shared.orientation = .portrait
        connect()
        if control("Back to chats").exists { tap("Back to chats") }
        tap("chat-1")
        for id in ["distance", "unsafe"] {
            tap("widget:" + id)
            XCTAssertTrue(showing(id == "distance" ? "Twelve miles" : "Blocked requests"))
            XCTAssertTrue(app.webViews.firstMatch.exists)
            shot("Widget " + id)
            tap("Close preview")
        }
        for (key, name, before, after) in [
            ("tasks", "Tasks", "Map the coastal trail", "Map the headland trail"),
            ("cost", "Cost & Usage", "10.25", "12.50"),
            ("runs", "Runs", "Reading map", "Checking paths"),
            ("attention", "Attention", "Which ferry?", "Take the morning ferry?"),
            ("services", "Services", "trail-feed", "1 restart"),
            ("fleet", "Fleet", "atlas", "Needs login"),
            ("goals", "Goals", "Draft a guide.", "Publish a walking guide"),
            ("pulse", "Pulse", "1 run live", "2 runs live"),
        ] {
            openPage(name, from: key == "tasks" ? "Canvas" : "Add tab")
            XCTAssertTrue(showing(before), name)
            if key == "tasks" { checkTargets(["Add tab", "Close pane", "work-1"]) }
            if key == "cost" {
                let first = control("tab-0")
                let second = control("tab-1")
                XCTAssertTrue(first.isHittable && second.isHittable)
                first.tap()
                XCTAssertTrue(control("overview-tasks").waitForExistence(timeout: 5))
                second.tap()
                let plot = control("daily-plot")
                XCTAssertTrue(plot.waitForExistence(timeout: 5))
                let latest = control("bar-6")
                XCTAssertTrue(latest.isHittable)
                XCTAssertTrue(control("app-root").frame.contains(plot.frame))
                XCTAssertEqual(latest.frame.maxX, plot.frame.maxX, accuracy: 1)
                XCTAssertEqual(control("bar-0").frame.minX, plot.frame.minX, accuracy: 1)
                latest.tap()
                XCTAssertTrue(latest.isSelected)
            }
            try await api("fixture/" + key)
            if key == "pulse" {
                // Node charts keep a 15-second freshness window.
                if !showing(after, timeout: 16) { try await api("fixture/" + key) }
            }
            XCTAssertTrue(showing(after), name + " did not refresh")
            if key == "services" {
                tap("service-trail-feed")
                XCTAssertTrue(showing("Loaded 24 waypoints"))
            }
            try await Task.sleep(for: .milliseconds(500))
            shot(name)
            if key == "goals" {
                tap("Routines")
                XCTAssertTrue(showing("Morning tides"))
                shot("Routines")
            }
        }
        try await api("fixture/offline")
        XCTAssertTrue(showing("Last known work"))
        shot("Reconnecting")
        try await api("fixture/online")
        XCTAssertTrue(showing("2 runs live", timeout: 20))
        tap("strand-1")
        XCTAssertTrue(showing("Check the trail before Saturday"))
        tap("Close preview")
        searchCanvas("trail")
        XCTAssertTrue(control("pick-Map the coastal trail").waitForExistence(timeout: 10))
        tap("pick-Coastal walk")
        XCTAssertTrue(app.staticTexts["Coastal walk"].waitForExistence(timeout: 8))
        tap("Close pane")
        searchCanvas("trail")
        tap("pick-Map the coastal trail")
        XCTAssertTrue(showing("Check the trail before Saturday"))
        tap("Close pane")
        searchCanvas("distance")
        tap("pick-Trail distance")
        XCTAssertTrue(showing("Twelve miles"))
        try await api("fixture/update")
        XCTAssertTrue(showing("Update available"))
        shot("Update available")
        tap("Update available")
        XCTAssertTrue(showing("1.1.0"))
        try await api("fixture/remove")
        XCTAssertTrue(showing("This widget was removed."))
        shot("Removed")
        tap("Close pane")
        XCTAssertTrue(control("strand-1").waitForExistence(timeout: 8))
    }

    func testThreadCanvas() async throws {
        guard ProcessInfo.processInfo.environment["FIXTURE_OVERVIEWS"] != nil else { throw XCTSkip("Use --overviews") }
        if #available(iOS 27.1, *) { XCUIDevice.shared.hinge?.angle = .pi }
        XCUIDevice.shared.orientation = .portrait
        connect()
        if control("Back to chats").exists { tap("Back to chats") }
        tap("chat-1")
        tap("Threads")
        tap("New thread")
        let input = control("compose-new-1")
        input.tap()
        if input.value as? String != "Check the tide at noon" { input.typeText("Check the tide at noon") }
        tap("Canvas")
        if !control("strand-1").waitForExistence(timeout: 2) {
            if control("Add tab").exists { tap("Add tab") }
            tap("pick-Pulse")
        }
        XCTAssertTrue(control("strand-1").waitForExistence(timeout: 10))
        if app.frame.width >= 640 {
            XCTAssertTrue(input.isHittable)
            tap("voice-new-1")
            XCTAssertTrue(control("Open Settings").waitForExistence(timeout: 10))
            tap("Dismiss")
            XCTAssertEqual(input.value as? String, "Check the tide at noon")
            try await Task.sleep(for: .seconds(1))
            shot("Thread and Pulse portrait")
            XCUIDevice.shared.orientation = .landscapeLeft
            try await Task.sleep(for: .seconds(2))
            shot("Thread and Pulse landscape")
            XCUIDevice.shared.orientation = .portrait
            if #available(iOS 27.1, *), let hinge = XCUIDevice.shared.hinge {
                hinge.angle = 0
                XCTAssertTrue(control("Show thread").waitForExistence(timeout: 8))
                try await Task.sleep(for: .seconds(1))
                shot("Cover Pulse")
                tap("Show thread")
                XCTAssertTrue(input.wait(for: \.isHittable, toEqual: true, timeout: 8))
                XCTAssertEqual(input.value as? String, "Check the tide at noon")
                hinge.angle = .pi
                return
            }
        }
        tap(app.frame.width < 640 ? "Show thread" : "Back to chats")
        XCTAssertEqual(input.value as? String, "Check the tide at noon")
    }
}

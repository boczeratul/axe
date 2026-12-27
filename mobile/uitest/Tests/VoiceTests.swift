import XCTest

extension ChatTests {
    func capture(_ name: String) {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    // Production binary with microphone access revoked by simctl.
    func testVoiceDenied() async throws {
        let direct = try await api("chats/pair", ["with": "cedar"])
        let main = try XCTUnwrap(direct["id"] as? Int)
        connect()
        tap("chat-\(main)")
        tap("voice-chat-\(main)")
        XCTAssertTrue(control("Open Settings").waitForExistence(timeout: 8))
        capture("Microphone access")
        tap("Dismiss")
        tap("options-chat-\(main)")
        tap("中文 (Mandarin)")
        XCTAssertTrue(app.staticTexts["Speech model · 中文 (Mandarin)"].waitForExistence(timeout: 8))
        XCTAssertTrue(app.staticTexts["Checking model…"].waitForNonExistence(timeout: 30))
        capture("Voice input options")
        tap("Close voice options")
        tap("options-chat-\(main)")
        XCTAssertTrue(app.staticTexts["Speech model · 中文 (Mandarin)"].waitForExistence(timeout: 8))
        tap("Close voice options")
    }

    // Run only with the voice-entry.tsx test bundle.
    func testVoiceControls() async throws {
        let direct = try await api("chats/pair", ["with": "cedar"])
        let main = try XCTUnwrap(direct["id"] as? Int)
        connect()
        tap("chat-\(main)")
        let field = control("compose-chat-\(main)")
        // The Duo folding test leaves a main draft in Keychain.
        if field.value as? String != "Main draft" {
            field.tap()
            field.typeText("Draft")
        }
        let existing = try XCTUnwrap(field.value as? String)
        tap("voice-chat-\(main)")
        XCTAssertTrue(control("Recording").waitForExistence(timeout: 8))
        XCTAssertTrue(control("Microphone level").exists)
        capture("Recording with simulated level")
        if #available(iOS 27.1, *), let hinge = XCUIDevice.shared.hinge {
            hinge.angle = 0
            try await Task.sleep(for: .seconds(1))
            XCTAssertTrue(control("Recording").exists)
            XCTAssertTrue(control("Threads").isHittable)
            hinge.angle = .pi
            try await Task.sleep(for: .seconds(1))
            XCTAssertTrue(control("Recording").exists)
        }
        tap("Cancel voice input")
        XCTAssertTrue(field.waitForExistence(timeout: 8))
        XCTAssertEqual(field.value as? String, existing)
        tap("voice-chat-\(main)")
        tap("Stop and transcribe")
        XCTAssertTrue(app.staticTexts["Transcribing…"].waitForExistence(timeout: 3))
        tap("Cancel voice input")
        tap("voice-chat-\(main)")
        tap("Stop and transcribe")
        XCTAssertTrue(field.waitForExistence(timeout: 8))
        XCTAssertEqual(field.value as? String, existing + " Trail forecast")
        tap("voice-chat-\(main)")
        tap("Threads")
        tap("New thread")
        XCTAssertTrue(control("voice-new-\(main)").waitForExistence(timeout: 8))
        XCTAssertFalse(control("Stop and transcribe").exists)
        tap("voice-new-\(main)")
        tap("Stop and transcribe")
        let thread = control("compose-new-\(main)")
        XCTAssertTrue(thread.waitForExistence(timeout: 8))
        XCTAssertEqual(thread.value as? String, "Trail forecast")
        tap("Close thread")
        tap("Threads")
        XCTAssertEqual(field.value as? String, existing + " Trail forecast")
        // Send the transcribed draft, then compare with an empty editor in
        // the same pane after another transcription and send.
        let send = "send-chat-\(main)"
        tap(send)
        XCTAssertTrue(app.staticTexts[existing + " Trail forecast"].waitForExistence(timeout: 8))
        let empty = field.frame
        field.tap()
        field.typeText("Tomorrow\n")
        tap("voice-chat-\(main)")
        tap("Stop and transcribe")
        XCTAssertTrue(field.waitForExistence(timeout: 8))
        XCTAssertEqual(field.value as? String, "Tomorrow\nTrail forecast")
        XCTAssertGreaterThan(field.frame.height, empty.height)
        tap(send)
        XCTAssertTrue(app.staticTexts["Tomorrow\nTrail forecast"].waitForExistence(timeout: 8))
        XCTAssertEqual(field.frame, empty)
    }
}

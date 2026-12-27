import XCTest

extension ChatTests {
    // VoiceOver sees a single button. Measure the rendered badge and chevron
    // from the rightmost two runs of non-background columns, in device pixels.
    private func trailingFrames(_ row: XCUIElement, _ name: String) throws -> [CGRect] {
        // Landscape captures can store portrait pixels with an orientation tag.
        let capture = row.screenshot().image
        let renderer = UIGraphicsImageRenderer(size: capture.size, format: capture.imageRendererFormat)
        let upright = renderer.image { _ in capture.draw(at: .zero) }
        let attachment = XCTAttachment(image: upright, quality: .original)
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
        let image = try XCTUnwrap(upright.cgImage)
        let w = image.width, h = image.height
        let context = try XCTUnwrap(CGContext(data: nil, width: w, height: h, bitsPerComponent: 8,
            bytesPerRow: 4*w, space: CGColorSpaceCreateDeviceRGB(),
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
        context.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
        let bytes = try XCTUnwrap(context.data).assumingMemoryBound(to: UInt8.self)
        let scale = CGFloat(w) / row.frame.width
        let inset = Int(3 * scale)
        var frames = [CGRect]()
        var run = CGRect.null
        for x in stride(from: w-inset, through: inset, by: -1) {
            var column = CGRect.null
            for y in inset..<(h-inset) {
                let start = 4 * (y*w + x)
                let background = 4 * (y*w + w-inset)
                if (0..<3).contains(where: { abs(Int(bytes[start+$0]) - Int(bytes[background+$0])) > 5 }) {
                    column = column.union(CGRect(x: x, y: y, width: 1, height: 1))
                }
            }
            if column.isNull && !run.isNull {
                frames.append(run.offsetBy(dx: row.frame.minX * scale, dy: row.frame.minY * scale))
                if frames.count == 2 { break }
                run = .null
            }
            run = run.union(column)
        }
        guard frames.count == 2 else {
            XCTFail("Could not locate both badge and chevron")
            return []
        }
        XCTAssertLessThan(frames[0].width, 14 * scale)
        XCTAssertGreaterThan(frames[1].width, 20 * scale)
        print(name, frames)
        return frames
    }

    func testTodoRefresh() async throws {
        let device = XCUIDevice.shared
        if #available(iOS 27.1, *), let hinge = device.hinge {
            hinge.angle = 0
        } else {
            device.orientation = .landscapeLeft
        }
        connect()
        let row = control("todos")
        let pad = app.frame.width > 1000
        if pad {
            device.orientation = .landscapeLeft
            XCTAssertGreaterThan(app.frame.width, app.frame.height)
            tap("chat-1")
        }
        var previous = 0
        for count in [3, 12] {
            for i in previous..<count {
                try await api("bots/cedar/board/items", ["section":"Decide", "text":"Trail option \(i)"])
            }
            previous = count
            let label = "待辦事項, \(count)"
            XCTAssertTrue(row.wait(for: \.label, toEqual: label, timeout: 12))
            for width in pad ? [220, 420] : [0] {
                if pad {
                    let grip = control("Chats sidebar width")
                    let start = grip.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3))
                    let end = start.withOffset(CGVector(dx: width == 220 ? -210 : 250, dy: 0))
                    start.press(forDuration: 0.1, thenDragTo: end)
                    XCTAssertEqual(grip.frame.midX, CGFloat(width), accuracy: 2)
                } else {
                    XCTAssertLessThan(app.frame.width, 500)
                }
                let name = (pad ? "iPad-\(width)" : "Folded") + "-\(count)"
                let before = try trailingFrames(row, name + "-rest")
                try await api("fixture/hold")
                try await api("bots/cedar/board/items", ["section":"Review", "text":name])
                XCTAssertTrue(row.wait(for: \.label, toEqual: label + ", Loading", timeout: 6))
                XCTAssertEqual(try trailingFrames(row, name + "-loading"), before)
                try await api("fixture/release")
                XCTAssertTrue(row.wait(for: \.label, toEqual: label, timeout: 10))
                XCTAssertEqual(try trailingFrames(row, name + "-after"), before)
            }
        }
    }
}

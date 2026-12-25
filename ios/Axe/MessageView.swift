import SwiftUI
import QuickLook

struct MessageView: View {
    let store: Workspace
    let message: Message
    let lane: Lane
    let root: Bool
    let writable: Bool

    @State private var editing = false
    @State private var edited = ""
    @State private var deleting = false
    private var own: Bool { message.sender == store.principal }
    private var deleted: Bool { message.flags?.deleted == true }
    private var pressed: Message.Press? {
        store.histories[message.chatId]?.messages.compactMap { $0.flags?.press }
            .first { $0.message == message.id }
    }
    private var time: String {
        let date = (try? Date(message.at, strategy: .iso8601.time(includingFractionalSeconds: true)))
            ?? (try? Date(message.at, strategy: .iso8601))
        return date?.formatted(date: .omitted, time: .shortened) ?? ""
    }

    var body: some View {
        VStack(alignment: own ? .trailing : .leading, spacing: 4) {
            if let reply = message.replyTo, !deleted {
                Button { Task { await store.locate(reply, in: message.chatId) } } label: {
                    Label(store.message(reply, in: message.chatId)?.displayText ?? "Message #\(reply)",
                          systemImage: "arrowshape.turn.up.left")
                        .font(.caption).lineLimit(2).foregroundStyle(.secondary)
                        .padding(8).background(Color.bot, in: RoundedRectangle(cornerRadius: 12))
                }.task { await store.quote(reply, in: message.chatId) }
            }
            VStack(alignment: .leading, spacing: 6) {
                if deleted {
                    Text("Message deleted").italic().foregroundStyle(.secondary)
                } else {
                    if !message.text.isEmpty { MarkdownText(source: message.displayText) }
                    ForEach(message.attachments ?? [], id: \.self) { file in
                        FileView(store: store, file: file)
                    }
                    if let form = message.flags?.form, let url = URL(string: form.link) {
                        Link(form.purpose.isEmpty ? "Open form" : form.purpose, destination: url)
                    }
                    ForEach(Array((message.refs ?? []).enumerated()), id: \.offset) { _, ref in
                        if ref.kind == "chat", let id = Int(ref.id) {
                            Button(store.chat(id)?.name ?? "Chat #\(id)") {
                                if let chat = store.chat(id) { store.select(chat) }
                            }
                        } else if let path = ["doc": "d", "task": "tasks", "routine": "routines",
                                              "bot": "bots", "goal": "goals", "service": "services"][ref.kind] {
                            Link("\(ref.kind):\(ref.id)", destination: store.client.base.appending(path: path).appending(path: ref.id))
                                .font(.footnote)
                        }
                    }
                    if let buttons = message.flags?.buttons, !buttons.isEmpty {
                        actions(buttons)
                    }
                }
                HStack(spacing: 5) {
                    if !own { Text(message.sender.botName ?? message.sender).fontWeight(.medium) }
                    if message.flags?.editedAt != nil && !deleted { Text("Edited") }
                    Text(time)
                }.font(.caption2).foregroundStyle(.secondary)
            }
            .padding(.horizontal, 13).padding(.vertical, 10)
            .background(own ? Color.own : Color.bot, in: RoundedRectangle(cornerRadius: 17))
            .contextMenu { context }
            if !root, let summary = message.thread, summary.replyCount > 0,
               let thread = store.chat(summary.chatId), !thread.archived {
                Button { store.select(thread) } label: {
                    HStack(spacing: 5) {
                        Image(systemName: "bubble.left.and.bubble.right")
                        Text("\(summary.replyCount) \(summary.replyCount == 1 ? "reply" : "replies")")
                        Unread(count: thread.unread)
                        Image(systemName: "chevron.right").font(.caption2)
                    }.font(.footnote.weight(.medium)).padding(.horizontal, 11).padding(.vertical, 7)
                        .background(Color.accent.opacity(0.09), in: Capsule())
                }.accessibilityIdentifier("pill-\(thread.id)")
            }
        }
        .frame(maxWidth: 590, alignment: own ? .trailing : .leading)
        .padding(own ? .leading : .trailing, 18)
        .frame(maxWidth: .infinity, alignment: own ? .trailing : .leading)
        .alert("Edit message", isPresented: $editing) {
            TextField("Message", text: $edited)
            Button("Cancel", role: .cancel) {}
            Button("Save") { Task { await store.edit(message, fields: ["text": edited]) } }
        }
        .confirmationDialog("Delete this message?", isPresented: $deleting, titleVisibility: .visible) {
            Button("Delete", role: .destructive) { Task { await store.edit(message, fields: ["delete": true]) } }
        }
    }

    @ViewBuilder private var context: some View {
        if !deleted {
            if writable {
                Button("Reply", systemImage: "arrowshape.turn.up.left") { store.drafts[lane.key, default: Draft()].reply = message.id }
                if store.chat(message.chatId)?.kind == "direct" {
                    Button("Reply in thread", systemImage: "bubble.left.and.bubble.right") { store.reply(to: message) }
                }
                if own {
                    Button("Edit", systemImage: "pencil") { edited = message.text; editing = true }
                    Button("Delete", systemImage: "trash", role: .destructive) { deleting = true }
                }
            }
            Button("Copy", systemImage: "doc.on.doc") { UIPasteboard.general.string = message.text }
        }
    }

    private func actions(_ buttons: [[String]]) -> some View {
        VStack(alignment: .leading) {
            ForEach(buttons.filter { $0.count == 2 }, id: \.self) { pair in
                Button {
                    Task { await store.press(message, data: pair[1]) }
                } label: {
                    if pressed?.data == pair[1] { Label(pair[0], systemImage: "checkmark") }
                    else { Text(pair[0]) }
                }.buttonStyle(.bordered).font(.subheadline)
                    .disabled(!writable || pressed != nil || store.pressing.contains(message.id))
            }
        }
    }
}

struct MarkdownText: View {
    let source: String

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            ForEach(Array(source.components(separatedBy: "```").enumerated()), id: \.offset) { index, part in
                if index.isMultiple(of: 2) {
                    if !part.trimmed.isEmpty { Text(styled(part.trimmed)) }
                } else {
                    let code = String(part.drop(while: { $0 != "\n" }).dropFirst()).trimmingCharacters(in: .newlines)
                    HStack {
                        Text(String(part.prefix(while: { $0 != "\n" }))).font(.caption)
                        Spacer()
                        Button("Copy code", systemImage: "doc.on.doc") { UIPasteboard.general.string = code }
                            .font(.caption)
                    }
                    ScrollView(.horizontal) {
                        Text(verbatim: code).font(.system(.callout, design: .monospaced)).textSelection(.enabled)
                    }.padding(8).background(Color.canvas, in: RoundedRectangle(cornerRadius: 8))
                }
            }
        }
    }

    private static let links = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue)

    private func styled(_ part: String) -> AttributedString {
        var result = AttributedString()
        for (index, raw) in part.components(separatedBy: "\n").enumerated() {
            if index > 0 { result += AttributedString("\n") }
            var line = raw
            let heading = line.prefix(while: { $0 == "#" }).count
            if heading > 0 && line.dropFirst(heading).first == " " { line = String(line.dropFirst(heading + 1)) }
            if line.hasPrefix("- ") || line.hasPrefix("* ") { line = "• " + line.dropFirst(2) }
            if line.hasPrefix("> ") { line = "│ " + line.dropFirst(2) }
            var text = (try? AttributedString(markdown: line, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace)))
                ?? AttributedString(line)
            let plain = String(text.characters)
            for match in Self.links?.matches(in: plain, range: NSRange(plain.startIndex..., in: plain)) ?? [] {
                if let range = Range(match.range, in: text), text[range].link == nil,
                   text[range].inlinePresentationIntent?.contains(.code) != true {
                    text[range].link = match.url
                }
            }
            if heading > 0 { text.font = .headline }
            result += text
        }
        return result
    }
}

struct FileView: View {
    let store: Workspace
    let file: Attachment
    @State private var preview: URL?
    @State private var image: UIImage?
    @State private var directory: URL?
    var body: some View {
        Button {
            Task {
                do {
                    let bytes = try await store.client.download(file)
                    let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
                    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                    directory = folder
                    let name = (file.name as NSString).lastPathComponent
                    let url = folder.appending(path: ["", ".", "..", "/"].contains(name) ? "Attachment" : name)
                    try bytes.write(to: url, options: [.atomic, .completeFileProtection])
                    preview = url
                } catch { store.report(error) }
            }
        } label: {
            if let image { Image(uiImage: image).resizable().scaledToFit().frame(maxHeight: 260) }
            else { Label(file.name, systemImage: "paperclip").lineLimit(2) }
        }
        .task(id: file.sha256) {
            if file.mime?.hasPrefix("image/") == true, let data = try? await store.client.download(file) {
                image = UIImage(data: data)
            }
        }
        .quickLookPreview($preview)
        .onChange(of: preview) {
            if preview == nil, let directory { try? FileManager.default.removeItem(at: directory) }
        }
    }
}

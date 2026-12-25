import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

struct Composer: View {
    @Bindable var store: Workspace
    let lane: Lane
    let focus: FocusState<Lane?>.Binding
    @State private var photo: PhotosPickerItem?
    @State private var importing = false
    @State private var choosingPhoto = false
    @State private var uploading = false

    private var draft: Draft { store.drafts[lane.key] ?? Draft() }
    private var binding: Binding<Draft> {
        Binding(get: { draft }, set: { store.drafts[lane.key] = $0 })
    }
    private var busy: Bool { uploading || store.sending.contains(lane) }

    var body: some View {
        VStack(spacing: 6) {
            if case .start = lane {
                TextField("Thread title (optional)", text: binding.title)
                    .textFieldStyle(.roundedBorder)
            }
            if let reply = draft.reply, let chat = lane.chatID {
                removable(store.message(reply, in: chat)?.displayText ?? "Reply to #\(reply)", icon: "arrowshape.turn.up.left") {
                    store.drafts[lane.key]?.reply = nil
                }.task { await store.quote(reply, in: chat) }
            }
            ForEach(draft.files, id: \.self) { file in
                removable(file.name, icon: "paperclip") { store.drafts[lane.key]?.files.removeAll { $0 == file } }
            }
            if store.failures[lane]?.draft == draft {
                HStack {
                    Text("Send failed").foregroundStyle(.red)
                    Button("Retry") { Task { await store.send(lane, retry: true) } }.disabled(busy)
                }.font(.callout)
            }
            HStack(alignment: .bottom, spacing: 3) {
                Menu {
                    Button { choosingPhoto = true } label: { Label("Photo", systemImage: "photo") }
                    Button { importing = true } label: { Label("File", systemImage: "folder") }
                } label: {
                    Image(systemName: "plus").frame(width: 40, height: 44)
                }.accessibilityLabel("Attach").disabled(busy)
                TextField("Message", text: binding.text, axis: .vertical)
                    .lineLimit(1...5).padding(.vertical, 11).focused(focus, equals: lane)
                    .accessibilityIdentifier("compose-\(lane.key)")
                Button {
                    Task { await store.send(lane, retry: true) }
                } label: {
                    if busy { ProgressView().frame(width: 44, height: 44) }
                    else {
                        Image(systemName: "arrow.up.circle.fill").font(.system(size: 31))
                            .foregroundStyle(draft.empty ? Color.secondary.opacity(0.45) : Color.ink)
                            .frame(width: 44, height: 44)
                    }
                }.accessibilityLabel("Send").accessibilityIdentifier("send-\(lane.key)")
                    .disabled(draft.empty || busy)
            }
            .background(Color.canvas, in: RoundedRectangle(cornerRadius: 23))
            .overlay(RoundedRectangle(cornerRadius: 23).stroke(Color.secondary.opacity(0.25)))
            .shadow(color: .black.opacity(0.045), radius: 4, y: 1)
        }
        .padding(10)
        .photosPicker(isPresented: $choosingPhoto, selection: $photo, matching: .images)
        .fileImporter(isPresented: $importing, allowedContentTypes: [.item]) { result in
            Task {
                do {
                    let url = try result.get()
                    let scoped = url.startAccessingSecurityScopedResource()
                    defer { if scoped { url.stopAccessingSecurityScopedResource() } }
                    let data = try await Task.detached { try Data(contentsOf: url, options: .mappedIfSafe) }.value
                    try await attach(data, name: url.lastPathComponent, type: UTType(filenameExtension: url.pathExtension))
                } catch { store.report(error) }
            }
        }
        .onChange(of: photo) { _, item in
            guard let item else { return }
            Task {
                defer { photo = nil }
                do {
                    if let data = try await item.loadTransferable(type: Data.self) {
                        let type = item.supportedContentTypes.first
                        try await attach(data, name: "Photo." + (type?.preferredFilenameExtension ?? "jpg"), type: type)
                    }
                } catch { store.report(error) }
            }
        }
    }

    private func removable(_ label: String, icon: String, action: @escaping () -> Void) -> some View {
        HStack {
            Label(label, systemImage: icon).lineLimit(1)
            Spacer()
            Button(action: action) { Image(systemName: "xmark.circle.fill") }.accessibilityLabel("Remove")
        }.font(.footnote).padding(.horizontal, 8)
    }

    private func attach(_ data: Data, name: String, type: UTType?) async throws {
        uploading = true
        defer { uploading = false }
        let file = try await store.client.upload(data, name: name, mime: type?.preferredMIMEType ?? "application/octet-stream")
        if !draft.files.contains(file) { store.drafts[lane.key, default: Draft()].files.append(file) }
    }
}

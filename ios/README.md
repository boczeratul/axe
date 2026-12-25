# Axe for iPhone and iPad

This SwiftUI app connects to an existing Axe server. It needs iOS 18 or later and a server with the protocol 2 chat socket and thread endpoints. Build with Xcode 27.3 for the reserved region and simulator hinge APIs. The app checks their availability at runtime.

## Build and run

Install XcodeGen, open Terminal in this directory and run the following commands.

```sh
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
xcodegen generate
xcodebuild build -scheme Axe -destination 'generic/platform=iOS Simulator'
open Axe.xcodeproj
```

Choose the Axe scheme and an iPhone or iPad simulator, then press Run. The generated project is ignored by Git. Regenerate it after changing project.yml or adding source files. For a physical device, select your signing team in Signing & Capabilities and choose a unique bundle identifier if needed. No team is set in the project.

## Connect

Enter your server URL and a device API key from `axe token create`, or select **Pairing link** and paste the single-use link from `axe token pair`. Opening the link on the phone also brings up the connection screen. Check the server and tap **Connect**. The app recognises both Axe Desktop schemes. Node join codes cannot sign in to chat.

Use HTTPS. A local HTTP server can work on a trusted network, but sends the key and messages in clear text. In Simulator, 127.0.0.1 reaches the Mac. On a phone, use an address the phone can reach. The app keeps the connection in this device’s Keychain. In Chats, open the ellipsis menu and choose **Disconnect** to remove it and clear drafts.

## Chat and threads

- Search by bot, chat or thread name. The archive box shows archived conversations. Expand a chat to see up to four recent threads, unread first.
- Hold a message to quote it, copy it or reply in a thread. The server creates the thread on the first send. The square and pencil starts a new topic with its own root. The bubbles button shows all threads for this chat.
- Tap a reply count to open its thread. Use the thread menu to rename or archive it, or show the original message. Open a thread by ID with `axe://chat/42`. Links like `/chats/7?thread=42` on the same server open inside chat.
- Use **+** to attach a photo or file. Attachments upload when chosen. Drafts keep the text and uploaded attachment references locally. A failed send keeps the same request ID for Retry while the app is running.
- Below 640 points, use Back or swipe from the leading edge to return from a thread to its chat, then to Chats. From 640 points, opening a thread keeps both composers visible. The sidebar button opens the chat drawer. At 1,000 points the list stays beside both panes.

## Test

After generating the project, run the unit tests on an installed simulator.

```sh
xcodebuild test -scheme Axe -destination 'platform=iOS Simulator,name=iPhone 17' -only-testing:AxeTests/AxeTests
```

For the full suite, use the script below. It needs Python 3 and the repository’s Rust build prerequisites, including GNU coreutils installed with Homebrew. You can instead set `FIXTURE_BINARY` to an absolute path to a copy of the repo-built axe executable.

```sh
xcrun simctl list runtimes
./test-simulator.sh com.apple.CoreSimulator.SimDeviceType.iPhone-17 com.apple.CoreSimulator.SimRuntime.iOS-26-3
./test-simulator.sh com.apple.CoreSimulator.SimDeviceType.iPhone-Duo com.apple.CoreSimulator.SimRuntime.iOS-27-3
```

The script creates a private temporary home and database, starts a loopback-only `--no-auth` server on a free port with a fictional bot, and creates a simulator. It starts no node or Telegram channel. It removes the server data and simulator on exit. The fixture tests skip when the script’s port is absent. Use `xcodebuild -downloadPlatform iOS` if the Duo runtime is missing.

## Limits

This version has one server connection. It does not run a server or node, provide the Desktop canvas, voice or settings, or search the contents of messages. It uses native text styling for common Markdown and fenced code without syntax highlighting. Task, document and sealed form links open in the browser. Drafts are local and files upload in the foreground. There is no offline send queue. The server has no APNs support, so there are no notifications while the app is closed.

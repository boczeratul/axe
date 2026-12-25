# Axe for iPhone and iPad

This Expo app connects to one Axe server. It runs the same TypeScript data hub as Axe Desktop inside Hermes. The iOS build uses a small local Expo module to read the screen regions UIKit reserves for a fold, so use a native build instead of Expo Go.

## Build and run

Use a Mac with Node 24, npm, Xcode, an iOS Simulator runtime and CocoaPods. The Release build was tested with Xcode 27.3 and iOS 27.3. From the repository root, run the following commands.

```sh
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
export EXPO_NO_TELEMETRY=1
npm ci
cd mobile
npx expo prebuild --platform ios --no-install
(cd ios && pod install)
npx expo run:ios --configuration Release --device
```

Choose a simulator in the device picker. Release bundles JavaScript locally and runs without Metro. For development, omit `--configuration Release`. Rebuild the native app after changing native dependencies or the local module. The generated `ios/` directory is ignored. Keep the default simulator signing so Keychain works.

No development team is configured. To run on your own phone, open `ios/Axe.xcworkspace` in Xcode, select the Axe target, choose your team under Signing & Capabilities and use a bundle identifier your team can sign. Keep the identifier in `app.json` in sync if you regenerate the project. No Expo account or cloud build is required.

## Connect and chat

Enter the server URL and API key, or run `axe token pair` on a trusted machine and open or paste the one-time link. Check the displayed host before tapping Connect. Both Desktop pairing schemes are registered. Use HTTPS outside a trusted local network. A simulator can reach a server on the Mac at `127.0.0.1`. On a phone, use an address reachable from the phone.

The app saves the connection and drafts in the iOS Keychain. To clear them, tap the ellipsis in Chats and choose Disconnect. Disconnect before pairing a different server.

- Search Chats or expand a chat for recent threads. Use the archive button for archived conversations.
- Long-press a message to copy it, quote it, or reply in a thread. Your first reply creates the thread. Use the compose icon in the chat header to start a separate thread.
- Tap a reply count or open the thread browser to switch threads. The thread menu offers rename, archive and unarchive. Tap **Show in chat** to find the root. The app also understands links such as `axe://thread/42` and same-server `/chats/1?thread=42`.
- Use **+** to attach a photo or file. Tap an attachment to preview or share it. A failed send keeps the draft and reuses its idempotency key on retry.

The available width after safe area insets determines the layout. Below 640 points, navigate from list to chat to thread and swipe from the left edge to go back. At 640 points a thread opens alongside the main chat, with a drawer for the list. At 1,000 points the list stays visible. Each conversation keeps its own list and composer as the window changes size.

## Test

From the repository root, run the mobile checks.

```sh
npm run typecheck -w mobile
npm run lint -w mobile
npm test -w mobile
```

For the Release UI test, also install the repository's Rust toolchain, Python 3, XcodeGen and GNU coreutils (`brew install xcodegen coreutils`). Use the default simulator settings with the software keyboard enabled.

```sh
./mobile/test-simulator.sh
./mobile/test-simulator.sh iPhone-17 iOS-27-3
```

The default is an iPhone Duo on iOS 27.3. The script builds Axe with `scripts/cargo_shared.sh`, starts an isolated, unauthenticated server on a free loopback port and creates a disposable simulator. It checks connection, Keychain restore, live messages, replies and server-side archive state. On Duo it also checks live updates in both panes and drafts through folding and rotation. The script shuts down the server and deletes its temporary data and simulator on exit. Set `AXE_IOS_DERIVED` to choose the Xcode build cache.

## Shared code and limits

- `@axe-os/data-hub` owns subscriptions, paging, message and chat state, read cursors and actions. `@axe-os/api-types` supplies types and decoders. The app imports Desktop's shared frame parser, server and pairing validation, and icon. Metro resolves the mobile copy of React for the native renderer.
- The HTTP and WebSocket transport, Keychain storage, navigation, Markdown rendering and touch controls live here. There is no Electron IPC or desktop DOM. iOS handles WebSocket control frames internally. The app pings every 15 seconds and resumes from the last delivered message after 45 seconds without a visible frame, even on a quiet connection.
- Sealed forms, tasks and docs open in the browser, which may require a separate login. There is no embedded node, canvas, voice UI, settings section or Android build. The server has no APNs support, so the app cannot notify you while closed.

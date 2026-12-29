# Pulse (preview)

Open `widget:axe-pulse` in Desktop’s command palette. This is a read-only
store build of upstream Pulse, first tested at
`e18dfae8aa817c1b87481871fbc9fdc1dd645de7` on Desktop v0.17.2.

## Rebuild

From the task branch’s repository root, with Node 24, npm and the Axe CLI,
build against a separate clean checkout. Substitute the SHA above for
`FETCH_HEAD` to reproduce the original.

```sh
git fetch https://github.com/popodidi/axe.git main
src=$(mktemp -d)
git worktree add --detach "$src" FETCH_HEAD
(cd "$src" && npm ci)
node tools/axe-pulse/build.mjs "$src"
axe widget pack tools/axe-pulse/widget
```

The build uses the checkout’s Vite, React production runtime, CSS modules
and Desktop tokens. CSS goes into an inline style allowed by the sandbox.
The host supplies brand and accent tokens and system font fallbacks.
The output directory is ignored. Review the capabilities after upstream
changes and test the packed hash in a scratch Desktop before publishing.

## Publish or remove

Check the destination first. Stop if the ID is already taken unless
intentionally updating it. Publishing shares the widget with the instance.

```sh
axe widget list
axe widget publish tools/axe-pulse/widget -m "Pulse from $(git -C "$src" rev-parse HEAD)"
axe widget list
```

Compare the entry with the packed blob. Remove with `axe widget rm axe-pulse`.

## Sandbox differences

Keep the scroll override in `fallback.css` after Desktop tokens, which lock `html`, `body` and `#root` to the pane and clip Pulse.

The adapter keeps Pulse’s own overview hooks. Bot and lens changes go to
pane UI state. Task clicks use `openResource`, which carries no modifier
keys or sibling-pane handle. Desktop chooses where the task opens.

Only matching node snapshots enter named runtime groups. When Desktop
drops the node parameter, Pulse requests one unnamed default group and
shows an upgrade note. Node metrics stay separate.

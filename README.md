# AgentSee

**Let your coding agent see your running app.**

[Source code](https://github.com/jekiapp/agentsee) · [Report an issue](https://github.com/jekiapp/agentsee/issues)

Press a shortcut in Cursor, click the components you mean on your running Android or iOS app, and send them to the chat. The agent gets:

- the screenshot, with each pick boxed in red and numbered, and
- for each `[n]`: the component's class, id, text, bounds, state, likely source locations, your note, and the screen hierarchy around the picks.

It works with Android Views and Jetpack Compose through `adb`, and with iOS Simulator apps (SwiftUI, UIKit, Flutter) through Xcode. Nothing is installed on the device. macOS for now.

## Usage

1. Run your app on an Android emulator, a USB-debugging device, or an iOS Simulator. For iOS, keep the simulator showing in a Device Hub window (Xcode 26; Simulator.app in older Xcode).
2. Press **⌃⌥⌘A** (or run **AgentSee: Pick Components to Chat**, or click the AgentSee icon). The picker lives in its own side bar tab; drag it to the other side bar or the bottom panel if you prefer.
3. Pick the device in the dropdown. Emulators are listed by AVD name, booted simulators under **iOS Simulators**, and the last one you used is preselected.
4. Click components to pick them; click a pick again to remove it. **Drag** to select an area instead, for things with no element of their own, such as a SwiftUI card: the chat text lists what's inside it. Type an optional note for each pick.
5. Press **Enter** (or **Send to chat**). The image and text land in the chat input, ready for your request, and the picks are cleared. **Esc** clears them without sending.

The tab stays open: press the shortcut again for a fresh capture (picks you haven't sent are kept). **Recapture** takes a fresh screenshot and hierarchy (and clears the picks). Click a source location under a pick to open it.

## Sending to the chat

| `agentsee.delivery` | |
| --- | --- |
| `paste` (default) | Like ShotPaste: the image goes on the clipboard, the chat is focused, and ⌘V pastes the image and then the text. Needs **Accessibility** permission for Cursor (System Settings → Privacy & Security). Without it, you get the image on the clipboard and a button to copy the text. |
| `attach` | Uses Cursor's **Add Files to Chat** command: `agentsee-picks.png` and `agentsee-picks.md` are added as `@` mentions. No clipboard or Accessibility needed, but the image is an `@file`, not an inline image. Falls back to `paste` if the command isn't available. |

Files are saved under `$TMPDIR/agentsee/`, which the OS cleans up.

## How it works

1. `adb exec-out uiautomator dump /dev/tty` (falling back to a dump on `/sdcard`), `adb exec-out screencap -p` and `dumpsys window` capture the hierarchy, screenshot and activity together.
2. A click picks the smallest component under the pointer.
3. The extension searches your workspace for each pick's source:
   - **View id** `com.app:id/login_button` → `@+id/login_button` in `res/layout*`, `R.id.login_button`, and view binding `binding.loginButton`.
   - **Compose** → `Modifier.testTag("login_button")`. Compose only reports a tag as a resource id when `testTagsAsResourceId = true` is set, e.g. `Modifier.semantics { testTagsAsResourceId = true }` on your root.
   - **No id** → the visible text, through `res/values*/strings*.xml` to `@string/…` and `R.string.…` usages, or as a hard-coded string literal.
4. **iOS Simulator**: `xcrun simctl io <udid> screenshot` takes the screenshot, and a small bundled helper (`agentsee-ax`, built from `native/axdump.swift`) reads the app's accessibility tree from the Device Hub window that shows the simulator. Frames are scaled from the window to screenshot pixels. Classes are accessibility roles (`Button`, `Text`, `Switch`…), and `#name` is the accessibility identifier. Sources: `.accessibilityIdentifier("x")`, Flutter `Semantics(identifier: 'x')` or `Key('x')`, then the label's text through `Localizable.strings` / `.arb` or as a literal in `.swift`, `.m` and `.dart` files.
5. The hierarchy in the chat text is trimmed: the ancestors of each pick, its siblings and its children. Elements with no id or text are left out, and long lists keep only the rows nearest the pick.

## Settings

| Setting | Default | |
| --- | --- | --- |
| `agentsee.adbPath` | _(empty)_ | Path to adb. Empty looks in `$ANDROID_HOME`, `$ANDROID_SDK_ROOT`, `~/Library/Android/sdk`, then PATH |
| `agentsee.delivery` | `paste` | `paste` or `attach`, see above |

Rebind the shortcut in Keyboard Shortcuts by searching for `agentsee.pick`.

## Limitations

- A capture takes about 1–3 seconds and can fail while the screen animates. Press Recapture.
- Only one UiAutomator client can run at a time, so a capture can fail while Espresso or Appium tests are running.
- uiautomator reports only what accessibility sees: no padding, margins, colours or layout parameters.
- Secure screens (`FLAG_SECURE`) screenshot as black.
- **iOS**: the simulator must be showing in a Device Hub window (not minimised), and Cursor needs **Accessibility** permission, the same one `paste` uses. The tree is what accessibility exposes: often flat, with texts merged into one label, and identifiers only where your app sets them.
- Source mapping is a text search. Ids built at runtime, or text that comes from a server, won't be found.

## Development

```sh
npm install
npm test           # builds, then runs parsing, hit-testing, fake-adb, source-mapping and chat-text tests
npm run typecheck
npm run package    # builds agentsee-<version>.vsix
npm run install-cursor  # builds and installs into every Cursor profile
npm run preview    # builds dev/out/: the real panel playing mock cases
```

### Panel preview

`npm run preview` writes `dev/out/index.html`: the real picker panel with a stubbed editor, in Cursor-like dark and light themes and three editor sizes. Serve the folder (for example `python3 -m http.server -d dev/out`) and open it. The cases live in `dev/mocks.mjs`:

- **Views · Login**, **3 picks with notes**, **Long settings list**: classic Views with resource ids.
- **Compose · Dark dashboard**: ids are Compose `testTag`s.
- **iOS · Drag-selected card**: an area pick over a container.
- **iOS · SwiftUI account**: an accessibility-tree screen with identifiers and switches, run through the real `axToHierarchy`.
- **States**: iOS Device Hub not showing the simulator, first capture (loading skeleton), recapturing, looking for devices, no device, unauthorized device, adb not found, capture failed.

Each mock screen is a node tree. The preview turns it into uiautomator XML for the real parser and paints the same tree as the screenshot, so hit testing behaves as on a device. Send shows the annotated image and the picks below the panel.

To try it, open this folder in Cursor and press F5, or install the `.vsix`.

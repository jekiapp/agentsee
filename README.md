# AgentSee

**Let your coding agent see your running app.**

![AgentSee: pick a component, add a note, send it to your agent](docs/agentsee.gif)

[Source code](https://github.com/jekiapp/agentsee) · [Report an issue](https://github.com/jekiapp/agentsee/issues)

Open AgentSee from Cursor's sidebar, click the parts you mean on your running Android or iOS app, and send them to chat. The agent gets:

- the screenshot, with each pick boxed in red and numbered, and
- for each `[n]`: the component's class, id, text, bounds, state, likely source locations, your note, and the screen hierarchy around the picks.

It works with Android Views and Jetpack Compose through `adb`, and with iOS Simulator apps (SwiftUI, UIKit, Flutter) through Xcode. Nothing is installed on the device. macOS for now.

## Use AgentSee

1. Run your app on a device or simulator.
2. In Cursor, open the **AgentSee** sidebar and choose your device.
3. Click a screen element or drag to select an area. Add an optional note for that component.
4. Click **Send to chat**. The screenshot and details are ready in Cursor chat.

Keep the sidebar open while you work. Click **Recapture** to read the current screen again; this clears any picks. Click a source location below a pick to open it in your workspace.

Want a shortcut? Open **Keyboard Shortcuts** in Cursor settings, search for **AgentSee**, and assign one to **AgentSee: Pick Components to Chat**.

## Use AgentSee with Claude Code

Install the plugin from a Claude Code session in your terminal:

```
/plugin install agentsee --marketplace jekiapp/agentsee
```

Then, in your app's project folder, run `/agentsee:pick`. A picker opens in your browser: pick components, add notes and click **Send to Claude**. Claude waits for you, then gets the same screenshot and details. Closing the tab cancels. Clicking a source location copies it.

You need macOS, [Node.js](https://nodejs.org) 18 or newer, and `adb` or Xcode. If `adb` isn't found, set `AGENTSEE_ADB` to its path. For iOS, allow the app running Claude Code (your terminal, or Claude) under **System Settings › Privacy & Security › Accessibility**.

## How it works

1. `adb exec-out uiautomator dump /dev/tty` (falling back to a dump on `/sdcard`), `adb exec-out screencap -p` and `dumpsys window` capture the hierarchy, screenshot and activity together.
2. A click picks the smallest component under the pointer.
3. The extension searches your workspace for each pick's source:
   - **View id** `com.app:id/login_button` → `@+id/login_button` in `res/layout*`, `R.id.login_button`, and view binding `binding.loginButton`.
   - **Compose** → `Modifier.testTag("login_button")`. Compose only reports a tag as a resource id when `testTagsAsResourceId = true` is set, e.g. `Modifier.semantics { testTagsAsResourceId = true }` on your root.
   - **No id** → the visible text, through `res/values*/strings*.xml` to `@string/…` and `R.string.…` usages, or as a hard-coded string literal.
4. **iOS Simulator**: `xcrun simctl io <udid> screenshot` takes the screenshot, and a small bundled helper (`agentsee-ax`, built from `native/axdump.swift`) reads the app's accessibility tree from the Device Hub window that shows the simulator. Frames are scaled from the window to screenshot pixels. Classes are accessibility roles (`Button`, `Text`, `Switch`…), and `#name` is the accessibility identifier. Sources: `.accessibilityIdentifier("x")`, Flutter `Semantics(identifier: 'x')` or `Key('x')`, then the label's text through `Localizable.strings` / `.arb` or as a literal in `.swift`, `.m` and `.dart` files.
5. The hierarchy in the chat text is trimmed: the ancestors of each pick, its siblings and its children. Elements with no id or text are left out, and long lists keep only the rows nearest the pick.

## Limitations

- A capture takes about 1–3 seconds and can fail while the screen animates. Press Recapture.
- Only one UiAutomator client can run at a time, so a capture can fail while Espresso or Appium tests are running.
- **iOS**: the simulator must be showing in a Device Hub window (not minimised), and Cursor needs **Accessibility** permission, the same one `paste` uses. The tree is what accessibility exposes: often flat, with texts merged into one label, and identifiers only where your app sets them.
- Source mapping is a text search. Ids built at runtime, or text that comes from a server, won't be found.


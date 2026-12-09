# AgentSee

**Let your coding agent see your running app.**

![AgentSee: pick a component, add a note, send it to your agent](docs/agentsee.gif)

[Source code](https://github.com/jekiapp/agentsee) · [Report an issue](https://github.com/jekiapp/agentsee/issues)

Click the parts you mean on your running Android or iOS app and send them to your agent, from [Cursor](#use-agentsee-in-cursor) or [Claude Code](#use-agentsee-with-claude-code). The agent gets:

- the screenshot, with each pick boxed in red and numbered, and
- for each `[n]`: the component's class, id, text, bounds, state, likely source locations, your note, and the screen hierarchy around the picks.

**Works with the Android Emulator and the iOS Simulator.** No physical phone needed.

- **Android Emulator** (and real Android devices): Android Views and Jetpack Compose, through `adb`.
- **iOS Simulator**: SwiftUI, UIKit and Flutter, through Xcode. Real iPhones aren't supported.

Nothing is installed on the device. macOS for now.

## Use AgentSee in Cursor

### Install

1. In Cursor, open **Extensions** (`⇧⌘X`).
2. Search for **AgentSee**.
3. Choose the one by **jekiapp** and click **Install**.

Not showing up? Download the `.vsix` from [Open VSX](https://open-vsx.org/extension/jekiapp/agentsee), then run **Extensions: Install from VSIX…** from the Command Palette (`⇧⌘P`).

### Pick and send

1. Run your app on a device or simulator.
2. In Cursor, open the **AgentSee** sidebar and choose your device.
3. Click a screen element or drag to select an area. Add an optional note for that component.
4. Click **Send to chat**. The screenshot and details are ready in Cursor chat.

Keep the sidebar open while you work. Click **Recapture** to read the current screen again; this clears any picks. Click a source location below a pick to open it in your workspace.

Want a shortcut? Open **Keyboard Shortcuts** in Cursor settings, search for **AgentSee**, and assign one to **AgentSee: Pick Components to Chat**.

## Use AgentSee with Claude Code

### Requirements

- macOS
- [Node.js](https://nodejs.org) 18 or newer
- `adb` for Android, or Xcode for the iOS Simulator

### Install

In a Claude Code terminal session:

```
/plugin install agentsee --marketplace jekiapp/agentsee
```

Using the Claude desktop app? Run these in a terminal (they need the `claude` command), then start a new session:

```bash
claude plugin marketplace add jekiapp/agentsee
claude plugin install agentsee@agentsee
```

### Pick and send

1. Run your app on a device or simulator.
2. Start Claude Code in your app's project folder, so AgentSee can find the source files.
3. Run `/agentsee:pick`. A picker opens in your browser.
4. Choose your device, then click an element or drag to select an area. Add an optional note to each pick.
5. Click **Send to Claude**. Claude has been waiting, and gets to work on your notes.

You can add instructions to the command, e.g. `/agentsee:pick match these to our design tokens`. Close the picker tab to cancel. Clicking a source location below a pick copies it.

### Troubleshooting

- **`/agentsee:pick` isn't listed**: start a new session.
- **adb not found**: set the `AGENTSEE_ADB` environment variable to its path.
- **iOS asks for Accessibility**: allow the app running Claude Code (your terminal, or Claude) under **System Settings › Privacy & Security › Accessibility**.

## How it works

1. `adb exec-out uiautomator dump /dev/tty` (falling back to a dump on `/sdcard`), `adb exec-out screencap -p` and `dumpsys window` capture the hierarchy, screenshot and activity together.
2. A click picks the smallest component under the pointer.
3. AgentSee searches your project for each pick's source:
   - **View id** `com.app:id/login_button` → `@+id/login_button` in `res/layout*`, `R.id.login_button`, and view binding `binding.loginButton`.
   - **Compose** → `Modifier.testTag("login_button")`. Compose only reports a tag as a resource id when `testTagsAsResourceId = true` is set, e.g. `Modifier.semantics { testTagsAsResourceId = true }` on your root.
   - **No id** → the visible text, through `res/values*/strings*.xml` to `@string/…` and `R.string.…` usages, or as a hard-coded string literal.
4. **iOS Simulator**: `xcrun simctl io <udid> screenshot` takes the screenshot, and a small bundled helper (`agentsee-ax`, built from `native/axdump.swift`) reads the app's accessibility tree from the Device Hub window that shows the simulator. Frames are scaled from the window to screenshot pixels. Classes are accessibility roles (`Button`, `Text`, `Switch`…), and `#name` is the accessibility identifier. Sources: `.accessibilityIdentifier("x")`, Flutter `Semantics(identifier: 'x')` or `Key('x')`, then the label's text through `Localizable.strings` / `.arb` or as a literal in `.swift`, `.m` and `.dart` files.
5. When several layouts reuse an Android id, the one that also has the ids around your pick comes first, along with the code that inflates it. The others are listed as `same id elsewhere`.
6. The hierarchy in the chat text is trimmed: it starts at each pick's nearest ancestor with an id and shows the pick's siblings and children. Elements with no id or text are left out, and long lists keep only the rows nearest the pick.

## Limitations

- A capture takes about 1–3 seconds and can fail while the screen animates. Press Recapture.
- Only one UiAutomator client can run at a time, so a capture can fail while Espresso or Appium tests are running.
- **iOS**: the simulator must be showing in a Device Hub window (not minimised), and Cursor, or the app running Claude Code, needs **Accessibility** permission (in Cursor, `paste` uses it too). The tree is what accessibility exposes: often flat, with texts merged into one label, and identifiers only where your app sets them.
- Source mapping is a text search. Ids built at runtime, or text that comes from a server, won't be found.

## Develop

```bash
npm install
npm test
npm run install-cursor
```

Shared code is in `src/core`, with one front end each in `src/cursor` and `src/claude`. The Claude Code plugin in `plugin/` is installed straight from this repository, so commit `plugin/dist` after building and raise `version` in `plugin/.claude-plugin/plugin.json` for each release.

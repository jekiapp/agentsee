# AgentSee

**Let your coding agent see your running app.**

Press a shortcut in Cursor, click the components you mean on your running Android app, and send them to the chat. The agent gets:

- the screenshot, with each pick boxed in red and numbered, and
- for each `[n]`: the component's class, id, text, bounds, state, likely source locations, your note, and the screen hierarchy around the picks.

It works with classic Views and Jetpack Compose. It needs only `adb`: nothing is installed on the device. macOS for now.

## Usage

1. Run your app on an emulator or a USB-debugging device.
2. Press **⌃⌥⌘A** (or run **AgentSee: Pick Components to Chat**).
3. Pick the device in the dropdown. Emulators are listed by AVD name, and the last one you used is preselected.
4. Click components to pick them; click a pick again to remove it. Type an optional note for each pick.
5. Press **Enter** (or **Send to chat**). The tab closes, and the image and text land in the chat input, ready for your request. **Esc** cancels.

**Recapture** takes a fresh screenshot and hierarchy (and clears the picks). Click a source location under a pick to open it.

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
4. The hierarchy in the chat text is trimmed: the ancestors of each pick, its siblings and its children. Long lists keep the rows nearest the pick and collapse the rest.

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
- **States**: first capture (loading skeleton), recapturing, looking for devices, no device, unauthorized device, adb not found, capture failed.

Each mock screen is a node tree. The preview turns it into uiautomator XML for the real parser and paints the same tree as the screenshot, so hit testing behaves as on a device. Send shows the annotated image and the picks below the panel.

To try it, open this folder in Cursor and press F5, or install the `.vsix`.

# Handoff: AgentSee (live Android UI inspector for coding agents)

## Goal
A VS Code / Cursor extension that shows a running Android app's UI, lets the user click a component, and hands that component (with its source location) to Cursor's chat, so the agent knows exactly which view the user means.

Tagline: "Let your coding agent see your running app."

## Where things are
- Source: `agentsee-source.zip` (sent in the previous session). The user plans to unzip it into `~/src/agentsee` on their laptop.
- Installable build: `agentsee-0.1.0.vsix`.
- The previous session ran in a temporary cloud container. Its copies at `/root/src/agentsee` and `/home/user/android-live-inspector` (old name) will be gone. Nothing was pushed to git.

To build after unzipping:
```sh
cd ~/src/agentsee && npm install && npm test && npm run package
```
`npm test` should report 25 passing. In Cursor, press F5 to run the extension, or install the `.vsix`.

## Decisions made, and why
- **Screenshot plus bounds overlay, not rebuilding the UI.** The user first suggested rendering with github.com/Knowcode-AI/android-xml-editor. It was rejected because it renders layout XML *source files*, not the runtime hierarchy. It also only handles `ConstraintLayout` (using design-time absolute positions), the converter is tied to VS Code, and it hasn't been updated since March 2021. The screenshot is pixel-exact and works for both Views and Compose.
- **adb only, not Appium.** The user found Appium too much setup. Capture uses `adb exec-out uiautomator dump /dev/tty` (falling back to a dump to a file on `/sdcard`), `adb exec-out screencap -p`, and `dumpsys window` for the current activity.
- **Cursor has no API for adding context to chat.** So the extension:
  1. registers an MCP server with Cursor via `vscode.cursor.mcp.registerServer({ name, server: { command, args, env } })`, with tools `get_selected_component`, `get_screen_hierarchy` and `get_screenshot`;
  2. writes `.cursor/agentsee/selection.md`, `selection.json`, `screen.txt` and `screenshot.png` to the workspace, so the user can `@`-mention them;
  3. has a "Copy for chat" button.
- **Refresh is manual by default** because a dump takes about 1–3 s. The `agentsee.autoRefreshSeconds` setting turns on auto-refresh.
- **Name: AgentSee.** AgentPick was rejected: it's taken by agentpick.dev (with a PyPI package) and by an npm CLI for AI agents. Known risks with AgentSee: Oversee has an AI travel product named "AgentSee", and the npm name `agentsee` is reserved by someone ("held for future use"). The extension doesn't need the npm name.

## Code map (`src/`)
- `adb.ts`: runs adb (dump, screenshot, current activity, device list).
- `hierarchy.ts`: parses uiautomator XML into a flat `UiNode[]`. Hit testing picks the smallest node under the point, then the deepest. Also has the label, ancestry and outline helpers.
- `sourceMap.ts`: finds the source of a node by text search with caching:
  - View id: `@+id/x` in `res/layout*`, `R.id.x`, view binding `binding.camelX`
  - Compose: `testTag("x")`
  - No id: text in `strings.xml` → `@string`/`R.string` usages, or a string literal
  - Excludes `build/`
- `selection.ts`: writes the Markdown and JSON for the selection and the screen.
- `panel.ts`: the webview showing the screenshot, a hover overlay with tooltip, the selection box, and a details sidebar (properties, source links, breadcrumb, children).
- `extension.ts`: commands `agentsee.open`, `agentsee.refresh`, `agentsee.copyMcpConfig`; device picker; keeps the selection across refreshes; registers the MCP server with Cursor. It runs the server with the editor's own Node (`process.execPath` with `ELECTRON_RUN_AS_NODE=1`).
- `mcp/server.ts`: a separate stdio MCP server. It reads the files in `AGENTSEE_DIR`.
- Build: `esbuild.mjs` bundles `dist/extension.js` and `dist/mcp-server.js`.

## Verified vs. not
- **Verified (in the cloud container):**
  - 25 tests pass: parsing and hit testing; adb against a fake adb script, including the fallback; source mapping against a fake Android project; a real MCP client round-trip.
  - Type check passes.
  - The webview was driven in headless Chromium (hover, click, links) with no errors.
  - The built extension activates and registers the MCP server against a stubbed Cursor API.
  - The `.vsix` builds.
- **Not verified:**
  - Never run against a real emulator or device.
  - Never run inside real Cursor.
  - The `registerServer` call shape came from search snippets, because cursor.com was unreachable. If the MCP tools don't appear in Cursor, the fallback is the "Copy MCP Config" command, then pasting into `.cursor/mcp.json`.
  - The MCP server is only registered if a folder is open when the extension starts.

## Known limitations
- uiautomator shows only what accessibility sees: no padding, margins or colours.
- A dump can fail while the screen animates, or while Espresso or Appium is running.
- `FLAG_SECURE` screens screenshot as black.
- Compose ids need `testTagsAsResourceId = true`.

## Possible next steps
1. Test on a real emulator in Cursor. Confirm the MCP tools appear and that adb timings are acceptable.
2. Put the code in git or GitHub.
3. iOS (discussed only): the Simulator is feasible on macOS.
   - Screenshot: `xcrun simctl io booted screenshot`
   - Hierarchy: `idb ui describe-all` or WebDriverAgent `/source`
   - Frames are in points, so multiply by the screen scale.
   - The id is `accessibilityIdentifier`. Map it to source through SwiftUI `.accessibilityIdentifier("x")`, UIKit `accessibilityIdentifier =`, XIB `<accessibility identifier=…>`, and `Localizable.strings`/`.xcstrings`.
   - Put adb behind a small driver interface so the panel, MCP server and selection code serve both platforms.
   - The idb output format is from memory and unverified.
4. Optional: a "show all bounds" toggle, or a wireframe mode for secure screens.
5. Before publishing: check that "AgentSee" is free on the VS Code Marketplace and Open VSX, and look at trademarks. These checks weren't possible from the container.

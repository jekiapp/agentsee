// agentsee-ax: prints the accessibility tree of an iOS Simulator screen as JSON.
//
// Xcode 26 shows simulators in Device Hub (older Xcode: Simulator.app). Both expose the running
// iOS app's accessibility elements to macOS under a group with subrole "iOSContentGroup", with
// frames in Mac screen points. This reads them from the window showing the requested simulator.
//
//   agentsee-ax <simulator name>       dump the window whose title starts with the name
//   agentsee-ax --trusted              print whether this process may use Accessibility
//
// Output: {"window": {...}, "content": {x,y,w,h}, "nodes": [...]} or {"error": "...", "code": "..."}.
// It needs Accessibility permission, which macOS checks for the app that launched it (Cursor).

import AppKit
import ApplicationServices

let hostBundleIds = ["com.apple.dt.Devices", "com.apple.dt.DeviceHub", "com.apple.iphonesimulator"]
let hostNames = ["Device Hub", "DeviceHub", "Simulator"]

func emit(_ obj: Any) {
  let data = try! JSONSerialization.data(withJSONObject: obj, options: [.sortedKeys])
  FileHandle.standardOutput.write(data)
  FileHandle.standardOutput.write("\n".data(using: .utf8)!)
}

func fail(_ code: String, _ message: String) -> Never {
  emit(["error": message, "code": code])
  exit(2)
}

func attr(_ el: AXUIElement, _ name: String) -> AnyObject? {
  var v: AnyObject?
  return AXUIElementCopyAttributeValue(el, name as CFString, &v) == .success ? v : nil
}

func str(_ el: AXUIElement, _ name: String) -> String? {
  guard let v = attr(el, name) else { return nil }
  if let s = v as? String { return s.isEmpty ? nil : s }
  return nil
}

func bool(_ el: AXUIElement, _ name: String) -> Bool? {
  guard let v = attr(el, name) else { return nil }
  if let n = v as? NSNumber { return n.boolValue }
  return nil
}

func frame(_ el: AXUIElement) -> CGRect? {
  guard let pv = attr(el, kAXPositionAttribute), let sv = attr(el, kAXSizeAttribute) else { return nil }
  var p = CGPoint.zero, s = CGSize.zero
  guard CFGetTypeID(pv) == AXValueGetTypeID(), CFGetTypeID(sv) == AXValueGetTypeID() else { return nil }
  AXValueGetValue(pv as! AXValue, .cgPoint, &p)
  AXValueGetValue(sv as! AXValue, .cgSize, &s)
  return CGRect(origin: p, size: s)
}

func children(_ el: AXUIElement) -> [AXUIElement] {
  (attr(el, kAXChildrenAttribute) as? [AXUIElement]) ?? []
}

func rect(_ r: CGRect) -> [String: Double] {
  ["x": Double(r.origin.x), "y": Double(r.origin.y), "w": Double(r.size.width), "h": Double(r.size.height)]
}

/** Depth-first search for the first element with the iOS content subrole and a real size. */
func findContent(_ el: AXUIElement, _ depth: Int = 0) -> AXUIElement? {
  if depth > 12 { return nil }
  if str(el, kAXSubroleAttribute) == "iOSContentGroup", let f = frame(el), f.width > 0, f.height > 0 { return el }
  for c in children(el) { if let hit = findContent(c, depth + 1) { return hit } }
  return nil
}

var count = 0
func node(_ el: AXUIElement, _ depth: Int) -> [String: Any]? {
  count += 1
  if count > 3000 || depth > 50 { return nil }
  var n: [String: Any] = [:]
  n["role"] = str(el, kAXRoleAttribute) ?? ""
  if let v = str(el, kAXSubroleAttribute) { n["subrole"] = v }
  if let v = str(el, kAXIdentifierAttribute) { n["id"] = v }
  if let v = str(el, kAXDescriptionAttribute) { n["label"] = v }
  if let v = str(el, kAXTitleAttribute) { n["title"] = v }
  if let v = str(el, kAXHelpAttribute) { n["hint"] = v }
  if let v = attr(el, kAXValueAttribute) {
    if let s = v as? String, !s.isEmpty { n["value"] = s } else if let num = v as? NSNumber { n["value"] = num.stringValue }
  }
  if let v = bool(el, kAXEnabledAttribute) { n["enabled"] = v }
  if let v = bool(el, kAXFocusedAttribute), v { n["focused"] = true }
  if let v = bool(el, kAXSelectedAttribute), v { n["selected"] = true }
  if let f = frame(el) { n["frame"] = rect(f) }
  let kids = children(el).compactMap { node($0, depth + 1) }
  if !kids.isEmpty { n["children"] = kids }
  return n
}

let args = Array(CommandLine.arguments.dropFirst())
if args.first == "--trusted" {
  emit(["trusted": AXIsProcessTrusted()])
  exit(0)
}
guard let name = args.first, !name.isEmpty else { fail("usage", "usage: agentsee-ax <simulator name>") }
if !AXIsProcessTrusted() { fail("not-trusted", "This app needs Accessibility permission to read the simulator screen.") }

let hosts = NSWorkspace.shared.runningApplications.filter {
  hostBundleIds.contains($0.bundleIdentifier ?? "") || hostNames.contains($0.localizedName ?? "")
}
if hosts.isEmpty { fail("no-host", "Device Hub isn't running.") }

var titles: [String] = []
for host in hosts {
  let app = AXUIElementCreateApplication(host.processIdentifier)
  AXUIElementSetMessagingTimeout(app, 3)
  let windows = (attr(app, kAXWindowsAttribute) as? [AXUIElement]) ?? []
  for w in windows {
    let title = str(w, kAXTitleAttribute) ?? ""
    titles.append(title)
    // "frontstore – iOS 26.5": the simulator's name, then the OS.
    guard title == name || title.hasPrefix(name + " ") else { continue }
    if bool(w, kAXMinimizedAttribute) == true {
      fail("minimized", "The \(host.localizedName ?? "Device Hub") window for \(name) is minimised.")
    }
    guard let content = findContent(w), let cf = frame(content) else {
      fail("no-content", "The \(host.localizedName ?? "Device Hub") window for \(name) isn't showing the simulator screen.")
    }
    emit([
      "host": host.localizedName ?? "",
      "window": ["title": title, "frame": frame(w).map(rect) ?? [:]] as [String: Any],
      "content": rect(cf),
      "nodes": children(content).compactMap { node($0, 0) },
    ])
    exit(0)
  }
}
emit(["error": "No \(hosts[0].localizedName ?? "Device Hub") window is showing \(name).", "code": "no-window", "windows": titles])
exit(2)

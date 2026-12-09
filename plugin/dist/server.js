"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// src/claude/server.ts
var path5 = __toESM(require("node:path"));

// src/claude/picker.ts
var import_node_child_process3 = require("node:child_process");
var import_node_crypto = require("node:crypto");
var import_node_fs4 = require("node:fs");
var import_node_http = require("node:http");
var path4 = __toESM(require("node:path"));

// src/core/adb.ts
var import_node_child_process = require("node:child_process");
var import_node_fs = require("node:fs");
var os = __toESM(require("node:os"));
var path = __toESM(require("node:path"));
var MAX_BUFFER = 64 * 1024 * 1024;
function run(opts, args, encoding) {
  const fullArgs = opts.serial ? ["-s", opts.serial, ...args] : args;
  return new Promise((resolve2, reject) => {
    (0, import_node_child_process.execFile)(
      opts.adbPath,
      fullArgs,
      { encoding: encoding === "buffer" ? "buffer" : "utf8", maxBuffer: MAX_BUFFER, timeout: 3e4 },
      (err, stdout, stderr) => {
        if (err) {
          const msg = (Buffer.isBuffer(stderr) ? stderr.toString("utf8") : stderr) || err.message;
          reject(new Error(`adb ${fullArgs.join(" ")} failed: ${msg.trim()}`));
          return;
        }
        resolve2(stdout);
      }
    );
  });
}
async function screenshot(opts) {
  const png = await run(opts, ["exec-out", "screencap", "-p"], "buffer");
  if (png.length < 8 || png.readUInt32BE(0) !== 2303741511) {
    throw new Error("screencap did not return a PNG. Is the device unlocked and awake?");
  }
  return png;
}
async function dumpHierarchy(opts) {
  try {
    const out2 = await run(opts, ["exec-out", "uiautomator", "dump", "/dev/tty"], "utf8");
    const xml2 = extractXml(out2);
    if (xml2) return xml2;
  } catch {
  }
  const remote = "/sdcard/window_dump.xml";
  await run(opts, ["shell", "uiautomator", "dump", remote], "utf8");
  const out = await run(opts, ["exec-out", "cat", remote], "utf8");
  const xml = extractXml(out);
  if (!xml) {
    throw new Error("uiautomator dump returned no hierarchy. The screen may be animating; try again.");
  }
  return xml;
}
function extractXml(out) {
  const start = out.indexOf("<?xml");
  const end = out.lastIndexOf("</hierarchy>");
  if (start === -1 || end === -1) return void 0;
  return out.slice(start, end + "</hierarchy>".length);
}
async function currentActivity(opts) {
  try {
    const out = await run(opts, ["shell", "dumpsys", "window"], "utf8");
    const m = out.match(/mCurrentFocus=Window\{[^}]*\s(\S+\/\S+)\}/) ?? out.match(/mFocusedApp=.*?\s(\S+\/\S+)[\s}]/);
    return m?.[1];
  } catch {
    return void 0;
  }
}
async function listDevices(opts) {
  const out = await run({ adbPath: opts.adbPath }, ["devices", "-l"], "utf8");
  const devices = parseDevices(out);
  await Promise.all(
    devices.filter((d) => d.emulator && !d.disabledReason).map(async (d) => {
      const avd = await avdName({ adbPath: opts.adbPath, serial: d.serial });
      if (avd) d.label = `${avd.replace(/_/g, " ")} (emulator)`;
    })
  );
  return devices;
}
async function avdName(opts) {
  try {
    return (await run(opts, ["shell", "getprop", "ro.boot.qemu.avd_name"], "utf8")).trim() || void 0;
  } catch {
    return void 0;
  }
}
function parseDevices(out) {
  const devices = [];
  for (const line of out.split("\n").slice(1)) {
    const m = /^(\S+)\s+(\S+)(.*)$/.exec(line.trim());
    if (!m) continue;
    const [, serial, state, rest] = m;
    const model = /model:(\S+)/.exec(rest)?.[1]?.replace(/_/g, " ");
    const emulator = serial.startsWith("emulator-");
    const name = model ?? serial;
    devices.push({
      serial,
      emulator,
      label: emulator ? `${name} (emulator)` : name,
      disabledReason: state === "device" ? void 0 : state === "unauthorized" ? "unauthorized: accept the USB debugging prompt on the device" : state
    });
  }
  return devices;
}
function findAdb(env = process.env, home = os.homedir()) {
  const roots = [env.ANDROID_HOME, env.ANDROID_SDK_ROOT, path.join(home, "Library", "Android", "sdk"), path.join(home, "Android", "Sdk")];
  for (const root of roots) {
    if (!root) continue;
    const p = path.join(root, "platform-tools", process.platform === "win32" ? "adb.exe" : "adb");
    if ((0, import_node_fs.existsSync)(p)) return p;
  }
  return "adb";
}

// node_modules/fast-xml-parser/src/util.js
var nameStartChar = ":A-Za-z_\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF\\u200C-\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD";
var nameChar = nameStartChar + "\\-.\\d\\u00B7\\u0300-\\u036F\\u203F-\\u2040";
var nameRegexp = "[" + nameStartChar + "][" + nameChar + "]*";
var regexName = new RegExp("^" + nameRegexp + "$");
function getAllMatches(string, regex) {
  const matches = [];
  let match = regex.exec(string);
  while (match) {
    const allmatches = [];
    allmatches.startIndex = regex.lastIndex - match[0].length;
    const len = match.length;
    for (let index = 0; index < len; index++) {
      allmatches.push(match[index]);
    }
    matches.push(allmatches);
    match = regex.exec(string);
  }
  return matches;
}
var isName = function(string) {
  const match = regexName.exec(string);
  return !(match === null || typeof match === "undefined");
};
function isExist(v) {
  return typeof v !== "undefined";
}
var DANGEROUS_PROPERTY_NAMES = [
  // '__proto__',
  // 'constructor',
  // 'prototype',
  "hasOwnProperty",
  "toString",
  "valueOf",
  "__defineGetter__",
  "__defineSetter__",
  "__lookupGetter__",
  "__lookupSetter__"
];
var criticalProperties = ["__proto__", "constructor", "prototype"];

// node_modules/fast-xml-parser/src/validator.js
var defaultOptions = {
  allowBooleanAttributes: false,
  //A tag can have attributes without any value
  unpairedTags: []
};
function validate(xmlData, options) {
  options = Object.assign({}, defaultOptions, options);
  const tags = [];
  let tagFound = false;
  let reachedRoot = false;
  if (xmlData[0] === "\uFEFF") {
    xmlData = xmlData.substr(1);
  }
  for (let i = 0; i < xmlData.length; i++) {
    if (xmlData[i] === "<" && xmlData[i + 1] === "?") {
      i += 2;
      i = readPI(xmlData, i);
      if (i.err) return i;
    } else if (xmlData[i] === "<") {
      let tagStartPos = i;
      i++;
      if (xmlData[i] === "!") {
        i = readCommentAndCDATA(xmlData, i);
        continue;
      } else {
        let closingTag = false;
        if (xmlData[i] === "/") {
          closingTag = true;
          i++;
        }
        let tagName = "";
        for (; i < xmlData.length && xmlData[i] !== ">" && xmlData[i] !== " " && xmlData[i] !== "	" && xmlData[i] !== "\n" && xmlData[i] !== "\r"; i++) {
          tagName += xmlData[i];
        }
        tagName = tagName.trim();
        if (tagName[tagName.length - 1] === "/") {
          tagName = tagName.substring(0, tagName.length - 1);
          i--;
        }
        if (!validateTagName(tagName)) {
          let msg;
          if (tagName.trim().length === 0) {
            msg = "Invalid space after '<'.";
          } else {
            msg = "Tag '" + tagName + "' is an invalid name.";
          }
          return getErrorObject("InvalidTag", msg, getLineNumberForPosition(xmlData, i));
        }
        const result = readAttributeStr(xmlData, i);
        if (result === false) {
          return getErrorObject("InvalidAttr", "Attributes for '" + tagName + "' have open quote.", getLineNumberForPosition(xmlData, i));
        }
        let attrStr = result.value;
        i = result.index;
        if (attrStr[attrStr.length - 1] === "/") {
          const attrStrStart = i - attrStr.length;
          attrStr = attrStr.substring(0, attrStr.length - 1);
          const isValid = validateAttributeString(attrStr, options);
          if (isValid === true) {
            tagFound = true;
          } else {
            return getErrorObject(isValid.err.code, isValid.err.msg, getLineNumberForPosition(xmlData, attrStrStart + isValid.err.line));
          }
        } else if (closingTag) {
          if (!result.tagClosed) {
            return getErrorObject("InvalidTag", "Closing tag '" + tagName + "' doesn't have proper closing.", getLineNumberForPosition(xmlData, i));
          } else if (attrStr.trim().length > 0) {
            return getErrorObject("InvalidTag", "Closing tag '" + tagName + "' can't have attributes or invalid starting.", getLineNumberForPosition(xmlData, tagStartPos));
          } else if (tags.length === 0) {
            return getErrorObject("InvalidTag", "Closing tag '" + tagName + "' has not been opened.", getLineNumberForPosition(xmlData, tagStartPos));
          } else {
            const otg = tags.pop();
            if (tagName !== otg.tagName) {
              let openPos = getLineNumberForPosition(xmlData, otg.tagStartPos);
              return getErrorObject(
                "InvalidTag",
                "Expected closing tag '" + otg.tagName + "' (opened in line " + openPos.line + ", col " + openPos.col + ") instead of closing tag '" + tagName + "'.",
                getLineNumberForPosition(xmlData, tagStartPos)
              );
            }
            if (tags.length == 0) {
              reachedRoot = true;
            }
          }
        } else {
          const isValid = validateAttributeString(attrStr, options);
          if (isValid !== true) {
            return getErrorObject(isValid.err.code, isValid.err.msg, getLineNumberForPosition(xmlData, i - attrStr.length + isValid.err.line));
          }
          if (reachedRoot === true) {
            return getErrorObject("InvalidXml", "Multiple possible root nodes found.", getLineNumberForPosition(xmlData, i));
          } else if (options.unpairedTags.indexOf(tagName) !== -1) {
          } else {
            tags.push({ tagName, tagStartPos });
          }
          tagFound = true;
        }
        for (i++; i < xmlData.length; i++) {
          if (xmlData[i] === "<") {
            if (xmlData[i + 1] === "!") {
              i++;
              i = readCommentAndCDATA(xmlData, i);
              continue;
            } else if (xmlData[i + 1] === "?") {
              i = readPI(xmlData, ++i);
              if (i.err) return i;
            } else {
              break;
            }
          } else if (xmlData[i] === "&") {
            const afterAmp = validateAmpersand(xmlData, i);
            if (afterAmp == -1)
              return getErrorObject("InvalidChar", "char '&' is not expected.", getLineNumberForPosition(xmlData, i));
            i = afterAmp;
          } else {
            if (reachedRoot === true && !isWhiteSpace(xmlData[i])) {
              return getErrorObject("InvalidXml", "Extra text at the end", getLineNumberForPosition(xmlData, i));
            }
          }
        }
        if (xmlData[i] === "<") {
          i--;
        }
      }
    } else {
      if (isWhiteSpace(xmlData[i])) {
        continue;
      }
      return getErrorObject("InvalidChar", "char '" + xmlData[i] + "' is not expected.", getLineNumberForPosition(xmlData, i));
    }
  }
  if (!tagFound) {
    return getErrorObject("InvalidXml", "Start tag expected.", 1);
  } else if (tags.length == 1) {
    return getErrorObject("InvalidTag", "Unclosed tag '" + tags[0].tagName + "'.", getLineNumberForPosition(xmlData, tags[0].tagStartPos));
  } else if (tags.length > 0) {
    return getErrorObject("InvalidXml", "Invalid '" + JSON.stringify(tags.map((t) => t.tagName), null, 4).replace(/\r?\n/g, "") + "' found.", { line: 1, col: 1 });
  }
  return true;
}
function isWhiteSpace(char) {
  return char === " " || char === "	" || char === "\n" || char === "\r";
}
function readPI(xmlData, i) {
  const start = i;
  for (; i < xmlData.length; i++) {
    if (xmlData[i] == "?" || xmlData[i] == " ") {
      const tagname = xmlData.substr(start, i - start);
      if (i > 5 && tagname === "xml") {
        return getErrorObject("InvalidXml", "XML declaration allowed only at the start of the document.", getLineNumberForPosition(xmlData, i));
      } else if (xmlData[i] == "?" && xmlData[i + 1] == ">") {
        i++;
        break;
      } else {
        continue;
      }
    }
  }
  return i;
}
function readCommentAndCDATA(xmlData, i) {
  if (xmlData.length > i + 5 && xmlData[i + 1] === "-" && xmlData[i + 2] === "-") {
    for (i += 3; i < xmlData.length; i++) {
      if (xmlData[i] === "-" && xmlData[i + 1] === "-" && xmlData[i + 2] === ">") {
        i += 2;
        break;
      }
    }
  } else if (xmlData.length > i + 8 && xmlData[i + 1] === "D" && xmlData[i + 2] === "O" && xmlData[i + 3] === "C" && xmlData[i + 4] === "T" && xmlData[i + 5] === "Y" && xmlData[i + 6] === "P" && xmlData[i + 7] === "E") {
    let angleBracketsCount = 1;
    for (i += 8; i < xmlData.length; i++) {
      if (xmlData[i] === "<") {
        angleBracketsCount++;
      } else if (xmlData[i] === ">") {
        angleBracketsCount--;
        if (angleBracketsCount === 0) {
          break;
        }
      }
    }
  } else if (xmlData.length > i + 9 && xmlData[i + 1] === "[" && xmlData[i + 2] === "C" && xmlData[i + 3] === "D" && xmlData[i + 4] === "A" && xmlData[i + 5] === "T" && xmlData[i + 6] === "A" && xmlData[i + 7] === "[") {
    for (i += 8; i < xmlData.length; i++) {
      if (xmlData[i] === "]" && xmlData[i + 1] === "]" && xmlData[i + 2] === ">") {
        i += 2;
        break;
      }
    }
  }
  return i;
}
var doubleQuote = '"';
var singleQuote = "'";
function readAttributeStr(xmlData, i) {
  let attrStr = "";
  let startChar = "";
  let tagClosed = false;
  for (; i < xmlData.length; i++) {
    if (xmlData[i] === doubleQuote || xmlData[i] === singleQuote) {
      if (startChar === "") {
        startChar = xmlData[i];
      } else if (startChar !== xmlData[i]) {
      } else {
        startChar = "";
      }
    } else if (xmlData[i] === ">") {
      if (startChar === "") {
        tagClosed = true;
        break;
      }
    }
    attrStr += xmlData[i];
  }
  if (startChar !== "") {
    return false;
  }
  return {
    value: attrStr,
    index: i,
    tagClosed
  };
}
function scanAttributeTokens(attrStr) {
  const tokens = [];
  const len = attrStr.length;
  let i = 0;
  while (i < len) {
    const tokenStart = i;
    while (i < len && isWhiteSpace(attrStr[i])) i++;
    if (i >= len) break;
    if (attrStr[i] === "=") {
      i++;
      continue;
    }
    const leadingWs = attrStr.slice(tokenStart, i);
    const nameStart = i;
    while (i < len && !isWhiteSpace(attrStr[i]) && attrStr[i] !== "=") i++;
    const name = attrStr.slice(nameStart, i);
    let equalsGroup;
    let j = i;
    while (j < len && isWhiteSpace(attrStr[j])) j++;
    if (j < len && attrStr[j] === "=") {
      equalsGroup = attrStr.slice(i, j + 1);
      i = j + 1;
    }
    let quoteChar;
    let value;
    let k = i;
    while (k < len && isWhiteSpace(attrStr[k])) k++;
    if (k < len && (attrStr[k] === '"' || attrStr[k] === "'")) {
      const valueStart = k + 1;
      const closeIdx = attrStr.indexOf(attrStr[k], valueStart);
      if (closeIdx !== -1) {
        quoteChar = attrStr[k];
        value = attrStr.slice(valueStart, closeIdx);
        i = closeIdx + 1;
      }
    }
    const token = { startIndex: tokenStart };
    token[1] = leadingWs;
    token[2] = name;
    token[3] = equalsGroup;
    token[4] = quoteChar !== void 0 ? true : void 0;
    token[5] = quoteChar;
    token[6] = value;
    tokens.push(token);
  }
  return tokens;
}
function validateAttributeString(attrStr, options) {
  const matches = scanAttributeTokens(attrStr);
  const attrNames = {};
  for (let i = 0; i < matches.length; i++) {
    if (matches[i][1].length === 0) {
      return getErrorObject("InvalidAttr", "Attribute '" + matches[i][2] + "' has no space in starting.", getPositionFromMatch(matches[i]));
    } else if (matches[i][3] !== void 0 && matches[i][4] === void 0) {
      return getErrorObject("InvalidAttr", "Attribute '" + matches[i][2] + "' is without value.", getPositionFromMatch(matches[i]));
    } else if (matches[i][3] === void 0 && !options.allowBooleanAttributes) {
      return getErrorObject("InvalidAttr", "boolean attribute '" + matches[i][2] + "' is not allowed.", getPositionFromMatch(matches[i]));
    }
    const attrName = matches[i][2];
    if (!validateAttrName(attrName)) {
      return getErrorObject("InvalidAttr", "Attribute '" + attrName + "' is an invalid name.", getPositionFromMatch(matches[i]));
    }
    if (!Object.prototype.hasOwnProperty.call(attrNames, attrName)) {
      attrNames[attrName] = 1;
    } else {
      return getErrorObject("InvalidAttr", "Attribute '" + attrName + "' is repeated.", getPositionFromMatch(matches[i]));
    }
  }
  return true;
}
function validateNumberAmpersand(xmlData, i) {
  let re = /\d/;
  if (xmlData[i] === "x") {
    i++;
    re = /[\da-fA-F]/;
  }
  for (; i < xmlData.length; i++) {
    if (xmlData[i] === ";")
      return i;
    if (!xmlData[i].match(re))
      break;
  }
  return -1;
}
function validateAmpersand(xmlData, i) {
  i++;
  if (xmlData[i] === ";")
    return -1;
  if (xmlData[i] === "#") {
    i++;
    return validateNumberAmpersand(xmlData, i);
  }
  let count = 0;
  for (; i < xmlData.length; i++, count++) {
    if (xmlData[i].match(/\w/) && count < 20)
      continue;
    if (xmlData[i] === ";")
      break;
    return -1;
  }
  return i;
}
function getErrorObject(code, message, lineNumber) {
  return {
    err: {
      code,
      msg: message,
      line: lineNumber.line || lineNumber,
      col: lineNumber.col
    }
  };
}
function validateAttrName(attrName) {
  return isName(attrName);
}
function validateTagName(tagname) {
  return isName(tagname);
}
function getLineNumberForPosition(xmlData, index) {
  const lines = xmlData.substring(0, index).split(/\r?\n/);
  return {
    line: lines.length,
    // column number is last line's length + 1, because column numbering starts at 1:
    col: lines[lines.length - 1].length + 1
  };
}
function getPositionFromMatch(match) {
  return match.startIndex + match[1].length;
}

// node_modules/@nodable/entities/src/entities.js
var CURRENCY = {
  cent: "\xA2",
  pound: "\xA3",
  curren: "\xA4",
  yen: "\xA5",
  euro: "\u20AC",
  dollar: "$",
  fnof: "\u0192",
  inr: "\u20B9",
  af: "\u060B",
  birr: "\u1265\u122D",
  peso: "\u20B1",
  rub: "\u20BD",
  won: "\u20A9",
  yuan: "\xA5",
  cedil: "\xB8"
};
var XML = {
  amp: "&",
  apos: "'",
  gt: ">",
  lt: "<",
  quot: '"'
};
var COMMON_HTML = {
  nbsp: "\xA0",
  copy: "\xA9",
  reg: "\xAE",
  trade: "\u2122",
  mdash: "\u2014",
  ndash: "\u2013",
  hellip: "\u2026",
  laquo: "\xAB",
  raquo: "\xBB",
  lsquo: "\u2018",
  rsquo: "\u2019",
  ldquo: "\u201C",
  rdquo: "\u201D",
  bull: "\u2022",
  para: "\xB6",
  sect: "\xA7",
  deg: "\xB0",
  frac12: "\xBD",
  frac14: "\xBC",
  frac34: "\xBE"
};

// node_modules/@nodable/entities/src/EntityDecoder.js
var ENTITY_ACTION = Object.freeze({
  /** Resolve and expand the entity normally. */
  ALLOW: "allow",
  /** Silently skip this entity — it will not be registered. */
  BLOCK: "block",
  /** Throw an error, aborting entity registration entirely. */
  THROW: "throw"
});
var SPECIAL_CHARS = new Set("!?\\\\/[]$%{}^&*()<>|+");
function validateEntityName(name) {
  if (name[0] === "#") {
    throw new Error(`[EntityReplacer] Invalid character '#' in entity name: "${name}"`);
  }
  for (const ch of name) {
    if (SPECIAL_CHARS.has(ch)) {
      throw new Error(`[EntityReplacer] Invalid character '${ch}' in entity name: "${name}"`);
    }
  }
  return name;
}
function mergeEntityMaps(...maps) {
  const out = /* @__PURE__ */ Object.create(null);
  for (const map of maps) {
    if (!map) continue;
    for (const key of Object.keys(map)) {
      const raw = map[key];
      if (typeof raw === "string") {
        out[key] = raw;
      } else if (raw && typeof raw === "object" && raw.val !== void 0) {
        const val = raw.val;
        if (typeof val === "string") {
          out[key] = val;
        }
      }
    }
  }
  return out;
}
var LIMIT_TIER_EXTERNAL = "external";
var LIMIT_TIER_BASE = "base";
var LIMIT_TIER_ALL = "all";
function parseLimitTiers(raw) {
  if (!raw || raw === LIMIT_TIER_EXTERNAL) return /* @__PURE__ */ new Set([LIMIT_TIER_EXTERNAL]);
  if (raw === LIMIT_TIER_ALL) return /* @__PURE__ */ new Set([LIMIT_TIER_ALL]);
  if (raw === LIMIT_TIER_BASE) return /* @__PURE__ */ new Set([LIMIT_TIER_BASE]);
  if (Array.isArray(raw)) return new Set(raw);
  return /* @__PURE__ */ new Set([LIMIT_TIER_EXTERNAL]);
}
var NCR_LEVEL = Object.freeze({ allow: 0, leave: 1, remove: 2, throw: 3 });
var XML10_ALLOWED_C0 = /* @__PURE__ */ new Set([9, 10, 13]);
function parseNCRConfig(ncr) {
  if (!ncr) {
    return { xmlVersion: 1, onLevel: NCR_LEVEL.allow, nullLevel: NCR_LEVEL.remove };
  }
  const xmlVersion = ncr.xmlVersion === 1.1 ? 1.1 : 1;
  const onLevel = NCR_LEVEL[ncr.onNCR] ?? NCR_LEVEL.allow;
  const nullLevel = NCR_LEVEL[ncr.nullNCR] ?? NCR_LEVEL.remove;
  const clampedNull = Math.max(nullLevel, NCR_LEVEL.remove);
  return { xmlVersion, onLevel, nullLevel: clampedNull };
}
var EntityDecoder = class {
  /**
   * @param {object} [options]
   * @param {object|null}  [options.namedEntities]        — extra named entities merged into base map
   * @param {object}  [options.limit]                 — security limits
   * @param {number}       [options.limit.maxTotalExpansions=0]  — 0 = unlimited
   * @param {number}       [options.limit.maxExpandedLength=0]   — 0 = unlimited
   * @param {'external'|'base'|'all'|string[]} [options.limit.applyLimitsTo='external']
   *   Which entity tiers count against the security limits:
   *   - 'external' (default) — only input/runtime + persistent external entities
   *   - 'base'               — only DEFAULT_XML_ENTITIES + namedEntities
   *   - 'all'                — every entity regardless of tier
   *   - string[]             — explicit combination, e.g. ['external', 'base']
   * @param {((resolved: string, original: string) => string)|null} [options.postCheck=null]
   * @param {string[]} [options.remove=[]] — entity names (e.g. ['nbsp', '#13']) to delete (replace with empty string)
   * @param {string[]} [options.leave=[]]  — entity names to keep as literal (unchanged in output)
   * @param {object}   [options.ncr]       — Numeric Character Reference controls
   * @param {1.0|1.1}  [options.ncr.xmlVersion=1.0]
   *   XML version governing which codepoint ranges are restricted:
   *   - 1.0 — C0 controls U+0001–U+001F (except U+0009/000A/000D) are prohibited
   *   - 1.1 — C0 controls are allowed when written as NCRs; C1 (U+007F–U+009F) decoded as-is
   * @param {'allow'|'leave'|'remove'|'throw'} [options.ncr.onNCR='allow']
   *   Base action for numeric references. Severity order: allow < leave < remove < throw.
   *   For codepoint ranges that carry a minimum level (surrogates → remove, XML 1.0 C0 → remove),
   *   the effective action is max(onNCR, rangeMinimum).
   * @param {'remove'|'throw'} [options.ncr.nullNCR='remove']
   *   Action for U+0000 (null). 'allow' and 'leave' are clamped to 'remove' since null is never safe.
   * @param {((name: string, value: string) => 'allow'|'block'|'throw')|null} [options.onExternalEntity=null]
   *   Hook called when an external entity is registered via `setExternalEntities()` or
   *   `addExternalEntity()`. Return `ENTITY_ACTION.ALLOW` to accept the entity,
   *   `ENTITY_ACTION.BLOCK` to silently skip it, or `ENTITY_ACTION.THROW` to abort with an error.
   * @param {((name: string, value: string) => 'allow'|'block'|'throw')|null} [options.onInputEntity=null]
   *   Hook called when an input entity is registered via `addInputEntities()`. Return
   *   `ENTITY_ACTION.ALLOW` to accept, `ENTITY_ACTION.BLOCK` to silently skip, or
   *   `ENTITY_ACTION.THROW` to abort with an error.
   */
  constructor(options = {}) {
    this._limit = options.limit || {};
    this._maxTotalExpansions = this._limit.maxTotalExpansions || 0;
    this._maxExpandedLength = this._limit.maxExpandedLength || 0;
    this._postCheck = typeof options.postCheck === "function" ? options.postCheck : (r) => r;
    this._limitTiers = parseLimitTiers(this._limit.applyLimitsTo ?? LIMIT_TIER_EXTERNAL);
    this._numericAllowed = options.numericAllowed ?? true;
    this._baseMap = mergeEntityMaps(XML, options.namedEntities || null);
    this._externalMap = /* @__PURE__ */ Object.create(null);
    this._inputMap = /* @__PURE__ */ Object.create(null);
    this._totalExpansions = 0;
    this._expandedLength = 0;
    this._removeSet = new Set(options.remove && Array.isArray(options.remove) ? options.remove : []);
    this._leaveSet = new Set(options.leave && Array.isArray(options.leave) ? options.leave : []);
    const ncrCfg = parseNCRConfig(options.ncr);
    this._ncrXmlVersion = ncrCfg.xmlVersion;
    this._ncrOnLevel = ncrCfg.onLevel;
    this._ncrNullLevel = ncrCfg.nullLevel;
    this._onExternalEntity = typeof options.onExternalEntity === "function" ? options.onExternalEntity : null;
    this._onInputEntity = typeof options.onInputEntity === "function" ? options.onInputEntity : null;
  }
  // -------------------------------------------------------------------------
  // Private: registration hook dispatch
  // -------------------------------------------------------------------------
  /**
   * Invoke a registration hook for a single entity name/value pair.
   * Returns true when the entity should be accepted, false when it should be
   * silently skipped (BLOCK), and throws when the hook returns THROW.
   *
   * @param {((name: string, value: string) => 'allow'|'block'|'throw')|null} hook
   * @param {string} name
   * @param {string} value
   * @param {string} context  — used in error messages ('external' | 'input')
   * @returns {boolean}  true = accept, false = skip
   */
  _applyRegistrationHook(hook, name, value, context) {
    if (!hook) return true;
    const action = hook(name, value);
    if (action === ENTITY_ACTION.BLOCK) return false;
    if (action === ENTITY_ACTION.THROW) {
      throw new Error(
        `[EntityDecoder] Registration of ${context} entity "&${name};" was rejected by hook`
      );
    }
    return true;
  }
  // -------------------------------------------------------------------------
  // Persistent external entity registration
  // -------------------------------------------------------------------------
  /**
   * Replace the full set of persistent external entities.
   * All keys are validated — throws on invalid characters.
   * If `onExternalEntity` is set, it is called once per entry; entries that
   * return `ENTITY_ACTION.BLOCK` are silently omitted, `ENTITY_ACTION.THROW`
   * aborts the whole call.
   * @param {Record<string, string | { regex?: RegExp, val: string }>} map
   */
  setExternalEntities(map) {
    if (map) {
      for (const key of Object.keys(map)) {
        validateEntityName(key);
      }
    }
    if (!this._onExternalEntity) {
      this._externalMap = mergeEntityMaps(map);
      return;
    }
    const flat = mergeEntityMaps(map);
    const filtered = /* @__PURE__ */ Object.create(null);
    for (const [name, value] of Object.entries(flat)) {
      if (this._applyRegistrationHook(this._onExternalEntity, name, value, "external")) {
        filtered[name] = value;
      }
    }
    this._externalMap = filtered;
  }
  /**
   * Add a single persistent external entity.
   * If `onExternalEntity` is set it is called before the entity is stored;
   * `ENTITY_ACTION.BLOCK` silently skips storage, `ENTITY_ACTION.THROW` raises.
   * @param {string} key
   * @param {string} value
   */
  addExternalEntity(key, value) {
    validateEntityName(key);
    if (typeof value === "string" && value.indexOf("&") === -1) {
      if (this._applyRegistrationHook(this._onExternalEntity, key, value, "external")) {
        this._externalMap[key] = value;
      }
    }
  }
  // -------------------------------------------------------------------------
  // Input / runtime entity registration (per document)
  // -------------------------------------------------------------------------
  /**
   * Inject DOCTYPE entities for the current document.
   * Also resets per-document expansion counters.
   * If `onInputEntity` is set it is called once per entry; entries returning
   * `ENTITY_ACTION.BLOCK` are silently omitted, `ENTITY_ACTION.THROW` aborts.
   * @param {Record<string, string | { regx?: RegExp, regex?: RegExp, val: string }>} map
   */
  addInputEntities(map) {
    this._totalExpansions = 0;
    this._expandedLength = 0;
    if (!this._onInputEntity) {
      this._inputMap = mergeEntityMaps(map);
      return;
    }
    const flat = mergeEntityMaps(map);
    const filtered = /* @__PURE__ */ Object.create(null);
    for (const [name, value] of Object.entries(flat)) {
      if (this._applyRegistrationHook(this._onInputEntity, name, value, "input")) {
        filtered[name] = value;
      }
    }
    this._inputMap = filtered;
  }
  // -------------------------------------------------------------------------
  // Per-document reset
  // -------------------------------------------------------------------------
  /**
   * Wipe input/runtime entities and reset counters.
   * Call this before processing each new document.
   * @returns {this}
   */
  reset() {
    this._inputMap = /* @__PURE__ */ Object.create(null);
    this._totalExpansions = 0;
    this._expandedLength = 0;
    return this;
  }
  // -------------------------------------------------------------------------
  // XML version (can be set after construction, e.g. once parser reads <?xml?>)
  // -------------------------------------------------------------------------
  /**
   * Update the XML version used for NCR classification.
   * Call this as soon as the document's `<?xml version="...">` declaration is parsed.
   * @param {1.0|1.1|number} version
   */
  setXmlVersion(version) {
    this._ncrXmlVersion = version === 1.1 ? 1.1 : 1;
  }
  // -------------------------------------------------------------------------
  // Primary API
  // -------------------------------------------------------------------------
  /**
   * Replace all entity references in `str` in a single pass.
   *
   * @param {string} str
   * @returns {string}
   */
  decode(str2) {
    if (typeof str2 !== "string" || str2.length === 0) return str2;
    if (str2.indexOf("&") === -1) return str2;
    const original = str2;
    const chunks = [];
    const len = str2.length;
    let last = 0;
    let i = 0;
    const limitExpansions = this._maxTotalExpansions > 0;
    const limitLength = this._maxExpandedLength > 0;
    const checkLimits = limitExpansions || limitLength;
    while (i < len) {
      if (str2.charCodeAt(i) !== 38) {
        i++;
        continue;
      }
      let j = i + 1;
      while (j < len && str2.charCodeAt(j) !== 59 && j - i <= 32) j++;
      if (j >= len || str2.charCodeAt(j) !== 59) {
        i++;
        continue;
      }
      const token = str2.slice(i + 1, j);
      if (token.length === 0) {
        i++;
        continue;
      }
      let replacement;
      let tier;
      if (this._removeSet.has(token)) {
        replacement = "";
        if (tier === void 0) {
          tier = LIMIT_TIER_EXTERNAL;
        }
      } else if (this._leaveSet.has(token)) {
        i++;
        continue;
      } else if (token.charCodeAt(0) === 35) {
        const ncrResult = this._resolveNCR(token);
        if (ncrResult === void 0) {
          i++;
          continue;
        }
        replacement = ncrResult;
        tier = LIMIT_TIER_BASE;
      } else {
        const resolved = this._resolveName(token);
        replacement = resolved?.value;
        tier = resolved?.tier;
      }
      if (replacement === void 0) {
        i++;
        continue;
      }
      if (i > last) chunks.push(str2.slice(last, i));
      chunks.push(replacement);
      last = j + 1;
      i = last;
      if (checkLimits && this._tierCounts(tier)) {
        if (limitExpansions) {
          this._totalExpansions++;
          if (this._totalExpansions > this._maxTotalExpansions) {
            throw new Error(
              `[EntityReplacer] Entity expansion count limit exceeded: ${this._totalExpansions} > ${this._maxTotalExpansions}`
            );
          }
        }
        if (limitLength) {
          const delta = replacement.length - (token.length + 2);
          if (delta > 0) {
            this._expandedLength += delta;
            if (this._expandedLength > this._maxExpandedLength) {
              throw new Error(
                `[EntityReplacer] Expanded content length limit exceeded: ${this._expandedLength} > ${this._maxExpandedLength}`
              );
            }
          }
        }
      }
    }
    if (last < len) chunks.push(str2.slice(last));
    const result = chunks.length === 0 ? str2 : chunks.join("");
    return this._postCheck(result, original);
  }
  // -------------------------------------------------------------------------
  // Private: limit tier check
  // -------------------------------------------------------------------------
  /**
   * Returns true if a resolved entity of the given tier should count
   * against the expansion/length limits.
   * @param {string} tier  — LIMIT_TIER_EXTERNAL | LIMIT_TIER_BASE
   * @returns {boolean}
   */
  _tierCounts(tier) {
    if (this._limitTiers.has(LIMIT_TIER_ALL)) return true;
    return this._limitTiers.has(tier);
  }
  // -------------------------------------------------------------------------
  // Private: entity resolution
  // -------------------------------------------------------------------------
  /**
   * Resolve a named entity token (without & and ;).
   * Priority: inputMap > externalMap > baseMap
   * Returns the resolved value tagged with its limit tier.
   *
   * @param {string} name
   * @returns {{ value: string, tier: string }|undefined}
   */
  _resolveName(name) {
    if (name in this._inputMap) return { value: this._inputMap[name], tier: LIMIT_TIER_EXTERNAL };
    if (name in this._externalMap) return { value: this._externalMap[name], tier: LIMIT_TIER_EXTERNAL };
    if (name in this._baseMap) return { value: this._baseMap[name], tier: LIMIT_TIER_BASE };
    return void 0;
  }
  /**
   * Classify a codepoint and return the minimum action level that must be applied.
   * Returns -1 when no minimum is imposed (normal allow path).
   *
   * Ranges checked (in priority order):
   *   1. U+0000            — null, governed by nullNCR (always ≥ remove)
   *   2. U+D800–U+DFFF     — surrogates, always prohibited (min: remove)
   *   3. U+0001–U+001F \ {0x09,0x0A,0x0D}  — XML 1.0 restricted C0 (min: remove)
   *      (skipped in XML 1.1 — C0 controls are allowed when written as NCRs)
   *
   * @param {number} cp  — codepoint
   * @returns {number}   — minimum NCR_LEVEL value, or -1 for no restriction
   */
  _classifyNCR(cp) {
    if (cp === 0) return this._ncrNullLevel;
    if (cp >= 55296 && cp <= 57343) return NCR_LEVEL.remove;
    if (this._ncrXmlVersion === 1) {
      if (cp >= 1 && cp <= 31 && !XML10_ALLOWED_C0.has(cp)) return NCR_LEVEL.remove;
    }
    return -1;
  }
  /**
   * Execute a resolved NCR action.
   *
   * @param {number} action   — NCR_LEVEL value
   * @param {string} token    — raw token (e.g. '#38') for error messages
   * @param {number} cp       — codepoint, used only for error messages
   * @returns {string|undefined}
   *   - decoded character string  → 'allow'
   *   - ''                        → 'remove'
   *   - undefined                 → 'leave' (caller must skip past '&' only)
   *   - throws Error              → 'throw'
   */
  _applyNCRAction(action, token, cp) {
    switch (action) {
      case NCR_LEVEL.allow:
        return String.fromCodePoint(cp);
      case NCR_LEVEL.remove:
        return "";
      case NCR_LEVEL.leave:
        return void 0;
      // signal: keep literal
      case NCR_LEVEL.throw:
        throw new Error(
          `[EntityDecoder] Prohibited numeric character reference &${token}; (U+${cp.toString(16).toUpperCase().padStart(4, "0")})`
        );
      default:
        return String.fromCodePoint(cp);
    }
  }
  /**
   * Full NCR resolution pipeline for a numeric token.
   *
   * Steps:
   *   1. Parse the codepoint (decimal or hex).
   *   2. Validate the raw codepoint range (NaN, <0, >0x10FFFF).
   *   3. If numericAllowed is false and no minimum restriction applies → leave as-is.
   *   4. Classify the codepoint to find the minimum required action level.
   *   5. Resolve effective action = max(onNCR, minimum).
   *   6. Apply and return.
   *
   * @param {string} token  — e.g. '#38', '#x26', '#X26'
   * @returns {string|undefined}
   *   - string (incl. '')  — replacement ('' = remove)
   *   - undefined          — leave original &token; as-is
   */
  _resolveNCR(token) {
    const second = token.charCodeAt(1);
    let cp;
    if (second === 120 || second === 88) {
      cp = parseInt(token.slice(2), 16);
    } else {
      cp = parseInt(token.slice(1), 10);
    }
    if (Number.isNaN(cp) || cp < 0 || cp > 1114111) return void 0;
    const minimum = this._classifyNCR(cp);
    if (!this._numericAllowed && minimum < NCR_LEVEL.remove) return void 0;
    const effective = minimum === -1 ? this._ncrOnLevel : Math.max(this._ncrOnLevel, minimum);
    return this._applyNCRAction(effective, token, cp);
  }
};

// node_modules/fast-xml-parser/src/xmlparser/OptionsBuilder.js
var defaultOnDangerousProperty = (name) => {
  if (DANGEROUS_PROPERTY_NAMES.includes(name)) {
    return "__" + name;
  }
  return name;
};
var defaultOptions2 = {
  preserveOrder: false,
  attributeNamePrefix: "@_",
  attributesGroupName: false,
  textNodeName: "#text",
  ignoreAttributes: true,
  removeNSPrefix: false,
  // remove NS from tag name or attribute name if true
  allowBooleanAttributes: false,
  //a tag can have attributes without any value
  //ignoreRootElement : false,
  parseTagValue: true,
  parseAttributeValue: false,
  trimValues: true,
  //Trim string values of tag and attributes
  cdataPropName: false,
  numberParseOptions: {
    hex: true,
    leadingZeros: true,
    eNotation: true,
    unicode: false
  },
  tagValueProcessor: function(tagName, val) {
    return val;
  },
  attributeValueProcessor: function(attrName, val) {
    return val;
  },
  stopNodes: [],
  //nested tags will not be parsed even for errors
  alwaysCreateTextNode: false,
  isArray: () => false,
  commentPropName: false,
  unpairedTags: [],
  processEntities: true,
  htmlEntities: false,
  entityDecoder: null,
  ignoreDeclaration: false,
  ignorePiTags: false,
  transformTagName: false,
  transformAttributeName: false,
  updateTag: function(tagName, jPath, attrs) {
    return tagName;
  },
  // skipEmptyListItem: false
  captureMetaData: false,
  maxNestedTags: 100,
  strictReservedNames: true,
  jPath: true,
  // if true, pass jPath string to callbacks; if false, pass matcher instance
  onDangerousProperty: defaultOnDangerousProperty
};
function validatePropertyName(propertyName, optionName) {
  if (typeof propertyName !== "string") {
    return;
  }
  const normalized = propertyName.toLowerCase();
  if (DANGEROUS_PROPERTY_NAMES.some((dangerous) => normalized === dangerous.toLowerCase())) {
    throw new Error(
      `[SECURITY] Invalid ${optionName}: "${propertyName}" is a reserved JavaScript keyword that could cause prototype pollution`
    );
  }
  if (criticalProperties.some((dangerous) => normalized === dangerous.toLowerCase())) {
    throw new Error(
      `[SECURITY] Invalid ${optionName}: "${propertyName}" is a reserved JavaScript keyword that could cause prototype pollution`
    );
  }
}
function normalizeProcessEntities(value, htmlEntities) {
  if (typeof value === "boolean") {
    return {
      enabled: value,
      // true or false
      maxEntitySize: 1e4,
      maxExpansionDepth: 1e4,
      maxTotalExpansions: Infinity,
      maxExpandedLength: 1e5,
      maxEntityCount: 1e3,
      allowedTags: null,
      tagFilter: null,
      appliesTo: "all"
    };
  }
  if (typeof value === "object" && value !== null) {
    return {
      enabled: value.enabled !== false,
      maxEntitySize: Math.max(1, value.maxEntitySize ?? 1e4),
      maxExpansionDepth: Math.max(1, value.maxExpansionDepth ?? 1e4),
      maxTotalExpansions: Math.max(1, value.maxTotalExpansions ?? Infinity),
      maxExpandedLength: Math.max(1, value.maxExpandedLength ?? 1e5),
      maxEntityCount: Math.max(1, value.maxEntityCount ?? 1e3),
      allowedTags: value.allowedTags ?? null,
      tagFilter: value.tagFilter ?? null,
      appliesTo: value.appliesTo ?? "all"
    };
  }
  return normalizeProcessEntities(true);
}
var buildOptions = function(options) {
  const built = Object.assign({}, defaultOptions2, options);
  const propertyNameOptions = [
    { value: built.attributeNamePrefix, name: "attributeNamePrefix" },
    { value: built.attributesGroupName, name: "attributesGroupName" },
    { value: built.textNodeName, name: "textNodeName" },
    { value: built.cdataPropName, name: "cdataPropName" },
    { value: built.commentPropName, name: "commentPropName" }
  ];
  for (const { value, name } of propertyNameOptions) {
    if (value) {
      validatePropertyName(value, name);
    }
  }
  if (built.onDangerousProperty === null) {
    built.onDangerousProperty = defaultOnDangerousProperty;
  }
  built.processEntities = normalizeProcessEntities(built.processEntities, built.htmlEntities);
  built.unpairedTagsSet = new Set(built.unpairedTags);
  if (built.stopNodes && Array.isArray(built.stopNodes)) {
    built.stopNodes = built.stopNodes.map((node) => {
      if (typeof node === "string" && node.startsWith("*.")) {
        return ".." + node.substring(2);
      }
      return node;
    });
  }
  return built;
};

// node_modules/fast-xml-parser/src/xmlparser/xmlNode.js
var METADATA_SYMBOL;
if (typeof Symbol !== "function") {
  METADATA_SYMBOL = "@@xmlMetadata";
} else {
  METADATA_SYMBOL = /* @__PURE__ */ Symbol("XML Node Metadata");
}
var XmlNode = class {
  constructor(tagname) {
    this.tagname = tagname;
    this.child = [];
    this[":@"] = /* @__PURE__ */ Object.create(null);
  }
  add(key, val) {
    if (key === "__proto__") key = "#__proto__";
    this.child.push({ [key]: val });
  }
  addChild(node, startIndex) {
    if (node.tagname === "__proto__") node.tagname = "#__proto__";
    if (node[":@"] && Object.keys(node[":@"]).length > 0) {
      this.child.push({ [node.tagname]: node.child, [":@"]: node[":@"] });
    } else {
      this.child.push({ [node.tagname]: node.child });
    }
    this.addStartIndex(startIndex);
  }
  addStartIndex(startIndex) {
    if (startIndex !== void 0) {
      this.child[this.child.length - 1][METADATA_SYMBOL] = { startIndex };
    }
  }
  addEndIndex(endIndex) {
    const lastChild = this.child[this.child.length - 1];
    if (lastChild !== void 0 && lastChild[METADATA_SYMBOL] !== void 0 && lastChild[METADATA_SYMBOL].endIndex === void 0) {
      lastChild[METADATA_SYMBOL].endIndex = endIndex;
    }
  }
  /** symbol used for metadata */
  static getMetaDataSymbol() {
    return METADATA_SYMBOL;
  }
};

// node_modules/xml-naming/src/index.js
var nameStartChar10 = ":A-Za-z_\xC0-\xD6\xD8-\xF6\xF8-\u02FF\u0370-\u037D\u037F-\u0486\u0488-\u1FFF\u200C-\u200D\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF\uF900-\uFDCF\uFDF0-\uFFFD";
var nameChar10 = nameStartChar10 + "\\-\\.\\d\xB7\u0300-\u036F\u203F-\u2040";
var nameStartChar11 = ":A-Za-z_\xC0-\u02FF\u0370-\u037D\u037F-\u0486\u0488-\u1FFF\u200C-\u200D\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF\uF900-\uFDCF\uFDF0-\uFFFD\u{10000}-\u{EFFFF}";
var nameChar11 = nameStartChar11 + "\\-\\.\\d\xB7\u0300-\u036F\u0487\u203F-\u2040";
var XML_WS = "\\x20\\x09\\x0D\\x0A";
var buildRegexes = (startChar, char, flags2 = "") => {
  const ncStart = startChar.replace(":", "");
  const ncChar = char.replace(":", "");
  const ncNamePat = `[${ncStart}][${ncChar}]*`;
  return {
    name: new RegExp(`^[${startChar}][${char}]*$`, flags2),
    ncName: new RegExp(`^${ncNamePat}$`, flags2),
    qName: new RegExp(`^${ncNamePat}(?::${ncNamePat})?$`, flags2),
    nmToken: new RegExp(`^[${char}]+$`, flags2),
    nmTokens: new RegExp(`^[${char}]+(?:[${XML_WS}]+[${char}]+)*$`, flags2)
  };
};
var regexes10 = buildRegexes(nameStartChar10, nameChar10);
var regexes11 = buildRegexes(nameStartChar11, nameChar11, "u");
var nameStartCharAscii = ":A-Za-z_";
var nameCharAscii = nameStartCharAscii + "\\-\\.\\d";
var regexesAscii = buildRegexes(nameStartCharAscii, nameCharAscii);
var getRegexes = (xmlVersion = "1.0", asciiOnly = false) => {
  if (asciiOnly) return regexesAscii;
  return xmlVersion === "1.1" ? regexes11 : regexes10;
};
var qName = (str2, { xmlVersion = "1.0", asciiOnly = false } = {}) => typeof str2 === "string" && getRegexes(xmlVersion, asciiOnly).qName.test(str2);

// node_modules/fast-xml-parser/src/xmlparser/DocTypeReader.js
var DocTypeReader = class {
  constructor(options, xmlVersion) {
    this.suppressValidationErr = !options;
    this.options = options;
    this.xmlVersion = xmlVersion || 1;
  }
  setXmlVersion(xmlVersion = 1) {
    this.xmlVersion = xmlVersion;
  }
  readDocType(xmlData, i) {
    const entities = /* @__PURE__ */ Object.create(null);
    let entityCount = 0;
    if (xmlData[i + 3] === "O" && xmlData[i + 4] === "C" && xmlData[i + 5] === "T" && xmlData[i + 6] === "Y" && xmlData[i + 7] === "P" && xmlData[i + 8] === "E") {
      i = i + 9;
      let angleBracketsCount = 1;
      let hasBody = false, comment = false;
      let quoteChar = null;
      let exp = "";
      for (; i < xmlData.length; i++) {
        if (quoteChar !== null) {
          if (xmlData[i] === quoteChar) quoteChar = null;
          exp += xmlData[i];
          continue;
        }
        if (!hasBody && !comment && (xmlData[i] === '"' || xmlData[i] === "'")) {
          quoteChar = xmlData[i];
          exp += xmlData[i];
          continue;
        }
        if (xmlData[i] === "<" && !comment) {
          if (hasBody && hasSeq(xmlData, "!ENTITY", i)) {
            i += 7;
            let entityName, val;
            [entityName, val, i] = this.readEntityExp(xmlData, i + 1, this.suppressValidationErr);
            if (val.indexOf("&") === -1) {
              if (this.options.enabled !== false && this.options.maxEntityCount != null && entityCount >= this.options.maxEntityCount) {
                throw new Error(
                  `Entity count (${entityCount + 1}) exceeds maximum allowed (${this.options.maxEntityCount})`
                );
              }
              entities[entityName] = val;
              entityCount++;
            }
          } else if (hasBody && hasSeq(xmlData, "!ELEMENT", i)) {
            i += 8;
            const { index } = this.readElementExp(xmlData, i + 1);
            i = index;
          } else if (hasBody && hasSeq(xmlData, "!ATTLIST", i)) {
            i += 8;
          } else if (hasBody && hasSeq(xmlData, "!NOTATION", i)) {
            i += 9;
            const { index } = this.readNotationExp(xmlData, i + 1, this.suppressValidationErr);
            i = index;
          } else if (hasSeq(xmlData, "!--", i)) comment = true;
          else throw new Error(`Invalid DOCTYPE`);
          angleBracketsCount++;
          exp = "";
        } else if (xmlData[i] === ">") {
          if (comment) {
            if (xmlData[i - 1] === "-" && xmlData[i - 2] === "-") {
              comment = false;
              angleBracketsCount--;
            }
          } else {
            angleBracketsCount--;
          }
          if (angleBracketsCount === 0) {
            break;
          }
        } else if (xmlData[i] === "[") {
          hasBody = true;
        } else {
          exp += xmlData[i];
        }
      }
      if (quoteChar !== null || angleBracketsCount !== 0) {
        throw new Error(`Unclosed DOCTYPE`);
      }
    } else {
      throw new Error(`Invalid Tag instead of DOCTYPE`);
    }
    return { entities, i };
  }
  readEntityExp(xmlData, i) {
    i = skipWhitespace(xmlData, i);
    const startIndex = i;
    while (i < xmlData.length && !/\s/.test(xmlData[i]) && xmlData[i] !== '"' && xmlData[i] !== "'") {
      i++;
    }
    let entityName = xmlData.substring(startIndex, i);
    validateEntityName2(entityName, { xmlVersion: this.xmlVersion });
    i = skipWhitespace(xmlData, i);
    if (!this.suppressValidationErr) {
      if (xmlData.substring(i, i + 6).toUpperCase() === "SYSTEM") {
        throw new Error("External entities are not supported");
      } else if (xmlData[i] === "%") {
        throw new Error("Parameter entities are not supported");
      }
    }
    let entityValue = "";
    [i, entityValue] = this.readIdentifierVal(xmlData, i, "entity");
    if (this.options.enabled !== false && this.options.maxEntitySize != null && entityValue.length > this.options.maxEntitySize) {
      throw new Error(
        `Entity "${entityName}" size (${entityValue.length}) exceeds maximum allowed size (${this.options.maxEntitySize})`
      );
    }
    i--;
    return [entityName, entityValue, i];
  }
  readNotationExp(xmlData, i) {
    i = skipWhitespace(xmlData, i);
    const startIndex = i;
    while (i < xmlData.length && !/\s/.test(xmlData[i])) {
      i++;
    }
    let notationName = xmlData.substring(startIndex, i);
    !this.suppressValidationErr && validateEntityName2(notationName, { xmlVersion: this.xmlVersion });
    i = skipWhitespace(xmlData, i);
    const identifierType = xmlData.substring(i, i + 6).toUpperCase();
    if (!this.suppressValidationErr && identifierType !== "SYSTEM" && identifierType !== "PUBLIC") {
      throw new Error(`Expected SYSTEM or PUBLIC, found "${identifierType}"`);
    }
    i += identifierType.length;
    i = skipWhitespace(xmlData, i);
    let publicIdentifier = null;
    let systemIdentifier = null;
    if (identifierType === "PUBLIC") {
      [i, publicIdentifier] = this.readIdentifierVal(xmlData, i, "publicIdentifier");
      i = skipWhitespace(xmlData, i);
      if (xmlData[i] === '"' || xmlData[i] === "'") {
        [i, systemIdentifier] = this.readIdentifierVal(xmlData, i, "systemIdentifier");
      }
    } else if (identifierType === "SYSTEM") {
      [i, systemIdentifier] = this.readIdentifierVal(xmlData, i, "systemIdentifier");
      if (!this.suppressValidationErr && !systemIdentifier) {
        throw new Error("Missing mandatory system identifier for SYSTEM notation");
      }
    }
    return { notationName, publicIdentifier, systemIdentifier, index: --i };
  }
  readIdentifierVal(xmlData, i, type) {
    let identifierVal = "";
    const startChar = xmlData[i];
    if (startChar !== '"' && startChar !== "'") {
      throw new Error(`Expected quoted string, found "${startChar}"`);
    }
    i++;
    const startIndex = i;
    while (i < xmlData.length && xmlData[i] !== startChar) {
      i++;
    }
    identifierVal = xmlData.substring(startIndex, i);
    if (xmlData[i] !== startChar) {
      throw new Error(`Unterminated ${type} value`);
    }
    i++;
    return [i, identifierVal];
  }
  readElementExp(xmlData, i) {
    i = skipWhitespace(xmlData, i);
    const startIndex = i;
    while (i < xmlData.length && !/\s/.test(xmlData[i])) {
      i++;
    }
    let elementName = xmlData.substring(startIndex, i);
    if (!this.suppressValidationErr && !qName(elementName, { xmlVersion: this.xmlVersion })) {
      throw new Error(`Invalid element name: "${elementName}"`);
    }
    i = skipWhitespace(xmlData, i);
    let contentModel = "";
    if (xmlData[i] === "E" && hasSeq(xmlData, "MPTY", i)) i += 4;
    else if (xmlData[i] === "A" && hasSeq(xmlData, "NY", i)) i += 2;
    else if (xmlData[i] === "(") {
      i++;
      const startIndex2 = i;
      while (i < xmlData.length && xmlData[i] !== ")") {
        i++;
      }
      contentModel = xmlData.substring(startIndex2, i);
      if (xmlData[i] !== ")") {
        throw new Error("Unterminated content model");
      }
    } else if (!this.suppressValidationErr) {
      throw new Error(`Invalid Element Expression, found "${xmlData[i]}"`);
    }
    return {
      elementName,
      contentModel: contentModel.trim(),
      index: i
    };
  }
  readAttlistExp(xmlData, i) {
    i = skipWhitespace(xmlData, i);
    let startIndex = i;
    while (i < xmlData.length && !/\s/.test(xmlData[i])) {
      i++;
    }
    let elementName = xmlData.substring(startIndex, i);
    validateEntityName2(elementName, { xmlVersion: this.xmlVersion });
    i = skipWhitespace(xmlData, i);
    startIndex = i;
    while (i < xmlData.length && !/\s/.test(xmlData[i])) {
      i++;
    }
    let attributeName = xmlData.substring(startIndex, i);
    if (!validateEntityName2(attributeName, { xmlVersion: this.xmlVersion })) {
      throw new Error(`Invalid attribute name: "${attributeName}"`);
    }
    i = skipWhitespace(xmlData, i);
    let attributeType = "";
    if (xmlData.substring(i, i + 8).toUpperCase() === "NOTATION") {
      attributeType = "NOTATION";
      i += 8;
      i = skipWhitespace(xmlData, i);
      if (xmlData[i] !== "(") {
        throw new Error(`Expected '(', found "${xmlData[i]}"`);
      }
      i++;
      let allowedNotations = [];
      while (i < xmlData.length && xmlData[i] !== ")") {
        const startIndex2 = i;
        while (i < xmlData.length && xmlData[i] !== "|" && xmlData[i] !== ")") {
          i++;
        }
        let notation = xmlData.substring(startIndex2, i);
        notation = notation.trim();
        if (!validateEntityName2(notation, { xmlVersion: this.xmlVersion })) {
          throw new Error(`Invalid notation name: "${notation}"`);
        }
        allowedNotations.push(notation);
        if (xmlData[i] === "|") {
          i++;
          i = skipWhitespace(xmlData, i);
        }
      }
      if (xmlData[i] !== ")") {
        throw new Error("Unterminated list of notations");
      }
      i++;
      attributeType += " (" + allowedNotations.join("|") + ")";
    } else {
      const startIndex2 = i;
      while (i < xmlData.length && !/\s/.test(xmlData[i])) {
        i++;
      }
      attributeType += xmlData.substring(startIndex2, i);
      const validTypes = ["CDATA", "ID", "IDREF", "IDREFS", "ENTITY", "ENTITIES", "NMTOKEN", "NMTOKENS"];
      if (!this.suppressValidationErr && !validTypes.includes(attributeType.toUpperCase())) {
        throw new Error(`Invalid attribute type: "${attributeType}"`);
      }
    }
    i = skipWhitespace(xmlData, i);
    let defaultValue = "";
    if (xmlData.substring(i, i + 8).toUpperCase() === "#REQUIRED") {
      defaultValue = "#REQUIRED";
      i += 8;
    } else if (xmlData.substring(i, i + 7).toUpperCase() === "#IMPLIED") {
      defaultValue = "#IMPLIED";
      i += 7;
    } else {
      [i, defaultValue] = this.readIdentifierVal(xmlData, i, "ATTLIST");
    }
    return {
      elementName,
      attributeName,
      attributeType,
      defaultValue,
      index: i
    };
  }
};
var skipWhitespace = (data, index) => {
  while (index < data.length && /\s/.test(data[index])) {
    index++;
  }
  return index;
};
function hasSeq(data, seq, i) {
  for (let j = 0; j < seq.length; j++) {
    if (seq[j] !== data[i + j + 1]) return false;
  }
  return true;
}
function validateEntityName2(name, xmlVersion) {
  if (qName(name, { xmlVersion }))
    return name;
  else
    throw new Error(`Invalid entity name ${name}`);
}

// node_modules/anynum/digitTable.js
var SCRIPT_ZEROS = [
  // Basic Latin (ASCII) — included for completeness / pass-through
  48,
  // 0-9
  // Arabic scripts
  1632,
  // Arabic-Indic ٠١٢٣٤٥٦٧٨٩
  1776,
  // Extended Arabic-Indic (Urdu/Persian/Sindhi) ۰۱۲۳
  // Indic scripts
  2406,
  // Devanagari ०१२३४५६७८९
  2534,
  // Bengali ০১২৩৪৫৬৭৮৯
  2662,
  // Gurmukhi ੦੧੨੩੪੫੬੭੮੯
  2790,
  // Gujarati ૦૧૨૩૪૫૬૭૮૯
  2918,
  // Odia ୦୧୨୩୪୫୬୭୮୯
  3046,
  // Tamil ௦௧௨௩௪௫௬௭௮௯
  3174,
  // Telugu ౦౧౨౩౪౫౬౭౮౯
  3302,
  // Kannada ೦೧೨೩೪೫೬೭೮೯
  3430,
  // Malayalam ൦൧൨൩൪൫൬൭൮൯
  3558,
  // Sinhala Archaic ෦෧෨෩෪෫෬෭෮෯
  // Southeast Asian scripts
  3664,
  // Thai ๐๑๒๓๔๕๖๗๘๙
  3792,
  // Lao ໐໑໒໓໔໕໖໗໘໙
  3872,
  // Tibetan ༠༡༢༣༤༥༦༧༨༩
  4160,
  // Myanmar ၀၁၂၃၄၅၆၇၈၉
  4240,
  // Myanmar Shan ႐႑႒႓႔႕႖႗႘႙
  6112,
  // Khmer ០១២៣៤៥៦៧៨៩
  6160,
  // Mongolian ᠐᠑᠒᠓᠔᠕᠖᠗᠘᠙
  6470,
  // Limbu ᥆᥇᥈᥉᥊᥋᥌᥍᥎᥏
  6608,
  // New Tai Lue ᧐᧑᧒᧓᧔᧕᧖᧗᧘᧙
  6784,
  // Tai Tham Hora ᪀᪁᪂᪃᪄᪅᪆᪇᪈᪉
  6800,
  // Tai Tham Tham ᪐᪑᪒᪓᪔᪕᪖᪗᪘᪙
  6992,
  // Balinese ᭐᭑᭒᭓᭔᭕᭖᭗᭘᭙
  7088,
  // Sundanese ᮰᮱᮲᮳᮴᮵᮶᮷᮸᮹
  7232,
  // Lepcha ᱀᱁᱂᱃᱄᱅᱆᱇᱈᱉
  7248,
  // Ol Chiki ᱐᱑᱒᱓᱔᱕᱖᱗᱘᱙
  // Fullwidth (CJK context)
  65296,
  // Fullwidth ０１２３４５６７８９
  // Mathematical digit variants (Unicode math block)
  120782,
  // Mathematical Bold
  120792,
  // Mathematical Double-Struck
  120802,
  // Mathematical Sans-Serif
  120812,
  // Mathematical Sans-Serif Bold
  120822,
  // Mathematical Monospace
  // Other scripts
  66720,
  // Osmanya 𐒠𐒡𐒢𐒣𐒤𐒥𐒦𐒧𐒨𐒩
  68912,
  // Hanifi Rohingya 𐴰𐴱𐴲𐴳𐴴𐴵𐴶𐴷𐴸𐴹
  69734,
  // Brahmi 𑁦𑁧𑁨𑁩𑁪𑁫𑁬𑁭𑁮𑁯
  69872,
  // Sora Sompeng 𑃰𑃱𑃲𑃳𑃴𑃵𑃶𑃷𑃸𑃹
  69942,
  // Chakma 𑄶𑄷𑄸𑄹𑄺𑄻𑄼𑄽𑄾𑄿
  70096,
  // Sharada 𑇐𑇑𑇒𑇓𑇔𑇕𑇖𑇗𑇘𑇙
  70384,
  // Khudawadi 𑋰𑋱𑋲𑋳𑋴𑋵𑋶𑋷𑋸𑋹
  70736,
  // Newa 𑑐𑑑𑑒𑑓𑑔𑑕𑑖𑑗𑑘𑑙
  70864,
  // Tirhuta 𑓐𑓑𑓒𑓓𑓔𑓕𑓖𑓗𑓘𑓙
  71248,
  // Modi 𑙐𑙑𑙒𑙓𑙔𑙕𑙖𑙗𑙘𑙙
  71360,
  // Takri 𑛀𑛁𑛂𑛃𑛄𑛅𑛆𑛇𑛈𑛉
  71472,
  // Ahom 𑜰𑜱𑜲𑜳𑜴𑜵𑜶𑜷𑜸𑜹
  71904,
  // Warang Citi 𑣠𑣡𑣢𑣣𑣤𑣥𑣦𑣧𑣨𑣩
  72016,
  // Dives Akuru 𑥐𑥑𑥒𑥓𑥔𑥕𑥖𑥗𑥘𑥙
  72688,
  // Khitan Small Script 𑯰𑯱𑯲𑯳𑯴𑯵𑯶𑯷𑯸𑯹
  72784,
  // Bhaiksuki 𑱐𑱑𑱒𑱓𑱔𑱕𑱖𑱗𑱘𑱙
  73040,
  // Masaram Gondi 𑵐𑵑𑵒𑵓𑵔𑵕𑵖𑵗𑵘𑵙
  73120,
  // Gunjala Gondi 𑶠𑶡𑶢𑶣𑶤𑶥𑶦𑶧𑶨𑶩
  73552,
  // Kawi 𑽐𑽑𑽒𑽓𑽔𑽕𑽖𑽗𑽘𑽙
  92768,
  // Mro 𖩠𖩡𖩢𖩣𖩤𖩥𖩦𖩧𖩨𖩩
  92864,
  // Tangsa 𖫀𖫁𖫂𖫃𖫄𖫅𖫆𖫇𖫈𖫉
  93008,
  // Pahawh Hmong 𖭐𖭑𖭒𖭓𖭔𖭕𖭖𖭗𖭘𖭙
  123200,
  // Nyiakeng Puachue Hmong 𞅀𞅁𞅂𞅃𞅄𞅅𞅆𞅇𞅈𞅉
  123632,
  // Wancho 𞋰𞋱𞋲𞋳𞋴𞋵𞋶𞋷𞋸𞋹
  124144,
  // Nag Mundari 𞓰𞓱𞓲𞓳𞓴𞓵𞓶𞓷𞓸𞓹
  125264,
  // Adlam 𞥐𞥑𞥒𞥓𞥔𞥕𞥖𞥗𞥘𞥙
  130032
  // Segmented digit symbols 🯰🯱🯲🯳🯴🯵🯶🯷🯸🯹
];
var NOT_DIGIT = 255;
var HIGH_MAP = /* @__PURE__ */ new Map();
var LOW_MAX = 65535;
var LOW_MIN = 1632;
var TABLE_OFFSET = LOW_MIN;
var TABLE_SIZE = LOW_MAX - LOW_MIN + 1;
var TABLE = new Uint8Array(TABLE_SIZE).fill(NOT_DIGIT);
for (const zero of SCRIPT_ZEROS) {
  for (let d = 0; d < 10; d++) {
    const cp = zero + d;
    if (cp <= LOW_MAX) {
      TABLE[cp - TABLE_OFFSET] = d;
    } else {
      HIGH_MAP.set(cp, d);
    }
  }
}

// node_modules/anynum/anynum.js
var CHAR_0 = 48;
var CHAR_9 = 57;
var CHAR_MINUS = 45;
var MINUS_SET = /* @__PURE__ */ new Set([8722, 65293, 65123]);
function anynum(str2) {
  if (typeof str2 !== "string") return str2;
  const len = str2.length;
  if (len === 0) return str2;
  let firstHit = -1;
  for (let i = 0; i < len; i++) {
    const cc = str2.charCodeAt(i);
    if (cc >= CHAR_0 && cc <= CHAR_9 || cc === CHAR_MINUS) continue;
    if (cc < TABLE_OFFSET) {
      if (MINUS_SET.has(cc)) {
        firstHit = i;
        break;
      }
      continue;
    }
    if (cc >= 55296 && cc <= 56319) {
      if (i + 1 < len) {
        const low = str2.charCodeAt(i + 1);
        if (low >= 56320 && low <= 57343) {
          const cp = 65536 + (cc - 55296 << 10) + (low - 56320);
          if (HIGH_MAP.has(cp)) {
            firstHit = i;
            break;
          }
        }
      }
      continue;
    }
    if (TABLE[cc - TABLE_OFFSET] !== NOT_DIGIT || MINUS_SET.has(cc)) {
      firstHit = i;
      break;
    }
  }
  if (firstHit === -1) return str2;
  const chars = [];
  if (firstHit > 0) chars.push(str2.slice(0, firstHit));
  for (let i = firstHit; i < len; i++) {
    const cc = str2.charCodeAt(i);
    if (cc >= CHAR_0 && cc <= CHAR_9 || cc === CHAR_MINUS) {
      chars.push(str2[i]);
      continue;
    }
    if (cc < TABLE_OFFSET) {
      chars.push(MINUS_SET.has(cc) ? "-" : str2[i]);
      continue;
    }
    if (cc >= 55296 && cc <= 56319) {
      if (i + 1 < len) {
        const low = str2.charCodeAt(i + 1);
        if (low >= 56320 && low <= 57343) {
          const cp = 65536 + (cc - 55296 << 10) + (low - 56320);
          const d2 = HIGH_MAP.get(cp);
          if (d2 !== void 0) {
            chars.push(String.fromCharCode(d2 + 48));
            i++;
            continue;
          }
        }
      }
      chars.push(str2[i]);
      continue;
    }
    if (MINUS_SET.has(cc)) {
      chars.push("-");
      continue;
    }
    const d = TABLE[cc - TABLE_OFFSET];
    chars.push(d !== NOT_DIGIT ? String.fromCharCode(d + 48) : str2[i]);
  }
  return chars.join("");
}
var anynum_default = anynum;

// node_modules/strnum/strnum.js
var hexRegex = /^[-+]?0x[a-fA-F0-9]+$/;
var binRegex = /^0b[01]+$/;
var octRegex = /^0o[0-7]+$/;
var numRegex = /^([\-\+])?(0*)([0-9]*(\.[0-9]*)?)$/;
var consider = {
  hex: true,
  binary: false,
  octal: false,
  leadingZeros: true,
  decimalPoint: ".",
  eNotation: true,
  //skipLike: /regex/,
  infinity: "original",
  // "null", "infinity" (Infinity type), "string" ("Infinity" (the string literal))
  unicode: false
};
function toNumber(str2, options = {}) {
  options = Object.assign({}, consider, options);
  if (!str2 || typeof str2 !== "string") return str2;
  let trimmedStr = str2.trim();
  if (trimmedStr.length === 0) return str2;
  else if (options.skipLike !== void 0 && options.skipLike.test(trimmedStr)) return str2;
  else if (trimmedStr === "0") return 0;
  if (options.unicode) {
    trimmedStr = anynum_default(trimmedStr);
    if (trimmedStr === "0") return 0;
  }
  if (options.hex && hexRegex.test(trimmedStr)) {
    return parse_int(trimmedStr, 16);
  } else if (options.binary && binRegex.test(trimmedStr)) {
    return parse_int(trimmedStr, 2);
  } else if (options.octal && octRegex.test(trimmedStr)) {
    return parse_int(trimmedStr, 8);
  } else if (!isFinite(trimmedStr)) {
    const num = Number(trimmedStr);
    if (Number.isNaN(num)) return str2;
    return handleInfinity(str2, num, options);
  } else if (trimmedStr.includes("e") || trimmedStr.includes("E")) {
    return resolveEnotation(str2, trimmedStr, options);
  } else {
    const match = numRegex.exec(trimmedStr);
    if (match) {
      const sign = match[1] || "";
      const leadingZeros = match[2];
      let numTrimmedByZeros = trimZeros(match[3]);
      const decimalAdjacentToLeadingZeros = sign ? (
        // 0., -00., 000.
        trimmedStr[leadingZeros.length + 1] === "."
      ) : trimmedStr[leadingZeros.length] === ".";
      if (!options.leadingZeros && (leadingZeros.length > 1 || leadingZeros.length === 1 && !decimalAdjacentToLeadingZeros)) {
        return str2;
      } else {
        const num = Number(trimmedStr);
        const parsedStr = String(num);
        if (num === 0) return num;
        if (parsedStr.search(/[eE]/) !== -1) {
          if (options.eNotation) return num;
          else return str2;
        } else if (trimmedStr.indexOf(".") !== -1) {
          if (parsedStr === "0") return num;
          else if (parsedStr === numTrimmedByZeros) return num;
          else if (parsedStr === `${sign}${numTrimmedByZeros}`) return num;
          else return str2;
        }
        let n = leadingZeros ? numTrimmedByZeros : trimmedStr;
        if (leadingZeros) {
          return n === parsedStr || sign + n === parsedStr ? num : str2;
        } else {
          return n === parsedStr || n === sign + parsedStr ? num : str2;
        }
      }
    } else {
      return str2;
    }
  }
}
var eNotationRegx = /^([-+])?(0*)(\d*(\.\d*)?[eE][-\+]?\d+)$/;
function resolveEnotation(str2, trimmedStr, options) {
  if (!options.eNotation) return str2;
  const notation = trimmedStr.match(eNotationRegx);
  if (notation) {
    let sign = notation[1] || "";
    const eChar = notation[3].indexOf("e") === -1 ? "E" : "e";
    const leadingZeros = notation[2];
    const eAdjacentToLeadingZeros = sign ? (
      // 0E.
      trimmedStr[leadingZeros.length + 1] === eChar
    ) : trimmedStr[leadingZeros.length] === eChar;
    if (leadingZeros.length > 1 && eAdjacentToLeadingZeros) return str2;
    else if (leadingZeros.length === 1 && (notation[3].startsWith(`.${eChar}`) || notation[3][0] === eChar)) {
      return Number(trimmedStr);
    } else if (leadingZeros.length > 0) {
      if (options.leadingZeros && !eAdjacentToLeadingZeros) {
        return Number(trimmedStr);
      } else return str2;
    } else {
      return Number(trimmedStr);
    }
  } else {
    return str2;
  }
}
function trimZeros(numStr) {
  if (numStr && numStr.indexOf(".") !== -1) {
    let end = numStr.length;
    while (end > 0 && numStr.charCodeAt(end - 1) === 48) end--;
    numStr = numStr.slice(0, end);
    if (numStr === ".") numStr = "0";
    else if (numStr[0] === ".") numStr = "0" + numStr;
    else if (numStr[numStr.length - 1] === ".") numStr = numStr.substring(0, numStr.length - 1);
    return numStr;
  }
  return numStr;
}
function parse_int(numStr, base) {
  const str2 = numStr.trim();
  if (base === 2 || base === 8) numStr = str2.substring(2);
  if (parseInt) return parseInt(numStr, base);
  else if (Number.parseInt) return Number.parseInt(numStr, base);
  else if (window && window.parseInt) return window.parseInt(numStr, base);
  else throw new Error("parseInt, Number.parseInt, window.parseInt are not supported");
}
function handleInfinity(str2, num, options) {
  const isPositive = num === Infinity;
  switch (options.infinity.toLowerCase()) {
    case "null":
      return null;
    case "infinity":
      return num;
    // Return Infinity or -Infinity
    case "string":
      return isPositive ? "Infinity" : "-Infinity";
    case "original":
    default:
      return str2;
  }
}

// node_modules/fast-xml-parser/src/ignoreAttributes.js
function getIgnoreAttributesFn(ignoreAttributes) {
  if (typeof ignoreAttributes === "function") {
    return ignoreAttributes;
  }
  if (Array.isArray(ignoreAttributes)) {
    return (attrName) => {
      for (const pattern of ignoreAttributes) {
        if (typeof pattern === "string" && attrName === pattern) {
          return true;
        }
        if (pattern instanceof RegExp && pattern.test(attrName)) {
          return true;
        }
      }
    };
  }
  return () => false;
}

// node_modules/path-expression-matcher/src/Expression.js
var Expression = class {
  /**
   * Create a new Expression
   * @param {string} pattern - Pattern string (e.g., "root.users.user", "..user[id]")
   * @param {Object} options - Configuration options
   * @param {string} options.separator - Path separator (default: '.')
   */
  constructor(pattern, options = {}, data) {
    this.pattern = pattern;
    this.separator = options.separator || ".";
    this.segments = this._parse(pattern);
    this.data = data;
    this._hasDeepWildcard = this.segments.some((seg) => seg.type === "deep-wildcard");
    this._hasAttributeCondition = this.segments.some((seg) => seg.attrName !== void 0);
    this._hasPositionSelector = this.segments.some((seg) => seg.position !== void 0);
  }
  /**
   * Parse pattern string into segments
   * @private
   * @param {string} pattern - Pattern to parse
   * @returns {Array} Array of segment objects
   */
  _parse(pattern) {
    const segments = [];
    let i = 0;
    let currentPart = "";
    while (i < pattern.length) {
      if (pattern[i] === this.separator) {
        if (i + 1 < pattern.length && pattern[i + 1] === this.separator) {
          if (currentPart.trim()) {
            segments.push(this._parseSegment(currentPart.trim()));
            currentPart = "";
          }
          segments.push({ type: "deep-wildcard" });
          i += 2;
        } else {
          if (currentPart.trim()) {
            segments.push(this._parseSegment(currentPart.trim()));
          }
          currentPart = "";
          i++;
        }
      } else {
        currentPart += pattern[i];
        i++;
      }
    }
    if (currentPart.trim()) {
      segments.push(this._parseSegment(currentPart.trim()));
    }
    return segments;
  }
  /**
   * Parse a single segment
   * @private
   * @param {string} part - Segment string (e.g., "user", "ns::user", "user[id]", "ns::user:first")
   * @returns {Object} Segment object
   */
  _parseSegment(part) {
    const segment = { type: "tag" };
    let bracketContent = null;
    let withoutBrackets = part;
    const bracketMatch = part.match(/^([^\[]+)(\[[^\]]*\])(.*)$/);
    if (bracketMatch) {
      withoutBrackets = bracketMatch[1] + bracketMatch[3];
      if (bracketMatch[2]) {
        const content2 = bracketMatch[2].slice(1, -1);
        if (content2) {
          bracketContent = content2;
        }
      }
    }
    let namespace = void 0;
    let tagAndPosition = withoutBrackets;
    if (withoutBrackets.includes("::")) {
      const nsIndex = withoutBrackets.indexOf("::");
      namespace = withoutBrackets.substring(0, nsIndex).trim();
      tagAndPosition = withoutBrackets.substring(nsIndex + 2).trim();
      if (!namespace) {
        throw new Error(`Invalid namespace in pattern: ${part}`);
      }
    }
    let tag = void 0;
    let positionMatch = null;
    if (tagAndPosition.includes(":")) {
      const colonIndex = tagAndPosition.lastIndexOf(":");
      const tagPart = tagAndPosition.substring(0, colonIndex).trim();
      const posPart = tagAndPosition.substring(colonIndex + 1).trim();
      const isPositionKeyword = ["first", "last", "odd", "even"].includes(posPart) || /^nth\(\d+\)$/.test(posPart);
      if (isPositionKeyword) {
        tag = tagPart;
        positionMatch = posPart;
      } else {
        tag = tagAndPosition;
      }
    } else {
      tag = tagAndPosition;
    }
    if (!tag) {
      throw new Error(`Invalid segment pattern: ${part}`);
    }
    segment.tag = tag;
    if (namespace) {
      segment.namespace = namespace;
    }
    if (bracketContent) {
      if (bracketContent.includes("=")) {
        const eqIndex = bracketContent.indexOf("=");
        segment.attrName = bracketContent.substring(0, eqIndex).trim();
        segment.attrValue = bracketContent.substring(eqIndex + 1).trim();
      } else {
        segment.attrName = bracketContent.trim();
      }
    }
    if (positionMatch) {
      const nthMatch = positionMatch.match(/^nth\((\d+)\)$/);
      if (nthMatch) {
        segment.position = "nth";
        segment.positionValue = parseInt(nthMatch[1], 10);
      } else {
        segment.position = positionMatch;
      }
    }
    return segment;
  }
  /**
   * Get the number of segments
   * @returns {number}
   */
  get length() {
    return this.segments.length;
  }
  /**
   * Check if expression contains deep wildcard
   * @returns {boolean}
   */
  hasDeepWildcard() {
    return this._hasDeepWildcard;
  }
  /**
   * Check if expression has attribute conditions
   * @returns {boolean}
   */
  hasAttributeCondition() {
    return this._hasAttributeCondition;
  }
  /**
   * Check if expression has position selectors
   * @returns {boolean}
   */
  hasPositionSelector() {
    return this._hasPositionSelector;
  }
  /**
   * Get string representation
   * @returns {string}
   */
  toString() {
    return this.pattern;
  }
};

// node_modules/path-expression-matcher/src/ExpressionSet.js
var ExpressionSet = class {
  constructor() {
    this._byDepthAndTag = /* @__PURE__ */ new Map();
    this._wildcardByDepth = /* @__PURE__ */ new Map();
    this._deepWildcards = [];
    this._deepByTerminalTag = /* @__PURE__ */ new Map();
    this._patterns = /* @__PURE__ */ new Set();
    this._sealed = false;
  }
  /**
   * Add an Expression to the set.
   * Duplicate patterns (same pattern string) are silently ignored.
   *
   * @param {import('./Expression.js').default} expression - A pre-constructed Expression instance
   * @returns {this} for chaining
   * @throws {TypeError} if called after seal()
   *
   * @example
   * set.add(new Expression('root.users.user'));
   * set.add(new Expression('..script'));
   */
  add(expression) {
    if (this._sealed) {
      throw new TypeError(
        "ExpressionSet is sealed. Create a new ExpressionSet to add more expressions."
      );
    }
    if (this._patterns.has(expression.pattern)) return this;
    this._patterns.add(expression.pattern);
    if (expression.hasDeepWildcard()) {
      const lastSeg2 = expression.segments[expression.segments.length - 1];
      if (lastSeg2 && lastSeg2.type !== "deep-wildcard" && lastSeg2.tag !== "*") {
        const tag2 = lastSeg2.tag;
        if (!this._deepByTerminalTag.has(tag2)) this._deepByTerminalTag.set(tag2, []);
        this._deepByTerminalTag.get(tag2).push(expression);
      } else {
        this._deepWildcards.push(expression);
      }
      return this;
    }
    const depth = expression.length;
    const lastSeg = expression.segments[expression.segments.length - 1];
    const tag = lastSeg?.tag;
    if (!tag || tag === "*") {
      if (!this._wildcardByDepth.has(depth)) this._wildcardByDepth.set(depth, []);
      this._wildcardByDepth.get(depth).push(expression);
    } else {
      const key = `${depth}:${tag}`;
      if (!this._byDepthAndTag.has(key)) this._byDepthAndTag.set(key, []);
      this._byDepthAndTag.get(key).push(expression);
    }
    return this;
  }
  /**
   * Add multiple expressions at once.
   *
   * @param {import('./Expression.js').default[]} expressions - Array of Expression instances
   * @returns {this} for chaining
   *
   * @example
   * set.addAll([
   *   new Expression('root.users.user'),
   *   new Expression('root.config.setting'),
   * ]);
   */
  addAll(expressions) {
    for (const expr of expressions) this.add(expr);
    return this;
  }
  /**
   * Check whether a pattern string is already present in the set.
   *
   * @param {import('./Expression.js').default} expression
   * @returns {boolean}
   */
  has(expression) {
    return this._patterns.has(expression.pattern);
  }
  /**
   * Number of expressions in the set.
   * @type {number}
   */
  get size() {
    return this._patterns.size;
  }
  /**
   * Seal the set against further modifications.
   * Useful to prevent accidental mutations after config is built.
   * Calling add() or addAll() on a sealed set throws a TypeError.
   *
   * @returns {this}
   */
  seal() {
    this._sealed = true;
    return this;
  }
  /**
   * Whether the set has been sealed.
   * @type {boolean}
   */
  get isSealed() {
    return this._sealed;
  }
  /**
   * Test whether the matcher's current path matches any expression in the set.
   *
   * Evaluation order (cheapest → most expensive):
   *  1. Exact depth + tag bucket  — O(1) lookup, typically 0–2 expressions
   *  2. Depth-only wildcard bucket — O(1) lookup, rare
   *  3. Deep-wildcard list         — always checked, but usually small
   *
   * @param {import('./Matcher.js').default} matcher - Matcher instance (or readOnly view)
   * @returns {boolean} true if any expression matches the current path
   *
   * @example
   * if (stopNodes.matchesAny(matcher)) {
   *   // handle stop node
   * }
   */
  matchesAny(matcher) {
    return this.findMatch(matcher) !== null;
  }
  /**
  * Find and return the first Expression that matches the matcher's current path.
  *
  * Uses the same evaluation order as matchesAny (cheapest → most expensive):
  *  1. Exact depth + tag bucket
  *  2. Depth-only wildcard bucket
  *  3. Deep-wildcard list
  *
  * @param {import('./Matcher.js').default} matcher - Matcher instance (or readOnly view)
  * @returns {import('./Expression.js').default | null} the first matching Expression, or null
  *
  * @example
  * const expr = stopNodes.findMatch(matcher);
  * if (expr) {
  *   // access expr.config, expr.pattern, etc.
  * }
  */
  findMatch(matcher) {
    const depth = matcher.getDepth();
    const tag = matcher.getCurrentTag();
    const exactKey = `${depth}:${tag}`;
    const exactBucket = this._byDepthAndTag.get(exactKey);
    if (exactBucket) {
      for (let i = 0; i < exactBucket.length; i++) {
        if (matcher.matches(exactBucket[i])) return exactBucket[i];
      }
    }
    const wildcardBucket = this._wildcardByDepth.get(depth);
    if (wildcardBucket) {
      for (let i = 0; i < wildcardBucket.length; i++) {
        if (matcher.matches(wildcardBucket[i])) return wildcardBucket[i];
      }
    }
    const deepBucket = this._deepByTerminalTag.get(tag);
    if (deepBucket) {
      for (let i = 0; i < deepBucket.length; i++) {
        if (matcher.matches(deepBucket[i])) return deepBucket[i];
      }
    }
    for (let i = 0; i < this._deepWildcards.length; i++) {
      if (matcher.matches(this._deepWildcards[i])) return this._deepWildcards[i];
    }
    return null;
  }
};

// node_modules/path-expression-matcher/src/Matcher.js
var MatcherView = class {
  /**
   * @param {Matcher} matcher - The parent Matcher instance to read from.
   */
  constructor(matcher) {
    this._matcher = matcher;
  }
  /**
   * Get the path separator used by the parent matcher.
   * @returns {string}
   */
  get separator() {
    return this._matcher.separator;
  }
  /**
   * Get current tag name.
   * @returns {string|undefined}
   */
  getCurrentTag() {
    const path6 = this._matcher.path;
    return path6.length > 0 ? path6[path6.length - 1].tag : void 0;
  }
  /**
   * Get current namespace.
   * @returns {string|undefined}
   */
  getCurrentNamespace() {
    const path6 = this._matcher.path;
    return path6.length > 0 ? path6[path6.length - 1].namespace : void 0;
  }
  /**
   * Get current node's attribute value.
   * @param {string} attrName
   * @returns {*}
   */
  getAttrValue(attrName) {
    const path6 = this._matcher.path;
    if (path6.length === 0) return void 0;
    return path6[path6.length - 1].values?.[attrName];
  }
  /**
   * Check if current node has an attribute.
   * @param {string} attrName
   * @returns {boolean}
   */
  hasAttr(attrName) {
    const path6 = this._matcher.path;
    if (path6.length === 0) return false;
    const current = path6[path6.length - 1];
    return current.values !== void 0 && attrName in current.values;
  }
  /**
   * Get the value of a "kept" attribute from the nearest ancestor (or
   * current node) that declared it via `push(tag, attrs, ns, { keep: [...] })`.
   * @param {string} attrName
   * @returns {*}
   */
  getAnyParentAttr(attrName) {
    return this._matcher.getAnyParentAttr(attrName);
  }
  /**
   * Check whether any ancestor (or the current node) kept the given
   * attribute via `push(tag, attrs, ns, { keep: [...] })`.
   * @param {string} attrName
   * @returns {boolean}
   */
  hasAnyParentAttr(attrName) {
    return this._matcher.hasAnyParentAttr(attrName);
  }
  /**
   * Get current node's sibling position (child index in parent).
   * @returns {number}
   */
  getPosition() {
    const path6 = this._matcher.path;
    if (path6.length === 0) return -1;
    return path6[path6.length - 1].position ?? 0;
  }
  /**
   * Get current node's repeat counter (occurrence count of this tag name).
   * @returns {number}
   */
  getCounter() {
    const path6 = this._matcher.path;
    if (path6.length === 0) return -1;
    return path6[path6.length - 1].counter ?? 0;
  }
  /**
   * Get current node's sibling index (alias for getPosition).
   * @returns {number}
   * @deprecated Use getPosition() or getCounter() instead
   */
  getIndex() {
    return this.getPosition();
  }
  /**
   * Get current path depth.
   * @returns {number}
   */
  getDepth() {
    return this._matcher.path.length;
  }
  /**
   * Get path as string.
   * @param {string} [separator] - Optional separator (uses default if not provided)
   * @param {boolean} [includeNamespace=true]
   * @returns {string}
   */
  toString(separator, includeNamespace = true) {
    return this._matcher.toString(separator, includeNamespace);
  }
  /**
   * Get path as array of tag names.
   * @returns {string[]}
   */
  toArray() {
    return this._matcher.path.map((n) => n.tag);
  }
  /**
   * Match current path against an Expression.
   * @param {Expression} expression
   * @returns {boolean}
   */
  matches(expression) {
    return this._matcher.matches(expression);
  }
  /**
   * Match any expression in the given set against the current path.
   * @param {ExpressionSet} exprSet
   * @returns {boolean}
   */
  matchesAny(exprSet) {
    return exprSet.matchesAny(this._matcher);
  }
};
var Matcher = class {
  /**
   * Create a new Matcher.
   * @param {Object} [options={}]
   * @param {string} [options.separator='.'] - Default path separator
   */
  constructor(options = {}) {
    this.separator = options.separator || ".";
    this.path = [];
    this.siblingStacks = [];
    this._pathStringCache = null;
    this._view = new MatcherView(this);
    this._keptAttrs = [];
  }
  /**
   * Push a new tag onto the path.
   * @param {string} tagName
   * @param {Object|null} [attrValues=null]
   * @param {string|null} [namespace=null]
   * @param {Object|null} [options=null]
   * @param {string[]} [options.keep] - Names of attributes (from attrValues)
   */
  push(tagName, attrValues = null, namespace = null, options = null) {
    this._pathStringCache = null;
    if (this.path.length > 0) {
      this.path[this.path.length - 1].values = void 0;
    }
    const currentLevel = this.path.length;
    let level = this.siblingStacks[currentLevel];
    if (!level) {
      level = { counts: /* @__PURE__ */ new Map(), total: 0 };
      this.siblingStacks[currentLevel] = level;
    }
    const siblingKey = namespace ? `${namespace}:${tagName}` : tagName;
    const counter = level.counts.get(siblingKey) || 0;
    const position = level.total;
    level.counts.set(siblingKey, counter + 1);
    level.total++;
    const node = {
      tag: tagName,
      position,
      counter
    };
    if (namespace !== null && namespace !== void 0) {
      node.namespace = namespace;
    }
    if (attrValues !== null && attrValues !== void 0) {
      node.values = attrValues;
    }
    this.path.push(node);
    const depth = this.path.length;
    const keep = options !== null ? options.keep : null;
    if (keep !== null && keep !== void 0 && keep.length > 0 && attrValues) {
      for (let i = 0; i < keep.length; i++) {
        const name = keep[i];
        if (attrValues[name] !== void 0) {
          this._keptAttrs.push({ depth, name, value: attrValues[name] });
        }
      }
    }
  }
  /**
   * Pop the last tag from the path.
   * @returns {Object|undefined} The popped node
   */
  pop() {
    if (this.path.length === 0) return void 0;
    this._pathStringCache = null;
    const node = this.path.pop();
    if (this.siblingStacks.length > this.path.length + 1) {
      this.siblingStacks.length = this.path.length + 1;
    }
    const poppedDepth = this.path.length + 1;
    while (this._keptAttrs.length > 0 && this._keptAttrs[this._keptAttrs.length - 1].depth >= poppedDepth) {
      this._keptAttrs.pop();
    }
    return node;
  }
  /**
   * Update current node's attribute values.
   * Useful when attributes are parsed after push.
   * @param {Object} attrValues
   */
  updateCurrent(attrValues) {
    if (this.path.length > 0) {
      const current = this.path[this.path.length - 1];
      if (attrValues !== null && attrValues !== void 0) {
        current.values = attrValues;
      }
    }
  }
  /**
   * Get current tag name.
   * @returns {string|undefined}
   */
  getCurrentTag() {
    return this.path.length > 0 ? this.path[this.path.length - 1].tag : void 0;
  }
  /**
   * Get current namespace.
   * @returns {string|undefined}
   */
  getCurrentNamespace() {
    return this.path.length > 0 ? this.path[this.path.length - 1].namespace : void 0;
  }
  /**
   * Get current node's attribute value.
   * @param {string} attrName
   * @returns {*}
   */
  getAttrValue(attrName) {
    if (this.path.length === 0) return void 0;
    return this.path[this.path.length - 1].values?.[attrName];
  }
  /**
   * Check if current node has an attribute.
   * @param {string} attrName
   * @returns {boolean}
   */
  hasAttr(attrName) {
    if (this.path.length === 0) return false;
    const current = this.path[this.path.length - 1];
    return current.values !== void 0 && attrName in current.values;
  }
  /**
   * Get the value of a "kept" attribute from the nearest ancestor (or
   * current node) that declared it via `push(tag, attrs, ns, { keep: [...] })`.
   * Unlike getAttrValue(), this works regardless of how deep the path has
   * gone since the attribute was pushed — but only for attribute names that
   * were explicitly marked with `keep` at push time. Cost is proportional to
   * the number of currently-kept attributes (typically 0-3), not path depth.
   * @param {string} attrName
   * @returns {*} the value, or undefined if no ancestor kept this attribute
   */
  getAnyParentAttr(attrName) {
    const kept = this._keptAttrs;
    for (let i = kept.length - 1; i >= 0; i--) {
      if (kept[i].name === attrName) return kept[i].value;
    }
    return void 0;
  }
  /**
   * Check whether any ancestor (or the current node) kept the given
   * attribute via `push(tag, attrs, ns, { keep: [...] })`.
   * @param {string} attrName
   * @returns {boolean}
   */
  hasAnyParentAttr(attrName) {
    const kept = this._keptAttrs;
    for (let i = kept.length - 1; i >= 0; i--) {
      if (kept[i].name === attrName) return true;
    }
    return false;
  }
  /**
   * Get current node's sibling position (child index in parent).
   * @returns {number}
   */
  getPosition() {
    if (this.path.length === 0) return -1;
    return this.path[this.path.length - 1].position ?? 0;
  }
  /**
   * Get current node's repeat counter (occurrence count of this tag name).
   * @returns {number}
   */
  getCounter() {
    if (this.path.length === 0) return -1;
    return this.path[this.path.length - 1].counter ?? 0;
  }
  /**
   * Get current node's sibling index (alias for getPosition).
   * @returns {number}
   * @deprecated Use getPosition() or getCounter() instead
   */
  getIndex() {
    return this.getPosition();
  }
  /**
   * Get current path depth.
   * @returns {number}
   */
  getDepth() {
    return this.path.length;
  }
  /**
   * Get path as string.
   * @param {string} [separator] - Optional separator (uses default if not provided)
   * @param {boolean} [includeNamespace=true]
   * @returns {string}
   */
  toString(separator, includeNamespace = true) {
    const sep2 = separator || this.separator;
    const isDefault = sep2 === this.separator && includeNamespace === true;
    if (isDefault) {
      if (this._pathStringCache !== null) {
        return this._pathStringCache;
      }
      const result = this.path.map(
        (n) => n.namespace ? `${n.namespace}:${n.tag}` : n.tag
      ).join(sep2);
      this._pathStringCache = result;
      return result;
    }
    return this.path.map(
      (n) => includeNamespace && n.namespace ? `${n.namespace}:${n.tag}` : n.tag
    ).join(sep2);
  }
  /**
   * Get path as array of tag names.
   * @returns {string[]}
   */
  toArray() {
    return this.path.map((n) => n.tag);
  }
  /**
   * Reset the path to empty.
   */
  reset() {
    this._pathStringCache = null;
    this.path = [];
    this.siblingStacks = [];
    this._keptAttrs = [];
  }
  /**
   * Match current path against an Expression.
   * @param {Expression} expression
   * @returns {boolean}
   */
  matches(expression) {
    const segments = expression.segments;
    if (segments.length === 0) {
      return false;
    }
    if (expression.hasDeepWildcard()) {
      return this._matchWithDeepWildcard(segments);
    }
    return this._matchSimple(segments);
  }
  /**
   * @private
   */
  _matchSimple(segments) {
    if (this.path.length !== segments.length) {
      return false;
    }
    for (let i = 0; i < segments.length; i++) {
      if (!this._matchSegment(segments[i], this.path[i], i === this.path.length - 1)) {
        return false;
      }
    }
    return true;
  }
  /**
   * @private
   */
  _matchWithDeepWildcard(segments) {
    let pathIdx = this.path.length - 1;
    let segIdx = segments.length - 1;
    while (segIdx >= 0 && pathIdx >= 0) {
      const segment = segments[segIdx];
      if (segment.type === "deep-wildcard") {
        segIdx--;
        if (segIdx < 0) {
          return true;
        }
        const nextSeg = segments[segIdx];
        let found = false;
        for (let i = pathIdx; i >= 0; i--) {
          if (this._matchSegment(nextSeg, this.path[i], i === this.path.length - 1)) {
            pathIdx = i - 1;
            segIdx--;
            found = true;
            break;
          }
        }
        if (!found) {
          return false;
        }
      } else {
        if (!this._matchSegment(segment, this.path[pathIdx], pathIdx === this.path.length - 1)) {
          return false;
        }
        pathIdx--;
        segIdx--;
      }
    }
    return segIdx < 0;
  }
  /**
   * @private
   */
  _matchSegment(segment, node, isCurrentNode) {
    if (segment.tag !== "*" && segment.tag !== node.tag) {
      return false;
    }
    if (segment.namespace !== void 0) {
      if (segment.namespace !== "*" && segment.namespace !== node.namespace) {
        return false;
      }
    }
    if (segment.attrName !== void 0) {
      if (!isCurrentNode) {
        return false;
      }
      if (!node.values || !(segment.attrName in node.values)) {
        return false;
      }
      if (segment.attrValue !== void 0) {
        if (String(node.values[segment.attrName]) !== String(segment.attrValue)) {
          return false;
        }
      }
    }
    if (segment.position !== void 0) {
      if (!isCurrentNode) {
        return false;
      }
      const counter = node.counter ?? 0;
      if (segment.position === "first" && counter !== 0) {
        return false;
      } else if (segment.position === "odd" && counter % 2 !== 1) {
        return false;
      } else if (segment.position === "even" && counter % 2 !== 0) {
        return false;
      } else if (segment.position === "nth" && counter !== segment.positionValue) {
        return false;
      }
    }
    return true;
  }
  /**
   * Match any expression in the given set against the current path.
   * @param {ExpressionSet} exprSet
   * @returns {boolean}
   */
  matchesAny(exprSet) {
    return exprSet.matchesAny(this);
  }
  /**
   * Create a snapshot of current state.
   * @returns {Object}
   */
  snapshot() {
    return {
      path: this.path.map((node) => ({ ...node })),
      siblingStacks: this.siblingStacks.map((level) => level ? { counts: new Map(level.counts), total: level.total } : level),
      keptAttrs: this._keptAttrs.map((entry) => ({ ...entry }))
    };
  }
  /**
   * Restore state from snapshot.
   * @param {Object} snapshot
   */
  restore(snapshot) {
    this._pathStringCache = null;
    this.path = snapshot.path.map((node) => ({ ...node }));
    this.siblingStacks = snapshot.siblingStacks.map((level) => level ? { counts: new Map(level.counts), total: level.total } : level);
    this._keptAttrs = (snapshot.keptAttrs || []).map((entry) => ({ ...entry }));
  }
  /**
   * Return the read-only {@link MatcherView} for this matcher.
   *
   * The same instance is returned on every call — no allocation occurs.
   * It always reflects the current parser state and is safe to pass to
   * user callbacks without risk of accidental mutation.
   *
   * @returns {MatcherView}
   *
   * @example
   * const view = matcher.readOnly();
   * // pass view to callbacks — it stays in sync automatically
   * view.matches(expr);       // ✓
   * view.getCurrentTag();     // ✓
   * // view.push(...)         // ✗ method does not exist — caught by TypeScript
   */
  readOnly() {
    return this._view;
  }
};

// node_modules/is-unsafe/src/contexts/html.js
var HTML_PATTERNS = [
  {
    id: "html-script-open",
    description: "<script opening tag",
    pattern: /<script[\s>/]/i
  },
  {
    id: "html-script-close",
    description: "</script closing tag",
    pattern: /<\/script[\s>]/i
  },
  {
    id: "html-javascript-protocol",
    description: "javascript: URI scheme (with optional whitespace/encoding)",
    // Handles j&#x61;vascript:, j\u0061vascript:, and whitespace variants
    pattern: /j[\t\n\r ]*a[\t\n\r ]*v[\t\n\r ]*a[\t\n\r ]*s[\t\n\r ]*c[\t\n\r ]*r[\t\n\r ]*i[\t\n\r ]*p[\t\n\r ]*t[\t\n\r ]*:/i
  },
  {
    id: "html-vbscript-protocol",
    description: "vbscript: URI scheme",
    pattern: /vbscript[\t\n\r ]*:/i
  },
  {
    id: "html-data-html",
    description: "data:text/html URI \u2014 can execute scripts in browsers",
    pattern: /data[\t\n\r ]*:[\t\n\r ]*text\/html/i
  },
  {
    id: "html-data-xhtml",
    description: "data:application/xhtml+xml URI",
    pattern: /data[\t\n\r ]*:[\t\n\r ]*application\/xhtml/i
  },
  {
    id: "html-data-svg",
    description: "data:image/svg+xml URI \u2014 can execute scripts",
    pattern: /data[\t\n\r ]*:[\t\n\r ]*image\/svg\+xml/i
  },
  {
    id: "html-inline-event-handler",
    description: "Inline event handler attributes: onclick=, onerror=, onload=, etc.",
    // \bon ensures we match a word boundary so "phonetic=" is not caught
    pattern: /\bon\w{1,30}\s*=/i
  },
  {
    id: "html-entity-obfuscated-script",
    description: "HTML-entity-encoded <script (e.g. &#x3C;script or &lt;script)",
    // Entities include optional trailing semicolon: &#x3C; or &#x3C (both valid in HTML5)
    pattern: /(?:&#x0*3[Cc];?|&#0*60;?|&lt;)\s*script/i
  },
  {
    id: "html-entity-obfuscated-javascript",
    description: 'HTML-entity-encoded javascript: (partial \u2014 catches common &#106; or &#x6a; for "j")',
    pattern: /(?:&#x0*6[Aa];?|&#0*106;?)\s*(?:&#x0*61;?|a)[\s\S]{0,80}script\s*:/i
  },
  {
    id: "html-style-expression",
    description: "CSS expression() \u2014 IE-era code execution in style attributes",
    pattern: /style[\s\S]{0,20}expression\s*\(/i
  },
  {
    id: "html-object-embed",
    description: "<object or <embed tags that can load active content",
    pattern: /<(?:object|embed)[\s>/]/i
  },
  {
    id: "html-base-tag",
    description: "<base href= \u2014 can hijack all relative URLs on a page",
    pattern: /<base[\s>]/i
  },
  {
    id: "html-meta-refresh",
    description: '<meta http-equiv="refresh" \u2014 can redirect users',
    pattern: /<meta[\s\S]{0,40}http-equiv[\s\S]{0,20}refresh/i
  },
  {
    id: "html-srcdoc",
    description: "srcdoc= attribute on iframes \u2014 embeds HTML that can run scripts",
    pattern: /srcdoc\s*=/i
  },
  {
    id: "html-iframe",
    description: "<iframe tag",
    pattern: /<iframe[\s>/]/i
  },
  {
    id: "html-form",
    description: "<form tag \u2014 can be used for phishing / credential harvesting injection",
    pattern: /<form[\s>/]/i
  }
];
var html_default = HTML_PATTERNS;

// node_modules/is-unsafe/src/contexts/xml.js
var XML_PATTERNS = [
  {
    id: "xml-cdata-injection",
    description: "CDATA section injection: <![CDATA[ breaks out of text node context",
    pattern: /<!\[CDATA\[/i
  },
  {
    id: "xml-cdata-close",
    description: "CDATA close sequence: ]]> can terminate an enclosing CDATA section",
    pattern: /\]\]>/
  },
  {
    id: "xml-processing-instruction",
    description: "XML processing instruction: <?xml-stylesheet or <?php etc.",
    pattern: /<\?(?:xml[\- ]|php|asp)/i
  },
  {
    id: "xml-doctype-injection",
    description: "DOCTYPE declaration embedded in content \u2014 can define entities",
    // Match <!DOCTYPE followed by end-of-string, whitespace, or [ (internal subset)
    pattern: /<!DOCTYPE(?:[\s[]|$)/i
  },
  {
    id: "xml-entity-system",
    description: "SYSTEM keyword \u2014 used in external entity declarations (XXE)",
    pattern: /\bSYSTEM\s+["']/i
  },
  {
    id: "xml-entity-public",
    description: "PUBLIC keyword \u2014 used in external entity declarations (XXE)",
    pattern: /\bPUBLIC\s+["']/i
  },
  {
    id: "xml-entity-declaration",
    description: "<!ENTITY declaration \u2014 defines entities, potential XXE or entity expansion",
    pattern: /<!ENTITY[\s%]/i
  },
  {
    id: "xml-billion-laughs",
    description: "Entity reference chaining / billion laughs: repeated &eX; style references",
    // Heuristic: 3+ consecutive entity refs suggests expansion attack
    pattern: /(?:&\w{1,20};){3,}/
  },
  {
    id: "xml-namespace-confusion",
    description: "xmlns: attribute injection \u2014 can redefine namespaces to confuse parsers",
    // pattern: /\bxmlns\s*(?::\w{1,40})?\s*=/i,
    pattern: /\bxmlns(?::\w{1,40})?\s*=/i
  },
  {
    id: "xml-comment-injection",
    description: "<!-- comment injection \u2014 can hide content from some parsers",
    pattern: /<!--/
  },
  {
    id: "xml-comment-close",
    description: "--> closes an enclosing XML comment",
    pattern: /-->/
  },
  {
    id: "xml-pi-close",
    description: "?> closes an enclosing processing instruction",
    pattern: /\?>/
  }
];
var xml_default = XML_PATTERNS;

// node_modules/is-unsafe/src/contexts/svg.js
var SVG_PATTERNS = [
  {
    id: "svg-script-element",
    description: "<script element inside SVG executes JavaScript",
    pattern: /<script[\s>/]/i
  },
  {
    id: "svg-xlink-href-javascript",
    description: "xlink:href with javascript: \u2014 classic SVG XSS via <a> or <use>",
    pattern: /xlink\s*:\s*href\s*=\s*["']?\s*javascript\s*:/i
  },
  {
    id: "svg-href-javascript",
    description: "href= with javascript: in SVG context (<a>, <animate>, etc.)",
    pattern: /href\s*=\s*["']?\s*javascript\s*:/i
  },
  {
    id: "svg-foreignobject",
    description: "<foreignObject embeds HTML inside SVG \u2014 can execute scripts",
    pattern: /<foreignObject[\s>/]/i
  },
  {
    id: "svg-use-external",
    description: "<use xlink:href or href pointing to external resource (non-fragment URL)",
    // Match <use with href= where the value starts with a non-# character (external URL)
    // [\"'][^#] catches quoted values not starting with #; [^\"'#\s>] catches unquoted
    pattern: /<use[\s\S]{0,60}(?:xlink\s*:\s*)?href\s*=\s*(?:["'][^#]|[^"'#\s>])/i
  },
  {
    id: "svg-animate-href",
    description: '<animate attributeName="href" \u2014 can dynamically change href to javascript:',
    pattern: /<animate[\s\S]{0,80}attributeName\s*=\s*["'][\s]*href["']/i
  },
  {
    id: "svg-animate-xlinkhref",
    description: '<animate attributeName="xlink:href"',
    pattern: /<animate[\s\S]{0,80}attributeName\s*=\s*["'][\s]*xlink\s*:\s*href["']/i
  },
  {
    id: "svg-set-javascript",
    description: '<set to="javascript:..." \u2014 sets an attribute to a javascript: URI',
    pattern: /<set[\s\S]{0,80}to\s*=\s*["']?\s*javascript\s*:/i
  },
  {
    id: "svg-event-handler",
    description: "SVG-specific event handler attributes: onload=, onerror=, onactivate=, etc.",
    pattern: /\bon(?:load|error|activate|begin|end|repeat|focus|blur|click|mouse\w{1,20}|key\w{1,20})\s*=/i
  },
  {
    id: "svg-handler-generic",
    description: "Generic on* handler catch-all for SVG attributes",
    pattern: /\bon\w{1,30}\s*=/i
  },
  {
    id: "svg-filter-feimage",
    description: "<feImage href= \u2014 filter primitive that can load external resources",
    pattern: /<feImage[\s\S]{0,80}(?:xlink\s*:\s*)?href\s*=/i
  },
  {
    id: "svg-image-external",
    description: "<image xlink:href with http/https or javascript protocol",
    pattern: /<image[\s\S]{0,80}(?:xlink\s*:\s*)?href\s*=\s*["']?\s*(?:https?|javascript)\s*:/i
  },
  {
    id: "svg-style-javascript",
    description: "style= attribute containing javascript: (e.g. background:url(javascript:...))",
    pattern: /style\s*=[\s\S]{0,60}javascript\s*:/i
  }
];
var svg_default = SVG_PATTERNS;

// node_modules/is-unsafe/src/contexts/sql.js
var SQL_PATTERNS = [
  {
    id: "sql-block-comment-open",
    description: "SQL block comment open: /* ... */ \u2014 unusual in legitimate user text",
    pattern: /\/\*/
  },
  {
    id: "sql-union-select",
    description: "UNION SELECT \u2014 most common SQL injection aggregation attack",
    pattern: /\bUNION\s{1,20}(?:ALL\s{1,20})?SELECT\b/i
  },
  {
    id: "sql-drop-table",
    description: "DROP TABLE \u2014 destructive DDL injection",
    pattern: /\bDROP\s{1,20}TABLE\b/i
  },
  {
    id: "sql-drop-database",
    description: "DROP DATABASE \u2014 destructive DDL injection",
    pattern: /\bDROP\s{1,20}DATABASE\b/i
  },
  {
    id: "sql-insert-into",
    description: "INSERT INTO \u2014 data injection",
    pattern: /\bINSERT\s{1,20}INTO\b/i
  },
  {
    id: "sql-delete-from",
    description: "DELETE FROM \u2014 data deletion injection",
    pattern: /\bDELETE\s{1,20}FROM\b/i
  },
  {
    id: "sql-update-set",
    description: "UPDATE ... SET \u2014 data modification injection",
    // Allows arbitrary content between UPDATE and SET (table name, alias, etc.)
    pattern: /\bUPDATE\b[\s\S]{1,60}\bSET\b/i
  },
  {
    id: "sql-exec-xp",
    description: "EXEC xp_ \u2014 MSSQL extended stored procedure execution",
    pattern: /\bEXEC(?:UTE)?\s{1,20}xp_/i
  },
  {
    id: "sql-tautology-string",
    description: `Classic string tautology: ' OR '1'='1 or " OR "1"="1"`,
    // Last quote is optional — injection may truncate it: ' OR '1'='1--
    pattern: /'\s{0,10}OR\s{0,10}'[^']{0,20}'\s*=\s*'[^']{0,20}/i
  },
  {
    id: "sql-tautology-numeric",
    description: "Numeric tautology: OR 1=1",
    pattern: /\bOR\s{1,10}1\s*=\s*1\b/i
  },
  {
    id: "sql-always-true-zero",
    description: "Numeric tautology: OR 0=0",
    pattern: /\bOR\s{1,10}0\s*=\s*0\b/i
  },
  {
    id: "sql-sleep-benchmark",
    description: "Time-based blind injection: SLEEP() or BENCHMARK()",
    pattern: /\b(?:SLEEP|BENCHMARK)\s*\(/i
  },
  {
    id: "sql-waitfor-delay",
    description: "MSSQL time-based blind injection: WAITFOR DELAY",
    pattern: /\bWAITFOR\s{1,20}DELAY\b/i
  },
  {
    id: "sql-char-function",
    description: "CHAR() function \u2014 used to obfuscate injected strings",
    pattern: /\bCHAR\s*\(\s*\d{1,3}/i
  },
  {
    id: "sql-information-schema",
    description: "INFORMATION_SCHEMA \u2014 reconnaissance query for table/column enumeration",
    pattern: /\bINFORMATION_SCHEMA\b/i
  }
];
var sql_default = SQL_PATTERNS;

// node_modules/is-unsafe/src/contexts/shell.js
var SHELL_PATTERNS = [
  {
    id: "shell-path-traversal-unix",
    description: "Unix path traversal: ../  \u2014 climbing the directory tree",
    pattern: /\.\.\//
  },
  {
    id: "shell-path-traversal-windows",
    description: "Windows path traversal: ..\\ \u2014 climbing the directory tree",
    pattern: /\.\.\\/
  },
  {
    id: "shell-path-traversal-encoded",
    description: "URL-encoded path traversal: %2e%2e or %2f variants",
    pattern: /%2e%2e|%2f\.\.|\.\.%2f/i
  },
  {
    id: "shell-null-byte",
    description: "Null byte injection: \\x00 or %00 \u2014 truncates strings in C-backed functions",
    pattern: /\x00|%00/
  },
  {
    id: "shell-semicolon",
    description: "Semicolon command separator: cmd1; cmd2",
    pattern: /;/
  },
  {
    id: "shell-pipe",
    description: "Pipe operator: cmd1 | cmd2",
    pattern: /\|/
  },
  {
    id: "shell-and-operator",
    description: "AND operator: cmd1 && cmd2",
    pattern: /&&/
  },
  {
    id: "shell-or-operator",
    description: "OR operator: cmd1 || cmd2",
    pattern: /\|\|/
  },
  {
    id: "shell-backtick",
    description: "Backtick command substitution: `cmd`",
    pattern: /`/
  },
  {
    id: "shell-dollar-paren",
    description: "Dollar-paren command substitution: $(cmd)",
    pattern: /\$\(/
  },
  {
    id: "shell-dollar-brace",
    description: "Dollar-brace variable expansion: ${var} \u2014 can be abused for injection",
    pattern: /\$\{/
  },
  {
    id: "shell-redirect-out",
    description: "Output redirection: cmd > file or cmd >> file",
    pattern: />{1,2}/
  },
  {
    id: "shell-redirect-in",
    description: "Input redirection: cmd < file",
    pattern: /</
  },
  {
    id: "shell-newline-injection",
    description: "Newline injection: \\n or \\r \u2014 can inject new shell commands",
    pattern: /[\n\r]/
  },
  {
    id: "shell-glob-star",
    description: "Glob expansion: * or ? \u2014 can expand to unintended files",
    // Only flag when combined with path separators to reduce false positives
    pattern: /[/\\][*?]/
  },
  {
    id: "shell-absolute-root",
    description: "Absolute root path injection: string starting with / or \\ (Windows UNC)",
    pattern: /^(?:\/|\\\\)/
  },
  {
    id: "shell-windows-drive",
    description: "Windows drive letter path injection: C:\\ or D:/",
    pattern: /^[a-zA-Z]:[/\\]/
  },
  {
    id: "shell-curl-wget",
    description: "curl/wget with URL or flags \u2014 can exfiltrate data or download payloads",
    // Require a URL scheme (http/https/ftp) or a flag (-) to reduce false positives
    // "curl is a tool" won't match; "curl http://..." or "curl -s ..." will
    pattern: /\b(?:curl|wget)\s+(?:https?:\/\/|ftp:\/\/|-)/i
  }
];
var shell_default = SHELL_PATTERNS;

// node_modules/is-unsafe/src/contexts/redos.js
var REDOS_PATTERNS = [
  {
    id: "redos-nested-quantifier-plus",
    description: "Nested + quantifier inside a group with outer quantifier: (a+)+, (.+b)*, etc.",
    // Matches any group containing a + quantifier, with an outer * or + — catches (a+)+, (.+b)*, etc.
    pattern: /\([^)]*\+[^)]*\)[+*]/
  },
  {
    id: "redos-nested-quantifier-star",
    description: "Nested * quantifier: (a*)* or (a*)+ \u2014 catastrophic backtracking",
    pattern: /\([^)]*\*[^)]*\)[*+]/
  },
  {
    id: "redos-nested-groups",
    description: "Doubly nested quantified groups: ((a+)+) \u2014 guaranteed catastrophic",
    pattern: /\(\([^)]{0,40}\)[+*]\)[+*]/
  },
  {
    id: "redos-alternation-overlap",
    description: "Overlapping alternation under quantifier: (a|a)+ \u2014 ambiguous NFA paths",
    // Detect repeated identical alternatives under a quantifier
    pattern: /\(([^|()]{1,20})\|(?:\1)(?:\|[^|()]{1,20}){0,5}\)[+*?]{1,2}/
  },
  {
    id: "redos-star-plus-concat",
    description: "(x*x)+ pattern \u2014 triggers super-linear backtracking",
    pattern: /\([^)]{0,10}\*[^)]{0,10}\)[+*]/
  },
  {
    id: "redos-dot-star-greedy",
    description: "(.*){n,} or (.+){n,} \u2014 repeated greedy dot quantifiers",
    pattern: /\(\.[*+]\)\{?\d/
  },
  {
    id: "redos-large-repetition",
    description: "Very large fixed or range repetition count {1000,} or {1000,n} \u2014 denial of service via backtracking",
    // Matches { followed by 4+ digits (≥1000), then optional ,digits }
    pattern: /\{\d{4,}(?:,\d*)?\}/
  },
  {
    id: "redos-catastrophic-alternation",
    description: "Long alternation with many similar branches \u2014 polynomial backtracking risk",
    // Heuristic: 10+ pipe-separated alternatives in a single group
    pattern: /\([^)]{0,200}(?:\|[^|)]{0,50}){9,}\)/
  }
];
var redos_default = REDOS_PATTERNS;

// node_modules/is-unsafe/src/contexts/nosql.js
var sep = `["'\\s]*:`;
var NOSQL_PATTERNS = [
  // ─── MongoDB $ operator injection ────────────────────────────────────────
  {
    id: "nosql-where-operator",
    description: "$where \u2014 executes arbitrary JavaScript server-side in MongoDB",
    pattern: new RegExp(`\\$where${sep}`, "i")
  },
  {
    id: "nosql-ne-operator",
    description: '$ne \u2014 "not equal" operator used to bypass equality checks',
    pattern: new RegExp(`\\$ne${sep}`, "i")
  },
  {
    id: "nosql-gt-operator",
    description: '$gt \u2014 "greater than" used to bypass password/value checks',
    pattern: new RegExp(`\\$gte?${sep}`, "i")
  },
  {
    id: "nosql-lt-operator",
    description: '$lt / $lte \u2014 "less than" bypass variants',
    pattern: new RegExp(`\\$lte?${sep}`, "i")
  },
  {
    id: "nosql-regex-operator",
    description: "$regex \u2014 can be used to extract data character by character (blind injection)",
    pattern: new RegExp(`\\$regex${sep}`, "i")
  },
  {
    id: "nosql-or-operator",
    description: "$or \u2014 logical OR; used to create always-true conditions",
    pattern: new RegExp(`\\$or${sep}\\s*\\[`, "i")
  },
  {
    id: "nosql-and-operator",
    description: "$and \u2014 logical AND operator injection",
    pattern: new RegExp(`\\$and${sep}\\s*\\[`, "i")
  },
  {
    id: "nosql-nor-operator",
    description: "$nor \u2014 logical NOR operator injection",
    pattern: new RegExp(`\\$nor${sep}\\s*\\[`, "i")
  },
  {
    id: "nosql-exists-operator",
    description: "$exists \u2014 can enumerate fields to determine schema",
    pattern: new RegExp(`\\$exists${sep}`, "i")
  },
  {
    id: "nosql-in-operator",
    description: "$in \u2014 matches any value in a list; can enumerate values",
    pattern: new RegExp(`\\$in${sep}\\s*\\[`, "i")
  },
  {
    id: "nosql-expr-operator",
    description: "$expr \u2014 allows aggregation expressions in queries (MongoDB 3.6+)",
    pattern: new RegExp(`\\$expr${sep}`, "i")
  },
  {
    id: "nosql-function-operator",
    description: "$function \u2014 executes arbitrary JavaScript in MongoDB 4.4+",
    pattern: new RegExp(`\\$function${sep}`, "i")
  },
  {
    id: "nosql-accumulator-operator",
    description: "$accumulator \u2014 custom aggregation with arbitrary JS execution",
    pattern: new RegExp(`\\$accumulator${sep}`, "i")
  },
  // ─── Prototype pollution ─────────────────────────────────────────────────
  {
    id: "nosql-proto-pollution",
    description: "__proto__ \u2014 prototype pollution via object key injection",
    pattern: /__proto__/
  },
  {
    id: "nosql-constructor-prototype",
    description: "constructor.prototype \u2014 alternative prototype pollution vector (dot notation or JSON key)",
    // Matches dot-notation (obj.constructor.prototype) and JSON key adjacency
    // ("constructor": {"prototype": ...})
    pattern: /constructor[\s"':.,{\[]*prototype/i
  },
  {
    id: "nosql-proto-bracket",
    description: '["__proto__"] \u2014 bracket-notation prototype pollution',
    pattern: /\[["']__proto__["']\]/
  }
];
var nosql_default = NOSQL_PATTERNS;

// node_modules/is-unsafe/src/contexts/log.js
var LOG_PATTERNS = [
  // ─── CRLF / newline injection ─────────────────────────────────────────────
  {
    id: "log-crlf-injection",
    description: "CRLF injection: literal \\r or \\n embeds fake log lines",
    pattern: /[\r\n]/
  },
  {
    id: "log-url-encoded-crlf",
    description: "URL-encoded CRLF: %0d, %0a, %0D, %0A \u2014 decoded by some log parsers",
    pattern: /%0[dDaA]/
  },
  {
    id: "log-unicode-newline",
    description: "Unicode newline variants: U+2028 (line separator), U+2029 (paragraph separator)",
    pattern: /[\u2028\u2029]/
  },
  // ─── Log4Shell / JNDI injection (CVE-2021-44228) ─────────────────────────
  {
    id: "log-log4shell-jndi",
    description: "Log4Shell: ${jndi:...} triggers remote code execution in Apache Log4j",
    pattern: /\$\{jndi\s*:/i
  },
  {
    id: "log-log4shell-obfuscated",
    description: "Obfuscated Log4Shell: ${::-j}... lookup-bypass prefix used to evade WAF detection",
    // ${::- is the Log4j lookup-bypass escape sequence; presence alone is suspicious
    pattern: /\$\{::-/
  },
  {
    id: "log-log4j-lookup",
    description: "Log4j lookup syntax: ${env:...}, ${sys:...}, ${ctx:...} \u2014 data exfiltration",
    pattern: /\$\{(?:env|sys|ctx|main|map|sd|web|docker|k8s|spring)\s*:/i
  },
  // ─── Server-Side Template Injection (SSTI) in log messages ───────────────
  {
    id: "log-ssti-double-brace",
    description: "SSTI double-brace: {{expression}} \u2014 Jinja2, Twig, Handlebars, etc.",
    pattern: /\{\{[\s\S]{0,80}\}\}/
  },
  {
    id: "log-ssti-hash-brace",
    description: "SSTI hash-brace: #{expression} \u2014 Thymeleaf, Velocity, Ruby ERB",
    pattern: /#\{[\s\S]{0,80}\}/
  },
  {
    id: "log-ssti-dollar-brace",
    description: "SSTI/EL injection: ${expression with operators or method calls} \u2014 JSP EL, Freemarker, SpEL",
    // Require that the ${...} content looks like an expression, not a plain variable name.
    // Flags if the content contains: . ( * + operators, or known SSTI keywords.
    // This avoids flagging ${PATH}, ${HOME} etc. (plain shell variables).
    pattern: /\$\{[^}]*(?:\.|\(|\*|\+|\bclass\b|\bruntime\b|\bprocess\b|\bexec\b)[^}]{0,80}\}/i
  },
  {
    id: "log-ssti-percent-tag",
    description: "SSTI ERB/ASP tag: <%= expression %> \u2014 Ruby ERB, ASP",
    pattern: /<%=[\s\S]{0,80}%>/
  },
  // ─── Null byte ────────────────────────────────────────────────────────────
  {
    id: "log-null-byte",
    description: "Null byte: \\x00 or %00 \u2014 can truncate log entries in C-backed loggers",
    pattern: /\x00|%00/
  },
  // ─── ANSI escape injection ────────────────────────────────────────────────
  {
    id: "log-ansi-escape",
    description: "ANSI escape sequence: ESC[ \u2014 can manipulate terminal output when logs are tailed",
    pattern: /\x1b\[/
  }
];
var log_default = LOG_PATTERNS;

// node_modules/is-unsafe/src/contexts/sql-strict.js
var SQL_STRICT_EXTRA = [
  {
    id: "sql-line-comment",
    description: "SQL line comment: -- followed by whitespace or end of string",
    pattern: /--(?:\s|$)/
  },
  {
    id: "sql-stacked-query",
    description: "Stacked queries: semicolon immediately followed by a SQL keyword",
    pattern: /;\s{0,10}(?:SELECT|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|EXEC)\b/i
  },
  {
    id: "sql-hex-encoding",
    description: "Hex-encoded string injection: 0x41414141 style (MySQL)",
    pattern: /\b0x[0-9a-f]{4,}/i
  }
];
var SQL_STRICT_PATTERNS = [...sql_default, ...SQL_STRICT_EXTRA];
var sql_strict_default = SQL_STRICT_PATTERNS;

// node_modules/is-unsafe/src/util/decode-entities.js
var NAMED = Object.freeze({
  colon: ":",
  Tab: "	",
  NewLine: "\n"
});
var ENTITY_RE = /&(?:#[xX]0*([0-9a-fA-F]{1,6});?|#0*([0-9]{1,7});?|([a-zA-Z][a-zA-Z0-9]{1,15});)/g;
function decodeEntities(input) {
  if (input.indexOf("&") === -1) return input;
  return input.replace(ENTITY_RE, (match, hex, dec, name) => {
    if (name !== void 0) {
      return Object.prototype.hasOwnProperty.call(NAMED, name) ? NAMED[name] : match;
    }
    const cp = hex !== void 0 ? parseInt(hex, 16) : parseInt(dec, 10);
    if (!Number.isFinite(cp) || cp > 1114111) return match;
    return String.fromCodePoint(cp);
  });
}

// node_modules/is-unsafe/src/index.js
html_default.label = "HTML";
xml_default.label = "XML";
svg_default.label = "SVG";
html_default.decodeEntities = true;
xml_default.decodeEntities = true;
svg_default.decodeEntities = true;
sql_default.label = "SQL";
sql_strict_default.label = "SQL-STRICT";
shell_default.label = "SHELL";
redos_default.label = "REDOS";
nosql_default.label = "NOSQL";
log_default.label = "LOG";
var VALID_CONTEXTS = Object.freeze({
  HTML: html_default,
  XML: xml_default,
  SVG: svg_default,
  SQL: sql_default,
  "SQL-STRICT": sql_strict_default,
  SHELL: shell_default,
  REDOS: redos_default,
  NOSQL: nosql_default,
  LOG: log_default
});
function assertString(value) {
  if (typeof value !== "string") {
    throw new TypeError(
      `is-unsafe: first argument must be a string, got ${typeof value}`
    );
  }
}
function assertContext(context) {
  if (context instanceof RegExp) return;
  if (Array.isArray(context)) {
    if (context.length === 0) {
      throw new TypeError("is-unsafe: context must not be an empty array");
    }
    if (Array.isArray(context[0])) {
      for (const list of context) {
        if (!Array.isArray(list) || list.length === 0) {
          throw new TypeError(
            "is-unsafe: each context in the array must be a non-empty pattern array (PatternList)"
          );
        }
      }
    }
    return;
  }
  throw new TypeError(
    `is-unsafe: second argument must be a PatternList (e.g. HTML), an array of PatternLists (e.g. [HTML, XML]), or a RegExp. Got: ${typeof context}`
  );
}
function normalise(context) {
  if (context instanceof RegExp) return { lists: null, regex: context };
  if (Array.isArray(context[0])) return { lists: context, regex: null };
  return { lists: [context], regex: null };
}
function decodedCopy(value, list) {
  if (!list.decodeEntities) return null;
  const decoded = decodeEntities(value);
  return decoded === value ? null : decoded;
}
function matchList(value, list) {
  const label2 = list.label ?? "CUSTOM";
  const decoded = decodedCopy(value, list);
  for (const rule of list) {
    if (rule.pattern.test(value) || decoded !== null && rule.pattern.test(decoded)) {
      return { context: label2, id: rule.id, description: rule.description, pattern: rule.pattern };
    }
  }
  return null;
}
function isUnsafe(value, context) {
  assertString(value);
  assertContext(context);
  const { lists, regex } = normalise(context);
  if (regex) return regex.test(value);
  for (const list of lists) {
    if (matchList(value, list) !== null) return true;
  }
  return false;
}

// node_modules/fast-xml-parser/src/xmlparser/OrderedObjParser.js
function extractRawAttributes(prefixedAttrs, options) {
  if (!prefixedAttrs) return {};
  const attrs = options.attributesGroupName ? prefixedAttrs[options.attributesGroupName] : prefixedAttrs;
  if (!attrs) return {};
  const rawAttrs = {};
  for (const key in attrs) {
    if (key.startsWith(options.attributeNamePrefix)) {
      const rawName = key.substring(options.attributeNamePrefix.length);
      rawAttrs[rawName] = attrs[key];
    } else {
      rawAttrs[key] = attrs[key];
    }
  }
  return rawAttrs;
}
function extractNamespace(rawTagName) {
  if (!rawTagName || typeof rawTagName !== "string") return void 0;
  const colonIndex = rawTagName.indexOf(":");
  if (colonIndex !== -1 && colonIndex > 0) {
    const ns = rawTagName.substring(0, colonIndex);
    if (ns !== "xmlns") {
      return ns;
    }
  }
  return void 0;
}
var OrderedObjParser = class {
  constructor(options, externalEntities) {
    this.options = options;
    this.currentNode = null;
    this.tagsNodeStack = [];
    this.parseXml = parseXml;
    this.parseTextData = parseTextData;
    this.resolveNameSpace = resolveNameSpace;
    this.buildAttributesMap = buildAttributesMap;
    this.isItStopNode = isItStopNode;
    this.replaceEntitiesValue = replaceEntitiesValue;
    this.readStopNodeData = readStopNodeData;
    this.saveTextToParentTag = saveTextToParentTag;
    this.addChild = addChild;
    this.ignoreAttributesFn = getIgnoreAttributesFn(this.options.ignoreAttributes);
    this.entityExpansionCount = 0;
    this.currentExpandedLength = 0;
    this.doctypefound = false;
    let namedEntities = { ...XML };
    if (this.options.entityDecoder) {
      this.entityDecoder = this.options.entityDecoder;
    } else {
      if (typeof this.options.htmlEntities === "object") namedEntities = this.options.htmlEntities;
      else if (this.options.htmlEntities === true) namedEntities = { ...COMMON_HTML, ...CURRENCY };
      this.entityDecoder = new EntityDecoder({
        namedEntities: { ...namedEntities, ...externalEntities },
        numericAllowed: this.options.htmlEntities,
        limit: {
          maxTotalExpansions: this.options.processEntities.maxTotalExpansions,
          maxExpandedLength: this.options.processEntities.maxExpandedLength,
          applyLimitsTo: this.options.processEntities.appliesTo
        },
        // onExternalEntity: (name, value) => isUnsafe(value) ? 'block' : 'allow',
        onInputEntity: (name, value) => (
          //TODO: VALID_CONTEXTS.HTML should be set only if this.options.htmlEntities
          isUnsafe(value, [html_default, xml_default]) ? ENTITY_ACTION.BLOCK : ENTITY_ACTION.ALLOW
        )
        //postCheck: resolved => resolved
      });
    }
    this.matcher = new Matcher();
    this.readonlyMatcher = this.matcher.readOnly();
    this.isCurrentNodeStopNode = false;
    this.stopNodeExpressionsSet = new ExpressionSet();
    const stopNodesOpts = this.options.stopNodes;
    if (stopNodesOpts && stopNodesOpts.length > 0) {
      for (let i = 0; i < stopNodesOpts.length; i++) {
        const stopNodeExp = stopNodesOpts[i];
        if (typeof stopNodeExp === "string") {
          this.stopNodeExpressionsSet.add(new Expression(stopNodeExp));
        } else if (stopNodeExp instanceof Expression) {
          this.stopNodeExpressionsSet.add(stopNodeExp);
        }
      }
      this.stopNodeExpressionsSet.seal();
    }
  }
};
function parseTextData(val, tagName, jPath, dontTrim, hasAttributes, isLeafNode, escapeEntities) {
  const options = this.options;
  if (val !== void 0) {
    if (options.trimValues && !dontTrim) {
      val = val.trim();
    }
    if (val.length > 0) {
      if (!escapeEntities) val = this.replaceEntitiesValue(val, tagName, jPath);
      const jPathOrMatcher = options.jPath ? jPath.toString() : jPath;
      const newval = options.tagValueProcessor(tagName, val, jPathOrMatcher, hasAttributes, isLeafNode);
      if (newval === null || newval === void 0) {
        return val;
      } else if (typeof newval !== typeof val || newval !== val) {
        return newval;
      } else if (options.trimValues) {
        return parseValue(val, options.parseTagValue, options.numberParseOptions);
      } else {
        const trimmedVal = val.trim();
        if (trimmedVal === val) {
          return parseValue(val, options.parseTagValue, options.numberParseOptions);
        } else {
          return val;
        }
      }
    }
  }
}
function resolveNameSpace(tagname) {
  if (this.options.removeNSPrefix) {
    const tags = tagname.split(":");
    const prefix = tagname.charAt(0) === "/" ? "/" : "";
    if (tags[0] === "xmlns") {
      return "";
    }
    if (tags.length === 2) {
      tagname = prefix + tags[1];
    }
  }
  return tagname;
}
var attrsRegx = /([^\s=]+)\s*(=\s*(?:"([^"]*)"|'([^']*)'))?/gm;
function attrValue(match) {
  return match[3] !== void 0 ? match[3] : match[4];
}
function buildAttributesMap(attrStr, jPath, tagName, force = false) {
  const options = this.options;
  if (force === true || options.ignoreAttributes !== true && typeof attrStr === "string") {
    const matches = getAllMatches(attrStr, attrsRegx);
    const len = matches.length;
    const attrs = {};
    const processedVals = new Array(len);
    let hasRawAttrs = false;
    const rawAttrsForMatcher = {};
    for (let i = 0; i < len; i++) {
      const attrName = this.resolveNameSpace(matches[i][1]);
      const oldVal = attrValue(matches[i]);
      if (attrName.length && oldVal !== void 0) {
        let val = oldVal;
        if (options.trimValues) val = val.trim();
        val = this.replaceEntitiesValue(val, tagName, this.readonlyMatcher);
        processedVals[i] = val;
        rawAttrsForMatcher[attrName] = val;
        hasRawAttrs = true;
      }
    }
    if (hasRawAttrs && typeof jPath === "object" && jPath.updateCurrent) {
      jPath.updateCurrent(rawAttrsForMatcher);
    }
    const jPathStr = options.jPath ? jPath.toString() : this.readonlyMatcher;
    let hasAttrs = false;
    for (let i = 0; i < len; i++) {
      const attrName = this.resolveNameSpace(matches[i][1]);
      if (this.ignoreAttributesFn(attrName, jPathStr)) continue;
      let aName = options.attributeNamePrefix + attrName;
      if (attrName.length) {
        if (options.transformAttributeName) {
          aName = options.transformAttributeName(aName);
        }
        aName = sanitizeName(aName, options);
        if (attrValue(matches[i]) !== void 0) {
          const oldVal = processedVals[i];
          const newVal = options.attributeValueProcessor(attrName, oldVal, jPathStr);
          if (newVal === null || newVal === void 0) {
            attrs[aName] = oldVal;
          } else if (typeof newVal !== typeof oldVal || newVal !== oldVal) {
            attrs[aName] = newVal;
          } else {
            attrs[aName] = parseValue(oldVal, options.parseAttributeValue, options.numberParseOptions);
          }
          hasAttrs = true;
        } else if (options.allowBooleanAttributes) {
          attrs[aName] = true;
          hasAttrs = true;
        }
      }
    }
    if (!hasAttrs) return;
    if (options.attributesGroupName && !options.preserveOrder) {
      const attrCollection = {};
      attrCollection[options.attributesGroupName] = attrs;
      return attrCollection;
    }
    return attrs;
  }
}
var parseXml = function(xmlData) {
  const options = this.options;
  const crlfPositions = options.captureMetaData ? [] : void 0;
  xmlData = xmlData.replace(/\r\n?/g, options.captureMetaData ? (newline, index) => {
    if (newline.length === 2) {
      crlfPositions.push(index - crlfPositions.length);
    }
    return "\n";
  } : "\n");
  const xmlObj = new XmlNode("!xml");
  let currentNode = xmlObj;
  let textData = "";
  this.matcher.reset();
  this.entityDecoder.reset();
  this.entityExpansionCount = 0;
  this.currentExpandedLength = 0;
  this.doctypefound = false;
  const docTypeReader = new DocTypeReader(options.processEntities);
  const xmlLen = xmlData.length;
  for (let i = 0; i < xmlLen; i++) {
    const ch = xmlData[i];
    if (ch === "<") {
      const c1 = xmlData.charCodeAt(i + 1);
      if (c1 === 47) {
        const closeIndex = findClosingIndex(xmlData, ">", i, "Closing Tag is not closed.");
        let tagName = xmlData.substring(i + 2, closeIndex).trim();
        if (options.removeNSPrefix) {
          const colonIndex = tagName.indexOf(":");
          if (colonIndex !== -1) {
            tagName = tagName.substr(colonIndex + 1);
          }
        }
        tagName = transformTagName(options.transformTagName, tagName, "", options).tagName;
        if (currentNode) {
          textData = this.saveTextToParentTag(textData, currentNode, this.readonlyMatcher);
        }
        const lastTagName = this.matcher.getCurrentTag();
        if (tagName && options.unpairedTagsSet.has(tagName)) {
          throw new Error(`Unpaired tag can not be used as closing tag: </${tagName}>`);
        }
        if (lastTagName && options.unpairedTagsSet.has(lastTagName)) {
          this.matcher.pop();
          this.tagsNodeStack.pop();
        }
        this.matcher.pop();
        this.isCurrentNodeStopNode = false;
        currentNode = this.tagsNodeStack.pop() || xmlObj;
        if (options.captureMetaData && currentNode) {
          currentNode.addEndIndex(getOriginalIndex(closeIndex + 1, crlfPositions));
        }
        textData = "";
        i = closeIndex;
      } else if (c1 === 63) {
        let tagData = readTagExp(xmlData, i, false, "?>");
        if (!tagData) throw new Error("Pi Tag is not closed.");
        textData = this.saveTextToParentTag(textData, currentNode, this.readonlyMatcher);
        const attsMap = this.buildAttributesMap(tagData.tagExp, this.matcher, tagData.tagName, true);
        if (attsMap) {
          const ver = attsMap[this.options.attributeNamePrefix + "version"];
          this.entityDecoder.setXmlVersion(Number(ver) || 1);
          docTypeReader.setXmlVersion(Number(ver) || 1);
        }
        if (options.ignoreDeclaration && tagData.tagName === "?xml" || options.ignorePiTags) {
        } else {
          const childNode = new XmlNode(tagData.tagName);
          childNode.add(options.textNodeName, "");
          if (tagData.tagName !== tagData.tagExp && tagData.attrExpPresent && options.ignoreAttributes !== true) {
            childNode[":@"] = attsMap;
          }
          const startIndex = options.captureMetaData ? getOriginalIndex(i, crlfPositions) : i;
          this.addChild(currentNode, childNode, this.readonlyMatcher, startIndex);
          if (options.captureMetaData) {
            currentNode.addEndIndex(getOriginalIndex(tagData.closeIndex + 2, crlfPositions));
          }
        }
        i = tagData.closeIndex + 1;
      } else if (c1 === 33 && xmlData.charCodeAt(i + 2) === 45 && xmlData.charCodeAt(i + 3) === 45) {
        const endIndex = findClosingIndex(xmlData, "-->", i + 4, "Comment is not closed.");
        if (options.commentPropName) {
          const comment = xmlData.substring(i + 4, endIndex - 2);
          textData = this.saveTextToParentTag(textData, currentNode, this.readonlyMatcher);
          currentNode.add(options.commentPropName, [{ [options.textNodeName]: comment }]);
        }
        i = endIndex;
      } else if (c1 === 33 && xmlData.charCodeAt(i + 2) === 68) {
        if (this.doctypefound) throw new Error("Multiple DOCTYPE declarations found.");
        this.doctypefound = true;
        const result = docTypeReader.readDocType(xmlData, i);
        this.entityDecoder.addInputEntities(result.entities);
        i = result.i;
      } else if (c1 === 33 && xmlData.charCodeAt(i + 2) === 91) {
        const closeIndex = findClosingIndex(xmlData, "]]>", i, "CDATA is not closed.") - 2;
        const tagExp = xmlData.substring(i + 9, closeIndex);
        textData = this.saveTextToParentTag(textData, currentNode, this.readonlyMatcher);
        let val = this.parseTextData(tagExp, currentNode.tagname, this.readonlyMatcher, true, false, true, true);
        if (val == void 0) val = "";
        if (options.cdataPropName) {
          currentNode.add(options.cdataPropName, [{ [options.textNodeName]: tagExp }]);
        } else {
          currentNode.add(options.textNodeName, val);
        }
        i = closeIndex + 2;
      } else {
        let result = readTagExp(xmlData, i, options.removeNSPrefix);
        if (!result) {
          const context = xmlData.substring(Math.max(0, i - 50), Math.min(xmlLen, i + 50));
          throw new Error(`readTagExp returned undefined at position ${i}. Context: "${context}"`);
        }
        let tagName = result.tagName;
        const rawTagName = result.rawTagName;
        let tagExp = result.tagExp;
        let attrExpPresent = result.attrExpPresent;
        let closeIndex = result.closeIndex;
        ({ tagName, tagExp } = transformTagName(options.transformTagName, tagName, tagExp, options));
        if (options.strictReservedNames && (tagName === options.commentPropName || tagName === options.cdataPropName || tagName === options.textNodeName || tagName === options.attributesGroupName)) {
          throw new Error(`Invalid tag name: ${tagName}`);
        }
        if (currentNode && textData) {
          if (currentNode.tagname !== "!xml") {
            textData = this.saveTextToParentTag(textData, currentNode, this.readonlyMatcher, false);
          }
        }
        const lastTag = currentNode;
        if (lastTag && options.unpairedTagsSet.has(lastTag.tagname)) {
          currentNode = this.tagsNodeStack.pop();
          this.matcher.pop();
        }
        let isSelfClosing = false;
        if (tagExp.length > 0 && tagExp.lastIndexOf("/") === tagExp.length - 1) {
          isSelfClosing = true;
          if (tagName[tagName.length - 1] === "/") {
            tagName = tagName.substr(0, tagName.length - 1);
            tagExp = tagName;
          } else {
            tagExp = tagExp.substr(0, tagExp.length - 1);
          }
          attrExpPresent = tagName !== tagExp;
        }
        let prefixedAttrs = null;
        let rawAttrs = {};
        let namespace = void 0;
        namespace = extractNamespace(rawTagName);
        if (tagName !== xmlObj.tagname) {
          this.matcher.push(tagName, {}, namespace);
        }
        if (tagName !== tagExp && attrExpPresent) {
          prefixedAttrs = this.buildAttributesMap(tagExp, this.matcher, tagName);
          if (prefixedAttrs) {
            rawAttrs = extractRawAttributes(prefixedAttrs, options);
          }
        }
        if (tagName !== xmlObj.tagname) {
          this.isCurrentNodeStopNode = this.isItStopNode();
        }
        const startIndex = options.captureMetaData ? getOriginalIndex(i, crlfPositions) : i;
        if (this.isCurrentNodeStopNode) {
          let tagContent = "";
          if (isSelfClosing) {
            i = result.closeIndex;
          } else if (options.unpairedTagsSet.has(tagName)) {
            i = result.closeIndex;
          } else {
            const result2 = this.readStopNodeData(xmlData, rawTagName, closeIndex + 1);
            if (!result2) throw new Error(`Unexpected end of ${rawTagName}`);
            i = result2.i;
            tagContent = result2.tagContent;
          }
          const childNode = new XmlNode(tagName);
          if (prefixedAttrs) {
            childNode[":@"] = prefixedAttrs;
          }
          childNode.add(options.textNodeName, tagContent);
          this.matcher.pop();
          this.isCurrentNodeStopNode = false;
          this.addChild(currentNode, childNode, this.readonlyMatcher, startIndex);
          if (options.captureMetaData) {
            currentNode.addEndIndex(getOriginalIndex(i + 1, crlfPositions));
          }
        } else {
          if (isSelfClosing) {
            ({ tagName, tagExp } = transformTagName(options.transformTagName, tagName, tagExp, options));
            const childNode = new XmlNode(tagName);
            if (prefixedAttrs) {
              childNode[":@"] = prefixedAttrs;
            }
            this.addChild(currentNode, childNode, this.readonlyMatcher, startIndex);
            if (options.captureMetaData) {
              currentNode.addEndIndex(getOriginalIndex(closeIndex + 1, crlfPositions));
            }
            this.matcher.pop();
            this.isCurrentNodeStopNode = false;
          } else if (options.unpairedTagsSet.has(tagName)) {
            const childNode = new XmlNode(tagName);
            if (prefixedAttrs) {
              childNode[":@"] = prefixedAttrs;
            }
            this.addChild(currentNode, childNode, this.readonlyMatcher, startIndex);
            if (options.captureMetaData) {
              currentNode.addEndIndex(getOriginalIndex(result.closeIndex + 1, crlfPositions));
            }
            this.matcher.pop();
            this.isCurrentNodeStopNode = false;
            i = result.closeIndex;
            continue;
          } else {
            const childNode = new XmlNode(tagName);
            if (this.tagsNodeStack.length > options.maxNestedTags) {
              throw new Error("Maximum nested tags exceeded");
            }
            this.tagsNodeStack.push(currentNode);
            if (prefixedAttrs) {
              childNode[":@"] = prefixedAttrs;
            }
            this.addChild(currentNode, childNode, this.readonlyMatcher, startIndex);
            currentNode = childNode;
          }
          textData = "";
          i = closeIndex;
        }
      }
    } else {
      textData += xmlData[i];
    }
  }
  return xmlObj.child;
};
function getOriginalIndex(index, crlfPositions) {
  let low = 0;
  let high = crlfPositions.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (crlfPositions[middle] < index) low = middle + 1;
    else high = middle;
  }
  return index + low;
}
function addChild(currentNode, childNode, matcher, startIndex) {
  if (!this.options.captureMetaData) startIndex = void 0;
  const jPathOrMatcher = this.options.jPath ? matcher.toString() : matcher;
  const result = this.options.updateTag(childNode.tagname, jPathOrMatcher, childNode[":@"]);
  if (result === false) {
  } else if (typeof result === "string") {
    childNode.tagname = result;
    currentNode.addChild(childNode, startIndex);
  } else {
    currentNode.addChild(childNode, startIndex);
  }
}
function replaceEntitiesValue(val, tagName, jPath) {
  const entityConfig = this.options.processEntities;
  if (!entityConfig || !entityConfig.enabled) {
    return val;
  }
  if (entityConfig.allowedTags) {
    const jPathOrMatcher = this.options.jPath ? jPath.toString() : jPath;
    const allowed = Array.isArray(entityConfig.allowedTags) ? entityConfig.allowedTags.includes(tagName) : entityConfig.allowedTags(tagName, jPathOrMatcher);
    if (!allowed) {
      return val;
    }
  }
  if (entityConfig.tagFilter) {
    const jPathOrMatcher = this.options.jPath ? jPath.toString() : jPath;
    if (!entityConfig.tagFilter(tagName, jPathOrMatcher)) {
      return val;
    }
  }
  return this.entityDecoder.decode(val);
}
function saveTextToParentTag(textData, parentNode, matcher, isLeafNode) {
  if (textData) {
    if (isLeafNode === void 0) isLeafNode = parentNode.child.length === 0;
    textData = this.parseTextData(
      textData,
      parentNode.tagname,
      matcher,
      false,
      parentNode[":@"] ? Object.keys(parentNode[":@"]).length !== 0 : false,
      isLeafNode
    );
    if (textData !== void 0 && textData !== "")
      parentNode.add(this.options.textNodeName, textData);
    textData = "";
  }
  return textData;
}
function isItStopNode() {
  if (this.stopNodeExpressionsSet.size === 0) return false;
  return this.matcher.matchesAny(this.stopNodeExpressionsSet);
}
function tagExpWithClosingIndex(xmlData, i, closingChar = ">") {
  const len = xmlData.length;
  const closeCode0 = closingChar.charCodeAt(0);
  const closeCode1 = closingChar.length > 1 ? closingChar.charCodeAt(1) : -1;
  let result = "";
  let segmentStart = i;
  for (let index = i; index < len; index++) {
    const code = xmlData.charCodeAt(index);
    if (code === 34 || code === 39) {
      index = xmlData.indexOf(xmlData[index], index + 1);
      if (index === -1) return;
    } else if (code === closeCode0) {
      if (closeCode1 !== -1) {
        if (xmlData.charCodeAt(index + 1) === closeCode1) {
          result += xmlData.substring(segmentStart, index);
          return { data: result, index };
        }
      } else {
        result += xmlData.substring(segmentStart, index);
        return { data: result, index };
      }
    } else if (code === 9) {
      result += xmlData.substring(segmentStart, index) + " ";
      segmentStart = index + 1;
    }
  }
}
function findClosingIndex(xmlData, str2, i, errMsg) {
  const closingIndex = xmlData.indexOf(str2, i);
  if (closingIndex === -1) {
    throw new Error(errMsg);
  } else {
    return closingIndex + str2.length - 1;
  }
}
function findClosingChar(xmlData, char, i, errMsg) {
  const closingIndex = xmlData.indexOf(char, i);
  if (closingIndex === -1) throw new Error(errMsg);
  return closingIndex;
}
function readTagExp(xmlData, i, removeNSPrefix, closingChar = ">") {
  const result = tagExpWithClosingIndex(xmlData, i + 1, closingChar);
  if (!result) return;
  let tagExp = result.data;
  const closeIndex = result.index;
  const separatorIndex = tagExp.search(/\s/);
  let tagName = tagExp;
  let attrExpPresent = true;
  if (separatorIndex !== -1) {
    tagName = tagExp.substring(0, separatorIndex);
    tagExp = tagExp.substring(separatorIndex + 1).trimStart();
  }
  const rawTagName = tagName;
  if (removeNSPrefix) {
    const colonIndex = tagName.indexOf(":");
    if (colonIndex !== -1) {
      tagName = tagName.substr(colonIndex + 1);
      attrExpPresent = tagName !== result.data.substr(colonIndex + 1);
    }
  }
  return {
    tagName,
    tagExp,
    closeIndex,
    attrExpPresent,
    rawTagName
  };
}
function readStopNodeData(xmlData, tagName, i) {
  const startIndex = i;
  let openTagCount = 1;
  let lenient = false;
  let nextGt = -1;
  const xmllen = xmlData.length;
  for (; i < xmllen; i++) {
    if (xmlData[i] === "<") {
      const c1 = xmlData.charCodeAt(i + 1);
      if (c1 === 47) {
        const closeIndex = findClosingChar(xmlData, ">", i, `${tagName} is not closed`);
        let closeTagName = xmlData.substring(i + 2, closeIndex).trim();
        if (closeTagName === tagName) {
          openTagCount--;
          if (openTagCount === 0) {
            return {
              tagContent: xmlData.substring(startIndex, i),
              i: closeIndex
            };
          }
        }
        i = closeIndex;
      } else if (c1 === 63) {
        const closeIndex = findClosingIndex(xmlData, "?>", i + 1, "StopNode is not closed.");
        i = closeIndex;
      } else if (c1 === 33 && xmlData.charCodeAt(i + 2) === 45 && xmlData.charCodeAt(i + 3) === 45) {
        const closeIndex = findClosingIndex(xmlData, "-->", i + 3, "StopNode is not closed.");
        i = closeIndex;
      } else if (c1 === 33 && xmlData.charCodeAt(i + 2) === 91) {
        const closeIndex = findClosingIndex(xmlData, "]]>", i, "StopNode is not closed.") - 2;
        i = closeIndex;
      } else {
        const tagData = lenient ? void 0 : readTagExp(xmlData, i, false);
        if (tagData) {
          const openTagName = tagData.tagName;
          if (openTagName === tagName && tagData.tagExp[tagData.tagExp.length - 1] !== "/") {
            openTagCount++;
          }
          i = tagData.closeIndex;
        } else {
          lenient = true;
          if (nextGt < i) {
            nextGt = xmlData.indexOf(">", i);
            if (nextGt === -1) return;
          }
          const nextLt = xmlData.indexOf("<", i + 1);
          if (nextLt === -1 || nextLt > nextGt) {
            const exp = xmlData.substring(i + 1, nextGt);
            const sep2 = exp.search(/\s/);
            const name = sep2 === -1 ? exp : exp.substring(0, sep2);
            if (name === tagName && exp[exp.length - 1] !== "/") openTagCount++;
            i = nextGt;
          }
        }
      }
    }
  }
}
function parseValue(val, shouldParse, options) {
  if (shouldParse && typeof val === "string") {
    const newval = val.trim();
    if (newval === "true") return true;
    else if (newval === "false") return false;
    else return toNumber(val, options);
  } else {
    if (isExist(val)) {
      return val;
    } else {
      return "";
    }
  }
}
function transformTagName(fn, tagName, tagExp, options) {
  if (fn) {
    const newTagName = fn(tagName);
    if (tagExp === tagName) {
      tagExp = newTagName;
    }
    tagName = newTagName;
  }
  tagName = sanitizeName(tagName, options);
  return { tagName, tagExp };
}
function sanitizeName(name, options) {
  if (criticalProperties.includes(name)) {
    throw new Error(`[SECURITY] Invalid name: "${name}" is a reserved JavaScript keyword that could cause prototype pollution`);
  } else if (DANGEROUS_PROPERTY_NAMES.includes(name)) {
    return options.onDangerousProperty(name);
  }
  return name;
}

// node_modules/fast-xml-parser/src/xmlparser/node2json.js
var METADATA_SYMBOL2 = XmlNode.getMetaDataSymbol();
function stripAttributePrefix(attrs, prefix) {
  if (!attrs || typeof attrs !== "object") return {};
  if (!prefix) return attrs;
  const rawAttrs = {};
  for (const key in attrs) {
    if (key.startsWith(prefix)) {
      const rawName = key.substring(prefix.length);
      rawAttrs[rawName] = attrs[key];
    } else {
      rawAttrs[key] = attrs[key];
    }
  }
  return rawAttrs;
}
function prettify(node, options, matcher, readonlyMatcher) {
  return compress(node, options, matcher, readonlyMatcher);
}
function compress(arr, options, matcher, readonlyMatcher) {
  let text;
  const compressedObj = {};
  for (let i = 0; i < arr.length; i++) {
    const tagObj = arr[i];
    const property = propName(tagObj);
    if (property !== void 0 && property !== options.textNodeName) {
      const rawAttrs = stripAttributePrefix(
        tagObj[":@"] || {},
        options.attributeNamePrefix
      );
      matcher.push(property, rawAttrs);
    }
    if (property === options.textNodeName) {
      if (text === void 0) text = tagObj[property];
      else text += "" + tagObj[property];
    } else if (property === void 0) {
      continue;
    } else if (tagObj[property]) {
      let val = compress(tagObj[property], options, matcher, readonlyMatcher);
      const isLeaf = isLeafTag(val, options);
      if (Object.keys(val).length === 0 && options.alwaysCreateTextNode) {
        val[options.textNodeName] = "";
      }
      if (tagObj[":@"]) {
        assignAttributes(val, tagObj[":@"], readonlyMatcher, options);
      } else if (Object.keys(val).length === 1 && val[options.textNodeName] !== void 0 && !options.alwaysCreateTextNode) {
        val = val[options.textNodeName];
      } else if (Object.keys(val).length === 0) {
        if (options.alwaysCreateTextNode) val[options.textNodeName] = "";
        else val = "";
      }
      if (tagObj[METADATA_SYMBOL2] !== void 0 && typeof val === "object" && val !== null) {
        val[METADATA_SYMBOL2] = tagObj[METADATA_SYMBOL2];
      }
      if (compressedObj[property] !== void 0 && Object.prototype.hasOwnProperty.call(compressedObj, property)) {
        if (!Array.isArray(compressedObj[property])) {
          compressedObj[property] = [compressedObj[property]];
        }
        compressedObj[property].push(val);
      } else {
        const jPathOrMatcher = options.jPath ? readonlyMatcher.toString() : readonlyMatcher;
        if (options.isArray(property, jPathOrMatcher, isLeaf)) {
          compressedObj[property] = [val];
        } else {
          compressedObj[property] = val;
        }
      }
      if (property !== void 0 && property !== options.textNodeName) {
        matcher.pop();
      }
    }
  }
  if (typeof text === "string") {
    if (text.length > 0) compressedObj[options.textNodeName] = text;
  } else if (text !== void 0) compressedObj[options.textNodeName] = text;
  return compressedObj;
}
function propName(obj) {
  const keys = Object.keys(obj);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (key !== ":@") return key;
  }
}
function assignAttributes(obj, attrMap, readonlyMatcher, options) {
  if (attrMap) {
    const keys = Object.keys(attrMap);
    const len = keys.length;
    for (let i = 0; i < len; i++) {
      const atrrName = keys[i];
      const rawAttrName = atrrName.startsWith(options.attributeNamePrefix) ? atrrName.substring(options.attributeNamePrefix.length) : atrrName;
      const jPathOrMatcher = options.jPath ? readonlyMatcher.toString() + "." + rawAttrName : readonlyMatcher;
      if (options.isArray(atrrName, jPathOrMatcher, true, true)) {
        obj[atrrName] = [attrMap[atrrName]];
      } else {
        obj[atrrName] = attrMap[atrrName];
      }
    }
  }
}
function isLeafTag(obj, options) {
  const { textNodeName } = options;
  const propCount = Object.keys(obj).length;
  if (propCount === 0) {
    return true;
  }
  if (propCount === 1 && (obj[textNodeName] || typeof obj[textNodeName] === "boolean" || obj[textNodeName] === 0)) {
    return true;
  }
  return false;
}

// node_modules/fast-xml-parser/src/xmlparser/XMLParser.js
var XMLParser = class {
  constructor(options) {
    this.externalEntities = {};
    this.options = buildOptions(options);
  }
  /**
   * Parse XML dats to JS object 
   * @param {string|Uint8Array} xmlData 
   * @param {boolean|Object} validationOption 
   */
  parse(xmlData, validationOption) {
    if (typeof xmlData !== "string" && xmlData.toString) {
      if (xmlData instanceof Uint8Array && !(typeof Buffer !== "undefined" && Buffer.isBuffer(xmlData))) {
        xmlData = new TextDecoder("utf-8", { ignoreBOM: true }).decode(xmlData);
      } else {
        xmlData = xmlData.toString();
      }
    } else if (typeof xmlData !== "string") {
      throw new Error("XML data is accepted in String or Bytes[] form.");
    }
    if (validationOption) {
      if (validationOption === true) validationOption = {};
      const result = validate(xmlData, validationOption);
      if (result !== true) {
        throw Error(`${result.err.msg}:${result.err.line}:${result.err.col}`);
      }
    }
    const orderedObjParser = new OrderedObjParser(this.options, this.externalEntities);
    const orderedResult = orderedObjParser.parseXml(xmlData);
    if (this.options.preserveOrder || orderedResult === void 0) return orderedResult;
    else return prettify(orderedResult, this.options, orderedObjParser.matcher, orderedObjParser.readonlyMatcher);
  }
  /**
   * Add Entity which is not by default supported by this library
   * @param {string} key 
   * @param {string} value 
   */
  addEntity(key, value) {
    if (value.indexOf("&") !== -1) {
      throw new Error("Entity value can't have '&'");
    } else if (key.indexOf("&") !== -1 || key.indexOf(";") !== -1) {
      throw new Error("An entity must be set without '&' and ';'. Eg. use '#xD' for '&#xD;'");
    } else if (value === "&") {
      throw new Error("An entity with value '&' is not permitted");
    } else {
      this.externalEntities[key] = value;
    }
  }
  /**
   * Returns a Symbol that can be used to access the metadata
   * property on a node.
   * 
   * If Symbol is not available in the environment, an ordinary property is used
   * and the name of the property is here returned.
   * 
   * The XMLMetaData property is only present when `captureMetaData`
   * is true in the options.
   */
  static getMetaDataSymbol() {
    return XmlNode.getMetaDataSymbol();
  }
};

// src/core/hierarchy.ts
var parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "",
  parseAttributeValue: false,
  isArray: (name) => name === "node"
});
function parseBounds(s) {
  const m = /\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/.exec(s ?? "");
  if (!m) return { x1: 0, y1: 0, x2: 0, y2: 0 };
  return { x1: +m[1], y1: +m[2], x2: +m[3], y2: +m[4] };
}
var str = (v) => v === void 0 || v === null ? "" : String(v);
var bool = (v) => String(v) === "true";
function parseHierarchy(xml) {
  const doc = parser.parse(xml);
  const root = doc.hierarchy;
  if (!root) throw new Error("Not a uiautomator hierarchy: missing <hierarchy> root.");
  const nodes = [];
  const walk = (raw, parentId, depth) => {
    const node = {
      id: nodes.length,
      parentId,
      depth,
      childIds: [],
      className: str(raw["class"]),
      packageName: str(raw["package"]),
      resourceId: str(raw["resource-id"]),
      text: str(raw["text"]),
      contentDesc: str(raw["content-desc"]),
      bounds: parseBounds(str(raw["bounds"])),
      clickable: bool(raw["clickable"]),
      longClickable: bool(raw["long-clickable"]),
      scrollable: bool(raw["scrollable"]),
      focusable: bool(raw["focusable"]),
      focused: bool(raw["focused"]),
      enabled: bool(raw["enabled"]),
      checkable: bool(raw["checkable"]),
      checked: bool(raw["checked"]),
      selected: bool(raw["selected"]),
      password: bool(raw["password"])
    };
    nodes.push(node);
    if (parentId !== null) nodes[parentId].childIds.push(node.id);
    for (const child of raw.node ?? []) walk(child, node.id, depth + 1);
  };
  for (const top of root.node ?? []) walk(top, null, 0);
  return { rotation: Number(root["rotation"] ?? 0) || 0, nodes };
}
function idName(resourceId) {
  const i = resourceId.indexOf(":id/");
  return i === -1 ? resourceId : resourceId.slice(i + 4);
}
function shortClass(className) {
  return className.slice(className.lastIndexOf(".") + 1);
}
function oneLine(s) {
  return s.split(/\s*\n\s*/).filter((part) => part && part !== "\u2022").join(" \xB7 ");
}
function label(n) {
  let s = shortClass(n.className) || "node";
  if (n.resourceId) s += `#${idName(n.resourceId)}`;
  const t = oneLine(n.text || n.contentDesc);
  if (t) s += ` "${t.length > 40 ? t.slice(0, 37) + "..." : t}"`;
  return s;
}
function ancestry(h, n) {
  const chain = [];
  for (let cur = n; cur; cur = cur.parentId === null ? void 0 : h.nodes[cur.parentId]) {
    chain.unshift(cur);
  }
  return chain;
}

// src/core/protocol.ts
function panelNodes(nodes) {
  return nodes.map((n) => ({
    id: n.id,
    depth: n.depth,
    b: [n.bounds.x1, n.bounds.y1, n.bounds.x2, n.bounds.y2],
    label: label(n),
    cls: shortClass(n.className),
    flags: [n.clickable && "clickable", n.scrollable && "scrollable", n.checkable && (n.checked ? "checked" : "unchecked"), n.selected && "selected", !n.enabled && "disabled"].filter(Boolean).join(" \xB7 ")
  }));
}
var PickerMessages = class {
  constructor(post) {
    this.post = post;
  }
  post;
  /** The shortcut was pressed while the tab already existed: the page asks for a fresh capture unless it holds picks. */
  shortcut() {
    this.post({ type: "shortcut" });
  }
  /** Delivery finished. Picks are cleared only if it succeeded. */
  sent(ok) {
    this.post({ type: "sent", ok });
  }
  /** Short status in the toolbar. "busy" also dims the screen. */
  status(text, kind = "info") {
    this.post({ type: "status", text, kind });
  }
  /** Show the loading skeleton in the screen area, e.g. while the first capture from a device runs. */
  loading(title, detail = "Reading the screen and UI hierarchy\u2026") {
    this.post({ type: "loading", title, detail });
  }
  /** Replace the screen area with a message, e.g. when no device is connected. `text` may hold simple HTML. */
  empty(title, text) {
    this.post({ type: "empty", title, text });
  }
  devices(devices, selected) {
    this.post({ type: "devices", devices, selected });
  }
  showCapture(c) {
    this.post({
      type: "screen",
      image: `data:image/png;base64,${c.screenshot.toString("base64")}`,
      activity: c.activity ?? "",
      // iOS has no activity: the header shows the simulator instead.
      heading: c.platform === "ios" ? c.device ?? "iOS Simulator" : "",
      time: new Date(c.capturedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
      nodes: panelNodes(c.hierarchy.nodes)
    });
  }
  sources(id, sources) {
    this.post({ type: "sources", id, sources: sources.map((s) => ({ file: s.file, line: s.line, kind: s.kind })) });
  }
  /** What a dragged area contains. */
  areaInfo(key, labels, sources) {
    this.post({ type: "area", key, labels, sources: sources.map((s) => ({ file: s.file, line: s.line, kind: s.kind })) });
  }
};

// src/core/context.ts
var MAX_AREA_ELEMENTS = 15;
var MIN_INSIDE = 0.6;
var MAX_SOURCES = 4;
var MAX_SIBLINGS = 12;
function flags(n) {
  return [
    n.clickable && "clickable",
    n.scrollable && "scrollable",
    n.focused && "focused",
    n.checkable && (n.checked ? "checked" : "unchecked"),
    n.selected && "selected",
    !n.enabled && "disabled",
    n.password && "password"
  ].filter(Boolean).join(", ");
}
var area = (n) => Math.max(0, n.bounds.x2 - n.bounds.x1) * Math.max(0, n.bounds.y2 - n.bounds.y1);
var named = (n) => !!(n.resourceId || n.text.trim() || n.contentDesc.trim());
var size = (b) => Math.max(0, b.x2 - b.x1) * Math.max(0, b.y2 - b.y1);
function elementsIn(h, r) {
  return h.nodes.filter((n) => {
    const b = n.bounds;
    const inside = size({ x1: Math.max(b.x1, r.x1), y1: Math.max(b.y1, r.y1), x2: Math.min(b.x2, r.x2), y2: Math.min(b.y2, r.y2) });
    return named(n) && area(n) > 0 && inside >= area(n) * MIN_INSIDE;
  }).slice(0, MAX_AREA_ELEMENTS);
}
function enclosing(h, r) {
  const holds = h.nodes.filter(
    (n) => n.parentId !== null && n.bounds.x1 <= r.x1 && n.bounds.y1 <= r.y1 && n.bounds.x2 >= r.x2 && n.bounds.y2 >= r.y2
  );
  return holds.sort((a, b) => area(a) - area(b) || b.depth - a.depth)[0];
}
var PATH_LENGTH = 3;
var ownId = (n) => !!n.resourceId && !n.resourceId.startsWith("android:");
function shortPath(chain) {
  const inner = chain.filter((n) => n.parentId !== null);
  const withId = inner.filter(ownId);
  return (withId.length ? withId : inner).slice(-PATH_LENGTH).map(label).join(" \u203A ");
}
function treeRoot(h, n) {
  const above = ancestry(h, n).slice(0, -1);
  return [...above].reverse().find(ownId) ?? above[above.length - 1] ?? n;
}
function trimmedTree(h, picks) {
  const marks = /* @__PURE__ */ new Map();
  picks.forEach((ids, i) => {
    for (const id of [ids].flat()) marks.set(id, [...marks.get(id) ?? [], i + 1]);
  });
  const pickIds = [...marks.keys()];
  const spine = /* @__PURE__ */ new Set();
  for (const id of pickIds) for (const a of ancestry(h, h.nodes[id])) spine.add(a.id);
  const extra = /* @__PURE__ */ new Set();
  for (const id of pickIds) {
    const n = h.nodes[id];
    const siblings = n.parentId === null ? h.nodes.filter((x) => x.parentId === null) : h.nodes[n.parentId].childIds.map((c) => h.nodes[c]);
    for (const s of siblings) extra.add(s.id);
    for (const c of n.childIds) extra.add(c);
  }
  const lines = [];
  const render = (ids, indent) => {
    const pad = "  ".repeat(indent);
    const shown = ids.filter((id) => spine.has(id) || extra.has(id) && area(h.nodes[id]) > 0 && named(h.nodes[id]));
    const spineAt = shown.flatMap((id, i) => spine.has(id) ? [i] : []);
    const nearest = shown.map((id, i) => ({ id, d: spine.has(id) ? -1 : Math.min(...spineAt.map((s) => Math.abs(s - i)), Infinity) })).filter((x) => x.d >= 0).sort((a, b) => a.d - b.d).slice(0, MAX_SIBLINGS);
    const keep = /* @__PURE__ */ new Set([...shown.filter((id) => spine.has(id)), ...nearest.map((x) => x.id)]);
    for (const id of shown) {
      if (!keep.has(id)) continue;
      const n = h.nodes[id];
      const f = flags(n);
      const m = marks.get(id);
      lines.push(`${pad}${label(n)}${f ? ` (${f})` : ""}${m ? `  \u25C0 ${m.map((k) => `[${k}]`).join(" ")}` : ""}`);
      if (spine.has(id)) render(n.childIds, indent + 1);
    }
  };
  const roots = new Set(pickIds.map((id) => treeRoot(h, h.nodes[id]).id));
  const outermost = [...roots].filter((id) => !ancestry(h, h.nodes[id]).some((a) => a.id !== id && roots.has(a.id) && spine.has(a.id)));
  render(
    outermost.sort((a, b) => a - b),
    0
  );
  return lines.join("\n");
}
function chatText(capture, picks) {
  const h = capture.hierarchy;
  const ios = capture.platform === "ios";
  const where = [capture.activity && `from \`${capture.activity}\``, capture.device && `on ${capture.device}`].filter(Boolean).join(" ");
  const lines = [
    `${ios ? "iOS" : "Android"} UI components picked with AgentSee${where ? ` ${where}` : ""}. The red numbered boxes in the screenshot match [n] below.`,
    ...ios ? ["iOS elements come from the accessibility tree: Button/Text/... are accessibility roles, #name is the accessibility identifier, and bounds are screenshot pixels."] : [],
    ""
  ];
  picks.forEach((p, i) => {
    const note = p.note.trim();
    if ("area" in p) {
      const r = p.area;
      lines.push(`[${i + 1}] Selected area${note ? ` \u2014 ${note}` : ""}`);
      lines.push(`    [${r.x1},${r.y1}][${r.x2},${r.y2}]`);
      if (p.elements.length) {
        lines.push("    the box has these components:");
        for (const e of p.elements) {
          const s = e.sources[0];
          lines.push(`      - ${label(e.node)}${s ? ` \xB7 source: ${s.file}:${s.line} (${s.kind})` : ""}`);
        }
      } else {
        lines.push("    the box has no component with an id or text");
      }
      const outer = enclosing(h, r);
      if (outer) lines.push(`    inside: ${shortPath(ancestry(h, outer)) || label(outer)}`);
      return;
    }
    const n = p.node;
    const b = n.bounds;
    lines.push(`[${i + 1}] ${label(n)}${note ? ` \u2014 ${note}` : ""}`);
    const f = flags(n);
    lines.push(`    ${n.className} \xB7 [${b.x1},${b.y1}][${b.x2},${b.y2}]${f ? ` \xB7 ${f}` : ""}`);
    const here = p.sources.filter((s) => !s.elsewhere).slice(0, MAX_SOURCES);
    const elsewhere = p.sources.filter((s) => s.elsewhere).slice(0, MAX_SOURCES);
    lines.push(`    source: ${here.length ? here.map((s) => `${s.file}:${s.line} (${s.kind})`).join(", ") : "not found in this workspace"}`);
    if (elsewhere.length) lines.push(`    same id elsewhere: ${elsewhere.map((s) => `${s.file}:${s.line}`).join(", ")}`);
    const within = shortPath(ancestry(h, n).slice(0, -1));
    if (within) lines.push(`    in: ${within}`);
  });
  const tree = trimmedTree(
    h,
    picks.map((p) => "area" in p ? p.elements.map((e) => e.node.id) : p.node.id)
  );
  if (tree) lines.push("", "Screen hierarchy around the picks (nearby elements only):", tree);
  return lines.join("\n");
}

// src/core/ios.ts
var import_node_child_process2 = require("node:child_process");
var import_node_fs2 = require("node:fs");
var os2 = __toESM(require("node:os"));
var path2 = __toESM(require("node:path"));
var IOS_PREFIX = "ios:";
var isIos = (serial) => !!serial?.startsWith(IOS_PREFIX);
var udidOf = (serial) => serial.slice(IOS_PREFIX.length);
var IosError = class extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
  code;
};
function exec(file, args, timeout = 2e4) {
  return new Promise((resolve2, reject) => {
    (0, import_node_child_process2.execFile)(file, args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024, timeout }, (err, stdout, stderr) => {
      if (err && !stdout) reject(new Error(`${path2.basename(file)} ${args.join(" ")} failed: ${(stderr || err.message).trim()}`));
      else resolve2(stdout);
    });
  });
}
function runtimeName(id) {
  const m = /SimRuntime\.([A-Za-z]+)-([\d-]+)$/.exec(id);
  return m ? `${m[1]} ${m[2].replace(/-/g, ".")}` : id;
}
function parseSimulators(json) {
  const data = JSON.parse(json);
  const out = [];
  for (const [runtime, list] of Object.entries(data.devices ?? {})) {
    for (const d of list) {
      if (d.state !== "Booted") continue;
      out.push({ serial: IOS_PREFIX + d.udid, label: `${d.name} (${runtimeName(runtime)})`, name: d.name, emulator: true, platform: "ios" });
    }
  }
  return out;
}
async function listSimulators() {
  if (process.platform !== "darwin") return [];
  try {
    return parseSimulators(await exec("xcrun", ["simctl", "list", "devices", "booted", "-j"], 15e3));
  } catch {
    return [];
  }
}
async function simScreenshot(udid) {
  const dir = await import_node_fs2.promises.mkdtemp(path2.join(os2.tmpdir(), "agentsee-sim-"));
  const file = path2.join(dir, "screen.png");
  try {
    await exec("xcrun", ["simctl", "io", udid, "screenshot", "--type=png", file], 3e4);
    return await import_node_fs2.promises.readFile(file);
  } finally {
    void import_node_fs2.promises.rm(dir, { recursive: true, force: true });
  }
}
function pngSize(png) {
  if (png.length < 24 || png.readUInt32BE(0) !== 2303741511) throw new Error("Not a PNG");
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}
async function dumpAccessibility(helper, simulatorName) {
  try {
    if (!((0, import_node_fs2.statSync)(helper).mode & 73)) (0, import_node_fs2.chmodSync)(helper, 493);
  } catch {
    throw new IosError("no-helper", "The iOS helper is missing from this build of AgentSee.");
  }
  const out = await exec(helper, [simulatorName]);
  let data;
  try {
    data = JSON.parse(out);
  } catch {
    throw new Error(`Unexpected output from the iOS helper: ${out.slice(0, 200)}`);
  }
  if (data.error) throw new IosError(data.code ?? "error", data.error);
  return data;
}
var ROLE_CLASS = {
  AXStaticText: "Text",
  AXTextField: "TextField",
  AXTextArea: "TextView",
  AXSecureTextField: "SecureTextField",
  AXCheckBox: "Toggle",
  AXRadioButton: "RadioButton",
  AXPopUpButton: "PopUpButton",
  AXSlider: "Slider",
  AXScrollArea: "ScrollView",
  AXHeading: "Heading"
};
var CLICKABLE = /* @__PURE__ */ new Set(["AXButton", "AXLink", "AXCheckBox", "AXRadioButton", "AXPopUpButton", "AXMenuButton", "AXCell", "AXTab", "AXIncrementor"]);
var TEXT_INPUT = /* @__PURE__ */ new Set(["AXTextField", "AXTextArea", "AXSecureTextField", "AXSearchField", "AXComboBox"]);
function roleClass(n) {
  if (n.subrole === "AXSwitch") return "Switch";
  if (n.subrole === "AXSecureTextField") return "SecureTextField";
  if (n.subrole === "AXSearchField") return "SearchField";
  return ROLE_CLASS[n.role] ?? (n.role.replace(/^AX/, "") || "Element");
}
function axToHierarchy(dump, pxWidth, pxHeight, app = "") {
  const c = dump.content;
  const sx = pxWidth / c.w;
  const sy = pxHeight / c.h;
  const toBounds = (f) => {
    if (!f) return { x1: 0, y1: 0, x2: 0, y2: 0 };
    const clamp = (v, max) => Math.min(max, Math.max(0, Math.round(v)));
    return {
      x1: clamp((f.x - c.x) * sx, pxWidth),
      y1: clamp((f.y - c.y) * sy, pxHeight),
      x2: clamp((f.x + f.w - c.x) * sx, pxWidth),
      y2: clamp((f.y + f.h - c.y) * sy, pxHeight)
    };
  };
  const nodes = [];
  const add = (n, parentId, depth) => {
    const node = {
      id: nodes.length,
      parentId,
      depth,
      childIds: [],
      packageName: app,
      resourceId: "",
      text: "",
      contentDesc: "",
      clickable: false,
      longClickable: false,
      scrollable: false,
      focusable: false,
      focused: false,
      enabled: true,
      checkable: false,
      checked: false,
      selected: false,
      password: false,
      ...n
    };
    nodes.push(node);
    if (parentId !== null) nodes[parentId].childIds.push(node.id);
    return node;
  };
  const root = add({ className: "Screen", bounds: { x1: 0, y1: 0, x2: pxWidth, y2: pxHeight } }, null, 0);
  const walk = (ax, parentId, depth) => {
    const toggle = ax.role === "AXCheckBox" || ax.subrole === "AXSwitch";
    const node = add(
      {
        className: roleClass(ax),
        resourceId: ax.id ?? "",
        contentDesc: ax.label ?? "",
        // Text fields and toggles carry their state in the value; other elements rarely have one.
        text: toggle ? ax.title ?? "" : ax.value ?? ax.title ?? "",
        bounds: toBounds(ax.frame),
        clickable: CLICKABLE.has(ax.role) || TEXT_INPUT.has(ax.role),
        focusable: TEXT_INPUT.has(ax.role),
        focused: !!ax.focused,
        scrollable: ax.role === "AXScrollArea",
        enabled: ax.enabled !== false,
        checkable: toggle,
        checked: toggle && (ax.value === "1" || ax.value === "true"),
        selected: !!ax.selected,
        password: ax.role === "AXSecureTextField" || ax.subrole === "AXSecureTextField"
      },
      parentId,
      depth
    );
    for (const k of ax.children ?? []) walk(k, node.id, depth + 1);
  };
  for (const n of dump.nodes) walk(n, root.id, 1);
  return { rotation: 0, nodes };
}

// src/core/session.ts
function createSession(host) {
  const panel = host.ui;
  let adbPath = "";
  let serial;
  let capture;
  let captureGen = 0;
  const known = /* @__PURE__ */ new Map();
  const sources = /* @__PURE__ */ new Map();
  async function refreshDevices() {
    adbPath = host.adbPath();
    panel.status("Looking for devices\u2026", "busy");
    const [android, simulators] = await Promise.all([
      listDevices({ adbPath }).then(
        (d) => ({ devices: d, error: void 0 }),
        (err) => ({ devices: [], error: errText(err) })
      ),
      listSimulators()
    ]);
    const devices = [...android.devices, ...simulators];
    if (android.error) host.log(`adb: ${android.error}`);
    if (android.error && !devices.length) {
      const message = android.error;
      panel.devices([], void 0);
      panel.status(/ENOENT/.test(message) ? "adb not found" : "adb failed", "error");
      if (/ENOENT/.test(message)) {
        panel.empty("adb not found", `Install Android SDK platform-tools, or ${host.adbHint}. For iOS, boot a simulator and press Recapture.`);
      } else {
        panel.empty("Couldn't list devices", escapeHtml(message));
      }
      return;
    }
    const usable = devices.filter((d) => !d.disabledReason);
    const last = host.lastDevice();
    serial = (usable.find((d) => d.serial === last) ?? usable[0])?.serial;
    known.clear();
    for (const d of devices) known.set(d.serial, d);
    const options = devices.map((d) => ({
      serial: d.serial,
      label: d.label,
      group: d.platform === "ios" ? "iOS Simulators" : d.emulator ? "Emulators" : "Devices",
      disabled: d.disabledReason
    }));
    panel.devices(options, serial);
    if (!serial) {
      panel.status(devices.length ? "Device not authorized" : "No device", "error");
      if (devices.length) {
        panel.empty("Allow USB debugging", "Unlock the device and accept the <b>Allow USB debugging?</b> prompt, then press Recapture.");
      } else {
        panel.empty(
          "No device connected",
          "Start an Android emulator, boot an iOS Simulator, or connect a device with USB debugging on, then press Recapture."
        );
      }
      return;
    }
    await captureScreen(true);
  }
  async function captureScreen(fresh) {
    if (!serial) return;
    const gen = ++captureGen;
    const device = serial;
    const info = known.get(device);
    if (fresh) {
      panel.loading(
        `Capturing ${info?.label ?? device}\u2026`,
        info?.platform === "ios" ? "Reading the screen and accessibility tree\u2026" : "Reading the screen and UI hierarchy\u2026"
      );
    }
    panel.status("Capturing\u2026", "busy");
    const started = Date.now();
    try {
      const next = isIos(device) ? await captureIos(device, info) : await captureAndroid(device);
      if (gen !== captureGen) return;
      capture = next;
      sources.clear();
      panel.showCapture(capture);
      panel.status(`${capture.hierarchy.nodes.length} nodes \xB7 ${((Date.now() - started) / 1e3).toFixed(1)}s`);
    } catch (err) {
      if (gen !== captureGen) return;
      host.log(`Capture failed: ${errText(err)}`);
      if (err instanceof IosError) {
        panel.status(err.message, "error");
        const help = iosHelp(err, info?.name ?? "the simulator", host.permissionApp);
        if (!capture) panel.empty(help.title, help.text);
      } else {
        panel.status(errText(err), "error");
      }
    }
  }
  async function captureAndroid(device) {
    const opts = { adbPath, serial: device };
    const [xml, png, activity] = await Promise.all([dumpHierarchy(opts), screenshot(opts), currentActivity(opts)]);
    return { hierarchy: parseHierarchy(xml), screenshot: png, activity, device, platform: "android", capturedAt: (/* @__PURE__ */ new Date()).toISOString() };
  }
  async function captureIos(device, info) {
    const name = info?.name;
    if (!name) throw new Error("Unknown simulator. Press Recapture to list devices again.");
    const [dump, png] = await Promise.all([dumpAccessibility(host.helper, name), simScreenshot(udidOf(device))]);
    const { width, height } = pngSize(png);
    return {
      hierarchy: axToHierarchy(dump, width, height),
      screenshot: png,
      device: info.label,
      platform: "ios",
      capturedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
  }
  function sourcesFor(id) {
    let p = sources.get(id);
    if (!p) {
      const node = capture.hierarchy.nodes[id];
      p = host.findSources(node, capture.platform, ancestry(capture.hierarchy, node).slice(0, -1)).catch(() => []);
      sources.set(id, p);
    }
    return p;
  }
  async function areaContents([x1, y1, x2, y2]) {
    const area2 = { x1, y1, x2, y2 };
    const elements = await Promise.all(
      elementsIn(capture.hierarchy, area2).map(async (node) => ({ node, sources: await sourcesFor(node.id) }))
    );
    return { area: area2, elements };
  }
  async function onMessage(msg) {
    switch (msg.type) {
      case "ready":
      case "refresh":
        capture = void 0;
        await refreshDevices();
        break;
      case "device":
        serial = msg.serial || void 0;
        if (serial) await host.rememberDevice(serial);
        capture = void 0;
        await captureScreen(true);
        break;
      case "recapture":
        if (serial) await captureScreen(!capture);
        else await refreshDevices();
        break;
      case "resolve":
        if (capture?.hierarchy.nodes[msg.id]) panel.sources(msg.id, await sourcesFor(msg.id));
        break;
      case "resolveArea": {
        if (!capture) break;
        const { elements } = await areaContents(msg.region);
        const first = new Map(elements.flatMap((e) => e.sources.slice(0, 1)).map((s) => [`${s.file}:${s.line}`, s]));
        panel.areaInfo(msg.key, elements.map((e) => label(e.node)), [...first.values()]);
        break;
      }
      case "openSource":
        await host.openSource(msg.file, msg.line);
        break;
      case "send": {
        if (!capture || !msg.picks.length) return panel.sent(false);
        const c = capture;
        let ok = false;
        try {
          const picks = [];
          for (const p of msg.picks) {
            if ("region" in p) {
              picks.push({ ...await areaContents(p.region), note: String(p.note ?? "") });
              continue;
            }
            const node = c.hierarchy.nodes[p.id];
            if (node) picks.push({ node, note: String(p.note ?? ""), sources: await sourcesFor(p.id) });
          }
          const png = Buffer.from(String(msg.dataUrl).replace(/^data:image\/png;base64,/, ""), "base64");
          await host.deliver(png, chatText(c, picks));
          ok = true;
        } finally {
          panel.sent(ok);
        }
        break;
      }
    }
  }
  return {
    /** Handle a message from the page; failures are shown there. */
    handle(msg) {
      return onMessage(msg).catch((err) => {
        host.log(`Error: ${errText(err)}`);
        panel.status(errText(err), "error");
      });
    },
    /** The page went away: drop the capture and any capture in flight. */
    reset() {
      captureGen++;
      capture = void 0;
    }
  };
}
function iosHelp(err, name, app) {
  const n = escapeHtml(name);
  const a = escapeHtml(app);
  switch (err.code) {
    case "not-trusted":
      return {
        title: `Allow Accessibility for ${a}`,
        text: `AgentSee reads the simulator screen through macOS Accessibility. Turn on <b>${a}</b> in System Settings \u203A Privacy &amp; Security \u203A Accessibility, then press Recapture.`
      };
    case "no-host":
    case "no-window":
      return {
        title: `Show ${n} in Device Hub`,
        text: `AgentSee reads the iOS screen from the window that shows it. Open Device Hub (Xcode \u203A Open Developer Tool) and show <b>${n}</b> in a window, then press Recapture.`
      };
    case "minimized":
      return { title: `${n} is minimised`, text: "Restore the Device Hub window that shows it, then press Recapture." };
    case "no-content":
      return { title: `${n} isn't on screen`, text: "Device Hub shows the simulator but not its screen. Wait for it to finish booting, then press Recapture." };
    default:
      return { title: "Couldn't read the simulator screen", text: escapeHtml(err.message) };
  }
}
function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
function errText(err) {
  return err instanceof Error ? err.message : String(err);
}

// src/core/sourceMap.ts
var EXCLUDE_DIRS = ["build", ".gradle", "node_modules", ".git", ".idea", "Pods", "DerivedData", ".dart_tool", ".build"];
var MAX_FILES = 5e3;
var MAX_REFS = 25;
var escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
var camel = (s) => s.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
var escapeXml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/'/g, "\\'").replace(/"/g, "&quot;");
function grep(files, re, kind, out) {
  for (const f of files) {
    if (out.length >= MAX_REFS) return;
    if (!re.test(f.text)) continue;
    const lines = f.text.split("\n");
    for (let i = 0; i < lines.length && out.length < MAX_REFS; i++) {
      if (re.test(lines[i])) {
        out.push({ file: f.file, line: i + 1, kind, preview: lines[i].trim().slice(0, 160) });
      }
    }
  }
}
async function findSources(index, node, platform = "android", ancestors = []) {
  if (platform === "ios") return findIosSources(node, index);
  const refs = [];
  const layouts = await index.files("**/res/layout*/**/*.xml");
  const code = await index.files("**/*.{kt,java}");
  if (node.resourceId) {
    const name = idName(node.resourceId);
    const n = escapeRe(name);
    if (node.resourceId.includes(":id/")) {
      grep(layouts, definesId(n), "layout-id", refs);
      markElsewhere(refs, layouts, ancestors);
      grep(code, new RegExp(`\\bR\\.id\\.${n}\\b`), "code-id", refs);
      const binding = camel(name);
      if (binding !== name || /^[a-z]/.test(name)) {
        const bound = code.filter((f) => /\wBinding\b/.test(f.text));
        grep(bound, new RegExp(`(?<!\\bR\\.id)\\.${escapeRe(binding)}\\b(?!\\s*\\()`), "view-binding", refs);
      }
      markUnrelatedCode(refs, code, ancestors);
    }
    grep(code, new RegExp(`testTag\\(\\s*"${n}"`), "compose-testTag", refs);
  }
  const text = (node.text || node.contentDesc).trim();
  if (text && refs.length < 3 && text.length >= 2) {
    const values = await index.files("**/res/values*/strings*.xml");
    const stringNames = /* @__PURE__ */ new Set();
    const strRe = new RegExp(`<string\\s+name="([^"]+)"[^>]*>\\s*${escapeRe(escapeXml(text))}\\s*</string>`);
    for (const f of values) {
      const m = strRe.exec(f.text);
      if (m) stringNames.add(m[1]);
    }
    grep(values, strRe, "string-resource", refs);
    for (const s of stringNames) {
      const sn = escapeRe(s);
      grep([...layouts, ...code], new RegExp(`(@string/${sn}\\b|R\\.string\\.${sn}\\b)`), "string-usage", refs);
    }
    grep(code, new RegExp(`"${escapeRe(text)}"`), "literal-text", refs);
  }
  const order = ["layout-id", "compose-testTag", "string-resource", "code-id", "view-binding", "string-usage", "literal-text"];
  return refs.sort((a, b) => Number(!!a.elsewhere) - Number(!!b.elsewhere) || order.indexOf(a.kind) - order.indexOf(b.kind));
}
var definesId = (name) => new RegExp(`\\bandroid:id\\s*=\\s*"@\\+?id/${name}"`);
function markElsewhere(refs, layouts, ancestors) {
  const around = ownIds(ancestors).map((name) => definesId(escapeRe(name)));
  const scores = new Map(
    refs.map((r) => {
      const text = layouts.find((f) => f.file === r.file).text;
      return [r.file, around.filter((re) => re.test(text)).length];
    })
  );
  const best = Math.max(0, ...scores.values());
  for (const r of refs) if (scores.get(r.file) < best) r.elsewhere = true;
}
var ownIds = (nodes) => nodes.filter((n) => n.resourceId.includes(":id/") && !n.resourceId.startsWith("android:")).map((n) => idName(n.resourceId));
function usesLayout(files) {
  const names = files.map((f) => f.slice(f.lastIndexOf("/") + 1).replace(/\.xml$/, ""));
  if (!names.length) return void 0;
  const alternatives = names.flatMap((n) => {
    const camelName = camel(n);
    return [`R\\.layout\\.${escapeRe(n)}\\b`, `\\b${escapeRe(camelName[0].toUpperCase() + camelName.slice(1))}Binding\\b`];
  });
  return new RegExp(alternatives.join("|"));
}
function markUnrelatedCode(refs, code, ancestors) {
  const layoutFiles = (elsewhere) => usesLayout(refs.filter((r) => r.kind === "layout-id" && !!r.elsewhere === elsewhere).map((r) => r.file));
  const own = layoutFiles(false);
  const other = layoutFiles(true);
  const around = ownIds(ancestors).map((name) => new RegExp(`\\bR\\.id\\.${escapeRe(name)}\\b`));
  const inCode = refs.filter((r) => r.kind === "code-id" || r.kind === "view-binding");
  const text = (r) => code.find((f) => f.file === r.file).text;
  const score = new Map(inCode.map((r) => [r, Number(own?.test(text(r)) ?? false) * 2 + around.filter((re) => re.test(text(r))).length]));
  const found = inCode.some((r) => score.get(r) > 0);
  for (const r of inCode) if (score.get(r) === 0 && (found || other?.test(text(r)))) r.elsewhere = true;
  refs.sort((a, b) => (score.get(b) ?? 0) - (score.get(a) ?? 0));
}
function searchText(node) {
  const t = (node.contentDesc || node.text).split("\n")[0].trim();
  return t.replace(/,\s*(Tab \d+ of \d+|\d+ unread)$/i, "").trim();
}
async function findIosSources(node, idx) {
  const refs = [];
  const code = await idx.files("**/*.{swift,m,dart}");
  if (node.resourceId) {
    const n = escapeRe(node.resourceId);
    grep(code, new RegExp(`(accessibilityIdentifier\\s*[(=]\\s*|identifier:\\s*|Key\\(\\s*)["']${n}["']`), "accessibility-id", refs);
    if (!refs.length) grep(code, new RegExp(`["']${n}["']`), "literal-text", refs);
  }
  const text = searchText(node);
  if (text.length >= 2 && refs.length < 3) {
    const t = escapeRe(text);
    const strings = await idx.files("**/*.{strings,arb}");
    const keyRe = new RegExp(`^\\s*"([^"]+)"\\s*[=:]\\s*"${t}"`, "m");
    const keys = /* @__PURE__ */ new Set();
    for (const f of strings) {
      const m = keyRe.exec(f.text);
      if (m) keys.add(m[1]);
    }
    grep(strings, new RegExp(`"\\s*[=:]\\s*"${t}"`), "string-resource", refs);
    for (const k of keys) grep(code, new RegExp(`["']${escapeRe(k)}["']|\\.${escapeRe(k)}\\b`), "string-usage", refs);
    grep(code, new RegExp(`["']${t}["']`), "literal-text", refs);
  }
  const order = ["accessibility-id", "string-resource", "string-usage", "literal-text"];
  return refs.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}

// src/core/page.ts
function nonce() {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  return Array.from({ length: 32 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
}
var ICON = {
  phone: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="4" y="1.5" width="8" height="13" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M7 12.5h2" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>',
  refresh: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13 8a5 5 0 1 1-1.6-3.7M13 2.5v3h-3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  x: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7m0-7l-7 7" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
  file: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 1.5h5l3 3v10H4z M9 1.5v3h3" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/></svg>',
  pointer: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3l12 7.5-5.2 1.2 3.3 6.3-2.4 1.2-3.3-6.3L6 16z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>',
  plug: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="2.5" width="10" height="19" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M10.5 18.5h3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M3 9l3 3-3 3M21 9l-3 3 3 3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>'
};
function html({ cspSource = "", connectSrc = "" } = {}) {
  const n = nonce();
  return (
    /* html */
    `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: ${cspSource}; connect-src ${connectSrc || "'none'"}; style-src 'nonce-${n}'; script-src 'nonce-${n}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>AgentSee</title>
<style nonce="${n}">
  :root {
    color-scheme: light dark;
    --pick: #e5484d;
    --pick-soft: rgba(229, 72, 77, .10);
    --hover: #3b8eea;
    --fg: var(--vscode-foreground);
    --muted: var(--vscode-descriptionForeground);
    --border: var(--vscode-widget-border, var(--vscode-panel-border, rgba(128,128,128,.25)));
    --bg: var(--vscode-editor-background);
    --side: var(--vscode-sideBar-background, var(--vscode-editor-background));
    --raised: var(--vscode-editorWidget-background, var(--vscode-editor-background));
    --mono: var(--vscode-editor-font-family, ui-monospace, Menlo, monospace);
    --bar-h: 40px;
  }
  * { box-sizing: border-box; }
  body { margin: 0; height: 100vh; overflow: hidden; font-family: var(--vscode-font-family, system-ui); font-size: var(--vscode-font-size, 13px); color: var(--fg); background: var(--bg); }
  svg { width: 16px; height: 16px; flex: none; }
  button { font: inherit; cursor: pointer; border-radius: 4px; }
  kbd { font-family: inherit; font-size: 11px; padding: 0 4px; border-radius: 3px; border: 1px solid currentColor; opacity: .55; margin-left: 6px; }

  /* toolbar */
  .bar { height: var(--bar-h); display: flex; align-items: center; gap: 10px; padding: 0 12px; border-bottom: 1px solid var(--border); background: var(--side); }
  .device { display: flex; align-items: center; gap: 6px; color: var(--muted); }
  .device select { font: inherit; color: var(--vscode-dropdown-foreground, var(--fg)); background: var(--vscode-dropdown-background, transparent); border: 1px solid var(--vscode-dropdown-border, var(--border)); border-radius: 4px; padding: 3px 6px; max-width: 260px; }
  .icon-btn { display: inline-flex; align-items: center; gap: 5px; padding: 4px 8px; color: var(--fg); background: transparent; border: 1px solid transparent; }
  .icon-btn:hover { background: var(--vscode-toolbar-hoverBackground, rgba(128,128,128,.15)); }
  .meta { flex: 1; min-width: 0; display: flex; gap: 8px; align-items: baseline; white-space: nowrap; overflow: hidden; }
  .meta .act { font-weight: 600; overflow: hidden; text-overflow: ellipsis; }
  .meta .sub { color: var(--muted); font-size: 12px; overflow: hidden; text-overflow: ellipsis; }
  .status { display: flex; align-items: center; gap: 6px; color: var(--muted); font-size: 12px; white-space: nowrap; max-width: 45%; overflow: hidden; text-overflow: ellipsis; }
  .status.error { color: var(--vscode-errorForeground, #f14c4c); }
  .spinner { width: 12px; height: 12px; border-radius: 50%; border: 2px solid currentColor; border-right-color: transparent; animation: spin .7s linear infinite; flex: none; }
  @keyframes spin { to { transform: rotate(360deg); } }

  /* layout */
  main { display: grid; grid-template-columns: minmax(0, 1fr) 320px; height: calc(100vh - var(--bar-h)); }
  .screen-area { container-type: size; min-width: 0; min-height: 0; position: relative; display: flex; align-items: center; justify-content: center; padding: 20px; overflow: auto;
    background-color: var(--bg);
    background-image: radial-gradient(circle, color-mix(in srgb, var(--fg) 12%, transparent) 1px, transparent 1.2px);
    background-size: 18px 18px; }

  /* device frame */
  .frame { position: relative; padding: 9px; border-radius: 34px; background: #0d0d0f; box-shadow: 0 0 0 1px rgba(255,255,255,.08), 0 18px 50px rgba(0,0,0,.35); }
  .screen { position: relative; }
  #shot { display: block; max-width: calc(100cqw - 18px); max-height: calc(100cqh - 18px); border-radius: 26px; user-select: none; -webkit-user-drag: none; }
  #overlay { position: absolute; inset: 0; cursor: crosshair; }
  .box { position: absolute; pointer-events: none; border-radius: 3px; }
  #hover { border: 1.5px dashed var(--hover); background: rgba(59,142,234,.12); }
  #drag { border: 2px dashed var(--pick); background: var(--pick-soft); }
  .pick { border: 2px solid var(--pick); background: var(--pick-soft); transition: box-shadow .12s; }
  .pick.hl { box-shadow: 0 0 0 4px rgba(229,72,77,.35); background: rgba(229,72,77,.2); }
  .badge { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 50%; background: var(--pick); color: #fff; font-size: 11px; font-weight: 700; flex: none; box-shadow: 0 0 0 2px #fff; }
  .pick .badge { position: absolute; left: -10px; top: -10px; }
  #tip { position: absolute; pointer-events: none; z-index: 3; padding: 4px 8px; border-radius: 4px; white-space: nowrap; font-size: 11.5px;
    background: var(--vscode-editorHoverWidget-background, #252526); color: var(--vscode-editorHoverWidget-foreground, var(--fg)); border: 1px solid var(--vscode-editorHoverWidget-border, var(--border)); box-shadow: 0 4px 14px rgba(0,0,0,.25); }
  #tip .dim { color: var(--muted); margin-left: 6px; }
  .dimmer { position: absolute; inset: 9px; border-radius: 26px; background: rgba(0,0,0,.35); display: flex; align-items: center; justify-content: center; color: #fff; }
  .dimmer .spinner { width: 28px; height: 28px; border-width: 3px; }

  /* loading skeleton: a phone-shaped placeholder while the first capture from a device runs */
  .skeleton .screen { height: min(100cqh - 18px, (100cqw - 18px) * 2.22, 1000px); aspect-ratio: 9 / 20; border-radius: 26px; overflow: hidden; position: relative;
    background: color-mix(in srgb, var(--fg) 7%, var(--bg)); }
  .skeleton .shimmer { position: absolute; inset: 0; background: linear-gradient(100deg, transparent 30%, color-mix(in srgb, var(--fg) 9%, transparent) 50%, transparent 70%);
    background-size: 250% 100%; animation: shimmer 1.4s ease-in-out infinite; }
  @keyframes shimmer { from { background-position: 120% 0; } to { background-position: -120% 0; } }
  .skeleton .bones { position: absolute; top: 9%; left: 8%; right: 8%; display: flex; flex-direction: column; gap: 14px; }
  .skeleton .bone { flex: none; height: 22px; border-radius: 6px; background: color-mix(in srgb, var(--fg) 10%, transparent); }
  .skeleton .bone.short { width: 55%; }
  .skeleton .bone.round { width: 64px; height: 64px; border-radius: 50%; align-self: center; margin-bottom: 10px; }
  .skeleton .bone.tall { height: 52px; border-radius: 12px; }
  .skeleton .caption { position: absolute; left: 0; right: 0; bottom: 12%; display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; padding: 0 12px; }
  .skeleton .caption .spinner { width: 22px; height: 22px; border-width: 2.5px; color: var(--fg); margin-bottom: 4px; }
  .skeleton .caption b { font-size: 13px; color: var(--fg); }
  .skeleton .caption span { font-size: 12px; color: var(--muted); }

  /* empty and error states */
  .empty { max-width: 360px; text-align: center; color: var(--muted); }
  .empty .glyph { width: 56px; height: 56px; margin: 0 auto 14px; border-radius: 16px; display: flex; align-items: center; justify-content: center; background: var(--raised); border: 1px solid var(--border); color: var(--fg); }
  .empty .glyph svg { width: 28px; height: 28px; }
  .empty h3 { margin: 0 0 6px; font-size: 14px; color: var(--fg); }
  .empty p { margin: 0 0 14px; line-height: 1.5; }
  .empty code { font-family: var(--mono); font-size: 12px; }
  .empty .spinner { width: 26px; height: 26px; border-width: 3px; margin: 0 auto 14px; }

  /* side panel */
  aside { display: flex; flex-direction: column; min-height: 0; border-left: 1px solid var(--border); background: var(--side); }
  .side-head { display: flex; align-items: center; gap: 8px; padding: 12px 14px 8px; font-size: 11px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
  .count { min-width: 18px; padding: 0 6px; height: 18px; border-radius: 9px; display: inline-flex; align-items: center; justify-content: center; background: var(--vscode-badge-background, #4d4d4d); color: var(--vscode-badge-foreground, #fff); font-size: 11px; letter-spacing: 0; }
  .list { flex: 1; min-height: 0; overflow: auto; padding: 0 10px 10px; display: flex; flex-direction: column; gap: 8px; }
  .placeholder { margin: 6px 4px; padding: 22px 16px; border: 1px dashed var(--border); border-radius: 8px; text-align: center; color: var(--muted); line-height: 1.5; }
  .placeholder svg { width: 24px; height: 24px; display: block; margin: 0 auto 8px; opacity: .8; }
  .list > * { flex: none; }
  .card { border: 1px solid var(--border); border-radius: 8px; padding: 9px 10px; background: var(--raised); transition: border-color .12s; }
  .card:hover, .card.hl { border-color: color-mix(in srgb, var(--pick) 70%, transparent); }
  .card .row { display: flex; gap: 9px; align-items: flex-start; }
  .card .badge { margin-top: 1px; box-shadow: none; }
  .titles { flex: 1; min-width: 0; }
  .name { font-family: var(--mono); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sub { color: var(--muted); font-size: 11.5px; margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .x { padding: 2px; display: inline-flex; color: var(--muted); background: none; border: none; }
  .x:hover { color: var(--fg); background: var(--vscode-toolbar-hoverBackground, rgba(128,128,128,.15)); }
  .note { width: 100%; margin-top: 8px; font: inherit; font-size: 12.5px; color: var(--vscode-input-foreground, var(--fg)); background: var(--vscode-input-background, transparent); border: 1px solid var(--vscode-input-border, var(--border)); border-radius: 4px; padding: 5px 7px; }
  .note:focus { outline: 1px solid var(--vscode-focusBorder, #007fd4); outline-offset: -1px; }
  .note::placeholder { color: var(--vscode-input-placeholderForeground, var(--muted)); }
  .src { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 7px; font-size: 11.5px; color: var(--muted); }
  .chip { display: inline-flex; align-items: center; gap: 4px; padding: 2px 7px 2px 5px; border-radius: 10px; border: 1px solid var(--border); color: var(--vscode-textLink-foreground, #3794ff); background: none; font-size: 11.5px; max-width: 100%; }
  .chip svg { width: 12px; height: 12px; }
  .chip span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .chip:hover { border-color: currentColor; }
  .foot { padding: 10px; border-top: 1px solid var(--border); display: flex; gap: 8px; }
  .primary { flex: 1; display: inline-flex; align-items: center; justify-content: center; padding: 7px 10px; border: none; color: var(--vscode-button-foreground, #fff); background: var(--vscode-button-background, #0e639c); font-weight: 600; }
  .primary:hover:not(:disabled) { background: var(--vscode-button-hoverBackground, #1177bb); }
  .primary:disabled { opacity: .45; cursor: default; }
  .secondary { padding: 7px 10px; border: none; color: var(--vscode-button-secondaryForeground, var(--fg)); background: var(--vscode-button-secondaryBackground, rgba(128,128,128,.2)); }
  .secondary:disabled { opacity: .45; cursor: default; }
  .secondary:hover:not(:disabled) { background: var(--vscode-button-secondaryHoverBackground, rgba(128,128,128,.3)); }
  /* narrow, as in the side bar: the screen on top, the picks below it */
  @media (max-width: 640px) {
    body { display: flex; flex-direction: column; }
    .bar { height: auto; flex: none; flex-wrap: wrap; gap: 4px 8px; padding: 6px 8px; }
    .device { flex: 1; min-width: 0; }
    .device select { width: 100%; max-width: none; }
    .meta { order: 3; flex-basis: 100%; }
    .meta:has(.act:empty) { display: none; }
    .status { order: 4; flex-basis: 100%; max-width: 100%; }
    .status:empty { display: none; }
    main { flex: 1; min-height: 0; height: auto; grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr) var(--picks-h); }
    .screen-area { padding: 10px; }
    /* a fixed height, so the screenshot doesn't resize as picks are added; the list scrolls */
    :root { --picks-h: clamp(200px, 36vh, 300px); }
    aside { border-left: none; border-top: 1px solid var(--border); overflow: hidden; }
    .side-head { padding: 8px 12px 6px; }
    .placeholder { margin: 0 4px; padding: 10px; }
    .placeholder svg { display: none; }
    .foot { padding: 8px; }
  }
  [hidden] { display: none !important; }
</style>
</head>
<body>
<header class="bar">
  <label class="device" title="Device or emulator">${ICON.phone}<select id="device"><option>Looking for devices\u2026</option></select></label>
  <button id="recapture" class="icon-btn" title="Capture the screen again (clears the picks)">${ICON.refresh}Recapture</button>
  <div class="meta"><span class="act" id="act"></span><span class="sub" id="actSub"></span></div>
  <div class="status" id="status"></div>
</header>
<main>
  <section class="screen-area" id="area">
    <div class="empty" id="empty">
      <div class="spinner" id="emptySpin"></div>
      <div class="glyph" id="emptyGlyph" hidden>${ICON.plug}</div>
      <h3 id="emptyTitle">Looking for devices\u2026</h3>
      <p id="emptyText"></p>
    </div>
    <div class="frame skeleton" id="skeleton" hidden>
      <div class="screen">
        <div class="bones"><div class="bone round"></div><div class="bone short"></div><div class="bone"></div><div class="bone tall"></div><div class="bone tall"></div><div class="bone"></div></div>
        <div class="shimmer"></div>
        <div class="caption"><div class="spinner"></div><b id="loadTitle">Capturing\u2026</b><span id="loadDetail"></span><span id="loadTime"></span></div>
      </div>
    </div>
    <div class="frame" id="stage" hidden>
      <div class="screen">
        <img id="shot" alt="Device screenshot">
        <div id="overlay"><div id="hover" class="box" hidden></div><div id="drag" class="box" hidden></div><div id="picks"></div><div id="tip" hidden></div></div>
      </div>
      <div class="dimmer" id="busy" hidden><div class="spinner"></div></div>
    </div>
  </section>
  <aside>
    <div class="side-head">Picks <span class="count" id="count">0</span></div>
    <div class="list" id="list"></div>
    <div class="foot">
      <button id="send" class="primary" disabled><span id="sendLabel">Send to chat</span><kbd>\u21B5</kbd></button>
      <button id="clear" class="secondary" disabled>Clear<kbd>Esc</kbd></button>
    </div>
  </aside>
</main>
<script nonce="${n}">
  const vscode = acquireVsCodeApi();
  const $ = (id) => document.getElementById(id);
  const ICON_FILE = ${JSON.stringify(ICON.file)};
  const ICON_X = ${JSON.stringify(ICON.x)};
  const ICON_POINTER = ${JSON.stringify(ICON.pointer)};
  let nodes = [];
  let picks = []; // { id, note, sources } or, for a dragged area, { key, region, labels, note, sources }
  let nextKey = 0;
  let sending = false;
  const boundsOf = (p) => p.region || nodes[p.id].b;
  let hasScreen = false;

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const area = (b) => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
  const size = (b) => (b[2] - b[0]) + '\xD7' + (b[3] - b[1]);

  // Same rule as hierarchy.ts: smallest area under the point, then deepest.
  function hit(x, y) {
    let best = null;
    for (const n of nodes) {
      const b = n.b;
      if (area(b) === 0 || x < b[0] || x >= b[2] || y < b[1] || y >= b[3]) continue;
      if (!best || area(b) < area(best.b) || (area(b) === area(best.b) && n.depth > best.depth)) best = n;
    }
    return best;
  }
  const scale = () => { const img = $('shot'); return img.naturalWidth ? img.clientWidth / img.naturalWidth : 1; };
  function place(el, b) {
    const s = scale();
    el.style.left = b[0] * s + 'px';
    el.style.top = b[1] * s + 'px';
    el.style.width = (b[2] - b[0]) * s + 'px';
    el.style.height = (b[3] - b[1]) * s + 'px';
    el.hidden = false;
  }
  function toDevice(ev) {
    const r = $('overlay').getBoundingClientRect();
    const s = scale();
    return [(ev.clientX - r.left) / s, (ev.clientY - r.top) / s];
  }

  // ---- screen area states: empty/error message, loading skeleton, or the screenshot ----
  let loadTimer = null;
  let loading = false;
  function stopLoading() {
    loading = false;
    clearInterval(loadTimer);
    $('skeleton').hidden = true;
  }
  function showLoading(title, detail) {
    hasScreen = false;
    picks = [];
    endDrag();
    renderPicks();
    $('stage').hidden = true;
    $('empty').hidden = true;
    $('skeleton').hidden = false;
    $('loadTitle').textContent = title;
    $('loadDetail').textContent = detail || '';
    $('act').textContent = '';
    $('actSub').textContent = '';
    if (!loading) {
      const started = Date.now();
      clearInterval(loadTimer);
      $('loadTime').textContent = '';
      loadTimer = setInterval(() => { $('loadTime').textContent = ((Date.now() - started) / 1000).toFixed(1) + 's'; }, 100);
    }
    loading = true;
  }
  function showEmpty(title, text, spinning) {
    hasScreen = false;
    stopLoading();
    $('stage').hidden = true;
    $('empty').hidden = false;
    $('emptySpin').hidden = !spinning;
    $('emptyGlyph').hidden = !!spinning;
    $('emptyTitle').textContent = title;
    $('emptyText').innerHTML = text || '';
  }

  // ---- picks ----
  function srcHtml(p) {
    if (p.sources === undefined) return '<span>Finding source\u2026</span>';
    if (!p.sources.length) return '<span>No source found in this workspace</span>';
    return p.sources.slice(0, 3).map((s) =>
      '<button class="chip" data-file="' + esc(s.file) + '" data-line="' + s.line + '" title="' + esc(s.file + ':' + s.line + ' (' + s.kind + ')') + '">' +
      ICON_FILE + '<span>' + esc(s.file.split('/').pop() + ':' + s.line) + '</span></button>').join('');
  }
  function bindLinks(card) {
    for (const a of card.querySelectorAll('[data-file]')) {
      a.addEventListener('click', () => vscode.postMessage({ type: 'openSource', file: a.dataset.file, line: +a.dataset.line }));
    }
  }
  function highlight(i, on) {
    $('picks').children[i]?.classList.toggle('hl', on);
    $('list').querySelector('.card[data-i="' + i + '"]')?.classList.toggle('hl', on);
  }
  function titles(p) {
    if (!p.region) {
      const n = nodes[p.id];
      return { name: n.label, sub: [n.cls, size(n.b), n.flags].filter(Boolean).join(' \xB7 '), hint: n.label };
    }
    const count = !p.labels ? '\u2026' : p.labels.length === 1 ? '1 element' : p.labels.length + ' elements';
    return { name: 'Selected area', sub: size(p.region) + ' \xB7 ' + count, hint: (p.labels || []).join('\\n') };
  }
  function renderPicks(focusIndex) {
    $('picks').innerHTML = '';
    picks.forEach((p, i) => {
      const box = document.createElement('div');
      box.className = 'box pick';
      box.innerHTML = '<span class="badge">' + (i + 1) + '</span>';
      $('picks').appendChild(box);
      place(box, boundsOf(p));
    });
    if (!picks.length) {
      $('list').innerHTML = '<div class="placeholder">' + ICON_POINTER + 'Click a component on the screen to pick it,<br>or drag to select an area.</div>';
    } else {
      $('list').innerHTML = picks.map((p, i) => {
        const t = titles(p);
        return '<div class="card" data-i="' + i + '"><div class="row"><span class="badge">' + (i + 1) + '</span>' +
          '<div class="titles"><div class="name" title="' + esc(t.hint) + '">' + esc(t.name) + '</div>' +
          '<div class="sub" title="' + esc(t.hint) + '">' + esc(t.sub) + '</div></div>' +
          '<button class="x" title="Remove">' + ICON_X + '</button></div>' +
          '<input class="note" placeholder="Add a note (optional)" value="' + esc(p.note) + '">' +
          '<div class="src">' + srcHtml(p) + '</div></div>';
      }).join('');
    }
    for (const card of $('list').querySelectorAll('.card')) {
      const i = +card.dataset.i;
      card.querySelector('.x').addEventListener('click', () => removePick(i));
      card.addEventListener('mouseenter', () => highlight(i, true));
      card.addEventListener('mouseleave', () => highlight(i, false));
      const input = card.querySelector('input');
      input.addEventListener('input', () => { picks[i].note = input.value; });
      // Enter sends (handled on the document); Esc only leaves the note.
      input.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); input.blur(); }
      });
      bindLinks(card);
    }
    if (focusIndex !== undefined) $('list').querySelectorAll('input')[focusIndex]?.focus();
    $('count').textContent = picks.length;
    $('clear').disabled = picks.length === 0;
    $('send').disabled = sending || picks.length === 0;
    $('sendLabel').textContent = picks.length > 1 ? 'Send ' + picks.length + ' picks to chat' : 'Send to chat';
  }
  function addPick(pick) {
    picks.push({ ...pick, note: '', sources: undefined });
    vscode.postMessage(pick.region ? { type: 'resolveArea', key: pick.key, region: pick.region } : { type: 'resolve', id: pick.id });
    renderPicks(picks.length - 1);
    $('list').lastElementChild?.scrollIntoView({ block: 'nearest' });
  }
  function removePick(i) {
    picks.splice(i, 1);
    renderPicks();
  }

  // ---- dragging an area ----
  const DRAG_PX = 5; // movement before a press counts as a drag rather than a click
  let drag = null; // { x, y, from: [device x, y], region }
  let dragged = false; // swallow the click that follows a drag
  function endDrag() {
    drag = null;
    $('drag').hidden = true;
  }
  $('overlay').addEventListener('mousedown', (ev) => {
    dragged = false;
    if (ev.button !== 0) return;
    ev.preventDefault(); // no image drag or text selection
    drag = { x: ev.clientX, y: ev.clientY, from: toDevice(ev), region: null };
  });
  window.addEventListener('mousemove', (ev) => {
    if (!drag) return;
    if (!drag.region && Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) < DRAG_PX) return;
    const img = $('shot');
    const to = toDevice(ev);
    const x = (v) => Math.round(Math.min(Math.max(v, 0), img.naturalWidth));
    const y = (v) => Math.round(Math.min(Math.max(v, 0), img.naturalHeight));
    drag.region = [x(Math.min(drag.from[0], to[0])), y(Math.min(drag.from[1], to[1])), x(Math.max(drag.from[0], to[0])), y(Math.max(drag.from[1], to[1]))];
    $('hover').hidden = true;
    $('tip').hidden = true;
    place($('drag'), drag.region);
  });
  window.addEventListener('mouseup', () => {
    if (!drag) return;
    const r = drag.region;
    endDrag();
    if (!r) return; // a plain click
    dragged = true;
    // A sliver is a slipped click, not an area.
    if ((r[2] - r[0]) * scale() >= DRAG_PX && (r[3] - r[1]) * scale() >= DRAG_PX) addPick({ key: ++nextKey, region: r });
  });

  $('overlay').addEventListener('mousemove', (ev) => {
    if (drag?.region) return;
    const n = hit(...toDevice(ev));
    if (!n) { $('hover').hidden = true; $('tip').hidden = true; return; }
    place($('hover'), n.b);
    const tip = $('tip');
    tip.innerHTML = esc(n.label) + '<span class="dim">' + size(n.b) + '</span>';
    tip.hidden = false;
    const r = $('overlay').getBoundingClientRect();
    const x = ev.clientX - r.left + 14;
    const y = ev.clientY - r.top + 16;
    tip.style.left = Math.max(0, Math.min(x, r.width - tip.offsetWidth)) + 'px';
    tip.style.top = (y + tip.offsetHeight > r.height ? y - tip.offsetHeight - 26 : y) + 'px';
  });
  $('overlay').addEventListener('mouseleave', () => { $('hover').hidden = true; $('tip').hidden = true; });
  $('overlay').addEventListener('click', (ev) => {
    if (dragged) { dragged = false; return; }
    const n = hit(...toDevice(ev));
    if (!n) return;
    const i = picks.findIndex((p) => p.id === n.id);
    if (i === -1) addPick({ id: n.id }); else removePick(i);
  });
  // The screenshot rescales when the view or the pick list changes size. Only move the boxes:
  // rebuilding the cards would take the focus out of a note being typed.
  new ResizeObserver(() => {
    if (hasScreen) picks.forEach((p, i) => { const box = $('picks').children[i]; if (box) place(box, boundsOf(p)); });
  }).observe($('shot'));

  // ---- the annotated image: screenshot + red boxes + numbered badges, at full resolution ----
  function annotated() {
    const img = $('shot');
    const w = img.naturalWidth, h = img.naturalHeight;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const line = Math.max(3, Math.round(w / 270));
    const r = Math.max(14, Math.round(w / 45));
    ctx.lineJoin = 'round';
    picks.forEach((p) => {
      const b = boundsOf(p);
      ctx.strokeStyle = '#e5484d';
      ctx.lineWidth = line;
      ctx.strokeRect(b[0] + line / 2, b[1] + line / 2, b[2] - b[0] - line, b[3] - b[1] - line);
    });
    // Badges last so they sit on top of every box.
    picks.forEach((p, i) => {
      const b = boundsOf(p);
      const cx = Math.min(Math.max(b[0], r), w - r), cy = Math.min(Math.max(b[1], r), h - r);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = '#e5484d';
      ctx.fill();
      ctx.lineWidth = Math.max(2, line / 1.5);
      ctx.strokeStyle = '#fff';
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = '600 ' + Math.round(r * 1.1) + 'px -apple-system, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), cx, cy + 1);
    });
    return c.toDataURL('image/png');
  }

  function send() {
    if (sending || !picks.length || !hasScreen) return;
    sending = true;
    $('send').disabled = true;
    vscode.postMessage({ type: 'send', dataUrl: annotated(), picks: picks.map((p) => (p.region ? { region: p.region, note: p.note } : { id: p.id, note: p.note })) });
  }
  $('send').addEventListener('click', send);
  const clearPicks = () => { picks = []; renderPicks(); };
  $('clear').addEventListener('click', clearPicks);
  $('recapture').addEventListener('click', () => vscode.postMessage({ type: 'recapture' }));
  $('device').addEventListener('change', () => {
    const sel = $('device');
    showLoading('Capturing ' + (sel.selectedOptions[0]?.textContent || 'device') + '\u2026', 'Reading the screen and UI hierarchy\u2026');
    vscode.postMessage({ type: 'device', serial: sel.value });
  });
  document.addEventListener('keydown', (ev) => {
    // Enter sends from anywhere, including a note field or a focused button. Not from the device dropdown.
    if (ev.target instanceof HTMLSelectElement || ev.isComposing) return;
    if (ev.key === 'Enter') { ev.preventDefault(); ev.stopPropagation(); send(); }
    else if (ev.key === 'Escape') {
      ev.preventDefault();
      // Esc during a drag only drops the drag.
      if (drag) { dragged = true; endDrag(); } else clearPicks();
    }
  });

  window.addEventListener('message', (ev) => {
    const m = ev.data;
    if (m.type === 'status') {
      const st = $('status');
      st.className = 'status ' + m.kind;
      st.innerHTML = (m.kind === 'busy' ? '<span class="spinner"></span>' : '') + '<span>' + esc(m.text) + '</span>';
      st.title = m.text;
      $('busy').hidden = !(m.kind === 'busy' && hasScreen);
      // Without a screen, a busy status shows as a spinner, and an error replaces the spinner,
      // but never a specific message (no device, adb missing) that is already showing.
      const spinning = loading || (!$('empty').hidden && !$('emptySpin').hidden);
      if (m.kind === 'busy' && !hasScreen && !loading) showEmpty(m.text, '', true);
      if (m.kind === 'error' && !hasScreen && spinning) showEmpty("Couldn't capture the screen", esc(m.text), false);
    } else if (m.type === 'sent') {
      sending = false;
      if (m.ok) picks = [];
      renderPicks();
    } else if (m.type === 'shortcut') {
      // Unsent picks are kept; otherwise show what's on the device now.
      if (!picks.length) vscode.postMessage({ type: 'refresh' });
    } else if (m.type === 'loading') {
      showLoading(m.title, m.detail);
    } else if (m.type === 'empty') {
      showEmpty(m.title, m.text, false);
    } else if (m.type === 'devices') {
      const sel = $('device');
      sel.innerHTML = '';
      if (!m.selected) {
        const o = document.createElement('option');
        o.value = '';
        o.textContent = m.devices.length ? 'No usable device' : 'No devices';
        o.disabled = true;
        o.selected = true;
        sel.appendChild(o);
      }
      for (const group of ['Emulators', 'iOS Simulators', 'Devices']) {
        const list = m.devices.filter((d) => d.group === group);
        if (!list.length) continue;
        const og = document.createElement('optgroup');
        og.label = group;
        for (const d of list) {
          const o = document.createElement('option');
          o.value = d.serial;
          o.textContent = d.disabled ? d.label + ' (' + d.disabled.split(':')[0] + ')' : d.label;
          o.disabled = !!d.disabled;
          og.appendChild(o);
        }
        sel.appendChild(og);
      }
      sel.value = m.selected || '';
    } else if (m.type === 'screen') {
      nodes = m.nodes;
      picks = [];
      const act = m.activity || '';
      const slash = act.indexOf('/');
      const cls = act.slice(slash + 1);
      $('act').textContent = m.heading || cls.slice(cls.lastIndexOf('.') + 1) || 'Unknown screen';
      $('actSub').textContent = [m.heading ? 'accessibility tree' : slash > 0 ? act.slice(0, slash) : '', m.time].filter(Boolean).join(' \xB7 ');
      $('act').parentElement.title = m.heading || act;
      const img = $('shot');
      img.onload = () => {
        hasScreen = true;
        stopLoading();
        $('empty').hidden = true;
        $('stage').hidden = false;
        $('busy').hidden = true;
        renderPicks();
      };
      img.src = m.image;
    } else if (m.type === 'sources' || m.type === 'area') {
      // Update only these lines of the card, so a note being typed isn't disturbed.
      picks.forEach((p, i) => {
        if (m.type === 'area' ? p.key !== m.key : p.region || p.id !== m.id) return;
        p.sources = m.sources;
        if (m.type === 'area') p.labels = m.labels;
        const card = $('list').querySelector('.card[data-i="' + i + '"]');
        if (!card) return;
        const t = titles(p);
        card.querySelector('.sub').textContent = t.sub;
        card.querySelector('.sub').title = t.hint;
        card.querySelector('.name').title = t.hint;
        card.querySelector('.src').innerHTML = srcHtml(p);
        bindLinks(card);
      });
    }
  });
  renderPicks();
  vscode.postMessage({ type: 'ready' });
</script>
</body>
</html>`
  );
}

// src/claude/bridge.ts
var LIGHT = {
  foreground: "#3b3b3b",
  descriptionForeground: "#717171",
  "editor-background": "#ffffff",
  "sideBar-background": "#f8f8f8",
  "editorWidget-background": "#ffffff",
  "widget-border": "#e5e5e5",
  "input-background": "#ffffff",
  "input-border": "#cecece",
  "dropdown-background": "#ffffff",
  "dropdown-border": "#cecece",
  "badge-background": "#cccccc",
  "badge-foreground": "#3b3b3b"
};
var DARK = {
  foreground: "#cccccc",
  descriptionForeground: "#9d9d9d",
  "editor-background": "#1f1f1f",
  "sideBar-background": "#181818",
  "editorWidget-background": "#202020",
  "widget-border": "#313131",
  "input-background": "#313131",
  "input-border": "#3c3c3c",
  "dropdown-background": "#313131",
  "dropdown-border": "#3c3c3c",
  "badge-background": "#616161",
  "badge-foreground": "#f8f8f8"
};
var vars = (theme) => Object.entries(theme).map(([k, v]) => `--vscode-${k}: ${v};`).join(" ");
var BRIDGE = `
window.acquireVsCodeApi = () => {
  const query = location.search;
  const events = new EventSource('events' + query);
  const opened = new Promise((resolve) => events.addEventListener('open', resolve, { once: true }));
  let done = false;
  const finish = (text) => {
    done = true;
    events.close();
    document.body.textContent = text;
    document.body.style.padding = '24px';
  };
  events.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.type === 'sent' && msg.ok) return finish('Sent to Claude. You can close this tab.');
    window.postMessage(msg, location.origin);
  });
  events.addEventListener('error', () => {
    if (done) return;
    // The server goes away when Claude stops waiting; a reload of this page can't bring it back.
    fetch('alive' + query).catch(() => finish('Claude is no longer waiting. Run /agentsee:pick again.'));
  });
  return {
    postMessage(msg) {
      // There is no editor to open the file in, so copy its location instead.
      if (msg.type === 'openSource') {
        navigator.clipboard.writeText(msg.file + ':' + msg.line);
        window.postMessage({ type: 'status', text: 'Copied ' + msg.file + ':' + msg.line, kind: 'info' }, location.origin);
        return;
      }
      opened.then(() => fetch('message' + query, { method: 'POST', body: JSON.stringify(msg) }));
    },
  };
};
`;
function webPage() {
  const page = html({ connectSrc: "'self'" });
  const nonce2 = /nonce-([A-Za-z0-9]+)/.exec(page)[1];
  const theme = `<style nonce="${nonce2}">:root { ${vars(LIGHT)} } @media (prefers-color-scheme: dark) { :root { ${vars(DARK)} } }</style>`;
  return page.replace("</head>", () => `${theme}
</head>`).replace("<body>", () => `<body>
<script nonce="${nonce2}">${BRIDGE}</script>`).replace(">Send to chat<", ">Send to Claude<").replaceAll("picks to chat'", "picks to Claude'").replace(": 'Send to chat';", ": 'Send to Claude';");
}

// src/claude/workspace.ts
var import_node_fs3 = require("node:fs");
var os3 = __toESM(require("node:os"));
var path3 = __toESM(require("node:path"));
var SOURCE = /\.(xml|kt|java|swift|m|dart|strings|arb)$/;
var MAX_BYTES = 2 * 1024 * 1024;
var MAX_DEPTH = 20;
function globToRegExp(glob) {
  const body = glob.replace(/\*\*\/|\*\*|\*|\{[^}]*\}|[.+?^$()|[\]\\]/g, (t) => {
    if (t === "**/") return "(?:.*/)?";
    if (t === "**") return ".*";
    if (t === "*") return "[^/]*";
    if (t[0] === "{") return `(?:${t.slice(1, -1).split(",").join("|")})`;
    return `\\${t}`;
  });
  return new RegExp(`^${body}$`);
}
function nodeWorkspace(root) {
  let listing;
  const cache = /* @__PURE__ */ new Map();
  async function list() {
    const resolved = path3.resolve(root);
    if (resolved === os3.homedir() || resolved === path3.parse(resolved).root) return [];
    const found = [];
    const walk = async (dir, depth) => {
      const entries = await import_node_fs3.promises.readdir(path3.join(root, dir), { withFileTypes: true }).catch(() => []);
      for (const e of entries) {
        if (found.length >= MAX_FILES) return;
        const rel = dir ? `${dir}/${e.name}` : e.name;
        if (e.isDirectory()) {
          if (depth < MAX_DEPTH && !EXCLUDE_DIRS.includes(e.name)) await walk(rel, depth + 1);
        } else if (e.isFile() && SOURCE.test(e.name)) {
          found.push(rel);
        }
      }
    };
    await walk("", 0);
    return found.sort();
  }
  const read = (file) => {
    let f = cache.get(file);
    if (!f) {
      const full = path3.join(root, file);
      f = import_node_fs3.promises.stat(full).then(async (s) => ({ file, text: s.size > MAX_BYTES ? "" : await import_node_fs3.promises.readFile(full, "utf8") })).catch(() => ({ file, text: "" }));
      cache.set(file, f);
    }
    return f;
  };
  return {
    async files(glob) {
      const re = globToRegExp(glob);
      const names = (await (listing ??= list())).filter((f) => re.test(f));
      return Promise.all(names.map(read));
    }
  };
}

// src/claude/picker.ts
var MAX_BODY = 30 * 1024 * 1024;
function deviceStore() {
  const dir = process.env.CLAUDE_PLUGIN_DATA;
  const file = dir ? path4.join(dir, "last-device") : void 0;
  return {
    get() {
      try {
        return file ? (0, import_node_fs4.readFileSync)(file, "utf8") : void 0;
      } catch {
        return void 0;
      }
    },
    set(serial) {
      if (!dir || !file) return;
      (0, import_node_fs4.mkdirSync)(dir, { recursive: true });
      (0, import_node_fs4.writeFileSync)(file, serial);
    }
  };
}
function openUrl(url, log2) {
  (0, import_node_child_process3.execFile)(process.platform === "darwin" ? "open" : "xdg-open", [url], (err) => err && log2(`Couldn't open the browser: ${err.message}`));
}
function runPicker(options) {
  const token = (0, import_node_crypto.randomBytes)(16).toString("hex");
  const page = webPage();
  const clients = /* @__PURE__ */ new Set();
  const store = deviceStore();
  const workspace = nodeWorkspace(options.root);
  return new Promise((resolve2, reject) => {
    let closeTimer;
    let finished = false;
    const session = createSession({
      ui: new PickerMessages((msg) => {
        for (const res of clients) res.write(`data: ${JSON.stringify(msg)}

`);
      }),
      helper: options.helper,
      adbPath: () => process.env.AGENTSEE_ADB || findAdb(),
      adbHint: "set the <code>AGENTSEE_ADB</code> environment variable",
      permissionApp: "the app running Claude Code",
      findSources: (node, platform, ancestors) => findSources(workspace, node, platform, ancestors),
      lastDevice: store.get,
      rememberDevice: store.set,
      openSource: async () => {
      },
      deliver: async (png, text) => finish({ png, text }),
      log: options.log
    });
    const server = (0, import_node_http.createServer)((req, res) => {
      const url = new URL(req.url ?? "/", "http://localhost");
      if (url.searchParams.get("t") !== token) return void res.writeHead(403).end();
      const route = `${req.method} ${url.pathname}`;
      if (route === "GET /") return void res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(page);
      if (route === "GET /alive") return void res.writeHead(204).end();
      if (route === "GET /events") {
        clearTimeout(closeTimer);
        res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
        res.write(":ok\n\n");
        clients.add(res);
        res.on("close", () => {
          clients.delete(res);
          if (!clients.size && !finished) closeTimer = setTimeout(() => finish({ closed: true }), options.closeGraceMs ?? 1e4);
        });
        return;
      }
      if (route !== "POST /message") return void res.writeHead(404).end();
      const chunks = [];
      let size2 = 0;
      req.on("data", (chunk) => {
        size2 += chunk.length;
        if (size2 > MAX_BODY) req.destroy();
        else chunks.push(chunk);
      });
      req.on("end", () => {
        let msg;
        try {
          msg = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        } catch {
          return void res.writeHead(400).end();
        }
        res.writeHead(204).end();
        void session.handle(msg);
      });
    });
    function shutDown() {
      finished = true;
      clearTimeout(closeTimer);
      session.reset();
      setImmediate(() => {
        for (const res of clients) res.end();
        server.close();
        server.closeIdleConnections();
      });
    }
    function finish(result) {
      if (finished) return;
      shutDown();
      resolve2(result);
    }
    options.signal.addEventListener("abort", () => {
      if (finished) return;
      shutDown();
      reject(new Error("cancelled"));
    });
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => options.onUrl(`http://127.0.0.1:${server.address().port}/?t=${token}`));
  });
}

// src/claude/server.ts
var PROGRESS_MS = 15e3;
var VERSION = "0.1.0";
var running = /* @__PURE__ */ new Map();
var send = (msg) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\n");
var log = (line) => process.stderr.write(`agentsee: ${line}
`);
function content(result) {
  if ("closed" in result) return [{ type: "text", text: "The user closed the picker without sending anything." }];
  return [
    { type: "image", mimeType: "image/png", data: result.png.toString("base64") },
    { type: "text", text: result.text }
  ];
}
async function pick(id, progressToken) {
  const abort = new AbortController();
  running.set(id, abort);
  const started = Date.now();
  let url = "";
  const timer = setInterval(() => {
    if (progressToken === void 0) return;
    const seconds = Math.round((Date.now() - started) / 1e3);
    send({ method: "notifications/progress", params: { progressToken, progress: seconds, message: `Waiting for Send at ${url}` } });
  }, PROGRESS_MS);
  try {
    const result = await runPicker({
      root: process.env.CLAUDE_PROJECT_DIR || process.cwd(),
      // The server and the helper sit together in dist/.
      helper: path5.join(__dirname, "agentsee-ax"),
      signal: abort.signal,
      onUrl: (link) => {
        url = link;
        log(`picker at ${link}`);
        if (!process.env.AGENTSEE_NO_OPEN) openUrl(link, log);
      },
      log
    });
    send({ id, result: { content: content(result) } });
  } catch (err) {
    if (!abort.signal.aborted) send({ id, result: { content: [{ type: "text", text: `AgentSee failed: ${err.message}` }], isError: true } });
  } finally {
    clearInterval(timer);
    running.delete(id);
  }
}
function onLine(line) {
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return;
  }
  const { id, method, params } = msg;
  if (method === "notifications/cancelled") return running.get(params?.requestId)?.abort();
  if (id === void 0) return;
  if (method === "initialize") {
    return send({ id, result: { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "agentsee", version: VERSION } } });
  }
  if (method === "ping") return send({ id, result: {} });
  if (method === "tools/list") {
    return send({
      id,
      result: {
        tools: [
          {
            name: "pick",
            description: "Let the user point at parts of their running Android or iOS app. Opens a picker in the browser and blocks until they send their picks or close it. Returns the annotated screenshot with each pick\u2019s component details, source locations and note.",
            inputSchema: { type: "object", properties: {} }
          }
        ]
      }
    });
  }
  if (method === "tools/call" && params?.name === "pick") return void pick(id, params._meta?.progressToken);
  send({ id, error: { code: -32601, message: `Unknown method: ${method}` } });
}
var buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  const lines = (buffer + chunk).split("\n");
  buffer = lines.pop();
  for (const line of lines) onLine(line);
});
process.stdin.on("end", () => process.exit(0));

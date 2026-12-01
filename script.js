const B91_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!#$%&()*+,./:;<=>?@[]^_-{|}~" + String.fromCharCode(39);
const B91_MAP = {};
for (let _i = 0; _i < B91_CHARS.length; _i++) {
  B91_MAP[B91_CHARS[_i]] = _i;
}
function base91Encode(data) {
  const bytes = new TextEncoder().encode(data);
  let b = 0;
  let n = 0;
  let out = "";
  for (const byte of bytes) {
    b = b | (byte << n);
    n = n + 8;
    if (n > 13) {
      let v = b & 8191;
      if (v > 88) {
        b = b >> 13;
        n = n - 13;
      } else {
        v = b & 16383;
        b = b >> 14;
        n = n - 14;
      }
      out = out + B91_CHARS[v % 91];
      out = out + B91_CHARS[Math.floor(v / 91)];
    }
  }
  if (n > 0) {
    out = out + B91_CHARS[b % 91];
    if (n > 7 || b > 90) {
      out = out + B91_CHARS[Math.floor(b / 91)];
    }
  }
  return out;
}
function base91Decode(text) {
  let v = -1;
  let b = 0;
  let n = 0;
  const out = [];
  for (const ch of text) {
    if (!(ch in B91_MAP)) {
      continue;
    }
    const p = B91_MAP[ch];
    if (v < 0) {
      v = p;
    } else {
      v = v + p * 91;
      b = b | (v << n);
      if ((v & 8191) > 88) {
        n = n + 13;
      } else {
        n = n + 14;
      }
      while (n >= 8) {
        out.push(b & 255);
        b = b >> 8;
        n = n - 8;
      }
      v = -1;
    }
  }
  if (v >= 0) {
    out.push((b | (v << n)) & 255);
    if (n > 7) {
      out.push(((b | (v << n)) >> 8) & 255);
    }
  }
  return new TextDecoder().decode(new Uint8Array(out));
}
function rot47(text) {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c >= 33 && c <= 126) {
      out += String.fromCharCode(33 + ((c - 33 + 47) % 94));
    } else {
      out += text.charAt(i);
    }
  }
  return out;
}
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const KEYWORDS = ["and", "break", "do", "else", "elseif", "end", "false", "for", "function", "goto", "if", "in", "local", "nil", "not", "or", "repeat", "return", "then", "true", "until", "while", "print"];
const PRESERVE_LIST = ["game", "workspace", "script", "print", "pairs", "ipairs", "tostring", "tonumber", "string", "table", "math", "os", "task", "coroutine", "pcall", "select", "unpack", "getgenv", "getrenv", "hookfunction", "getgc", "writefile", "readfile", "request", "setclipboard", "gethui", "checkcaller", "clonefunction", "loadstring", "getconnections", "Instance", "Vector3", "CFrame", "Enum", "Color3", "UDim2", "BrickColor", "typeof", "warn", "error", "assert", "require", "getfenv", "setfenv", "next", "rawget", "rawset", "rawequal", "setmetatable", "getmetatable", "xpcall", "_G", "_ENV", "_VERSION", "identifyexecutor", "getexecutorname", "syn", "fluxus", "Delta", "KRNL", "getreg", "filtergc", "isexecutorclosure", "gethiddenui", "get_hidden_ui", "Drawing", "getgenv", "getrenv"];
const PRESERVE_MAP = {};
for (let pi = 0; pi < PRESERVE_LIST.length; pi++) {
  PRESERVE_MAP[PRESERVE_LIST[pi]] = true;
}
function isPreserved(name) {
  if (!name) return true;
  if (name in PRESERVE_MAP) return true;
  if (name.startsWith("__")) return true;
  return false;
}
function randomTwo(used) {
  while (true) {
    let name = LETTERS.charAt(Math.floor(Math.random() * LETTERS.length)) + LETTERS.charAt(Math.floor(Math.random() * LETTERS.length));
    if (!(name in used) && KEYWORDS.indexOf(name) < 0 && !(name in PRESERVE_MAP)) {
      used[name] = true;
      return name;
    }
  }
}
function isNameChar(ch) {
  return (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || (ch >= "0" && ch <= "9") || ch === "_";
}
function isNameStart(ch) {
  return (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_";
}
function parseParams(code, i, map, used, out) {
  out.push("(");
  i = i + 1;
  while (i < code.length && code[i] !== ")") {
    if (isNameStart(code[i])) {
      const start = i;
      while (i < code.length && isNameChar(code[i])) {
        i = i + 1;
      }
      const name = code.slice(start, i);
      if (isPreserved(name)) {
        out.push(name);
      } else {
        const fresh = randomTwo(used);
        map[name] = fresh;
        out.push(fresh);
      }
    } else {
      out.push(code[i]);
      i = i + 1;
    }
  }
  if (i < code.length && code[i] === ")") {
    out.push(")");
    i = i + 1;
  }
  return i;
}
function renameVars(code, used) {
  const map = {};
  const out = [];
  let i = 0;
  function copySpaces() {
    while (i < code.length && (code[i] === " " || code[i] === String.fromCharCode(9) || code[i] === String.fromCharCode(10) || code[i] === String.fromCharCode(13))) {
      out.push(code[i]);
      i = i + 1;
    }
  }
  function readName() {
    const start = i;
    while (i < code.length && isNameChar(code[i])) {
      i = i + 1;
    }
    return code.slice(start, i);
  }
  function mapFresh(name) {
    if (isPreserved(name)) return name;
    const fresh = randomTwo(used);
    map[name] = fresh;
    return fresh;
  }
  function mapRef(name) {
    if (isPreserved(name)) return name;
    if (name in map) return map[name];
    return name;
  }
  while (i < code.length) {
    const ch = code[i];
    if (ch === String.fromCharCode(34) || ch === String.fromCharCode(39)) {
      const quote = ch;
      let j = i + 1;
      while (j < code.length) {
        if (code[j] === quote && code[j - 1] !== String.fromCharCode(92)) {
          break;
        }
        j = j + 1;
      }
      out.push(code.slice(i, j + 1));
      i = j + 1;
    } else if (ch === String.fromCharCode(91) && code[i + 1] === String.fromCharCode(91)) {
      let j = code.indexOf("]]", i + 2);
      if (j < 0) {
        j = code.length - 1;
      } else {
        j = j + 1;
      }
      out.push(code.slice(i, j + 1));
      i = j + 1;
    } else if (ch === "." && code[i + 1] === ".") {
      out.push("..");
      i = i + 2;
    } else if (ch === String.fromCharCode(46) || ch === String.fromCharCode(58)) {
      out.push(ch);
      i = i + 1;
      while (i < code.length && code[i] === " ") {
        out.push(code[i]);
        i = i + 1;
      }
      const start = i;
      while (i < code.length && isNameChar(code[i])) {
        i = i + 1;
      }
      out.push(code.slice(start, i));
    } else if (isNameStart(ch)) {
      const start = i;
      while (i < code.length && isNameChar(code[i])) {
        i = i + 1;
      }
      const word = code.slice(start, i);
      if (word === "local") {
        out.push(word);
        copySpaces();
        if (code.slice(i, i + 8) === "function" && (i + 8 >= code.length || !isNameChar(code[i + 8]))) {
          out.push("function");
          i = i + 8;
          copySpaces();
          const fname = readName();
          if (fname) {
            out.push(mapFresh(fname));
          }
          copySpaces();
          if (i < code.length && code[i] === "(") {
            i = parseParams(code, i, map, used, out);
          }
        } else {
          while (true) {
            const nstart = i;
            while (i < code.length && isNameChar(code[i])) {
              i = i + 1;
            }
            const name = code.slice(nstart, i);
            if (!name) {
              break;
            }
            out.push(mapFresh(name));
            copySpaces();
            if (i < code.length && code[i] === ",") {
              out.push(",");
              i = i + 1;
              copySpaces();
              continue;
            }
            break;
          }
        }
      } else if (word === "function") {
        out.push(word);
        copySpaces();
        if (i < code.length && code[i] === "(") {
          i = parseParams(code, i, map, used, out);
        } else {
          const fname = readName();
          if (fname) {
            out.push(mapRef(fname));
          }
          while (i < code.length && (code[i] === "." || code[i] === ":")) {
            out.push(code[i]);
            i = i + 1;
            copySpaces();
            const prop = readName();
            out.push(prop);
          }
          copySpaces();
          if (i < code.length && code[i] === "(") {
            i = parseParams(code, i, map, used, out);
          }
        }
      } else if (word === "for") {
        out.push(word);
        copySpaces();
        while (true) {
          const nstart = i;
          while (i < code.length && isNameChar(code[i])) {
            i = i + 1;
          }
          const name = code.slice(nstart, i);
          if (!name) {
            break;
          }
          out.push(mapFresh(name));
          copySpaces();
          if (i < code.length && code[i] === ",") {
            out.push(",");
            i = i + 1;
            copySpaces();
            continue;
          }
          if (code.slice(i, i + 2) === "in" && (i + 2 >= code.length || !isNameChar(code[i + 2]))) {
            out.push("in");
            i = i + 2;
          }
          break;
        }
      } else if (KEYWORDS.indexOf(word) >= 0) {
        out.push(word);
      } else {
        out.push(mapRef(word));
      }
    } else {
      out.push(ch);
      i = i + 1;
    }
  }
  return out.join("");
}
function removeComments(code) {
  let out = "";
  let i = 0;
  while (i < code.length) {
    if (code[i] === "-" && code[i + 1] === "-") {
      if (code[i + 2] === "[" && code[i + 3] === "[") {
        const j = code.indexOf("]]", i + 4);
        if (j < 0) {
          break;
        }
        i = j + 2;
        out = out + String.fromCharCode(10);
      } else {
        while (i < code.length && code[i] !== String.fromCharCode(10)) {
          i = i + 1;
        }
        out = out + String.fromCharCode(10);
      }
    } else if (code[i] === String.fromCharCode(34) || code[i] === String.fromCharCode(39)) {
      const q = code[i];
      out = out + code[i];
      i = i + 1;
      while (i < code.length) {
        out = out + code[i];
        if (code[i] === q && code[i - 1] !== String.fromCharCode(92)) {
          i = i + 1;
          break;
        }
        i = i + 1;
      }
    } else if (code[i] === "[" && code[i + 1] === "[") {
      const j = code.indexOf("]]", i + 2);
      if (j < 0) {
        out = out + code.slice(i);
        break;
      }
      out = out + code.slice(i, j + 2);
      i = j + 2;
    } else {
      out = out + code[i];
      i = i + 1;
    }
  }
  return out;
}
function beautifyCode(code) {
  const rawLines = code.split("\n");
  let indent = 0;
  const out = [];
  for (let li = 0; li < rawLines.length; li++) {
    let line = rawLines[li].trim();
    if (line === "") continue;
    if (/^(end|until|else|elseif)\b/.test(line)) {
      indent = Math.max(0, indent - 1);
    }
    let spaced = line;
    spaced = spaced.replace(/\s*([=<>~]=|==|~=|\+|\-|\*|\/|%|\^|\.\.)\s*/g, function (m, op) {
      if (op === "-" && spaced.indexOf("--") === 0) return m;
      return " " + op + " ";
    });
    spaced = spaced.replace(/\s*,\s*/g, ", ");
    spaced = spaced.replace(/\s*;\s*/g, "; ");
    spaced = spaced.replace(/\s+/g, " ").trim();
    out.push("  ".repeat(indent) + spaced);
    if (/\bthen\s*$/.test(line) || /\bdo\s*$/.test(line) || /\brepeat\s*$/.test(line) || /\belse\s*$/.test(line) || /^local\s+function\b/.test(line) || /^function\b/.test(line)) {
      indent = indent + 1;
    }
  }
  return out.join("\n");
}
function minifyToOneLine(code) {
  let out = code.replace(/\r\n/g, ";").replace(/\n/g, ";").replace(/\r/g, ";");
  out = out.trim();
  if (out.length > 0 && out.charAt(out.length - 1) !== ";") {
    out = out + ";";
  }
  return out;
}
function replacePrint(code, printName) {
  const out = [];
  let i = 0;
  while (i < code.length) {
    const ch = code[i];
    if (ch === String.fromCharCode(34) || ch === String.fromCharCode(39)) {
      const q = ch;
      out.push(ch);
      i = i + 1;
      while (i < code.length) {
        out.push(code[i]);
        if (code[i] === String.fromCharCode(92) && i + 1 < code.length) {
          out.push(code[i + 1]);
          i = i + 2;
          continue;
        }
        if (code[i] === q) {
          i = i + 1;
          break;
        }
        i = i + 1;
      }
      continue;
    }
    if (ch === "[" && code[i + 1] === "[") {
      const j = code.indexOf("]]", i + 2);
      if (j < 0) {
        out.push(code.slice(i));
        break;
      }
      out.push(code.slice(i, j + 2));
      i = j + 2;
      continue;
    }
    if (isNameStart(ch)) {
      const start = i;
      while (i < code.length && isNameChar(code[i])) {
        i = i + 1;
      }
      const word = code.slice(start, i);
      const prev = start > 0 ? code[start - 1] : "";
      if (word === "print" && prev !== "." && prev !== ":") {
        out.push(printName);
      } else {
        out.push(word);
      }
      continue;
    }
    out.push(ch);
    i = i + 1;
  }
  return out.join("");
}
function extractStrings(code) {
  const list = [];
  let i = 0;
  while (i < code.length) {
    if (code[i] === String.fromCharCode(34) || code[i] === String.fromCharCode(39)) {
      const q = code[i];
      let j = i + 1;
      let inner = "";
      while (j < code.length && code[j] !== q) {
        if (code[j] === String.fromCharCode(92) && j + 1 < code.length) {
          inner = inner + code[j] + code[j + 1];
          j = j + 2;
        } else {
          inner = inner + code[j];
          j = j + 1;
        }
      }
      list.push(inner);
      i = j + 1;
    } else if (code[i] === "[" && code[i + 1] === "[") {
      const j = code.indexOf("]]", i + 2);
      if (j < 0) {
        break;
      }
      list.push(code.slice(i + 2, j));
      i = j + 2;
    } else {
      i = i + 1;
    }
  }
  return list;
}
function encodeStrings(code, decodeName) {
  let out = "";
  let i = 0;
  const q = String.fromCharCode(34);
  while (i < code.length) {
    if (code[i] === String.fromCharCode(34) || code[i] === String.fromCharCode(39)) {
      const quote = code[i];
      let j = i + 1;
      let inner = "";
      while (j < code.length && code[j] !== quote) {
        if (code[j] === String.fromCharCode(92) && j + 1 < code.length) {
          inner = inner + code[j] + code[j + 1];
          j = j + 2;
        } else {
          inner = inner + code[j];
          j = j + 1;
        }
      }
      const encoded = base91Encode(rot47(inner));
      out = out + decodeName + "(" + q + encoded + q + ")";
      i = j + 1;
    } else if (code[i] === "[" && code[i + 1] === "[") {
      const j = code.indexOf("]]", i + 2);
      if (j < 0) {
        out = out + code.slice(i);
        break;
      }
      const inner = code.slice(i + 2, j);
      const encoded = base91Encode(rot47(inner));
      out = out + decodeName + "(" + q + encoded + q + ")";
      i = j + 2;
    } else {
      out = out + code[i];
      i = i + 1;
    }
  }
  return out;
}
function makePadString(length) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let s = "";
  for (let i = 0; i < length; i++) {
    s = s + chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return s;
}
function makeJunkDoBlocks(decodeName, used) {
  const count = 2 + Math.floor(Math.random() * 2);
  let out = "";
  for (let k = 0; k < count; k++) {
    const jName = randomTwo(used);
    const kName = randomTwo(used);
    const s1 = makePadString(8 + Math.floor(Math.random() * 8));
    const s2 = makePadString(8 + Math.floor(Math.random() * 8));
    const b1 = base91Encode(rot47(s1));
    const b2 = base91Encode(rot47(s2));
    out = out + "do local " + jName + " = " + decodeName + "(\"" + b1 + "\") local " + kName + " = " + decodeName + "(\"" + b2 + "\") " + jName + " = " + jName + " .. " + kName + " end\n";
  }
  return out;
}
function makeDecoyFunctions(decodeName, used) {
  let out = "";
  for (let k = 0; k < 5; k++) {
    const fn = randomTwo(used);
    const pp = randomTwo(used);
    const bb = randomTwo(used);
    const cc = randomTwo(used);
    const dd = randomTwo(used);
    const s1 = makePadString(60 + Math.floor(Math.random() * 60));
    const s2 = makePadString(60 + Math.floor(Math.random() * 60));
    const s3 = makePadString(60 + Math.floor(Math.random() * 60));
    const b1 = base91Encode(rot47(s1));
    const b2 = base91Encode(rot47(s2));
    const b3 = base91Encode(rot47(s3));
    out = out + "local function " + fn + "(" + pp + ") local " + bb + " = " + decodeName + "(\"" + b1 + "\") local " + cc + " = " + decodeName + "(\"" + b2 + "\") local " + dd + " = " + decodeName + "(\"" + b3 + "\") if " + bb + " == " + cc + " then return " + dd + " end return " + bb + " .. " + cc + " end\n";
  }
  return out;
}
function makeLongJunk(decodeName, used) {
  let out = "";
  for (let k = 0; k < 10; k++) {
    const j1 = randomTwo(used);
    const j2 = randomTwo(used);
    const s1 = makePadString(150 + Math.floor(Math.random() * 100));
    const s2 = makePadString(150 + Math.floor(Math.random() * 100));
    const b1 = base91Encode(rot47(s1));
    const b2 = base91Encode(rot47(s2));
    out = out + "do local " + j1 + " = " + decodeName + "(\"" + b1 + "\") local " + j2 + " = " + decodeName + "(\"" + b2 + "\") " + j1 + " = " + j1 + " .. " + j2 + " end\n";
  }
  return out;
}
function buildLuauHeader(names, used) {
  const prBlob = base91Encode(rot47("pr"));
  const intBlob = base91Encode(rot47("int"));
  const loopVar = randomTwo(used);
  const v1 = randomTwo(used);
  const b1 = randomTwo(used);
  const n1 = randomTwo(used);
  const o1 = randomTwo(used);
  const i1 = randomTwo(used);
  const p1 = randomTwo(used);
  const t1 = randomTwo(used);
  const i2 = randomTwo(used);
  const b2 = randomTwo(used);
  const g1 = randomTwo(used);
  const k1 = randomTwo(used);
  const lines = [];
  lines.push('local ' + names.b91c + ' = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!#$%&()*+,./:;<=>?@[]^_-{|}~" .. string.char(39)');
  lines.push('local ' + names.b91m + ' = {}');
  lines.push('for ' + loopVar + ' = 1, #' + names.b91c + ' do');
  lines.push(' ' + names.b91m + '[string.sub(' + names.b91c + ', ' + loopVar + ', ' + loopVar + ')] = ' + loopVar + ' - 1');
  lines.push('end');
  lines.push('local function ' + names.b91d + '(s)');
  lines.push(' local ' + v1 + ' = -1');
  lines.push(' local ' + b1 + ' = 0');
  lines.push(' local ' + n1 + ' = 0');
  lines.push(' local ' + o1 + ' = {}');
  lines.push(' for ' + i1 + ' = 1, #s do');
  lines.push('  local ' + p1 + ' = ' + names.b91m + '[string.sub(s, ' + i1 + ', ' + i1 + ')]');
  lines.push('  if ' + p1 + ' then');
  lines.push('   if ' + v1 + ' < 0 then');
  lines.push('    ' + v1 + ' = ' + p1);
  lines.push('   else');
  lines.push('    ' + v1 + ' = ' + v1 + ' + ' + p1 + ' * 91');
  lines.push('    ' + b1 + ' = ' + b1 + ' + ' + v1 + ' * (2 ^ ' + n1 + ')');
  lines.push('    if (' + v1 + ' % 8192) > 88 then');
  lines.push('     ' + n1 + ' = ' + n1 + ' + 13');
  lines.push('    else');
  lines.push('     ' + n1 + ' = ' + n1 + ' + 14');
  lines.push('    end');
  lines.push('    while ' + n1 + ' >= 8 do');
  lines.push('     table.insert(' + o1 + ', string.char(' + b1 + ' % 256))');
  lines.push('     ' + b1 + ' = math.floor(' + b1 + ' / 256)');
  lines.push('     ' + n1 + ' = ' + n1 + ' - 8');
  lines.push('    end');
  lines.push('    ' + v1 + ' = -1');
  lines.push('   end');
  lines.push('  end');
  lines.push(' end');
  lines.push(' if ' + v1 + ' >= 0 then');
  lines.push('  table.insert(' + o1 + ', string.char((' + b1 + ' + ' + v1 + ' * (2 ^ ' + n1 + ')) % 256))');
  lines.push('  if ' + n1 + ' > 7 then');
  lines.push('   table.insert(' + o1 + ', string.char(math.floor((' + b1 + ' + ' + v1 + ' * (2 ^ ' + n1 + ')) / 256) % 256))');
  lines.push('  end');
  lines.push(' end');
  lines.push(' return table.concat(' + o1 + ')');
  lines.push('end');
  lines.push('local function ' + names.r47 + '(s)');
  lines.push(' local ' + t1 + ' = {}');
  lines.push(' for ' + i2 + ' = 1, #s do');
  lines.push('  local ' + b2 + ' = string.byte(s, ' + i2 + ')');
  lines.push('  if ' + b2 + ' >= 33 and ' + b2 + ' <= 126 then');
  lines.push('   ' + b2 + ' = 33 + ((' + b2 + ' - 33 + 47) % 94)');
  lines.push('  end');
  lines.push('  table.insert(' + t1 + ', string.char(' + b2 + '))');
  lines.push(' end');
  lines.push(' return table.concat(' + t1 + ')');
  lines.push('end');
  lines.push('local function ' + names.decode + '(s)');
  lines.push(' return ' + names.r47 + '(' + names.b91d + '(s))');
  lines.push('end');
  lines.push('local ' + names.print + ' = nil');
  lines.push('do');
  lines.push(' local ' + g1 + ' = nil');
  lines.push(' if getgenv then');
  lines.push('  ' + g1 + ' = getgenv()');
  lines.push(' end');
  lines.push(' if not ' + g1 + ' and getfenv then');
  lines.push('  ' + g1 + ' = getfenv(0)');
  lines.push(' end');
  lines.push(' local ' + k1 + ' = ' + names.decode + '("' + prBlob + '") .. ' + names.decode + '("' + intBlob + '")');
  lines.push(' if ' + g1 + ' then');
  lines.push('  ' + names.print + ' = ' + g1 + '[' + k1 + ']');
  lines.push(' end');
  lines.push(' if not ' + names.print + ' then');
  lines.push('  ' + names.print + ' = print');
  lines.push(' end');
  lines.push('end');
  return lines.join("\n");
}
function buildAntiTamper(names, used) {
  const a1 = randomTwo(used);
  const a2 = randomTwo(used);
  const a3 = randomTwo(used);
  const a4 = randomTwo(used);
  const a5 = randomTwo(used);
  const a6 = randomTwo(used);
  const lines = [];
  lines.push('local ' + a1 + ' = false');
  lines.push('do');
  lines.push(' local ' + a2 + ' = pcall(function() return 1 end)');
  lines.push(' if not ' + a2 + ' then ' + a1 + ' = true end');
  lines.push(' local ' + a3 + ' = string.char(65)');
  lines.push(' if ' + a3 + ' ~= "A" then ' + a1 + ' = true end');
  lines.push(' if debug and debug.getinfo then');
  lines.push('  local ' + a4 + ' = pcall(debug.getinfo, pcall)');
  lines.push('  if ' + a4 + ' then');
  lines.push('   local ' + a5 + ' = debug.getinfo(pcall)');
  lines.push('   if ' + a5 + ' and ' + a5 + '.what ~= "C" then ' + a1 + ' = true end');
  lines.push('  end');
  lines.push(' end');
  lines.push(' if string.dump then');
  lines.push('  local ' + a6 + ' = pcall(string.dump, pcall)');
  lines.push('  if ' + a6 + ' then ' + a1 + ' = true end');
  lines.push(' end');
  lines.push('end');
  lines.push('if ' + a1 + ' then return end');
  return lines.join("\n");
}
function buildAntiDumper(names, used) {
  const d1 = randomTwo(used);
  const lines = [];
  lines.push('do');
  lines.push(' local ' + d1 + ' = pcall(function()');
  lines.push('  if string.dump then string.dump = function() return "" end end');
  lines.push('  if debug then');
  lines.push('   if debug.getinfo then debug.getinfo = function() return nil end end');
  lines.push('   if debug.getlocal then debug.getlocal = function() return nil end end');
  lines.push('   if debug.getupvalue then debug.getupvalue = function() return nil end end');
  lines.push('  end');
  lines.push(' end)');
  lines.push('end');
  return lines.join("\n");
}
function buildExecutorCheck(names, used) {
  const ex = randomTwo(used);
  const ok = randomTwo(used);
  const run = randomTwo(used);
  const pl = randomTwo(used);
  const cg = randomTwo(used);
  const hs = randomTwo(used);
  const lt = randomTwo(used);
  const cnt = randomTwo(used);
  const isSt = randomTwo(used);
  const hv = randomTwo(used);
  const gv = randomTwo(used);
  const playersBlob = base91Encode(rot47("Players"));
  const coreGuiBlob = base91Encode(rot47("CoreGui"));
  const runBlob = base91Encode(rot47("RunService"));
  const httpBlob = base91Encode(rot47("HttpService"));
  const lightingBlob = base91Encode(rot47("Lighting"));
  const isStudioBlob = base91Encode(rot47("IsStudio"));
  const lines = [];
  lines.push('local ' + ex + ' = false');
  lines.push('do');
  lines.push(' local ' + ok + ' = pcall(function()');
  lines.push('  local ' + run + ' = game:GetService(' + names.decode + '("' + runBlob + '"))');
  lines.push('  local ' + pl + ' = game:GetService(' + names.decode + '("' + playersBlob + '"))');
  lines.push('  local ' + cg + ' = game:GetService(' + names.decode + '("' + coreGuiBlob + '"))');
  lines.push('  local ' + hs + ' = game:GetService(' + names.decode + '("' + httpBlob + '"))');
  lines.push('  local ' + lt + ' = game:GetService(' + names.decode + '("' + lightingBlob + '"))');
  lines.push('  if not ' + run + ' or not ' + pl + ' or not ' + cg + ' or not ' + hs + ' or not ' + lt + ' then return end');
  lines.push('  local ' + isSt + ' = false');
  lines.push('  if ' + run + '[' + names.decode + '("' + isStudioBlob + '")] then');
  lines.push('   ' + isSt + ' = ' + run + '[' + names.decode + '("' + isStudioBlob + '")](' + run + ')');
  lines.push('  end');
  lines.push('  if ' + isSt + ' then return end');
  lines.push('  local ' + cnt + ' = 0');
  lines.push('  if gethui then ' + cnt + ' = ' + cnt + ' + 1 end');
  lines.push('  if getgenv then ' + cnt + ' = ' + cnt + ' + 1 end');
  lines.push('  if identifyexecutor then ' + cnt + ' = ' + cnt + ' + 1 end');
  lines.push('  if checkcaller then ' + cnt + ' = ' + cnt + ' + 1 end');
  lines.push('  if hookfunction then ' + cnt + ' = ' + cnt + ' + 1 end');
  lines.push('  if ' + cnt + ' < 2 then return end');
  lines.push('  if gethui then');
  lines.push('   local ' + hv + ' = pcall(gethui)');
  lines.push('   if not ' + hv + ' then return end');
  lines.push('  end');
  lines.push('  if getgenv then');
  lines.push('   local ' + gv + ' = pcall(getgenv)');
  lines.push('   if not ' + gv + ' then return end');
  lines.push('  end');
  lines.push('  ' + ex + ' = true');
  lines.push(' end)');
  lines.push(' if not ' + ok + ' then ' + ex + ' = false end');
  lines.push('end');
  lines.push('if not ' + ex + ' then return end');
  return lines.join("\n");
}
function buildGsubWrapper(header, rest, names, used) {
  const matchVar = randomTwo(used);
  const c1 = randomTwo(used);
  const c2 = randomTwo(used);
  const expVar = randomTwo(used);
  const j1 = randomTwo(used);
  const j2 = randomTwo(used);
  const blob1 = base91Encode(rot47("protection by "));
  const blob2 = base91Encode(rot47("lord-protect v1"));
  const lines = [];
  lines.push('([[protection by lord-protect v1]]):gsub(".+", function(' + matchVar + ')');
  lines.push(header);
  lines.push(' local ' + c1 + ' = nil');
  lines.push(' local ' + c2 + ' = nil');
  lines.push(' do local ' + j1 + ' = ' + names.decode + '("' + blob1 + '") ' + c1 + ' = ' + j1 + ' end');
  lines.push(' do local ' + j2 + ' = ' + names.decode + '("' + blob2 + '") ' + c2 + ' = ' + j2 + ' end');
  lines.push(' local ' + expVar + ' = ' + c1 + ' .. ' + c2);
  lines.push(' if ' + matchVar + ' ~= ' + expVar + ' then return ' + matchVar + ' end');
  lines.push(rest);
  lines.push(' return ' + matchVar);
  lines.push('end)');
  return lines.join("\n");
}
function splitTopLevelStatements(code) {
  const lines = code.split("\n");
  const blocks = [];
  let current = "";
  let depth = 0;
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    if (line.trim() === "") {
      continue;
    }
    if (current !== "") {
      current = current + "\n";
    }
    current = current + line;
    const hasForWhile = /\b(for|while)\b/.test(line);
    let opens = (line.match(/\b(if|for|while|function|repeat)\b/g) || []).length;
    if (!hasForWhile) {
      opens = opens + ((line.match(/(^|\s)do(\s|$)/g) || []).length);
    }
    const closes = (line.match(/\bend\b/g) || []).length + (line.match(/\buntil\b/g) || []).length;
    depth = depth + opens - closes;
    if (depth < 0) {
      depth = 0;
    }
    if (depth === 0) {
      blocks.push(current);
      current = "";
    }
  }
  if (current !== "") {
    blocks.push(current);
  }
  return blocks;
}
function applyCFF(body, names, used) {
  const blocks = splitTopLevelStatements(body);
  const hoisted = [];
  const rewritten = [];
  for (let bi = 0; bi < blocks.length; bi++) {
    let block = blocks[bi].trim();
    const localFuncMatch = block.match(/^local\s+function\s+(\w+)\s*\(/);
    const localMultiMatch = block.match(/^local\s+([A-Za-z_][A-Za-z0-9_,\s]*)\s*=\s*([\s\S]*)$/);
    const localOnlyMatch = block.match(/^local\s+([A-Za-z_][A-Za-z0-9_,\s]*)$/);
    if (localFuncMatch) {
      const name = localFuncMatch[1];
      hoisted.push(name);
      block = block.replace(/^local\s+function\s+\w+/, name + " = function");
      rewritten.push(block);
    } else if (localMultiMatch && !localFuncMatch) {
      const namesPart = localMultiMatch[1];
      const rest = localMultiMatch[2];
      const namesList = namesPart.split(",").map(function (s) { return s.trim(); }).filter(Boolean);
      for (let ni = 0; ni < namesList.length; ni++) {
        hoisted.push(namesList[ni]);
      }
      block = namesList.join(", ") + " = " + rest;
      rewritten.push(block);
    } else if (localOnlyMatch) {
      const namesList = localOnlyMatch[1].split(",").map(function (s) { return s.trim(); }).filter(Boolean);
      for (let ni = 0; ni < namesList.length; ni++) {
        hoisted.push(namesList[ni]);
      }
      block = namesList.join(", ") + " = nil";
      rewritten.push(block);
    } else {
      rewritten.push(block);
    }
  }
  const stateName = randomTwo(used);
  const opaqueName = randomTwo(used);
  const usedIds = {};
  function randomId() {
    while (true) {
      const id = 10 + Math.floor(Math.random() * 90);
      if (!(id in usedIds)) {
        usedIds[id] = true;
        return id;
      }
    }
  }
  const ids = [];
  for (let i = 0; i < rewritten.length; i++) {
    ids.push(randomId());
  }
  const exitId = randomId();
  const firstId = ids.length > 0 ? ids[0] : exitId;
  const opaqueVal = 3 + Math.floor(Math.random() * 20);
  const lines = [];
  for (let h = 0; h < hoisted.length; h++) {
    lines.push('local ' + hoisted[h] + ' = nil');
  }
  lines.push('local ' + stateName + ' = ' + firstId);
  lines.push('local ' + opaqueName + ' = ' + opaqueVal);
  lines.push('while true do');
  const entries = [];
  for (let i = 0; i < rewritten.length; i++) {
    const nextId = (i + 1 < rewritten.length) ? ids[i + 1] : exitId;
    entries.push({ id: ids[i], block: rewritten[i], nextId: nextId });
  }
  entries.push({ id: exitId, block: 'break', nextId: null, isExit: true });
  for (let d = 0; d < 8; d++) {
    const deadId = randomId();
    const junkVar = randomTwo(used);
    const pad = makePadString(40 + Math.floor(Math.random() * 40));
    const blob = base91Encode(rot47(pad));
    entries.push({ id: deadId, block: 'local ' + junkVar + ' = ' + names.decode + '("' + blob + '") ' + opaqueName + ' = ' + opaqueName + ' + 1\n ' + stateName + ' = ' + firstId, nextId: null, isDead: true });
  }
  for (let s = entries.length - 1; s > 0; s--) {
    const j = Math.floor(Math.random() * (s + 1));
    const tmp = entries[s];
    entries[s] = entries[j];
    entries[j] = tmp;
  }
  for (let e = 0; e < entries.length; e++) {
    const entry = entries[e];
    const prefix = (e === 0) ? ' if ' : ' elseif ';
    lines.push(prefix + stateName + ' == ' + entry.id + ' then');
    if (entry.isExit) {
      lines.push('  break');
    } else if (entry.isDead) {
      lines.push('  ' + entry.block);
    } else {
      const hasReturn = /\breturn\b/.test(entry.block);
      lines.push('  ' + entry.block);
      if (!hasReturn) {
        lines.push('  ' + stateName + ' = ' + entry.nextId);
      }
    }
  }
  lines.push(' else');
  lines.push('  ' + stateName + ' = ' + firstId);
  lines.push(' end');
  lines.push('end');
  return lines.join("\n");
}
function obfuscate(code) {
  const used = {};
  const names = {};
  names.b91c = randomTwo(used);
  names.b91m = randomTwo(used);
  names.b91d = randomTwo(used);
  names.r47 = randomTwo(used);
  names.decode = randomTwo(used);
  names.print = randomTwo(used);
  const cleaned = removeComments(code);
  const beautified = beautifyCode(cleaned);
  const replaced = replacePrint(beautified, names.print);
  const renamed = renameVars(replaced, used);
  const encoded = encodeStrings(renamed, names.decode);
  const header = buildLuauHeader(names, used);
  const decoy = makeDecoyFunctions(names.decode, used);
  const longJunk = makeLongJunk(names.decode, used);
  const junk = makeJunkDoBlocks(names.decode, used);
  const body = junk + "\n" + encoded;
  const cff = applyCFF(body, names, used);
  const antiTamper = buildAntiTamper(names, used) + "\n" + buildAntiTamper(names, used) + "\n" + buildAntiTamper(names, used);
  const antiDumper = buildAntiDumper(names, used) + "\n" + buildAntiDumper(names, used);
  const executorCheck = buildExecutorCheck(names, used);
  const rest = decoy + "\n" + longJunk + "\n" + antiTamper + "\n" + antiDumper + "\n" + executorCheck + "\n" + cff;
  const gsubWrapped = buildGsubWrapper(header, rest, names, used);
  const oneLine = minifyToOneLine(gsubWrapped);
  return { code: oneLine, names: names };
}
function stripStringsForTest(code) {
  let out = "";
  let i = 0;
  while (i < code.length) {
    if (code[i] === String.fromCharCode(34) || code[i] === String.fromCharCode(39)) {
      const q = code[i];
      out = out + q + q;
      i = i + 1;
      while (i < code.length) {
        if (code[i] === String.fromCharCode(92) && i + 1 < code.length) {
          i = i + 2;
          continue;
        }
        if (code[i] === q) {
          i = i + 1;
          break;
        }
        i = i + 1;
      }
    } else if (code[i] === "[" && code[i + 1] === "[") {
      const j = code.indexOf("]]", i + 2);
      if (j < 0) {
        out = out + " [[]] ";
        break;
      }
      out = out + " [[]] ";
      i = j + 2;
    } else {
      out = out + code[i];
      i = i + 1;
    }
  }
  return out;
}
function testExecution(code, names) {
  const stripped = stripStringsForTest(code);
  let paren = 0;
  let bracket = 0;
  let brace = 0;
  for (let i = 0; i < stripped.length; i++) {
    const ch = stripped[i];
    if (ch === "(") paren = paren + 1;
    if (ch === ")") paren = paren - 1;
    if (ch === "[") bracket = bracket + 1;
    if (ch === "]") bracket = bracket - 1;
    if (ch === "{") brace = brace + 1;
    if (ch === "}") brace = brace - 1;
    if (paren < 0 || bracket < 0 || brace < 0) return false;
  }
  if (paren !== 0 || bracket !== 0 || brace !== 0) return false;
  const allowed = {};
  const allowedList = ["print", "pcall", "xpcall", "select", "tostring", "tonumber", "type", "typeof", "ipairs", "pairs", "next", "rawget", "rawset", "rawequal", "setmetatable", "getmetatable", "error", "warn", "assert", "require", "loadstring", "load", "string", "table", "math", "os", "task", "coroutine", "game", "workspace", "script", "Instance", "Vector3", "CFrame", "Enum", "Color3", "UDim2", "BrickColor", "getgenv", "getrenv", "getreg", "getgc", "filtergc", "gethui", "get_hidden_ui", "gethiddenui", "identifyexecutor", "getexecutorname", "checkcaller", "hookfunction", "clonefunction", "isexecutorclosure", "writefile", "readfile", "request", "setclipboard", "getconnections", "getfenv", "setfenv", "debug", "syn", "fluxus", "Drawing", "_G", "_ENV", "_VERSION", "gethui", "getgenv"];
  for (let a = 0; a < allowedList.length; a++) {
    allowed[allowedList[a]] = true;
  }
  const declared = {};
  declared[names.decode] = false;
  declared[names.b91c] = false;
  declared[names.b91m] = false;
  declared[names.b91d] = false;
  declared[names.r47] = false;
  declared[names.print] = false;
  const tokenRe = /[A-Za-z_][A-Za-z0-9_]*/g;
  const tokens = [];
  let tm = null;
  while ((tm = tokenRe.exec(stripped)) !== null) {
    tokens.push({ text: tm[0], index: tm.index });
  }
  for (let ti = 0; ti < tokens.length; ti++) {
    const tok = tokens[ti].text;
    const idx = tokens[ti].index;
    const prevChar = idx > 0 ? stripped[idx - 1] : "";
    const nextChar = idx + tok.length < stripped.length ? stripped[idx + tok.length] : "";
    const prevTok = ti > 0 ? tokens[ti - 1].text : "";
    if (tok === "local") {
      const nextTok = ti + 1 < tokens.length ? tokens[ti + 1].text : "";
      if (nextTok === "function") {
        const fnTok = ti + 2 < tokens.length ? tokens[ti + 2].text : "";
        if (fnTok && KEYWORDS.indexOf(fnTok) < 0) {
          declared[fnTok] = true;
        }
      } else if (nextTok && KEYWORDS.indexOf(nextTok) < 0) {
        let k = ti + 1;
        while (k < tokens.length) {
          const nt = tokens[k].text;
          if (KEYWORDS.indexOf(nt) >= 0 && nt !== "function") {
            break;
          }
          if (nt === "function") {
            break;
          }
          declared[nt] = true;
          const afterIdx = tokens[k].index + nt.length;
          let p = afterIdx;
          while (p < stripped.length && (stripped[p] === " " || stripped[p] === ";")) p = p + 1;
          if (p < stripped.length && stripped[p] === ",") {
            k = k + 1;
            continue;
          }
          break;
        }
      }
      continue;
    }
    if (KEYWORDS.indexOf(tok) >= 0) continue;
    if (prevChar === "." || prevChar === ":") continue;
    if (nextChar === "(" || nextChar === ":") {
      if (declared[tok]) continue;
      if (allowed[tok]) continue;
      return false;
    }
    if (prevTok === "function" || prevTok === "local") continue;
  }
  for (const k in declared) {
    if (!declared[k]) {
      return false;
    }
  }
  return true;
}
function testObfuscated(original, code, names) {
  if (code.indexOf("([[protection") !== 0) return false;
  if (code.indexOf("\n") >= 0) return false;
  if (code.indexOf("\r") >= 0) return false;
  if (code.indexOf(";") < 0) return false;
  if (code.length < 4000) return false;
  if (code.length < original.length * 2) return false;
  const origStrings = extractStrings(original);
  const decodeName = names.decode;
  const re = new RegExp(decodeName + '\\("([^"]*)"\\)', 'g');
  const blobs = [];
  let m = null;
  while ((m = re.exec(code)) !== null) {
    blobs.push(m[1]);
  }
  const decoded = [];
  for (let k = 0; k < blobs.length; k++) {
    try {
      decoded.push(rot47(base91Decode(blobs[k])));
    } catch (e) {
      return false;
    }
  }
  for (let a = 0; a < origStrings.length; a++) {
    const s = origStrings[a];
    if (s.length <= 1) {
      continue;
    }
    if (decoded.indexOf(s) < 0) {
      return false;
    }
  }
  if (code.indexOf("protection by lord-protect v1") < 0) return false;
  if (code.indexOf(":gsub") < 0) return false;
  if (code.indexOf("string.dump") < 0) return false;
  if (code.indexOf("debug.getinfo") < 0) return false;
  if (code.indexOf("while true do") < 0) return false;
  if (code.indexOf(decodeName) < 0) return false;
  if (code.indexOf(names.print) < 0) return false;
  if (code.indexOf("getgenv") < 0) return false;
  if (code.indexOf("game:GetService") < 0) return false;
  if (code.indexOf("gethui") < 0) return false;
  if (code.indexOf("identifyexecutor") < 0) return false;
  if (code.indexOf("checkcaller") < 0) return false;
  if (decoded.indexOf("protection by ") < 0) return false;
  if (decoded.indexOf("lord-protect v1") < 0) return false;
  if (decoded.indexOf("Players") < 0) return false;
  if (decoded.indexOf("CoreGui") < 0) return false;
  if (decoded.indexOf("RunService") < 0) return false;
  if (decoded.indexOf("IsStudio") < 0) return false;
  let stripped = code.replace(/"[^"]*"/g, '""');
  stripped = stripped.replace(/'[^']*'/g, "''");
  stripped = stripped.replace(/__[A-Za-z0-9_]+/g, "");
  stripped = stripped.replace(/\b_G\b/g, "");
  stripped = stripped.replace(/\b_ENV\b/g, "");
  if (/_[A-Za-z0-9]/.test(stripped)) {
    return false;
  }
  const uncList = ["getgenv", "getrenv", "hookfunction", "getgc", "writefile", "readfile", "request", "setclipboard", "gethui", "checkcaller", "clonefunction", "loadstring", "getconnections"];
  for (let u = 0; u < uncList.length; u++) {
    if (original.indexOf(uncList[u]) >= 0) {
      if (code.indexOf(uncList[u]) < 0) {
        return false;
      }
    }
  }
  if (!testExecution(code, names)) return false;
  return true;
}
function sleep(ms) {
  return new Promise(function (res) { setTimeout(res, ms); });
}
function getText(el) {
  if (!el) return "";
  if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
    return el.value || "";
  }
  return el.textContent || "";
}
function setText(el, txt) {
  if (!el) return;
  if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
    el.value = txt;
  }
  el.textContent = txt;
}
document.addEventListener("DOMContentLoaded", function () {
  const hamburger = document.getElementById("hamburger");
  const sidebar = document.getElementById("sidebar");
  const sidebarOverlay = document.getElementById("sidebarOverlay");
  const navItems = document.querySelectorAll(".nav-item");
  const panels = document.querySelectorAll(".tab-panel");
  const inputCode = document.getElementById("inputCode");
  const outputCode = document.getElementById("outputCode");
  const protectBtn = document.getElementById("protectBtn");
  const clearBtn = document.getElementById("clearBtn");
  const copyBtn = document.getElementById("copyBtn");
  const origBytes = document.getElementById("origBytes");
  const protBytes = document.getElementById("protBytes");
  const growPct = document.getElementById("growPct");
  function refreshIcons() {
    try {
      if (window.lucide) {
        lucide.createIcons();
      }
    } catch (e) {}
  }
  function closeSidebar() {
    if (!sidebar) return;
    sidebar.classList.remove("open");
    sidebar.classList.remove("active");
    if (sidebarOverlay) {
      sidebarOverlay.classList.remove("open");
      sidebarOverlay.classList.remove("active");
      sidebarOverlay.hidden = true;
    }
    document.body.classList.remove("sidebar-open");
  }
  function toggleSidebar(force) {
    if (!sidebar) return;
    const shouldOpen = typeof force === "boolean" ? force : !sidebar.classList.contains("open") && !sidebar.classList.contains("active");
    sidebar.classList.toggle("open", shouldOpen);
    sidebar.classList.toggle("active", shouldOpen);
    if (sidebarOverlay) {
      sidebarOverlay.classList.toggle("open", shouldOpen);
      sidebarOverlay.classList.toggle("active", shouldOpen);
      sidebarOverlay.hidden = !shouldOpen;
    }
    document.body.classList.toggle("sidebar-open", shouldOpen);
    refreshIcons();
  }
  function showTab(tabName) {
    if (!tabName) return;
    navItems.forEach(function (item) {
      const t = item.dataset.tab || item.getAttribute("data-tab") || "";
      const on = t === tabName;
      item.classList.toggle("active", on);
      item.classList.toggle("open", on);
    });
    panels.forEach(function (panel) {
      const t = panel.dataset.tab || panel.id || "";
      const match = t === tabName || panel.id === tabName || panel.id === "tab-" + tabName || t === "tab-" + tabName;
      panel.classList.toggle("active", match);
      panel.hidden = !match;
    });
    closeSidebar();
    refreshIcons();
  }
  function updateOrig() {
    if (origBytes) {
      setText(origBytes, String(getText(inputCode).length));
    }
  }
  function clearAll() {
    setText(inputCode, "");
    setText(outputCode, "Waiting for input stream...");
    if (origBytes) setText(origBytes, "0");
    if (protBytes) setText(protBytes, "0");
    if (growPct) setText(growPct, "0%");
    if (inputCode) inputCode.focus();
  }
  async function copyOutput() {
    const text = getText(outputCode);
    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch (e) {
      ok = false;
    }
    if (!ok) {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand("copy");
        ok = true;
      } catch (e) {}
      document.body.removeChild(area);
    }
    if (copyBtn) {
      const old = copyBtn.innerHTML;
      copyBtn.innerHTML = '<i data-lucide="check"></i> ' + (ok ? "Copied to Clipboard" : "Copy Failed");
      refreshIcons();
      setTimeout(function () {
        copyBtn.innerHTML = old;
        refreshIcons();
      }, 1200);
    }
  }
  async function protect() {
    const raw = getText(inputCode).trim();
    if (!raw) {
      setText(outputCode, "Paste Luau code first.");
      return;
    }
    if (protectBtn) {
      protectBtn.disabled = true;
      protectBtn.style.opacity = "0.6";
    }
    try {
      setText(outputCode, "[1/3] Persulit bentuk code...");
      await sleep(30);
      let finalResult = "";
      let passed = false;
      let attempt = 0;
      while (true) {
        attempt = attempt + 1;
        const result = obfuscate(raw);
        setText(outputCode, "[2/3] Tester UNC / sUNC... percobaan " + attempt + " - revisi unlimited");
        await sleep(10);
        const ok = testObfuscated(raw, result.code, result.names);
        if (ok) {
          finalResult = result.code;
          passed = true;
          break;
        }
        if (attempt >= 200) {
          setText(outputCode, "this obfuscator bug pls try again");
          if (origBytes) setText(origBytes, String(raw.length));
          if (protBytes) setText(protBytes, "0");
          if (growPct) setText(growPct, "0%");
          return;
        }
      }
      if (!passed) {
        setText(outputCode, "this obfuscator bug pls try again");
        return;
      }
      setText(outputCode, finalResult);
      if (origBytes) setText(origBytes, String(raw.length));
      if (protBytes) setText(protBytes, String(finalResult.length));
      if (growPct) {
        const pct = raw.length > 0 ? Math.round(((finalResult.length - raw.length) / raw.length) * 100) : 0;
        setText(growPct, String(pct) + "%");
      }
    } catch (err) {
      setText(outputCode, "this obfuscator bug pls try again");
    } finally {
      if (protectBtn) {
        protectBtn.disabled = false;
        protectBtn.style.opacity = "1";
      }
    }
  }
  if (hamburger) {
    hamburger.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      toggleSidebar();
    });
  }
  if (sidebarOverlay) {
    sidebarOverlay.addEventListener("click", function (e) {
      e.preventDefault();
      closeSidebar();
    });
  }
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      closeSidebar();
    }
  });
  navItems.forEach(function (item) {
    item.addEventListener("click", function (e) {
      e.preventDefault();
      const tab = item.dataset.tab || item.getAttribute("data-tab");
      showTab(tab);
    });
  });
  if (inputCode) {
    inputCode.addEventListener("input", updateOrig);
  }
  if (protectBtn) {
    protectBtn.addEventListener("click", function (e) {
      e.preventDefault();
      protect();
    });
  }
  if (clearBtn) {
    clearBtn.addEventListener("click", function (e) {
      e.preventDefault();
      clearAll();
    });
  }
  if (copyBtn) {
    copyBtn.addEventListener("click", function (e) {
      e.preventDefault();
      copyOutput();
    });
  }
  if (panels.length > 0) {
    let hasActive = false;
    panels.forEach(function (p) {
      if (p.classList.contains("active")) hasActive = true;
    });
    if (!hasActive) {
      const firstTab = navItems.length > 0 ? (navItems[0].dataset.tab || navItems[0].getAttribute("data-tab")) : null;
      if (firstTab) {
        showTab(firstTab);
      } else {
        panels[0].classList.add("active");
        panels[0].hidden = false;
      }
    } else {
      panels.forEach(function (p) {
        p.hidden = !p.classList.contains("active");
      });
    }
  }
  if (sidebarOverlay) {
    sidebarOverlay.hidden = true;
  }
  updateOrig();
  refreshIcons();
});
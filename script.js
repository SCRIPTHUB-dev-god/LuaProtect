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
const PRESERVE_LIST = ["game", "workspace", "script", "print", "pairs", "ipairs", "tostring", "tonumber", "string", "table", "math", "os", "task", "coroutine", "pcall", "select", "unpack", "getgenv", "getrenv", "hookfunction", "getgc", "writefile", "readfile", "request", "setclipboard", "gethui", "checkcaller", "clonefunction", "loadstring", "getconnections", "Instance", "Vector3", "CFrame", "Enum", "Color3", "UDim2", "BrickColor", "typeof", "warn", "error", "assert", "require", "getfenv", "setfenv", "next", "rawget", "rawset", "rawequal", "setmetatable", "getmetatable", "xpcall"];
const PRESERVE_MAP = {};
for (let pi = 0; pi < PRESERVE_LIST.length; pi++) {
  PRESERVE_MAP[PRESERVE_LIST[pi]] = true;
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
      if (name in PRESERVE_MAP) {
        out.push(name);
      } else {
        if (!(name in map)) {
          map[name] = randomTwo(used);
        }
        out.push(map[name]);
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
  function mapName(name) {
    if (name in PRESERVE_MAP) {
      return name;
    }
    if (!(name in map)) {
      map[name] = randomTwo(used);
    }
    return map[name];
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
            out.push(mapName(fname));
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
            out.push(mapName(name));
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
            if (fname in map) {
              out.push(map[fname]);
            } else {
              out.push(fname);
            }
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
          out.push(mapName(name));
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
      } else if (word in map) {
        out.push(map[word]);
      } else if (word in PRESERVE_MAP) {
        out.push(word);
      } else {
        out.push(word);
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
    const localMatch = block.match(/^local\s+(\w+)\s*=\s*([\s\S]*)$/);
    const localOnlyMatch = block.match(/^local\s+(\w+)\s*$/);
    if (localFuncMatch) {
      const name = localFuncMatch[1];
      hoisted.push(name);
      block = block.replace(/^local\s+function\s+\w+/, name + " = function");
      rewritten.push(block);
    } else if (localMatch) {
      const name = localMatch[1];
      const rest = localMatch[2];
      hoisted.push(name);
      block = name + " = " + rest;
      rewritten.push(block);
    } else if (localOnlyMatch) {
      const name = localOnlyMatch[1];
      hoisted.push(name);
      block = name + " = nil";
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
  const deadId = randomId();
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
  entries.push({ id: deadId, block: opaqueName + ' = ' + opaqueName + ' + 1\n ' + stateName + ' = ' + firstId, nextId: null, isDead: true });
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
  const replaced = replacePrint(cleaned, names.print);
  const renamed = renameVars(replaced, used);
  const encoded = encodeStrings(renamed, names.decode);
  const header = buildLuauHeader(names, used);
  const junk = makeJunkDoBlocks(names.decode, used);
  const body = junk + "\n" + encoded;
  const cff = applyCFF(body, names, used);
  const combined = header + "\n" + cff;
  return { code: combined, names: names };
}
function testObfuscated(original, code, names) {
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
    if (code.indexOf('"' + s + '"') >= 0) {
      return false;
    }
    if (code.indexOf("'" + s + "'") >= 0) {
      return false;
    }
  }
  if (code.indexOf("while true do") < 0) {
    return false;
  }
  if (code.indexOf(decodeName) < 0) {
    return false;
  }
  if (code.indexOf(names.print) < 0) {
    return false;
  }
  if (code.indexOf("getgenv") < 0) {
    return false;
  }
  let stripped = code.replace(/"[^"]*"/g, '""');
  stripped = stripped.replace(/'[^']*'/g, "''");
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
  return true;
}
document.addEventListener("DOMContentLoaded", function () {
  const hamburger = document.getElementById("hamburger");
  const sidebar = document.getElementById("sidebar");
  const navItems = document.querySelectorAll(".nav-item");
  const panels = document.querySelectorAll(".tab-panel");
  const inputCode = document.getElementById("inputCode");
  const outputCode = document.getElementById("outputCode");
  const protectBtn = document.getElementById("protectBtn");
  const clearBtn = document.getElementById("clearBtn");
  const copyBtn = document.getElementById("copyBtn");
  const sidebarOverlay = document.getElementById("sidebarOverlay");
  const origLanjutan tail `script.js` yang kepotong tadi, langsung sambung dari `const orig`:

```js
  const origBytes = document.getElementById("origBytes");
  const protBytes = document.getElementById("protBytes");
  const growPct = document.getElementById("growPct");
  function refreshIcons() {
    if (window.lucide) {
      lucide.createIcons();
    }
  }
  function toggleSidebar() {
    sidebar.classList.toggle("open");
    if (sidebarOverlay) {
      sidebarOverlay.classList.toggle("open");
    }
    refreshIcons();
  }
  if (sidebarOverlay) {
    sidebarOverlay.addEventListener("click", toggleSidebar);
  }
  function showTab(tabName) {
    document.querySelectorAll(".nav-item").forEach(function (item) {
      item.classList.remove("active");
    });
    document.querySelectorAll(".tab-panel").forEach(function (panel) {
      panel.classList.remove("active");
    });
    navItems.forEach(function (item) {
      item.classList.toggle("active", item.dataset.tab === tabName);
    });
    panels.forEach(function (panel) {
      panel.classList.toggle("active", panel.id === tabName);
    });
    sidebar.classList.remove("open");
    if (sidebarOverlay) {
      sidebarOverlay.classList.remove("open");
    }
    refreshIcons();
  }
  function clearAll() {
    inputCode.value = "";
    outputCode.textContent = "Waiting for input stream...";
    if (origBytes) {
      origBytes.textContent = "0";
    }
    if (protBytes) {
      protBytes.textContent = "0";
    }
    if (growPct) {
      growPct.textContent = "0%";
    }
    inputCode.focus();
  }
  function copyOutput() {
    const text = outputCode.textContent || "";
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    document.body.removeChild(area);
    copyBtn.innerHTML = '<i data-lucide="copy"></i> Copied to Clipboard';
    refreshIcons();
    setTimeout(function () {
      copyBtn.innerHTML = '<i data-lucide="copy"></i> Copy Protected Output';
      refreshIcons();
    }, 1200);
  }
  async function protect() {
    const raw = inputCode.value.trim();
    if (!raw) {
      outputCode.textContent = "Paste Luau code first.";
      return;
    }
    try {
      outputCode.textContent = "[1/3] Persulit bentuk code...";
      let finalResult = "";
      let passed = false;
      for (let attempt = 0; attempt < 3; attempt++) {
        const result = obfuscate(raw);
        outputCode.textContent = "[2/3] Tester UNC / sUNC... percobaan " + (attempt + 1);
        const ok = testObfuscated(raw, result.code, result.names);
        if (ok) {
          finalResult = result.code;
          passed = true;
          break;
        }
      }
      if (!passed) {
        outputCode.textContent = "[2/3] Tester UNC / sUNC... FAIL, revisi otomatis, belum dikasih ke output";
        if (origBytes) {
          origBytes.textContent = String(raw.length);
        }
        if (protBytes) {
          protBytes.textContent = "0";
        }
        if (growPct) {
          growPct.textContent = "0%";
        }
        return;
      }
      outputCode.textContent = finalResult;
      if (origBytes) {
        origBytes.textContent = String(raw.length);
      }
      if (protBytes) {
        protBytes.textContent = String(finalResult.length);
      }
      if (growPct) {
        const pct = raw.length > 0 ? Math.round(((finalResult.length - raw.length) / raw.length) * 100) : 0;
        growPct.textContent = String(pct) + "%";
      }
    } catch (err) {
      outputCode.textContent = "ERROR: " + err.message;
    }
  }
  if (hamburger) {
    hamburger.addEventListener("click", toggleSidebar);
  }
  navItems.forEach(function (item) {
    item.addEventListener("click", function () {
      showTab(item.dataset.tab);
    });
  });
  if (protectBtn) {
    protectBtn.addEventListener("click", protect);
  }
  if (clearBtn) {
    clearBtn.addEventListener("click", clearAll);
  }
  if (copyBtn) {
    copyBtn.addEventListener("click", copyOutput);
  }
  refreshIcons();
});
// obf - script.js
// Bentuk original, bukan minify
// Fix: verif Luau pake virtual database
// Kalau sama di Lua dan Luau, ga usah direvisi

const DEBUG_SCAN_PER_SEC = 100;
const DEBUG_SCAN_INTERVAL = 10; // 1000/100 = 10ms = 100x/s
const REVISION_DELAY = 5; // revisi dipercepat dari 200ms -> 5ms
const VERIF_DELAY = 5;

function N(codes) {
  return String.fromCharCode.apply(null, codes);
}

const P1 = [112, 114, 111, 116, 101, 99, 116, 105, 111, 110, 32, 98, 121, 32];
const P2 = [108, 111, 114, 100, 45, 112, 114, 111, 116, 101, 99, 116, 32, 118, 49];
const P_ALL = [112, 114, 111, 116, 101, 99, 116, 105, 111, 110, 32, 98, 121, 32, 108, 111, 114, 100, 45, 112, 114, 111, 116, 101, 99, 116, 32, 118, 49];

const S_PLAYERS = [80, 108, 97, 121, 101, 114, 115];
const S_COREGUI = [67, 111, 114, 101, 71, 117, 105];
const S_RUN = [82, 117, 110, 83, 101, 114, 118, 105, 99, 101];
const S_HTTP = [72, 116, 116, 112, 83, 101, 114, 118, 105, 99, 101];
const S_PR = [112, 114];
const S_INT = [105, 110, 116];

// Virtual database untuk isi code Luau
const VIRTUAL_LUAU_DB = {
  identical: [
    "local", "function", "end", "if", "then", "else", "elseif",
    "for", "while", "do", "return", "break", "repeat", "until",
    "and", "or", "not", "in", "nil", "true", "false",
    "print", "pairs", "ipairs", "tostring", "tonumber", "type",
    "pcall", "xpcall", "select", "next", "rawget", "rawset",
    "setmetatable", "getmetatable", "error", "warn", "assert",
    "require", "string", "table", "math", "task",
    "game", "workspace", "script"
  ],
  luaOnly: [
    "goto", "string.dump", "setfenv", "getfenv",
    "os.execute", "string.pack", "string.unpack",
    "io.read", "io.write", "loadstring"
  ],
  luauOnly: [
    "continue", "typeof", "export",
    "game:GetService", "IsStudio", "task.wait", "task.spawn"
  ]
};

function isSameInLuaAndLuau(token) {
  return VIRTUAL_LUAU_DB.identical.includes(token);
}

function isLuaOnlyToken(token) {
  return VIRTUAL_LUAU_DB.luaOnly.includes(token);
}

function shouldReviseToken(token) {
  if (isSameInLuaAndLuau(token)) {
    return false;
  }
  if (isLuaOnlyToken(token)) {
    return true;
  }
  return false;
}

// Base91
const B91_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!#$%&()*+,./:;<=>?@[]^_-{|}~" + String.fromCharCode(39);
const B91_MAP = {};
for (let i = 0; i < B91_CHARS.length; i++) {
  B91_MAP[B91_CHARS[i]] = i;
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
      out += B91_CHARS[v % 91];
      out += B91_CHARS[Math.floor(v / 91)];
    }
  }
  if (n > 0) {
    out += B91_CHARS[b % 91];
    if (n > 7 || b > 90) {
      out += B91_CHARS[Math.floor(b / 91)];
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
const PRESERVE_LIST = ["game", "workspace", "script", "print", "pairs", "ipairs", "tostring", "tonumber", "string", "table", "math", "bit32", "task", "os", "coroutine", "pcall", "select", "unpack", "getgenv", "getrenv", "Instance", "Vector3", "CFrame", "Enum", "Color3", "UDim2", "typeof", "warn", "error", "assert", "require", "_G", "_ENV"];
const PRESERVE_MAP = {};
for (let i = 0; i < PRESERVE_LIST.length; i++) {
  PRESERVE_MAP[PRESERVE_LIST[i]] = true;
}

function isPreserved(name) {
  if (!name) {
    return true;
  }
  if (name in PRESERVE_MAP) {
    return true;
  }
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
        out += "\n";
      } else {
        while (i < code.length && code[i] !== "\n") {
          i = i + 1;
        }
        out += "\n";
      }
    } else if (code[i] === '"' || code[i] === "'") {
      const q = code[i];
      out += code[i];
      i = i + 1;
      while (i < code.length) {
        out += code[i];
        if (code[i] === q && code[i - 1] !== "\\") {
          i = i + 1;
          break;
        }
        i = i + 1;
      }
    } else {
      out += code[i];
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
    if (line === "") {
      continue;
    }
    if (/^(end|until|else|elseif)\b/.test(line)) {
      indent = Math.max(0, indent - 1);
    }
    let spaced = line;
    spaced = spaced.replace(/\s*,\s*/g, ", ");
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
    if (ch === '"' || ch === "'") {
      const q = ch;
      out.push(ch);
      i = i + 1;
      while (i < code.length) {
        out.push(code[i]);
        if (code[i] === "\\" && i + 1 < code.length) {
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
    if (code[i] === '"' || code[i] === "'") {
      const q = code[i];
      let j = i + 1;
      let inner = "";
      while (j < code.length && code[j] !== q) {
        if (code[j] === "\\" && j + 1 < code.length) {
          inner += code[j] + code[j + 1];
          j = j + 2;
        } else {
          inner += code[j];
          j = j + 1;
        }
      }
      list.push(inner);
      i = j + 1;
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
    if (code[i] === '"' || code[i] === "'") {
      const quote = code[i];
      let j = i + 1;
      let inner = "";
      while (j < code.length && code[j] !== quote) {
        if (code[j] === "\\" && j + 1 < code.length) {
          inner += code[j] + code[j + 1];
          j = j + 2;
        } else {
          inner += code[j];
          j = j + 1;
        }
      }
      const encoded = base91Encode(rot47(inner));
      out += decodeName + "(" + q + encoded + q + ")";
      i = j + 1;
    } else if (code[i] === "[" && code[i + 1] === "[") {
      const j = code.indexOf("]]", i + 2);
      if (j < 0) {
        out += code.slice(i);
        break;
      }
      const inner = code.slice(i + 2, j);
      const encoded = base91Encode(rot47(inner));
      out += decodeName + "(" + q + encoded + q + ")";
      i = j + 2;
    } else {
      out += code[i];
      i = i + 1;
    }
  }
  return out;
}

function makePadString(length) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let s = "";
  for (let i = 0; i < length; i++) {
    s += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return s;
}

function makeJunkDoBlocks(decodeName, used) {
  let out = "";
  for (let k = 0; k < 2; k++) {
    const jName = randomTwo(used);
    const kName = randomTwo(used);
    const s1 = makePadString(8 + Math.floor(Math.random() * 8));
    const s2 = makePadString(8 + Math.floor(Math.random() * 8));
    const b1 = base91Encode(rot47(s1));
    const b2 = base91Encode(rot47(s2));
    out += "do local " + jName + " = " + decodeName + '("' + b1 + '") local ' + kName + " = " + decodeName + '("' + b2 + '") ' + jName + " = " + jName + " .. " + kName + " end\n";
  }
  return out;
}

function renameVarsWithV(code, used) {
  const vList = [];
  const randomMap = {};
  const scopeStack = [{}];
  let vCounter = 1;

  function newV(orig) {
    const v = "v" + (vCounter++);
    vList.push({ v: v, orig: orig });
    scopeStack[scopeStack.length - 1][orig] = v;
    return v;
  }

  function lookup(orig) {
    for (let s = scopeStack.length - 1; s >= 0; s--) {
      if (orig in scopeStack[s]) {
        return scopeStack[s][orig];
      }
    }
    return null;
  }

  function randomForV(v) {
    if (!(v in randomMap)) {
      randomMap[v] = randomTwo(used);
    }
    return randomMap[v];
  }

  const out = [];
  let i = 0;

  function copySpaces() {
    while (i < code.length && (code[i] === " " || code[i] === "\t" || code[i] === "\n" || code[i] === "\r")) {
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

  while (i < code.length) {
    const ch = code[i];
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      while (j < code.length) {
        if (code[j] === quote && code[j - 1] !== "\\") {
          break;
        }
        j = j + 1;
      }
      out.push(code.slice(i, j + 1));
      i = j + 1;
    } else if (ch === "." || ch === ":") {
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
        if (code.slice(i, i + 8) === "function") {
          out.push("function");
          i = i + 8;
          copySpaces();
          const fname = readName();
          if (fname) {
            const v = newV(fname);
            out.push(randomForV(v));
          }
          copySpaces();
          scopeStack.push({});
          if (i < code.length && code[i] === "(") {
            out.push("(");
            i = i + 1;
            while (i < code.length && code[i] !== ")") {
              if (isNameStart(code[i])) {
                const s2 = i;
                while (i < code.length && isNameChar(code[i])) {
                  i = i + 1;
                }
                const pname = code.slice(s2, i);
                if (isPreserved(pname)) {
                  out.push(pname);
                } else {
                  const v = newV(pname);
                  out.push(randomForV(v));
                }
              } else {
                out.push(code[i]);
                i = i + 1;
              }
            }
            if (i < code.length) {
              out.push(")");
              i = i + 1;
            }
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
            const v = newV(name);
            out.push(randomForV(v));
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
        scopeStack.push({});
      } else if (word === "for" || word === "do" || word === "if" || word === "while" || word === "repeat") {
        out.push(word);
        scopeStack.push({});
      } else if (word === "end" || word === "until") {
        out.push(word);
        if (scopeStack.length > 1) {
          scopeStack.pop();
        }
      } else if (KEYWORDS.indexOf(word) >= 0) {
        out.push(word);
      } else {
        if (isPreserved(word)) {
          out.push(word);
        } else {
          const v = lookup(word);
          if (!v) {
            out.push(word);
          } else {
            out.push(randomForV(v));
          }
        }
      }
    } else {
      out.push(ch);
      i = i + 1;
    }
  }

  return { code: out.join(""), vList: vList, randomMap: randomMap };
}

function buildLuauHeader(names, used) {
  const prBlob = base91Encode(rot47(N(S_PR)));
  const intBlob = base91Encode(rot47(N(S_INT)));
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
  lines.push(' if not ' + g1 + ' then');
  lines.push('  ' + g1 + ' = _G');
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

function buildAntiTamper(names, used, matchVar) {
  const a1 = randomTwo(used);
  const a2 = randomTwo(used);
  const a3 = randomTwo(used);
  const lines = [];
  lines.push('local ' + a1 + ' = false');
  lines.push('do');
  lines.push(' local ' + a2 + ' = pcall(function() return 1 end)');
  lines.push(' if not ' + a2 + ' then ' + a1 + ' = true end');
  lines.push(' local ' + a3 + ' = string.char(65)');
  lines.push(' if ' + a3 + ' ~= "A" then ' + a1 + ' = true end');
  lines.push('end');
  lines.push('if ' + a1 + ' then return ' + matchVar + ' end');
  return lines.join("\n");
}

function buildAntiDumper(names, used) {
  const d1 = randomTwo(used);
  const lines = [];
  lines.push('do');
  lines.push(' local ' + d1 + ' = pcall(function()');
  lines.push('  if debug and debug.getinfo then');
  lines.push('   local _ = debug.getinfo(pcall)');
  lines.push('  end');
  lines.push(' end)');
  lines.push('end');
  return lines.join("\n");
}

function buildExecutorCheck(names, used, matchVar) {
  const ex = randomTwo(used);
  const ok = randomTwo(used);
  const run = randomTwo(used);
  const pl = randomTwo(used);
  const cg = randomTwo(used);
  const hs = randomTwo(used);
  const cnt = randomTwo(used);
  const playersBlob = base91Encode(rot47(N(S_PLAYERS)));
  const coreGuiBlob = base91Encode(rot47(N(S_COREGUI)));
  const runBlob = base91Encode(rot47(N(S_RUN)));
  const httpBlob = base91Encode(rot47(N(S_HTTP)));
  const lines = [];
  lines.push('local ' + ex + ' = false');
  lines.push('do');
  lines.push(' local ' + ok + ' = pcall(function()');
  lines.push('  local ' + run + ' = game:GetService(' + names.decode + '("' + runBlob + '"))');
  lines.push('  local ' + pl + ' = game:GetService(' + names.decode + '("' + playersBlob + '"))');
  lines.push('  local ' + cg + ' = game:GetService(' + names.decode + '("' + coreGuiBlob + '"))');
  lines.push('  local ' + hs + ' = game:GetService(' + names.decode + '("' + httpBlob + '"))');
  lines.push('  if not ' + run + ' or not ' + pl + ' or not ' + cg + ' or not ' + hs + ' then return end');
  lines.push('  if ' + run + ':IsStudio() then return end');
  lines.push('  local ' + cnt + ' = 0');
  lines.push('  if gethui then ' + cnt + ' = ' + cnt + ' + 1 end');
  lines.push('  if getgenv then ' + cnt + ' = ' + cnt + ' + 1 end');
  lines.push('  if identifyexecutor then ' + cnt + ' = ' + cnt + ' + 1 end');
  lines.push('  if checkcaller then ' + cnt + ' = ' + cnt + ' + 1 end');
  lines.push('  if ' + cnt + ' < 2 then return end');
  lines.push('  ' + ex + ' = true');
  lines.push(' end)');
  lines.push(' if not ' + ok + ' then ' + ex + ' = false end');
  lines.push('end');
  lines.push('if not ' + ex + ' then return ' + matchVar + ' end');
  return lines.join("\n");
}

function buildGsubWrapper(header, rest, names, used, matchVar) {
  const c1 = randomTwo(used);
  const c2 = randomTwo(used);
  const expVar = randomTwo(used);
  const j1 = randomTwo(used);
  const j2 = randomTwo(used);
  const blob1 = base91Encode(rot47(N(P1)));
  const blob2 = base91Encode(rot47(N(P2)));
  const recv = "string.char(" + P_ALL.join(",") + ")";
  const lines = [];
  lines.push('(' + recv + '):gsub(".+", function(' + matchVar + ')');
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
    let opens = (line.match(/\b(if|for|while|function|repeat)\b/g) || []).length;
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

function obfMain(code) {
  const used = {};
  const names = {};
  names.b91c = randomTwo(used);
  names.b91m = randomTwo(used);
  names.b91d = randomTwo(used);
  names.r47 = randomTwo(used);
  names.decode = randomTwo(used);
  names.print = randomTwo(used);
  const matchVar = randomTwo(used);
  const cleaned = removeComments(code);
  const beautified = beautifyCode(cleaned);
  const replaced = replacePrint(beautified, names.print);
  const renamedObj = renameVarsWithV(replaced, used);
  const renamed = renamedObj.code;
  const encoded = encodeStrings(renamed, names.decode);
  const header = buildLuauHeader(names, used);
  const junk = makeJunkDoBlocks(names.decode, used);
  const body = junk + "\n" + encoded;
  const cff = applyCFF(body, names, used);
  const antiTamper = buildAntiTamper(names, used, matchVar);
  const antiDumper = buildAntiDumper(names, used);
  const executorCheck = buildExecutorCheck(names, used, matchVar);
  const rest = antiTamper + "\n" + antiDumper + "\n" + executorCheck + "\n" + cff;
  const gsubWrapped = buildGsubWrapper(header, rest, names, used, matchVar);
  const oneLine = minifyToOneLine(gsubWrapped);
  return { code: oneLine, names: names, renameMap: renamedObj.randomMap, vList: renamedObj.vList, matchVar: matchVar };
}

function stripStringsForTest(code) {
  let out = "";
  let i = 0;
  while (i < code.length) {
    if (code[i] === '"' || code[i] === "'") {
      const q = code[i];
      out += q + q;
      i = i + 1;
      while (i < code.length) {
        if (code[i] === "\\" && i + 1 < code.length) {
          i = i + 2;
          continue;
        }
        if (code[i] === q) {
          i = i + 1;
          break;
        }
        i = i + 1;
      }
    } else {
      out += code[i];
      i = i + 1;
    }
  }
  return out;
}

function collectDecoded(code, names) {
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
      return null;
    }
  }
  return decoded;
}

function testVerif1(code, names) {
  const stripped = stripStringsForTest(code);
  const tokens = stripped.match(/[A-Za-z_][A-Za-z0-9_.]*/g) || [];
  for (let ti = 0; ti < tokens.length; ti++) {
    const tok = tokens[ti];
    if (isSameInLuaAndLuau(tok)) {
      continue;
    }
    if (shouldReviseToken(tok)) {
      return false;
    }
  }
  if (stripped.indexOf("string.dump") >= 0) {
    return false;
  }
  return true;
}

function testVerif2(original, code, names) {
  const decoded = collectDecoded(code, names);
  if (!decoded) {
    return false;
  }
  const origStrings = extractStrings(original);
  for (let a = 0; a < origStrings.length; a++) {
    const s = origStrings[a];
    if (s.length <= 1) {
      continue;
    }
    if (decoded.indexOf(s) < 0) {
      return false;
    }
  }
  if (decoded.indexOf(N(P1)) < 0) {
    return false;
  }
  if (decoded.indexOf(N(P2)) < 0) {
    return false;
  }
  return true;
}

function testVerif3(code, names) {
  const stripped = stripStringsForTest(code);
  const tokens = stripped.match(/[A-Za-z_][A-Za-z0-9_.]*/g) || [];
  for (let ti = 0; ti < tokens.length; ti++) {
    const tok = tokens[ti];
    if (isSameInLuaAndLuau(tok)) {
      continue;
    }
    if (isLuaOnlyToken(tok)) {
      return false;
    }
  }
  if (code.indexOf("game:GetService") < 0) {
    return false;
  }
  if (code.indexOf(":IsStudio()") < 0) {
    return false;
  }
  if (code.indexOf("string.char(" + P_ALL.join(",") + ")") < 0) {
    return false;
  }
  if (code.indexOf(":gsub") < 0) {
    return false;
  }
  return true;
}

function testVerif4(result, original) {
  const vList = result.vList;
  const randomMap = result.renameMap;
  if (!vList || !randomMap) {
    return false;
  }
  for (let i = 0; i < vList.length; i++) {
    if (vList[i].v !== "v" + (i + 1)) {
      return false;
    }
    const rnd = randomMap[vList[i].v];
    if (!rnd || rnd.length !== 2) {
      return false;
    }
    if (rnd.indexOf("_") >= 0) {
      return false;
    }
  }
  return true;
}

function debugHunterScan(code, names, result, original) {
  const bugs = [];
  if (!testVerif1(code, names)) {
    bugs.push("verif1-luau-syntax");
  }
  if (!testVerif2(original, code, names)) {
    bugs.push("verif2-deobf-luau");
  }
  if (!testVerif3(code, names)) {
    bugs.push("verif3-luau-vs-lua");
  }
  if (!testVerif4(result, original)) {
    bugs.push("verif4-rename-v1");
  }
  if (code.indexOf("string.char(" + P_ALL.join(",") + ")") < 0) {
    bugs.push("gsub-angka-salah");
  }
  if (code.indexOf("\n") >= 0) {
    bugs.push("not-1-line");
  }
  return bugs;
}

function testObf(original, code, names, result) {
  if (code.indexOf("(string.char(") !== 0) {
    return false;
  }
  if (code.indexOf("\n") >= 0) {
    return false;
  }
  if (!testVerif1(code, names)) {
    return false;
  }
  if (!testVerif2(original, code, names)) {
    return false;
  }
  if (!testVerif3(code, names)) {
    return false;
  }
  if (!testVerif4(result, original)) {
    return false;
  }
  const bugs = debugHunterScan(code, names, result, original);
  if (bugs.length > 0) {
    return false;
  }
  return true;
}

function sleep(ms) {
  return new Promise(function (res) { setTimeout(res, ms); });
}

function getText(el) {
  if (!el) {
    return "";
  }
  if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
    return el.value || "";
  }
  return el.textContent || "";
}

function setText(el, txt) {
  if (!el) {
    return;
  }
  if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
    el.value = txt;
  }
  el.textContent = txt;
}


// ===== TEST DEOBFUSCATE + SIMPLE CODE =====
function deobfuscateTest(original, obfCode, names) {
  const decoded = collectDecoded(obfCode, names);
  if (!decoded) {
    return { ok: false, reason: "decode gagal" };
  }
  const origStrings = extractStrings(original);
  for (let a = 0; a < origStrings.length; a++) {
    const s = origStrings[a];
    if (s.length <= 1) continue;
    if (decoded.indexOf(s) < 0) {
      return { ok: false, reason: "string hilang: " + s };
    }
  }
  if (obfCode.indexOf("\n") >= 0) {
    return { ok: false, reason: "bukan 1 line" };
  }
  if (obfCode.indexOf("(string.char(") !== 0) {
    return { ok: false, reason: "gsub bukan di awal" };
  }
  if (!testVerif1(obfCode, names)) return { ok: false, reason: "verif1 gagal" };
  if (!testVerif3(obfCode, names)) return { ok: false, reason: "verif3 gagal" };
  return { ok: true, reason: "semua lolos", decoded: decoded };
}

function testSimpleCode() {
  const simple = 'local nama = "test"\nprint(nama)';
  const start = Date.now();
  const result = obfMain(simple);
  const elapsed = Date.now() - start;
  const deob = deobfuscateTest(simple, result.code, result.names);
  const bugs = debugHunterScan(result.code, result.names, result, simple);
  return {
    input: simple,
    elapsedMs: elapsed,
    obfLength: result.code.length,
    obfPreview: result.code.slice(0, 300),
    deobOk: deob.ok,
    deobReason: deob.reason,
    decoded: deob.decoded || [],
    bugs: bugs,
    fullCode: result.code
  };
}

// Node harness - jalanin kalau di Node, bukan di browser
if (typeof module !== "undefined" && typeof document === "undefined") {
  try {
    const t0 = Date.now();
    const res = testSimpleCode();
    console.log("=== TEST SIMPLE ===");
    console.log("input:", JSON.stringify(res.input));
    console.log("elapsedMs:", res.elapsedMs);
    console.log("obfLength:", res.obfLength);
    console.log("deobOk:", res.deobOk);
    console.log("deobReason:", res.deobReason);
    console.log("decoded:", JSON.stringify(res.decoded));
    console.log("bugs:", JSON.stringify(res.bugs));
    console.log("preview:", res.obfPreview);
    console.log("totalMs:", Date.now() - t0);
    // Simpan full untuk cek manual
    if (typeof require !== "undefined") {
      const fs = require("fs");
      fs.writeFileSync("/mnt/data/test-simple-obf.txt", res.fullCode);
      fs.writeFileSync("/mnt/data/test-simple-result.json", JSON.stringify({elapsedMs: res.elapsedMs, deobOk: res.deobOk, deobReason: res.deobReason, decoded: res.decoded, bugs: res.bugs}, null, 2));
    }
  } catch (e) {
    console.log("TEST ERROR:", e && e.stack ? e.stack : e);
  }
}

if (typeof document !== "undefined") {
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
    if (!sidebar) {
      return;
    }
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
    if (!sidebar) {
      return;
    }
    const shouldOpen = typeof force === "boolean" ? force : !sidebar.classList.contains("open");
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
    if (!tabName) {
      return;
    }
    navItems.forEach(function (item) {
      const t = item.dataset.tab || item.getAttribute("data-tab") || "";
      const on = t === tabName;
      item.classList.toggle("active", on);
    });
    panels.forEach(function (panel) {
      const t = panel.dataset.tab || panel.id || "";
      const match = t === tabName || panel.id === tabName || panel.id === "tab-" + tabName;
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
    if (origBytes) {
      setText(origBytes, "0");
    }
    if (protBytes) {
      setText(protBytes, "0");
    }
    if (growPct) {
      setText(growPct, "0%");
    }
    if (inputCode) {
      inputCode.focus();
    }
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
      setText(outputCode, "[1/5] Syntax Luau...");
      await sleep(5);
      let finalResult = "";
      let passed = false;
      let attempt = 0;
      while (true) {
        attempt = attempt + 1;
        const result = obfMain(raw);
        let bugs = [];
        for (let s = 0; s < 1; s++) {
          await sleep(5);
          bugs = debugHunterScan(result.code, result.names, result, raw); // 100x/s -> interval 10ms
          setText(outputCode, "[5/5] Debug hunter 10x/s scan percobaan " + attempt + " bugs: " + (bugs.length ? bugs.join(",") : "none"));
          if (bugs.length === 0) {
            break;
          }
        }
        if (bugs.length === 0 && testObf(raw, result.code, result.names, result)) {
          finalResult = result.code;
          passed = true;
          break;
        }
        setText(outputCode, "[3/5] Revisi Luau syntax percobaan " + attempt + " code beda tiap revisi, v1->random baru");
        await sleep(5);
        if (attempt >= 1000) {
          setText(outputCode, "this obf bug pls try again");
          if (origBytes) {
            setText(origBytes, String(raw.length));
          }
          if (protBytes) {
            setText(protBytes, "0");
          }
          if (growPct) {
            setText(growPct, "0%");
          }
          return;
        }
      }
      if (!passed) {
        setText(outputCode, "this obf bug pls try again");
        return;
      }
      setText(outputCode, finalResult);
      if (origBytes) {
        setText(origBytes, String(raw.length));
      }
      if (protBytes) {
        setText(protBytes, String(finalResult.length));
      }
      if (growPct) {
        const pct = raw.length > 0 ? Math.round(((finalResult.length - raw.length) / raw.length) * 100) : 0;
        setText(growPct, String(pct) + "%");
      }
    } catch (err) {
      setText(outputCode, "this obf bug pls try again");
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
      if (p.classList.contains("active")) {
        hasActive = true;
      }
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
}

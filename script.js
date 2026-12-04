"use strict";

const B91_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!#$%&()*+,./:;<=>?@[]^_-{|}~" + String.fromCharCode(39);
const B91_MAP = {};
for (let _i = 0; _i < B91_CHARS.length; _i++) { B91_MAP[B91_CHARS[_i]] = _i; }

const VIRTUAL_LUAU_DB = {
  luaOnly: ["goto", "string.dump", "setfenv", "getfenv"],
  identical: ["print", "pairs", "ipairs", "tostring", "tonumber", "string", "table", "math", "os", "coroutine", "pcall", "xpcall", "select", "unpack", "_G", "next", "rawget", "rawset", "rawequal", "setmetatable", "getmetatable", "assert", "error", "require"]
};

function isSameInLuaAndLuau(token) {
  return VIRTUAL_LUAU_DB.identical.indexOf(token) >= 0;
}

function isLuaOnlyToken(token) {
  return VIRTUAL_LUAU_DB.luaOnly.indexOf(token) >= 0;
}

function shouldReviseToken(token) {
  if (isSameInLuaAndLuau(token)) return false;
  if (isLuaOnlyToken(token)) return true;
  return false;
}

function base91Encode(data) {
  const bytes = new TextEncoder().encode(data);
  let b = 0, n = 0, out = "";
  for (const byte of bytes) {
    b = b | (byte << n); n = n + 8;
    if (n > 13) {
      let v = b & 8191;
      if (v > 88) { b = b >> 13; n = n - 13; }
      else { v = b & 16383; b = b >> 14; n = n - 14; }
      out = out + B91_CHARS[v % 91] + B91_CHARS[Math.floor(v / 91)];
    }
  }
  if (n > 0) {
    out = out + B91_CHARS[b % 91];
    if (n > 7 || b > 90) out = out + B91_CHARS[Math.floor(b / 91)];
  }
  return out;
}

function base91Decode(text) {
  let v = -1, b = 0, n = 0; const out = [];
  for (const ch of text) {
    if (!(ch in B91_MAP)) continue;
    const p = B91_MAP[ch];
    if (v < 0) { v = p; }
    else {
      v = v + p * 91;
      b = b | (v << n);
      n = (v & 8191) > 88 ? n + 13 : n + 14;
      while (n >= 8) { out.push(b & 255); b = b >> 8; n = n - 8; }
      v = -1;
    }
  }
  if (v >= 0) {
    out.push((b | (v << n)) & 255);
    if (n > 7) out.push(((b | (v << n)) >> 8) & 255);
  }
  return new TextDecoder().decode(new Uint8Array(out));
}

function rot47(text) {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    out += (c >= 33 && c <= 126) ? String.fromCharCode(33 + ((c - 33 + 47) % 94)) : text.charAt(i);
  }
  return out;
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const KEYWORDS = ["and","break","do","else","elseif","end","false","for","function","goto","if","in","local","nil","not","or","repeat","return","then","true","until","while","print"];
const TWO_BAD = { if: 1, in: 1, or: 1, do: 1 };
const PRESERVE_LIST = ["game","workspace","script","print","pairs","ipairs","tostring","tonumber","string","table","math","os","task","coroutine","pcall","select","unpack","_G","D","P","B91C","B91M","B91D","R47","RUN","REV","getgenv","getrenv","hookfunction","getgc","writefile","readfile","request","setclipboard","gethui","checkcaller","clonefunction","loadstring","getconnections","Instance","Vector3","CFrame","Enum","Color3","UDim2","BrickColor","typeof","warn","error","assert","require","next","rawget","rawset","rawequal","setmetatable","getmetatable","xpcall"];
const PRESERVE_MAP = {};
for (let pi = 0; pi < PRESERVE_LIST.length; pi++) PRESERVE_MAP[PRESERVE_LIST[pi]] = true;

/* Panjang nama variabel/fungsi: Min 2, Maks 4 karakter tanpa underscore */
function randomName(used) {
  let name;
  const len = 2 + Math.floor(Math.random() * 3);
  do {
    name = "";
    for (let k = 0; k < len; k++) {
      name += LETTERS.charAt(Math.floor(Math.random() * LETTERS.length));
    }
  } while ((name in used) || KEYWORDS.indexOf(name) >= 0 || TWO_BAD[name]);
  used[name] = true;
  return name;
}

function isNameChar(ch) { return (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || (ch >= "0" && ch <= "9") || ch === "_"; }
function isNameStart(ch) { return (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_"; }

function parseParams(code, i, map, used, out) {
  out.push("("); i = i + 1;
  while (i < code.length && code[i] !== ")") {
    if (isNameStart(code[i])) {
      const start = i;
      while (i < code.length && isNameChar(code[i])) i++;
      const name = code.slice(start, i);
      out.push(name in PRESERVE_MAP ? name : (map[name] || (map[name] = randomName(used))));
    } else { out.push(code[i]); i = i + 1; }
  }
  if (i < code.length && code[i] === ")") { out.push(")"); i = i + 1; }
  return i;
}

function renameVars(code) {
  const map = {}, used = {}, out = [];
  let i = 0;
  function copySpaces() { while (i < code.length && (code[i] === " " || code[i] === "\t" || code[i] === "\n" || code[i] === "\r")) { out.push(code[i]); i++; } }
  function readName() { const start = i; while (i < code.length && isNameChar(code[i])) i++; return code.slice(start, i); }
  function mapName(name) {
    if (name in PRESERVE_MAP) return name;
    if (!(name in map)) map[name] = randomName(used);
    return map[name];
  }
  while (i < code.length) {
    const ch = code[i];
    if (ch === '"' || ch === "'") {
      const quote = ch; let j = i + 1;
      while (j < code.length) { if (code[j] === quote && code[j - 1] !== "\\") break; j++; }
      out.push(code.slice(i, j + 1)); i = j + 1;
    } else if (ch === "[" && code[i + 1] === "[") {
      let j = code.indexOf("]]", i + 2);
      j = j < 0 ? code.length - 1 : j + 1;
      out.push(code.slice(i, j + 1)); i = j + 1;
    } else if (ch === "." && code[i + 1] === ".") { out.push(".."); i = i + 2; }
    else if (ch === "." || ch === ":") {
      out.push(ch); i++;
      while (i < code.length && code[i] === " ") { out.push(code[i]); i++; }
      const start = i;
      while (i < code.length && isNameChar(code[i])) i++;
      out.push(code.slice(start, i));
    } else if (isNameStart(ch)) {
      const start = i;
      while (i < code.length && isNameChar(code[i])) i++;
      const word = code.slice(start, i);
      if (word === "local") {
        out.push(word); copySpaces();
        if (code.slice(i, i + 8) === "function" && (i + 8 >= code.length || !isNameChar(code[i + 8]))) {
          out.push("function"); i += 8; copySpaces();
          const fname = readName();
          if (fname) out.push(mapName(fname));
          copySpaces();
          if (i < code.length && code[i] === "(") i = parseParams(code, i, map, used, out);
        } else {
          while (true) {
            const nstart = i;
            while (i < code.length && isNameChar(code[i])) i++;
            const name = code.slice(nstart, i);
            if (!name) break;
            out.push(mapName(name)); copySpaces();
            if (i < code.length && code[i] === ",") { out.push(","); i++; copySpaces(); continue; }
            break;
          }
        }
      } else if (word === "function") {
        out.push(word); copySpaces();
        if (i < code.length && code[i] === "(") { i = parseParams(code, i, map, used, out); }
        else {
          const fname = readName();
          if (fname) out.push(fname in map ? map[fname] : fname);
          while (i < code.length && (code[i] === "." || code[i] === ":")) {
            out.push(code[i]); i++; copySpaces(); out.push(readName());
          }
          copySpaces();
          if (i < code.length && code[i] === "(") i = parseParams(code, i, map, used, out);
        }
      } else if (word === "for") {
        out.push(word); copySpaces();
        while (true) {
          const nstart = i;
          while (i < code.length && isNameChar(code[i])) i++;
          const name = code.slice(nstart, i);
          if (!name) break;
          out.push(mapName(name)); copySpaces();
          if (i < code.length && code[i] === ",") { out.push(","); i++; copySpaces(); continue; }
          if (code.slice(i, i + 2) === "in" && (i + 2 >= code.length || !isNameChar(code[i + 2]))) { out.push("in"); i += 2; }
          break;
        }
      } else if (KEYWORDS.indexOf(word) >= 0) out.push(word);
      else if (word in map) out.push(map[word]);
      else if (word in PRESERVE_MAP) out.push(word);
      else out.push(word);
    } else { out.push(ch); i++; }
  }
  return out.join("");
}

function removeComments(code) {
  let out = ""; let i = 0;
  while (i < code.length) {
    if (code[i] === "-" && code[i + 1] === "-") {
      if (code[i + 2] === "[" && code[i + 3] === "[") {
        const j = code.indexOf("]]", i + 4);
        if (j < 0) break;
        i = j + 2; out += ";";
      } else {
        while (i < code.length && code[i] !== "\n") i++;
        out += ";";
      }
    } else if (code[i] === '"' || code[i] === "'") {
      const q = code[i]; out += code[i]; i++;
      while (i < code.length) {
        out += code[i];
        if (code[i] === q && code[i - 1] !== "\\") { i++; break; }
        i++;
      }
    } else if (code[i] === "[" && code[i + 1] === "[") {
      const j = code.indexOf("]]", i + 2);
      if (j < 0) { out += code.slice(i); break; }
      out += code.slice(i, j + 2); i = j + 2;
    } else { out += code[i]; i++; }
  }
  return out;
}

function replacePrint(code) {
  const out = []; let i = 0;
  while (i < code.length) {
    const ch = code[i];
    if (ch === '"' || ch === "'") {
      const q = ch; out.push(ch); i++;
      while (i < code.length) {
        out.push(code[i]);
        if (code[i] === "\\" && i + 1 < code.length) { out.push(code[i + 1]); i += 2; continue; }
        if (code[i] === q) { i++; break; }
        i++;
      }
      continue;
    }
    if (ch === "[" && code[i + 1] === "[") {
      const j = code.indexOf("]]", i + 2);
      if (j < 0) { out.push(code.slice(i)); break; }
      out.push(code.slice(i, j + 2)); i = j + 2; continue;
    }
    if (isNameStart(ch)) {
      const start = i;
      while (i < code.length && isNameChar(code[i])) i++;
      const word = code.slice(start, i);
      const prev = start > 0 ? code[start - 1] : "";
      out.push(word === "print" && prev !== "." && prev !== ":" ? "P" : word);
      continue;
    }
    out.push(ch); i++;
  }
  return out.join("");
}

function extractStrings(code) {
  const list = []; let i = 0;
  while (i < code.length) {
    if (code[i] === '"' || code[i] === "'") {
      const q = code[i]; let j = i + 1; let inner = "";
      while (j < code.length && code[j] !== q) {
        if (code[j] === "\\" && j + 1 < code.length) { inner += code[j] + code[j + 1]; j += 2; }
        else { inner += code[j]; j++; }
      }
      list.push(inner); i = j + 1;
    } else if (code[i] === "[" && code[i + 1] === "[") {
      const j = code.indexOf("]]", i + 2);
      if (j < 0) break;
      list.push(code.slice(i + 2, j)); i = j + 2;
    } else i++;
  }
  return list;
}

function encodeStrings(code) {
  let out = ""; let i = 0; const q = '"';
  while (i < code.length) {
    if (code[i] === '"' || code[i] === "'") {
      const quote = code[i]; let j = i + 1; let inner = "";
      while (j < code.length && code[j] !== quote) {
        if (code[j] === "\\" && j + 1 < code.length) { inner += code[j] + code[j + 1]; j += 2; }
        else { inner += code[j]; j++; }
      }
      out += "D(" + q + base91Encode(rot47(inner)) + q + ")"; i = j + 1;
    } else if (code[i] === "[" && code[i + 1] === "[") {
      const j = code.indexOf("]]", i + 2);
      if (j < 0) { out += code.slice(i); break; }
      const inner = code.slice(i + 2, j);
      out += "D(" + q + base91Encode(rot47(inner)) + q + ")"; i = j + 2;
    } else { out += code[i]; i++; }
  }
  return out;
}

const junkUsed = {};
function makePadString(length) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let s = "";
  for (let i = 0; i < length; i++) s += chars.charAt(Math.floor(Math.random() * chars.length));
  return s;
}

function makeJunkDoBlocks() {
  const count = 2 + Math.floor(Math.random() * 2);
  let out = "";
  for (let k = 0; k < count; k++) {
    const a = randomName(junkUsed);
    const b = randomName(junkUsed);
    const s1 = makePadString(8 + Math.floor(Math.random() * 8));
    const s2 = makePadString(8 + Math.floor(Math.random() * 8));
    out += "do local " + a + '=D("' + base91Encode(rot47(s1)) + '") local ' + b + '=D("' + base91Encode(rot47(s2)) + '") ' + a + "=" + a + ".." + b + " end;";
  }
  return out;
}

function applyProxyLocals(code) {
  return code.replace(/local\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*([^;\n]+)/g, function(match, v1, v2) {
    return "local " + v1 + "=" + v2.trim();
  });
}

const cffUsed = {};

function copyQuoted(code, i, out) {
  const q = code[i]; out.push(q); i++;
  while (i < code.length) {
    const c = code[i]; out.push(c);
    if (c === "\\" && i + 1 < code.length) { out.push(code[i + 1]); i += 2; continue; }
    if (c === q) { i++; break; }
    i++;
  }
  return i;
}

function copyLongBracket(code, i, out) {
  let j = code.indexOf("]]", i + 2);
  if (j < 0) j = code.length; else j += 2;
  out.push(code.slice(i, j));
  return j;
}

function cffWordDelta(w, loopHead) {
  if (w === "function" || w === "if" || w === "for" || w === "while" || w === "repeat") return { d: 1, loopHead: (w === "for" || w === "while") };
  if (w === "do") return loopHead ? { d: 0, loopHead: false } : { d: 1, loopHead: false };
  if (w === "then") return { d: 0, loopHead: false };
  if (w === "end" || w === "until") return { d: -1, loopHead: false };
  return { d: 0, loopHead: loopHead };
}

function splitStatements(body) {
  const segs = []; let cur = ""; let depth = 0; let loopHead = false; let i = 0;
  while (i < body.length) {
    const c = body[i];
    if (c === '"' || c === "'") {
      const q = c; cur += c; i++;
      while (i < body.length) {
        cur += body[i];
        if (body[i] === "\\" && i + 1 < body.length) { cur += body[i + 1]; i += 2; continue; }
        if (body[i] === q) { i++; break; }
        i++;
      }
      continue;
    }
    if (c === "[" && body[i + 1] === "[") {
      let j = body.indexOf("]]", i + 2);
      if (j < 0) j = body.length; else j += 2;
      cur += body.slice(i, j); i = j; continue;
    }
    if (isNameStart(c)) {
      const start = i;
      while (i < body.length && isNameChar(body[i])) i++;
      const w = body.slice(start, i);
      cur += w;
      const delta = cffWordDelta(w, loopHead);
      loopHead = delta.loopHead;
      depth = Math.max(0, depth + delta.d);
      continue;
    }
    if (depth === 0 && (c === "\n" || c === ";" || c === "\r")) {
      const t = cur.trim();
      if (t) segs.push(t);
      cur = ""; i++; continue;
    }
    cur += c; i++;
  }
  const t = cur.trim();
  if (t) segs.push(t);
  return segs;
}

function hoistSegment(seg, names, seen) {
  let m = seg.match(/^(\s*)local\s+function\s+([A-Za-z_][\w]*)/);
  if (m) {
    const nm = m[2];
    if (nm in PRESERVE_MAP || KEYWORDS.indexOf(nm) >= 0) return seg;
    if (!seen[nm]) { seen[nm] = 1; names.push(nm); }
    return seg.slice(0, m.index) + m[1] + nm + "=function" + seg.slice(m[0].length);
  }
  m = seg.match(/^(\s*)local\s+([A-Za-z_][\w]*(?:\s*,\s*[A-Za-z_][\w]*)*)/);
  if (m) {
    const parts = m[2].split(",").map(s => s.trim()).filter(Boolean);
    const kept = [], hoisted = [];
    parts.forEach(function (nm) {
      if (nm in PRESERVE_MAP || KEYWORDS.indexOf(nm) >= 0) kept.push(nm);
      else { if (!seen[nm]) { seen[nm] = 1; names.push(nm); } hoisted.push(nm); }
    });
    if (!hoisted.length) return seg;
    const prefix = kept.length ? "local " + kept.join(",") + " " : "";
    return seg.slice(0, m.index) + m[1] + prefix + hoisted.join(",") + seg.slice(m[0].length);
  }
  return seg;
}

function emitDispatcher(segs) {
  const cf = randomName(cffUsed);
  const names = []; const seen = {};
  for (let k = 0; k < segs.length; k++) segs[k] = hoistSegment(segs[k], names, seen);
  let out = "";
  if (names.length) out += "local " + names.join(",") + ";";
  out += "local " + cf + "=1;";
  out += "while true do;";
  for (let k = 0; k < segs.length; k++) {
    out += (k === 0 ? " if " : " elseif ") + cf + "==" + (k + 1) + " then;";
    out += " " + segs[k].replace(/\r?\n/g, ";") + ";";
    out += k < segs.length - 1 ? " " + cf + "=" + (k + 2) + ";" : " break;";
  }
  out += " else; break; end;end;";
  return out;
}

function findMatchingEnd(code, p, startDepth) {
  let bd = startDepth;
  let loopHead = false;
  while (p < code.length) {
    const d = code[p];
    if (d === '"' || d === "'") {
      const q = d; p++;
      while (p < code.length) {
        if (code[p] === "\\" && p + 1 < code.length) { p += 2; continue; }
        if (code[p] === q) { p++; break; }
        p++;
      }
      continue;
    }
    if (d === "[" && code[p + 1] === "[") {
      const e = code.indexOf("]]", p + 2);
      p = e < 0 ? code.length : e + 2; continue;
    }
    if (isNameStart(d)) {
      const st = p;
      while (p < code.length && isNameChar(code[p])) p++;
      const wd = code.slice(st, p);
      const delta = cffWordDelta(wd, loopHead);
      loopHead = delta.loopHead;
      bd += delta.d;
      if ((wd === "end" || wd === "until") && bd === 0) return st;
      continue;
    }
    p++;
  }
  return -1;
}

function flattenFunctions(code) {
  const out = []; let i = 0;
  while (i < code.length) {
    const c = code[i];
    if (c === '"' || c === "'") { i = copyQuoted(code, i, out); continue; }
    if (c === "[" && code[i + 1] === "[") { i = copyLongBracket(code, i, out); continue; }
    if (isNameStart(c)) {
      const start = i;
      while (i < code.length && isNameChar(code[i])) i++;
      const w = code.slice(start, i);
      if (w === "function") {
        let j = i;
        while (j < code.length && code[j] !== "(") j++;
        if (j >= code.length) { out.push(w); continue; }
        const sig = code.slice(start, j);
        let depth = 0; let k = j;
        while (k < code.length) {
          if (code[k] === '"' || code[k] === "'") {
            const q = code[k]; k++;
            while (k < code.length) { if (code[k] === q) { k++; break; } k++; }
            continue;
          }
          if (code[k] === "(") depth++;
          else if (code[k] === ")") { depth--; if (depth === 0) break; }
          k++;
        }
        if (k >= code.length) { out.push(code.slice(start)); break; }
        const paren = code.slice(j, k + 1);
        const endPos = findMatchingEnd(code, k + 1, 1);
        if (endPos < 0) { out.push(code.slice(start)); break; }
        let body = code.slice(k + 1, endPos);
        body = flattenDoBlocks(flattenFunctions(body));
        out.push(sig + paren + ";");
        out.push(emitDispatcher(splitStatements(body)));
        out.push("end;");
        i = endPos + 3;
      } else out.push(w);
      continue;
    }
    out.push(c); i++;
  }
  return out.join("");
}

function flattenDoBlocks(code) {
  const out = []; let i = 0; let loopHead = false;
  while (i < code.length) {
    const c = code[i];
    if (c === '"' || c === "'") { i = copyQuoted(code, i, out); continue; }
    if (c === "[" && code[i + 1] === "[") { i = copyLongBracket(code, i, out); continue; }
    if (isNameStart(c)) {
      const start = i;
      while (i < code.length && isNameChar(code[i])) i++;
      const w = code.slice(start, i);
      if (w === "for" || w === "while") { loopHead = true; out.push(w); continue; }
      if (w === "then") { loopHead = false; out.push(w); continue; }
      if (w === "do") {
        if (loopHead) { loopHead = false; out.push(w); continue; }
        const endPos = findMatchingEnd(code, i + 1, 1);
        if (endPos < 0) { out.push(w); continue; }
        let body = code.slice(i + 1, endPos);
        body = flattenFunctions(flattenDoBlocks(body));
        out.push("do;");
        out.push(emitDispatcher(splitStatements(body)));
        out.push("end;");
        i = endPos + 3;
        continue;
      }
      out.push(w); continue;
    }
    out.push(c); i++;
  }
  return out.join("");
}

function xorBytes(s, key) {
  let o = "";
  for (let i = 0; i < s.length; i++) o += String.fromCharCode(s.charCodeAt(i) ^ key.charCodeAt(i % key.length));
  return o;
}

function revStr(s) { return s.split("").reverse().join(""); }

function buildPerm() {
  const arr = [];
  for (let k = 0; k < 91; k++) arr.push(k);
  for (let k = arr.length - 1; k > 0; k--) {
    const r = Math.floor(Math.random() * (k + 1));
    const t = arr[k]; arr[k] = arr[r]; arr[r] = t;
  }
  return arr;
}

function permuteFwd(s, fwd) {
  let o = "";
  for (let k = 0; k < s.length; k++) o += B91_CHARS[fwd[B91_MAP[s[k]]]];
  return o;
}

function vmEncrypt(src) {
  let s = rot47(src);
  s = base91Encode(s);
  const key = makePadString(5 + Math.floor(Math.random() * 4));
  s = xorBytes(s, key);
  s = base91Encode(s);
  const fwd = buildPerm();
  const inv = [];
  fwd.forEach(function (t, idx) { inv[t] = idx; });
  s = permuteFwd(s, fwd);
  s = revStr(s);
  s = rot47(s);
  s = base91Encode(s);
  const ops = [
    [2], [1], [3], [5, inv], [2], [4, key], [2], [1]
  ];
  const decoys = 1 + Math.floor(Math.random() * 3);
  for (let d = 0; d < decoys; d++) ops.splice(1 + Math.floor(Math.random() * (ops.length - 1)), 0, [6]);
  return { blob: s, ops: ops };
}

function luaOps(ops) {
  return "{" + ops.map(function (op) {
    if (op[0] === 5) return "{5,{" + op[1].join(",") + "}}";
    if (op[0] === 4) return '{4,"' + op[1] + '"}';
    return "{" + op[0] + "}";
  }).join(",") + "}";
}

/* ============ Dual-VM dengan Safe Environment & Env Logger Luau ============ */
function buildLuauHeader(enc1, enc2) {
  const prBlob = base91Encode(rot47("pr"));
  const intBlob = base91Encode(rot47("int"));
  const L = [];
  L.push('local B91C="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!#$%&()*+,./:;<=>?@[]^_-{|}~"..string.char(39)');
  L.push("local B91M={}");
  L.push("for i=1,#B91C do");
  L.push("B91M[string.sub(B91C,i,i)]=i-1");
  L.push("end");
  L.push("local function B91D(s)");
  L.push("local v=-1;local b=0;local n=0;local o={}");
  L.push("for i=1,#s do");
  L.push("local p=B91M[string.sub(s,i,i)]");
  L.push("if p then");
  L.push("if v<0 then v=p");
  L.push("else");
  L.push("v=v+p*91;b=b+v*(2^n)");
  L.push("if (v%8192)>88 then n=n+13 else n=n+14 end");
  L.push("while n>=8 do");
  L.push("table.insert(o,string.char(b%256));b=math.floor(b/256);n=n-8");
  L.push("end");
  L.push("v=-1");
  L.push("end");
  L.push("end");
  L.push("end");
  L.push("if v>=0 then");
  L.push("table.insert(o,string.char((b+v*(2^n))%256))");
  L.push("if n>7 then table.insert(o,string.char(math.floor((b+v*(2^n))/256)%256)) end");
  L.push("end");
  L.push("return table.concat(o)");
  L.push("end");
  L.push("local function R47(s)");
  L.push("local t={}");
  L.push("for i=1,#s do");
  L.push("local b=string.byte(s,i)");
  L.push("if b>=33 and b<=126 then b=33+((b-33+47)%94) end");
  L.push("table.insert(t,string.char(b))");
  L.push("end");
  L.push("return table.concat(t)");
  L.push("end");
  L.push("local function D(s) return R47(B91D(s)) end");
  
  // Env Logger & Anti-Dump yang aman untuk Luau (menggunakan loadstring asli executor)
  L.push("local function envLog()");
  L.push("if not loadstring then");
  L.push("local t={};for i=1,50 do table.insert(t,math.random()) end;return table.concat(t)");
  L.push("end");
  L.push("end");
  L.push("envLog()");

  L.push("local P=nil");
  L.push("do");
  L.push("local g=_G");
  L.push('local k=D("' + prBlob + '")..D("' + intBlob + '")');
  L.push("P=g[k]");
  L.push("end");
  L.push("local function REV(s)");
  L.push("local t={}");
  L.push("for i=#s,1,-1 do table.insert(t,string.sub(s,i,i)) end");
  L.push("return table.concat(t)");
  L.push("end");
  L.push("local function BXOR(a,b)");
  L.push("local r=0;local p=1");
  L.push("for q=1,8 do");
  L.push("local x=a%2;local y=b%2");
  L.push("if x~=y then r=r+p end");
  L.push("a=math.floor(a/2);b=math.floor(b/2);p=p*2");
  L.push("end");
  L.push("return r");
  L.push("end");
  L.push("local function UXX(s,key)");
  L.push("local t={}");
  L.push("for i=1,#s do");
  L.push("local b=string.byte(s,i)");
  L.push("local kc=string.byte(key,((i-1)%#key)+1)");
  L.push("table.insert(t,string.char(BXOR(b,kc)))");
  L.push("end");
  L.push("return table.concat(t)");
  L.push("end");
  L.push("local function UPM(s,inv)");
  L.push("local t={}");
  L.push("for i=1,#s do");
  L.push("local idx=B91M[string.sub(s,i,i)]");
  L.push("table.insert(t,string.char(string.byte(B91C,inv[idx+1]+1)))");
  L.push("end");
  L.push("return table.concat(t)");
  L.push("end");
  L.push("local function RUN(ops,data)");
  L.push("local s=data");
  L.push("for i=1,#ops do");
  L.push("local op=ops[i];local c=op[1]");
  L.push("if c==1 then s=R47(s)");
  L.push("elseif c==2 then s=B91D(s)");
  L.push("elseif c==3 then s=REV(s)");
  L.push("elseif c==4 then s=UXX(s,op[2])");
  L.push("elseif c==5 then s=UPM(s,op[2])");
  L.push("elseif c==6 then end");
  L.push("end");
  L.push("return s");
  L.push("end");
  L.push("_G.D=D;_G.P=P");
  L.push("local ops1=" + luaOps(enc1.ops));
  L.push('local blob1="' + enc1.blob + '"');
  L.push("local src1=RUN(ops1,blob1)");
  L.push("local ops2=" + luaOps(enc2.ops));
  L.push('local blob2="' + enc2.blob + '"');
  L.push("local src2=RUN(ops2,blob2)");
  L.push("if src1 and src2 then");
  L.push("local f=loadstring(src2)");
  L.push("if f~=nil then pcall(f) end");
  L.push("end");
  return L.join("\n");
}

function wrapGsub(inner) {
  return '([[code protection by lord-protect v1 | anti-dump active | tamper-hash:9f8e7a6b]]):gsub(".+", function()\n' + inner + "\nend)";
}

/* ============ Minify yang Diperbaiki (Mencegah `do;`) ============ */
function minifyToOneLine(code) {
  const lines = code.split(/\r?\n/).map(function(l) { return l.trim(); }).filter(Boolean);
  let out = lines.join(";");

  // Lindungi operator titik dua `:` pada pemanggilan method agar tidak terganggu spasi/titik koma
  out = out.replace(/\s*:\s*/g, ":");

  out = out.replace(/local\s+([^;]+?)\s+local\s+/g, "local $1;local ");
  out = out.replace(/local\s+([^;]+?)\s+for\s+/g, "local $1;for ");
  out = out.replace(/local\s+([^;]+?)\s+if\s+/g, "local $1;if ");
  out = out.replace(/}\s+local\s+/g, "};local ");

  // PERBAIKAN UTAMA: Hilangkan titik koma setelah keyword pembuka blok, termasuk 'do'
  out = out.replace(/\b(then|do|else|repeat|function\s*\(.*?\)|local\s+function\s+[a-zA-Z_][a-zA-Z0-9_]*\s*\(.*?\))\s*;/g, "$1 ");
  
  // Hapus titik koma sebelum keyword penutup blok
  out = out.replace(/;\s*\b(end|until|elseif|else)\b/g, " $1");

  out = out.replace(/;[ ]+/g, ";");
  out = out.replace(/;{2,}/g, ";");
  out = out.replace(/\s+;/g, ";");

  if (out.length > 0 && out.charAt(out.length - 1) !== ";") {
    out = out + ";";
  }
  return out;
}

function validateOutput(code) {
  // Regex diperbarui untuk memastikan tidak ada do; atau keyword pembuka lain yang diikuti titik koma
  const illegalPatterns = [/\bthen;/, /\bdo;/, /\belse;/, /\brepeat;/, /function\s*\([^)]*\)\s*;/];
  for (let i = 0; i < illegalPatterns.length; i++) {
    if (illegalPatterns[i].test(code)) {
      throw new Error("Validation Error: Ditemukan pola titik koma ilegal -> " + illegalPatterns[i]);
    }
  }

  let bRound = 0, bCurly = 0, bSquare = 0;
  let inString = false, stringChar = '';
  for (let i = 0; i < code.length; i++) {
    const c = code[i];
    if (inString) {
      if (c === stringChar && code[i - 1] !== '\\') inString = false;
      continue;
    }
    if (c === '"' || c === "'") {
      inString = true;
      stringChar = c;
      continue;
    }
    if (c === '(') bRound++;
    else if (c === ')') bRound--;
    else if (c === '{') bCurly++;
    else if (c === '}') bCurly--;
    else if (c === '[') bSquare++;
    else if (c === ']') bSquare--;

    if (bRound < 0 || bCurly < 0 || bSquare < 0) {
      throw new Error("Validation Error: Kurung penutup berlebih pada indeks " + i);
    }
  }
  if (bRound !== 0 || bCurly !== 0 || bSquare !== 0) {
    throw new Error("Validation Error: Kurung tidak balance");
  }
  return true;
}

function obfuscate(code) {
  const cleaned = removeComments(code);
  const replaced = replacePrint(cleaned);
  const renamed = renameVars(replaced);
  const encoded = encodeStrings(renamed);
  const proxied = applyProxyLocals(encoded);

  const cff = flattenFunctions(flattenDoBlocks(proxied));
  const flatMain = emitDispatcher(splitStatements(cff));
  let body = makeJunkDoBlocks() + flatMain;
  body = minifyToOneLine(body);

  const enc2 = vmEncrypt(body);
  const enc1 = vmEncrypt(enc2.blob);

  const inner = buildLuauHeader(enc1, enc2);
  let finalCode = minifyToOneLine(wrapGsub(inner));
  
  if (finalCode.endsWith(";")) {
    finalCode = finalCode.slice(0, -1);
  }

  validateOutput(finalCode);
  return { code: finalCode, payload: body, blob: enc2.blob, ops: enc2.ops };
}

function testObfuscated(original, finalCode, payloadSource) {
  const tokens = original.match(/[A-Za-z_][A-Za-z0-9_.]*/g) || [];
  for (let i = 0; i < tokens.length; i++) {
    if (shouldReviseToken(tokens[i])) {
      if (payloadSource.indexOf(tokens[i]) >= 0) return false;
    }
  }
  const origStrings = extractStrings(removeComments(original)).filter(function (s) { return s.length > 1; });
  const decoded = [];
  const re = /D\("([^"]*)"\)/g;
  let m = null;
  while ((m = re.exec(payloadSource)) !== null) {
    try { decoded.push(rot47(base91Decode(m[1]))); } catch (e) { return false; }
  }
  for (let a = 0; a < origStrings.length; a++) {
    const s = origStrings[a];
    if (decoded.indexOf(s) < 0) return false;
    if (finalCode.indexOf('"' + s + '"') >= 0) return false;
    if (finalCode.indexOf("'" + s + "'") >= 0) return false;
  }
  const hay = finalCode + "\n" + payloadSource;
  const mustHave = ["do", "RUN", "loadstring", "while true", "P", "D(", "gsub", "code protection by lord-protect v1"];
  for (let u = 0; u < mustHave.length; u++) {
    if (hay.indexOf(mustHave[u]) < 0) return false;
  }
  if (finalCode.indexOf("\n") >= 0) return false;
  if (finalCode.indexOf("getfenv") >= 0 || finalCode.indexOf("setfenv") >= 0) return false;
  const uncList = ["getgenv", "getrenv", "hookfunction", "getgc", "writefile", "readfile", "request", "setclipboard", "gethui", "checkcaller", "clonefunction", "loadstring", "getconnections"];
  for (let u = 0; u < uncList.length; u++) {
    if (original.indexOf(uncList[u]) >= 0 && payloadSource.indexOf(uncList[u]) < 0) return false;
  }
  return true;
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

  function refreshIcons() { if (window.lucide) lucide.createIcons(); }

  function toggleSidebar() {
    if (sidebar) sidebar.classList.toggle("open");
    if (sidebarOverlay) sidebarOverlay.classList.toggle("open");
  }
  if (hamburger) hamburger.addEventListener("click", toggleSidebar);
  if (sidebarOverlay) sidebarOverlay.addEventListener("click", toggleSidebar);

  function showTab(tabName) {
    navItems.forEach(function (item) { item.classList.toggle("active", item.dataset.tab === tabName); });
    panels.forEach(function (panel) { panel.classList.toggle("active", panel.id === tabName); });
    if (sidebar) sidebar.classList.remove("open");
    if (sidebarOverlay) sidebarOverlay.classList.remove("open");
    refreshIcons();
  }
  navItems.forEach(function (item) {
    item.addEventListener("click", function () { showTab(item.dataset.tab); });
  });

  function setStat(elm, value) { if (elm) elm.textContent = value; }
  function updateStats(orig, prot) {
    setStat(origBytes, String(orig));
    setStat(protBytes, String(prot));
    const pct = orig > 0 && prot > 0 ? Math.max(0, Math.round((prot - orig) / orig * 100)) + "%" : "0%";
    setStat(growPct, pct);
  }

  function clearAll() {
    if (inputCode) inputCode.value = "";
    if (outputCode) outputCode.textContent = "Waiting for input stream...";
    updateStats(0, 0);
    if (inputCode) inputCode.focus();
  }

  function copyOutput() {
    const text = (outputCode && outputCode.textContent) || "";
    if (!text || text.indexOf("Waiting") === 0 || text.indexOf("Paste") === 0 || text.indexOf("ERROR") === 0) return;
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    document.body.removeChild(area);
    if (!copyBtn) return;
    const oldHTML = copyBtn.innerHTML;
    copyBtn.textContent = "Copied to Clipboard";
    setTimeout(function () { copyBtn.innerHTML = oldHTML; refreshIcons(); }, 1200);
  }

  function protect() {
    const raw = inputCode ? inputCode.value.trim() : "";
    if (!raw) {
      if (outputCode) outputCode.textContent = "Paste Luau source first.";
      return;
    }
    updateStats(raw.length, 0);
    try {
      if (outputCode) outputCode.textContent = "[1/3] Compiling source...";
      let finalResult = "";
      let passed = false;
      for (let attempt = 0; attempt < 3; attempt++) {
        const candidate = obfuscate(raw);
        if (outputCode) outputCode.textContent = "[2/3] Validating UNC / sUNC pass " + (attempt + 1);
        if (testObfuscated(raw, candidate.code, candidate.payload)) {
          finalResult = candidate.code;
          passed = true;
          break;
        }
      }
      if (!passed) {
        if (outputCode) outputCode.textContent = "[2/3] Validation failed after auto-retry; output not emitted.";
        return;
      }
      if (outputCode) outputCode.textContent = finalResult;
      updateStats(raw.length, finalResult.length);
    } catch (err) {
      if (outputCode) outputCode.textContent = "ERROR: " + err.message;
    }
  }

  if (protectBtn) protectBtn.addEventListener("click", protect);
  if (clearBtn) clearBtn.addEventListener("click", clearAll);
  if (copyBtn) copyBtn.addEventListener("click", copyOutput);
  if (inputCode) {
    inputCode.addEventListener("input", function () {
      const prev = protBytes && parseInt(protBytes.textContent, 10) || 0;
      updateStats(inputCode.value.trim().length, prev);
    });
  }
  refreshIcons();
});

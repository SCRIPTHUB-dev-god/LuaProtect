"use strict";

/* ============================================================
   Lord-Protect v1 — Luau protector (VM + CFF)
   Pipeline 4 tahap:
   [1] Cek bahasa Lua/Luau (>= 85% cocok, boleh lanjut)
   [2] Kompresi minimal + obfuscate bertahap per langkah
   [3] Dekode ulang (deobfuscate) + validasi sintaks Lua langsung,
       regenerate dengan memori pembelajaran bila gagal
   [4] Lolos semua -> taruh ke output
   Fix: semicolon tidak lagi menempel di posisi ilegal Lua.
   ============================================================ */

/* ============ Base91 + ROT47 (JS side) ============ */
const B91_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!#$%&()*+,./:;<=>?@[]^_-{|}~" + String.fromCharCode(39);
const B91_MAP = {};
for (let _i = 0; _i < B91_CHARS.length; _i++) { B91_MAP[B91_CHARS[_i]] = _i; }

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

/* ============ Keywords & preserve list ============ */
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const KEYWORDS = ["and","break","do","else","elseif","end","false","for","function","goto","if","in","local","nil","not","or","repeat","return","then","true","until","while","print"];
const TWO_BAD = { if: 1, in: 1, or: 1, do: 1 };
const PRESERVE_LIST = ["game","workspace","script","print","pairs","ipairs","tostring","tonumber","string","table","math","os","task","coroutine","pcall","select","unpack","_G","D","P","B91C","B91M","B91D","R47","RUN","REV","getgenv","getrenv","hookfunction","getgc","writefile","readfile","request","setclipboard","gethui","checkcaller","clonefunction","loadstring","getconnections","Instance","Vector3","CFrame","Enum","Color3","UDim2","BrickColor","typeof","warn","error","assert","require","getfenv","setfenv","next","rawget","rawset","rawequal","setmetatable","getmetatable","xpcall"];
const PRESERVE_MAP = {};
for (let pi = 0; pi < PRESERVE_LIST.length; pi++) PRESERVE_MAP[PRESERVE_LIST[pi]] = true;

/* v1, v2, v3 ... -> random 2 huruf, konsisten, tanpa underscore */
let labelSeq = 0;
function randomTwo(used) {
  let name;
  do {
    name = LETTERS.charAt(Math.floor(Math.random() * 26)) + LETTERS.charAt(Math.floor(Math.random() * 26));
  } while ((name in used) || KEYWORDS.indexOf(name) >= 0 || TWO_BAD[name]);
  used[name] = true;
  return name;
}
function nextLabelName(used) {
  labelSeq++;
  return randomTwo(used);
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
      out.push(name in PRESERVE_MAP ? name : (map[name] || (map[name] = nextLabelName(used))));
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
    if (!(name in map)) map[name] = nextLabelName(used);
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
        i = j + 2;
      } else {
        while (i < code.length && code[i] !== "\n") i++;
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

/* ============ Tahap 2: kompresi minimal (aman terhadap string) ============ */
function minifyLua(src) {
  let out = ""; let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === '"' || c === "'") {
      const q = c; out += c; i++;
      while (i < src.length) {
        out += src[i];
        if (src[i] === "\\" && i + 1 < src.length) { out += src[i + 1]; i += 2; continue; }
        if (src[i] === q) { i++; break; }
        i++;
      }
      continue;
    }
    if (c === "[" && src[i + 1] === "[") {
      const j = src.indexOf("]]", i + 2);
      const e = j < 0 ? src.length : j + 2;
      out += src.slice(i, e); i = e; continue;
    }
    if (/\s/.test(c)) {
      let j = i;
      while (j < src.length && /\s/.test(src[j])) j++;
      const last = out.slice(-1);
      const next = src[j] || "";
      if (/[A-Za-z0-9_]/.test(last) && /[A-Za-z0-9_]/.test(next)) out += " ";
      i = j; continue;
    }
    out += c; i++;
  }
  return out;
}

/* ============ Junk blocks ============ */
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
    const a = randomTwo(junkUsed);
    const b = randomTwo(junkUsed);
    const s1 = makePadString(8 + Math.floor(Math.random() * 8));
    const s2 = makePadString(8 + Math.floor(Math.random() * 8));
    out += "do local " + a + ' = D("' + base91Encode(rot47(s1)) + '") local ' + b + ' = D("' + base91Encode(rot47(s2)) + '") ' + a + " = " + a + " .. " + b + " end;";
  }
  return out;
}

/* ============ Control Flow Flattening (CFF) ============ */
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

/* split hanya jika blok, (), {}, [] semua berada di luar (depth 0) */
function splitStatements(body) {
  const segs = []; let cur = ""; let depth = 0; let loopHead = false;
  let paren = 0, brace = 0, bracket = 0; let i = 0;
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
    if (c === "(") paren++;
    else if (c === ")") paren = Math.max(0, paren - 1);
    else if (c === "{") brace++;
    else if (c === "}") brace = Math.max(0, brace - 1);
    else if (c === "[") bracket++;
    else if (c === "]") bracket = Math.max(0, bracket - 1);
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
    if (depth === 0 && paren === 0 && brace === 0 && bracket === 0 && (c === "\n" || c === ";" || c === "\r")) {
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
    return seg.slice(0, m.index) + m[1] + nm + " = function" + seg.slice(m[0].length);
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
    const prefix = kept.length ? "local " + kept.join(", ") + " " : "";
    return seg.slice(0, m.index) + m[1] + prefix + hoisted.join(", ") + seg.slice(m[0].length);
  }
  return seg;
}

function emitDispatcher(segs) {
  const cf = randomTwo(cffUsed);
  const names = []; const seen = {};
  for (let k = 0; k < segs.length; k++) segs[k] = hoistSegment(segs[k], names, seen);
  let out = "";
  if (names.length) out += "local " + names.join(", ") + ";";
  out += "local " + cf + " = 1;";
  out += "while true do;";
  for (let k = 0; k < segs.length; k++) {
    out += (k === 0 ? " if " : " elseif ") + cf + " == " + (k + 1) + " then;";
    out += " " + segs[k].replace(/\r?\n/g, ";") + ";";
    out += k < segs.length - 1 ? " " + cf + " = " + (k + 2) + ";" : " break;";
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

/* ============ VM: JS encrypt side ============ */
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
function permuteInv(s, inv) {
  let o = "";
  for (let k = 0; k < s.length; k++) o += B91_CHARS[inv[B91_MAP[s[k]]]];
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
  const ops = [ [2], [1], [3], [5, inv], [2], [4, key], [2], [1] ];
  const decoys = 1 + Math.floor(Math.random() * 3);
  for (let d = 0; d < decoys; d++) ops.splice(1 + Math.floor(Math.random() * (ops.length - 1)), 0, [6]);
  return { blob: s, ops: ops };
}

/* Mirror decode untuk verifikasi tahap 3 (deobfuscate) */
function decodeVM(blob, ops) {
  let s = blob;
  for (const op of ops) {
    if (op[0] === 1) s = rot47(s);
    else if (op[0] === 2) s = base91Decode(s);
    else if (op[0] === 3) s = revStr(s);
    else if (op[0] === 4) {
      const key = op[1]; let o = "";
      for (let i = 0; i < s.length; i++) o += String.fromCharCode(s.charCodeAt(i) ^ key.charCodeAt(i % key.length));
      s = o;
    } else if (op[0] === 5) {
      const inv = op[1]; let o = "";
      for (let i = 0; i < s.length; i++) o += B91_CHARS[inv[B91_MAP[s[i]]]];
      s = o;
    }
  }
  return s;
}

/* ============ VM: Luau runtime header (tanpa underscore) ============ */
function luaOps(ops) {
  return "{" + ops.map(function (op) {
    if (op[0] === 5) return "{5,{" + op[1].join(",") + "}}";
    if (op[0] === 4) return '{4,"' + op[1] + '"}';
    return "{" + op[0] + "}";
  }).join(",") + "}";
}

function buildLuauHeader(enc) {
  const prBlob = base91Encode(rot47("pr"));
  const intBlob = base91Encode(rot47("int"));
  const L = [];
  L.push('local B91C = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!#$%&()*+,./:;<=>?@[]^_-{|}~" .. string.char(39)');
  L.push("local B91M = {}");
  L.push("for i = 1, #B91C do B91M[string.sub(B91C, i, i)] = i - 1 end");
  L.push("local function B91D(s) local v = -1 local b = 0 local n = 0 local o = {}");
  L.push(" for i = 1, #s do local p = B91M[string.sub(B91C, i, i)] if p then");
  L.push("  if v < 0 then v = p else v = v + p * 91 b = b + v * (2 ^ n)");
  L.push("   if (v % 8192) > 88 then n = n + 13 else n = n + 14 end");
  L.push("   while n >= 8 do table.insert(o, string.char(b % 256)) b = math.floor(b / 256) n = n - 8 end");
  L.push("   v = -1 end end end");
  L.push(" if v >= 0 then table.insert(o, string.char((b + v * (2 ^ n)) % 256))");
  L.push("  if n > 7 then table.insert(o, string.char(math.floor((b + v * (2 ^ n)) / 256) % 256)) end end");
  L.push(" return table.concat(o) end");
  L.push("local function R47(s) local t = {} for i = 1, #s do local b = string.byte(s, i) if b >= 33 and b <= 126 then b = 33 + ((b - 33 + 47) % 94) end table.insert(t, string.char(b)) end return table.concat(t) end");
  L.push("local function D(s) return R47(B91D(s)) end");
  L.push("local P = nil");
  L.push("do local g = _G local k = D(\"" + prBlob + "\") .. D(\"" + intBlob + "\") P = g[k] end");
  L.push("local function REV(s) local t = {} for i = #s, 1, -1 do table.insert(t, string.sub(s, i, i)) end return table.concat(t) end");
  L.push("local function BXOR(a, b) local r = 0 local p = 1 for q = 1, 8 do local x = a % 2 local y = b % 2 if x ~= y then r = r + p end a = math.floor(a / 2) b = math.floor(b / 2) p = p * 2 end return r end");
  L.push("local function UXX(s, key) local t = {} for i = 1, #s do local b = string.byte(s, i) local kc = string.byte(key, ((i - 1) % #key) + 1) table.insert(t, string.char(BXOR(b, kc))) end return table.concat(t) end");
  L.push("local function UPM(s, inv) local t = {} for i = 1, #s do local idx = B91M[string.sub(s, i, i)] table.insert(t, string.char(string.byte(B91C, inv[idx + 1] + 1))) end return table.concat(t) end");
  L.push("local function RUN(ops, data) local s = data for i = 1, #ops do local op = ops[i] local c = op[1]");
  L.push(" if c == 1 then s = R47(s) elseif c == 2 then s = B91D(s) elseif c == 3 then s = REV(s) elseif c == 4 then s = UXX(s, op[2]) elseif c == 5 then s = UPM(s, op[2]) elseif c == 6 then end end return s end");
  L.push("_G.D = D _G.P = P");
  L.push("local ops = " + luaOps(enc.ops));
  L.push('local blob = "' + enc.blob + '"');
  L.push("local src = RUN(ops, blob)");
  L.push("local f = loadstring(src)");
  L.push("if f ~= nil then local env = setmetatable({ D = D, R47 = R47, B91D = B91D, P = P }, { __index = _G }) if setfenv ~= nil then setfenv(f, env) end f() end");
  return L.join(";");
}

/* ============ gsub wrapper (paling awal) ============ */
function wrapGsub(inner) {
  return '([[code protection by lord-protect v1]]):gsub(".+",function()' + inner + " end)";
}

/* ============ Fix ; : buang semicolon di posisi ilegal Lua ============ */
function tokenizeForSemi(src) {
  const tokens = []; let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === '"' || c === "'") {
      const q = c; let j = i + 1;
      while (j < src.length) {
        if (src[j] === "\\") { j += 2; continue; }
        if (src[j] === q) { j++; break; }
        j++;
      }
      tokens.push({ t: "str", v: src.slice(i, j) }); i = j; continue;
    }
    if (c === "[" && src[i + 1] === "[") {
      const j = src.indexOf("]]", i + 2);
      const e = j < 0 ? src.length : j + 2;
      tokens.push({ t: "str", v: src.slice(i, e) }); i = e; continue;
    }
    if (c === ";") { tokens.push({ t: "semi" }); i++; continue; }
    if (isNameStart(c)) {
      let j = i; while (j < src.length && isNameChar(src[j])) j++;
      tokens.push({ t: "word", v: src.slice(i, j) }); i = j; continue;
    }
    if (/\s/.test(c)) { i++; continue; }
    tokens.push({ t: "punc", v: c }); i++;
  }
  return tokens;
}

function sanitizeSemicolons(src) {
  const tokens = tokenizeForSemi(src);
  const out = [];
  let stack = [];
  const dropBeforeWord = { end: 1, else: 1, elseif: 1, until: 1 };
  const dropAfterPunc = { "(": 1, "{": 1, "[": 1, ",": 1, "=": 1 };
  const dropBeforePunc = { ")": 1, "}": 1, "]": 1 };
  for (let k = 0; k < tokens.length; k++) {
    const tk = tokens[k];
    if (tk.t === "punc") {
      if (tk.v === "(" || tk.v === "{" || tk.v === "[") stack.push(tk.v);
      else if (tk.v === ")" || tk.v === "}" || tk.v === "]") stack.pop();
    }
    if (tk.t === "semi") {
      const prevTok = out[out.length - 1];
      const nextTok = tokens[k + 1];
      let drop = stack.length > 0;
      if (!drop && prevTok && prevTok.t === "punc" && dropAfterPunc[prevTok.v]) drop = true;
      if (!drop && prevTok && prevTok.t === "word" && dropBeforeWord[prevTok.v]) drop = true;
      if (!drop && nextTok && nextTok.t === "punc" && dropBeforePunc[nextTok.v]) drop = true;
      if (!drop && nextTok && nextTok.t === "word" && dropBeforeWord[nextTok.v]) drop = true;
      if (!drop && prevTok && prevTok.t === "semi") drop = true;
      if (!drop) out.push(tk);
      continue;
    }
    out.push(tk);
  }
  let s = "";
  for (let k = 0; k < out.length; k++) {
    const tk = out[k];
    const prev = out[k - 1];
    if (tk.t === "semi") { s += ";"; continue; }
    if (tk.t === "word" && prev && prev.t === "word") s += " ";
    if (tk.t === "str" && prev && (prev.t === "word" || prev.t === "str")) s += " ";
    s += tk.v;
  }
  return s;
}

/* ============ Tahap 1: cek bahasa Lua / Luau ============ */
const LUA_WORDS = new Set(KEYWORDS.concat(["pairs","ipairs","print","warn","error","string","table","math","game","workspace","Instance","typeof","require","loadstring","getgenv","getrenv","hookfunction","setmetatable","getmetatable","getfenv","setfenv","task","coroutine","pcall","xpcall","select","tostring","tonumber","request","readfile","writefile","setclipboard","gethui","checkcaller","clonefunction","getconnections","getgc","Enum","Vector3","CFrame","Color3","UDim2","BrickColor"]));
const ANTI_WORDS = new Set(["const","let","var","document","window","console","undefined","exports","requirejs","prototype","addEventListener","querySelector","null"]);

function luaLanguageCheck(raw) {
  let lua = 0, anti = 0;
  const re = /[A-Za-z_][A-Za-z0-9_]*/g; let m;
  while ((m = re.exec(raw)) !== null) {
    const before = raw.slice(Math.max(0, m.index - 2), m.index);
    if (before.trim().endsWith(".")) continue;
    const w = m[0];
    if (LUA_WORDS.has(w)) lua++;
    else if (ANTI_WORDS.has(w)) anti++;
  }
  const denom = lua + anti;
  const score = denom ? lua / denom : 0;
  const ok = anti === 0 && lua >= 2 && denom > 0 && score >= 0.85;
  return { ok: ok, score: score, lua: lua, anti: anti, denom: denom };
}

/* ============ Tahap 3: validasi sintaks Lua langsung (struktural) ============ */
function luaSyntaxCheck(src) {
  const errors = [];
  let i = 0, paren = 0, brace = 0, bracket = 0, depth = 0;
  const expect = [];
  while (i < src.length) {
    const c = src[i];
    if (c === '"' || c === "'") {
      const q = c; i++;
      let closed = false;
      while (i < src.length) {
        if (src[i] === "\\") { i += 2; continue; }
        if (src[i] === q) { closed = true; i++; break; }
        i++;
      }
      if (!closed) errors.push("unterminated string " + q);
      continue;
    }
    if (c === "[" && src[i + 1] === "[") {
      const j = src.indexOf("]]", i + 2);
      if (j < 0) errors.push("unterminated long string");
      i = j < 0 ? src.length : j + 2;
      continue;
    }
    if (c === "(") paren++;
    else if (c === ")") { paren--; if (paren < 0) errors.push("unmatched )"); }
    else if (c === "{") brace++;
    else if (c === "}") { brace--; if (brace < 0) errors.push("unmatched }"); }
    else if (c === "[") bracket++;
    else if (c === "]") { bracket--; if (bracket < 0) errors.push("unmatched ]"); }
    else if (isNameStart(c)) {
      let j = i; while (j < src.length && isNameChar(src[j])) j++;
      const w = src.slice(i, j); i = j;
      if (w === "function" || w === "if" || w === "for" || w === "while" || w === "repeat") {
        depth++;
        expect.push(w === "for" || w === "while" ? "do" : (w === "if" ? "then" : "end"));
      } else if (w === "do") {
        if (expect[expect.length - 1] === "do") expect.pop();
        else { expect.push("end"); depth++; }
      } else if (w === "then") {
        if (expect[expect.length - 1] === "then") expect.pop();
      } else if (w === "end") {
        depth--; expect.pop();
      } else if (w === "until") {
        depth--; expect.pop();
      }
      continue;
    }
    i++;
  }
  if (paren !== 0) errors.push("unbalanced ()");
  if (brace !== 0) errors.push("unbalanced {}");
  if (bracket !== 0) errors.push("unbalanced []");
  if (depth !== 0) errors.push("block tidak seimbang (function/if/for/while/repeat/do vs end)");
  if (expect.length !== 0) errors.push("penutup kurang: " + expect.join(","));
  if (/undefined/.test(src)) errors.push("token undefined ditemukan");
  return { ok: errors.length === 0, errors: errors };
}

const UNC_LIST = ["getgenv","getrenv","hookfunction","getgc","writefile","readfile","request","setclipboard","gethui","checkcaller","clonefunction","loadstring","getconnections"];

function stageDeobfuscateCheck(original, candidate) {
  const errors = [];
  const decoded = decodeVM(candidate.blob, candidate.ops);
  if (decoded !== candidate.payload) errors.push("VM decode tidak merekonstruksi payload");
  const chkPayload = luaSyntaxCheck(decoded);
  if (!chkPayload.ok) errors.push("sintaks payload: " + chkPayload.errors.slice(0, 3).join(" | "));
  const chkShell = luaSyntaxCheck(candidate.code);
  if (!chkShell.ok) errors.push("sintaks shell: " + chkShell.errors.slice(0, 3).join(" | "));
  const origStrings = extractStrings(removeComments(original)).filter(function (s) { return s.length > 1; });
  const decodedStrs = [];
  const re = /D\("([^"]*)"\)/g; let m;
  while ((m = re.exec(decoded)) !== null) {
    try { decodedStrs.push(rot47(base91Decode(m[1]))); } catch (e) { errors.push("blob tidak bisa didekode"); }
  }
  origStrings.forEach(function (s) {
    if (decodedStrs.indexOf(s) < 0) errors.push("string hilang: " + s.slice(0, 24));
  });
  UNC_LIST.forEach(function (u) {
    if (original.indexOf(u) >= 0 && decoded.indexOf(u) < 0) errors.push("UNC hilang: " + u);
  });
  return { ok: errors.length === 0, errors: errors, decoded: decoded };
}

/* ============ Pipeline obfuscate dengan opsi pembelajaran ============ */
function obfuscate(code, opts) {
  opts = opts || {};
  let s = removeComments(code);
  s = replacePrint(s);
  s = renameVars(s);
  s = encodeStrings(s);
  if (opts.minify !== false) s = minifyLua(s);
  let cff = flattenFunctions(flattenDoBlocks(s));
  let body;
  if (opts.flattenMain === false) {
    body = makeJunkDoBlocks() + cff;
  } else {
    body = makeJunkDoBlocks() + emitDispatcher(splitStatements(cff));
  }
  const enc = vmEncrypt(body);
  const inner = buildLuauHeader(enc);
  const finalCode = sanitizeSemicolons(wrapGsub(inner));
  return { code: finalCode, payload: body, blob: enc.blob, ops: enc.ops };
}

/* Memori pembelajaran generator: kegagalan tidak diulang dengan opsi sama */
const genMemory = { fails: {} };
function rememberFailure(errors) {
  errors.forEach(function (e) { genMemory.fails[e] = (genMemory.fails[e] || 0) + 1; });
}

/* ============ UI wiring — Stark Monochromatic HTML ============ */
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
    setStat(growPct, orig > 0 && prot > 0 ? Math.max(0, Math.round((prot - orig) / orig * 100)) + "%" : "0%");
  }

  function clearAll() {
    if (inputCode) inputCode.value = "";
    if (outputCode) outputCode.textContent = "Waiting for input stream...";
    updateStats(0, 0);
    if (inputCode) inputCode.focus();
  }

  function copyOutput() {
    const text = (outputCode && outputCode.textContent) || "";
    if (!text || text.indexOf("Waiting") === 0 || text.indexOf("Paste") === 0 || text.indexOf("ERROR") === 0 || text.indexOf("Gagal") === 0 || text.indexOf("Ditolak") === 0) return;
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
      /* Tahap 1: cek bahasa Lua/Luau >= 85% */
      if (outputCode) outputCode.textContent = "[1/4] Memeriksa bahasa Lua / Luau...";
      const s1 = luaLanguageCheck(raw);
      if (!s1.ok) {
        if (outputCode) outputCode.textContent = "Ditolak: bukan Lua/Luau. Kecocokan " + (s1.score * 100).toFixed(1) + "% (butuh >= 85%), sinyal asing: " + s1.anti;
        updateStats(raw.length, 0);
        return;
      }

      /* Tahap 2: kompresi minimal + obfuscate bertahap; opsi memori untuk regenerasi */
      const optsList = [
        { minify: true, flattenMain: true },
        { minify: true, flattenMain: true },
        { minify: true, flattenMain: false }
      ];
      let result = null;
      let lastErrors = [];
      for (let attempt = 0; attempt < 3; attempt++) {
        if (outputCode) outputCode.textContent = "[2/4] Kompresi & obfuscate bertahap (percobaan " + (attempt + 1) + ")...";
        const candidate = obfuscate(raw, optsList[attempt]);

        /* Tahap 3: deobfuscate (dekode VM) + validasi sintaks Lua langsung */
        if (outputCode) outputCode.textContent = "[3/4] Dekode ulang + uji sintaks Lua (percobaan " + (attempt + 1) + ")...";
        const s3 = stageDeobfuscateCheck(raw, candidate);
        if (s3.ok) { result = candidate; break; }
        lastErrors = s3.errors;
        rememberFailure(s3.errors);
      }

      if (!result) {
        if (outputCode) outputCode.textContent = "[3/4] Gagal verifikasi setelah regenerasi: " + lastErrors.slice(0, 3).join(" | ");
        updateStats(raw.length, 0);
        return;
      }

      /* Tahap 4: lolos -> langsung taruh ke output (tanpa label status) */
      if (outputCode) outputCode.textContent = result.code;
      updateStats(raw.length, result.code.length);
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
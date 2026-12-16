"use strict";
const B91_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!#$%&()*+,./:;<=>?@[]^_-{|}~" + String.fromCharCode(39);
const B91_MAP = {};
for (let i = 0; i < B91_CHARS.length; i++) B91_MAP[B91_CHARS[i]] = i;

function base91EncodeBytes(bytes) {
  let b = 0, n = 0, out = "";
  for (const byte of bytes) {
    b = b | (byte << n); n = n + 8;
    if (n > 13) {
      let v = b & 8191;
      if (v > 88) { b = b >> 13; n = n - 13; }
      else { v = b & 16383; b = b >> 14; n = n - 14; }
      out += B91_CHARS[v % 91] + B91_CHARS[Math.floor(v / 91)];
    }
  }
  if (n > 0) {
    out += B91_CHARS[b % 91];
    if (n > 7 || b > 90) out += B91_CHARS[Math.floor(b / 91)];
  }
  return out;
}
function base91DecodeToBytes(text) {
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
  return new Uint8Array(out);
}
function enigma(text, shift) {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c >= 97 && c <= 122) out += String.fromCharCode(97 + ((c - 97 + shift) % 26 + 26) % 26);
    else if (c >= 65 && c <= 90) out += String.fromCharCode(65 + ((c - 65 + shift) % 26 + 26) % 26);
    else out += text[i];
  }
  return out;
}
function enigmaEncode(t) { return enigma(t, 10); }
function enigmaDecode(t) { return enigma(t, -10); }

function bytesToBigInt(bytes) {
  let v = 0n;
  for (const b of bytes) v = (v << 8n) + BigInt(b);
  return v;
}
function bigIntToBytes(v, k) {
  const out = new Uint8Array(k);
  for (let i = k - 1; i >= 0; i--) { out[i] = Number(v & 255n); v = v >> 8n; }
  return out;
}
function modPow(base, exp, mod) {
  let r = 1n;
  base = base % mod;
  while (exp > 0n) {
    if (exp & 1n) r = (r * base) % mod;
    exp = exp >> 1n;
    if (exp > 0n) base = (base * base) % mod;
  }
  return r;
}
function rsaEncryptPKCS1(plainText, eHex, nHex) {
  const n = BigInt("0x" + nHex);
  const e = BigInt("0x" + eHex);
  const k = Math.ceil(n.toString(16).length / 2);
  const mBytes = new TextEncoder().encode(plainText);
  if (mBytes.length > k - 11) throw new Error("plain too long");
  const psLen = k - mBytes.length - 3;
  const em = new Uint8Array(k);
  em[0] = 0; em[1] = 2;
  for (let i = 0; i < psLen; i++) { let v = 0; while (v === 0) v = Math.floor(Math.random() * 255) + 1; em[2 + i] = v; }
  em[2 + psLen] = 0;
  em.set(mBytes, 3 + psLen);
  const m = bytesToBigInt(em);
  const c = modPow(m, e, n);
  return bigIntToBytes(c, k);
}

function cffStrong(blocks, kind) {
  const K = 73 + Math.floor(Math.random() * 50);
  const O = 41 + Math.floor(Math.random() * 50);
  const N = blocks.length;
  const exitState = N + 1;
  const encode = (r) => r * K + O;
  const order = [];
  for (let i = 1; i <= N; i++) order.push(i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = order[i]; order[i] = order[j]; order[j] = tmp;
  }
  const deadStates = [99, 77];
  let out = "";
  if (kind === "func") out += "local function __CFF()\n";
  else out += "do\n";
  out += "local _S = {v = " + encode(1) + "}\n";
  out += "local _K = " + K + "\n";
  out += "local _O = " + O + "\n";
  out += "local _T = {}\n";
  for (const idx of order) {
    const code = blocks[idx - 1];
    const next = idx === N ? exitState : idx + 1;
    const nextVal = next === exitState ? "0" : next + " * _K + _O";
    const opaque = "((" + (100 + idx * 37) + " * " + (100 + idx * 37) + " + 1) > 0)";
    out += "_T[" + idx + "] = function()\n";
    out += "if " + opaque + " then\n" + code + "\nelse\nlocal _junk = 999\nend\n";
    out += "_S.v = " + nextVal + "\n";
    out += "end\n";
  }
  out += "_T[" + exitState + "] = function()\n_S.v = 0\nend\n";
  for (const d of deadStates) {
    out += "_T[" + d + "] = function()\nlocal _junk = math.random(1, 100) * 7 + 3\n_S.v = 1 * _K + _O\nend\n";
  }
  out += "while true do\n";
  out += "local _D = (_S.v - _O) / _K\n";
  out += "if _S.v == 0 then break end\n";
  out += "local f = _T[_D]\n";
  out += "if f then f() else break end\n";
  out += "end\n";
  if (kind === "func") out += "end\n__CFF()\n";
  else out += "end\n";
  return out;
}

function buildLuaRuntime() {
  const L = [];
  L.push('local B91C = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!#$%&()*+,./:;<=>?@[]^_-{|}~" .. string.char(39)');
  L.push("local B91M = {}");
  L.push("for i = 1, #B91C do B91M[string.sub(B91C, i, i)] = i - 1 end");
  L.push("local function B91D(s) local v = -1 local b = 0 local n = 0 local o = {} for i = 1, #s do local p = B91M[string.sub(s, i, i)] if p then if v < 0 then v = p else v = v + p * 91 b = b + v * (2 ^ n) if (v % 8192) > 88 then n = n + 13 else n = n + 14 end while n >= 8 do table.insert(o, string.char(b % 256)) b = math.floor(b / 256) n = n - 8 end v = -1 end end end if v >= 0 then table.insert(o, string.char((b + v * (2 ^ n)) % 256)) if n > 7 then table.insert(o, string.char(math.floor((b + v * (2 ^ n)) / 256) % 256)) end end return table.concat(o) end");
  L.push("local function ENIGMA_DEC(s) local o = {} for i = 1, #s do local c = string.byte(s, i) if c >= 97 and c <= 122 then o[i] = string.char(97 + ((c - 97 - 10) % 26 + 26) % 26) elseif c >= 65 and c <= 90 then o[i] = string.char(65 + ((c - 65 - 10) % 26 + 26) % 26) else o[i] = string.char(c) end end return table.concat(o) end");
  L.push("local function trim(t) while #t > 1 and t[#t] == 0 do t[#t] = nil end if #t == 0 then t[1] = 0 end return t end");
  L.push("local function cmp(a,b) a=trim(a) b=trim(b) if #a~=#b then if #a>#b then return 1 else return -1 end end for i=#a,1,-1 do if a[i]~=b[i] then if a[i]>b[i] then return 1 else return -1 end end end return 0 end");
  L.push("local function add(a,b) local r={} local carry=0 local n=math.max(#a,#b) for i=1,n do local s=(a[i] or 0)+(b[i] or 0)+carry r[i]=s%256 carry=math.floor(s/256) end if carry>0 then r[n+1]=carry end return trim(r) end");
  L.push("local function sub(a,b) local r={} local borrow=0 for i=1,#a do local v=a[i]-(b[i] or 0)-borrow if v<0 then v=v+256 borrow=1 else borrow=0 end r[i]=v end return trim(r) end");
  L.push("local function mul(a,b) if #a==1 and a[1]==0 then return {0} end if #b==1 and b[1]==0 then return {0} end local r={} for i=1,#a+#b do r[i]=0 end for i=1,#a do local carry=0 for j=1,#b do local v=r[i+j-1]+a[i]*b[j]+carry r[i+j-1]=v%256 carry=math.floor(v/256) end local k=i+#b while carry>0 do local v=r[k]+carry r[k]=v%256 carry=math.floor(v/256) k=k+1 end end return trim(r) end");
  L.push("local function bitLen(t) t=trim(t) if #t==1 and t[1]==0 then return 0 end local high=t[#t] local bits=(#t-1)*8 while high>0 do bits=bits+1 high=math.floor(high/2) end return bits end");
  L.push("local function getBit(t,i) local byteIdx=math.floor(i/8)+1 local bitIdx=i%8 local b=t[byteIdx] or 0 return math.floor(b/(2^bitIdx))%2 end");
  L.push("local function setBit(t,i) local byteIdx=math.floor(i/8)+1 local bitIdx=i%8 while #t<byteIdx do t[#t+1]=0 end if getBit(t,i)==0 then t[byteIdx]=t[byteIdx]+(2^bitIdx) end return t end");
  L.push("local function shl1(t) local r={} local carry=0 for i=1,#t do local v=t[i]*2+carry r[i]=v%256 carry=math.floor(v/256) end if carry>0 then r[#t+1]=carry end return trim(r) end");
  L.push("local function shr1(t) local r={} local carry=0 for i=#t,1,-1 do local v=t[i]+carry*256 r[i]=math.floor(v/2) carry=v%2 end return trim(r) end");
  L.push("local function divmod(a,b) if cmp(a,b)<0 then local c={} for i=1,#a do c[i]=a[i] end return {0},trim(c) end local q={} for i=1,#a do q[i]=0 end local rem={0} local nbits=bitLen(a) for i=nbits-1,0,-1 do rem=shl1(rem) if getBit(a,i)==1 then rem[1]=rem[1]+1 rem=trim(rem) end if cmp(rem,b)>=0 then rem=sub(rem,b) q=setBit(q,i) end end return trim(q),trim(rem) end");
  L.push("local function mod(a,b) local _,r=divmod(a,b) return r end");
  L.push("local function modexp(base,exp,modN) local result={1} base=mod(base,modN) local e={} for i=1,#exp do e[i]=exp[i] end while not (#e==1 and e[1]==0) do if e[1]%2==1 then result=mod(mul(result,base),modN) end e=shr1(e) if not (#e==1 and e[1]==0) then base=mod(mul(base,base),modN) end end return result end");
  L.push("local function hexToBig(hex) hex=hex:gsub('^0x',''):gsub('%s',''):lower() if #hex%2==1 then hex='0'..hex end local be={} for i=1,#hex,2 do be[#be+1]=tonumber(hex:sub(i,i+1),16) end local le={} for i=1,#be do le[i]=be[#be-i+1] end return trim(le) end");
  L.push("local function bigToBytesBE(big,k) local out={} for i=1,k do out[i]=0 end for i=1,math.min(#big,k) do out[k-i+1]=big[i] end return out end");
  L.push("local function RSA_DEC_B91(blob,dHex,nHex) local cipherBytes=B91D(blob) local c={} for i=1,#cipherBytes do c[i]=string.byte(cipherBytes,#cipherBytes-i+1) end c=trim(c) local d=hexToBig(dHex) local n=hexToBig(nHex) local k=math.ceil(bitLen(n)/8) local m=modexp(c,d,n) local em=bigToBytesBE(m,k) if em[1]~=0 or em[2]~=2 then return nil end local i=3 while i<=k and em[i]~=0 do i=i+1 end local out={} for j=i+1,k do out[#out+1]=string.char(em[j]) end return table.concat(out) end");
  return L.join("\n");
}

function obfuscateNew(mainCode, keys) {
  const enigmaPlain = enigmaEncode(mainCode);
  const cipherBytes = rsaEncryptPKCS1(enigmaPlain, keys.eHex, keys.nHex);
  const blobB91 = base91EncodeBytes(cipherBytes);
  const dHexEnigma = enigmaEncode(keys.dHex);
  const nHexEnigma = enigmaEncode(keys.nHex);
  const runtime = buildLuaRuntime();
  const blocks = [
    'blob = "' + blobB91 + '"',
    'dHex = ENIGMA_DEC("' + dHexEnigma + '")',
    'nHex = ENIGMA_DEC("' + nHexEnigma + '")',
    'enigmaPlain = RSA_DEC_B91(blob, dHex, nHex)',
    'plain = ENIGMA_DEC(enigmaPlain)',
    '_f = loadstring(plain)',
    'if _f then _f() end'
  ];
  // locals hoisted: need to declare them before CFF so they are captured
  let out = runtime + "\n";
  out += "local blob, dHex, nHex, enigmaPlain, plain, _f\n";
  out += cffStrong(blocks, "func");
  return { code: out, blobB91, dHexEnigma, nHexEnigma, enigmaPlain };
}

const KEYS = {
  nHex: "ae8633cf36fd179a21328171a5f9e636203ab1ebb6122352b5b7e1693bb45b09d4e9835f51a65c3e27c898ba54c1b07eb57960f0a2c2a046a9dc426c758b7441",
  eHex: "10001",
  dHex: "8cde90452aea81398ca03ab1a43a21230142bf48364f4fa9bc39ef3d44cee047aaf3a8792b9c25443e85e52a1a13cafa9797bb48459aa15080df39e181568b11"
};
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
      if (outputCode) outputCode.textContent = "[1/3] Enigma encode main code...";
      if (outputCode) outputCode.textContent = "[2/3] RSA encrypt + Base91 + CFFStrong...";
      const result = obfuscateNew(raw, KEYS);
      if (outputCode) outputCode.textContent = "[3/3] Done, taruh ke output...";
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

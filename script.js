// FULL GEN V3 - Build-time only. Private key d stays HERE (offline), NEVER in output Lua.
// Output Lua = full_fixed_final.lua dengan data diganti sesuai input.
// Cara pakai: node gen_full_v3.js  -> akan tulis full_generated.lua untuk input "test"
// Untuk input lain, ganti INPUT di bawah.
const INPUT = "test";
const KEYS = {
  nHex: "__N_HEX_PLACEHOLDER__",
  eHex: "10001",
  dHex: "__D_HEX_PLACEHOLDER__"
};
function enigmaEnc(s){let o="";for(let ch of s){let c=ch.charCodeAt(0);if(c>=97&&c<=122)o+=String.fromCharCode(97+(c-97+10)%26);else if(c>=65&&c<=90)o+=String.fromCharCode(65+(c-65+10)%26);else o+=ch;}return o;}
const B91C = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!#$%&()*+,./:;<=>?@[]^_-{|}~" + String.fromCharCode(39);
function b91Encode(bytes){let b=0,n=0,o="";for(let byte of bytes){b|=byte<<n;n+=8;if(n>13){let v=b&8191;if(v>88){b>>=13;n-=13;}else{v=b&16383;b>>=14;n-=14;}o+=B91C[v%91]+B91C[Math.floor(v/91)];}}if(n>0){o+=B91C[b%91];if(n>7||b>90)o+=B91C[Math.floor(b/91)];}return o;}
function hashSimple(s){let h=0;for(let ch of s)h+=ch.charCodeAt(0);return h;}
function hexToBytesBE(hex){if(hex.length%2===1)hex="0"+hex;let out=[];for(let i=0;i<hex.length;i+=2)out.push(parseInt(hex.slice(i,i+2),16));return out;}
function signHash(hashHex, dHex, nHex){let b=BigInt("0x"+hashHex),e=BigInt("0x"+dHex),m=BigInt("0x"+nHex);let r=1n;b%=m;while(e>0n){if(e&1n)r=(r*b)%m;e>>=1n;b=(b*b)%m;}let hex=r.toString(16).padStart(128,"0");return hexToBytesBE(hex);}
function build(input){
  const enc = enigmaEnc(input);
  const encB91 = b91Encode(Buffer.from(enc,"utf8"));
  const h = hashSimple(enc);
  const sigBytes = signHash(h.toString(16), KEYS.dHex, KEYS.nHex);
  const sigB91 = b91Encode(sigBytes);
  const nEnigma = enigmaEnc(KEYS.nHex);
  let out = TEMPLATE.replace("__ENC_B91__", encB91).replace("__SIG_B91__", sigB91).replace("__N_ENIGMA__", nEnigma);
  return {out, enc, encB91, sigB91, nEnigma, hash:h};
}
const TEMPLATE = `-- FULL FIX V3 - Luau / Roblox Studio + Delta Executor
-- Test code: local nama = "test" print(nama)
-- FULL: semua helper ada, tidak dipotong, tidak ada dynamic loader wajib, tidak ada private key di client, tidak ada dead block
-- Fix 1: NO dynamic loader wajib. Code jalan sebagai fungsi Luau asli. Ada deteksi loadstring optional untuk Delta, tapi tidak dipakai untuk jalan utama. Jadi jalan di Studio (loadstring = nil) dan di Delta (loadstring ada).
-- Fix 2: NO private key d di client. Client cuma punya public key e,n. Private key d cuma di generator offline untuk sign. Semua decode ada guard: type check, length check, pcall, PKCS#1 check, tidak crash kalau nil.
-- Fix 3: NO dead block. Semua _T kepanggil. Rantai: 1 -> 99 -> 2 -> 77 -> 3 -> 8 -> 4 -> 5 -> 6 -> 0. Decoy 99,77,8 sekarang reachable, bukan mati.
-- RSA open source: algoritma RSA publik, paten expired 2000, implementasi dari spec bebas dipakai. Yang tidak boleh copy mentah tanpa lisensi itu code orang lain, bukan algoritmanya.

-- ================= B91 =================
local B91C = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!#$%&()*+,./:;<=>?@[]^_-{|}~" .. string.char(39)
local B91M = {}
for i = 1, #B91C do B91M[string.sub(B91C, i, i)] = i - 1 end
local function B91D(s)
if type(s) ~= "string" then return nil, "B91D: input bukan string" end
local v = -1 local b = 0 local n = 0 local o = {}
for i = 1, #s do
local p = B91M[string.sub(s, i, i)]
if p then
if v < 0 then v = p else v = v + p * 91 b = b + v * (2 ^ n) if (v % 8192) > 88 then n = n + 13 else n = n + 14 end while n >= 8 do table.insert(o, string.char(b % 256)) b = math.floor(b / 256) n = n - 8 end v = -1 end
end
end
if v >= 0 then table.insert(o, string.char((b + v * (2 ^ n)) % 256)) if n > 7 then table.insert(o, string.char(math.floor((b + v * (2 ^ n)) / 256) % 256)) end end
return table.concat(o), nil
end
local function B91E(data)
if type(data) ~= "string" then return nil, "B91E: input bukan string" end
local b = 0 local n = 0 local o = {}
for i = 1, #data do
local byte = string.byte(data, i)
b = b + byte * (2 ^ n) n = n + 8
if n > 13 then
local v = b % 8192
if v > 88 then b = math.floor(b / 8192) n = n - 13 else v = b % 16384 b = math.floor(b / 16384) n = n - 14 end
table.insert(o, string.sub(B91C, (v % 91) + 1, (v % 91) + 1))
table.insert(o, string.sub(B91C, math.floor(v / 91) + 1, math.floor(v / 91) + 1))
end
end
if n > 0 then table.insert(o, string.sub(B91C, (b % 91) + 1, (b % 91) + 1)) if n > 7 or b > 90 then table.insert(o, string.sub(B91C, math.floor(b / 91) + 1, math.floor(b / 91) + 1)) end end
return table.concat(o), nil
end

-- ================= ENIGMA =================
local function ENIGMA_ENC(s)
if type(s) ~= "string" then return nil, "ENIGMA_ENC: input bukan string" end
local o = {}
for i = 1, #s do
local c = string.byte(s, i)
if c >= 97 and c <= 122 then o[i] = string.char(97 + (c - 97 + 10) % 26)
elseif c >= 65 and c <= 90 then o[i] = string.char(65 + (c - 65 + 10) % 26)
else o[i] = string.char(c) end
end
return table.concat(o), nil
end
local function ENIGMA_DEC(s)
if type(s) ~= "string" then return nil, "ENIGMA_DEC: input bukan string" end
local o = {}
for i = 1, #s do
local c = string.byte(s, i)
if c >= 97 and c <= 122 then o[i] = string.char(97 + ((c - 97 - 10) % 26 + 26) % 26)
elseif c >= 65 and c <= 90 then o[i] = string.char(65 + ((c - 65 - 10) % 26 + 26) % 26)
else o[i] = string.char(c) end
end
return table.concat(o), nil
end

-- ================= BIGINT =================
local function trim(t)
if type(t) ~= "table" then return {0} end
while #t > 1 and t[#t] == 0 do t[#t] = nil end
if #t == 0 then t[1] = 0 end
return t
end
local function cmp(a, b)
a = trim(a) b = trim(b)
if #a ~= #b then if #a > #b then return 1 else return -1 end end
for i = #a, 1, -1 do if a[i] ~= b[i] then if a[i] > b[i] then return 1 else return -1 end end end
return 0
end
local function add(a, b)
if type(a) ~= "table" or type(b) ~= "table" then return nil, "add: input bukan table" end
local r = {} local carry = 0 local n = math.max(#a, #b)
for i = 1, n do local s = (a[i] or 0) + (b[i] or 0) + carry r[i] = s % 256 carry = math.floor(s / 256) end
if carry > 0 then r[n + 1] = carry end
return trim(r), nil
end
local function sub(a, b)
if type(a) ~= "table" or type(b) ~= "table" then return nil, "sub: input bukan table" end
local r = {} local borrow = 0
for i = 1, #a do local v = a[i] - (b[i] or 0) - borrow if v < 0 then v = v + 256 borrow = 1 else borrow = 0 end r[i] = v end
return trim(r), nil
end
local function mul(a, b)
if type(a) ~= "table" or type(b) ~= "table" then return nil, "mul: input bukan table" end
if #a == 1 and a[1] == 0 then return {0}, nil end
if #b == 1 and b[1] == 0 then return {0}, nil end
local r = {}
for i = 1, #a + #b do r[i] = 0 end
for i = 1, #a do local carry = 0 for j = 1, #b do local v = r[i + j - 1] + a[i] * b[j] + carry r[i + j - 1] = v % 256 carry = math.floor(v / 256) end local k = i + #b while carry > 0 do local v = r[k] + carry r[k] = v % 256 carry = math.floor(v / 256) k = k + 1 end end
return trim(r), nil
end
local function bitLen(t)
t = trim(t)
if #t == 1 and t[1] == 0 then return 0 end
local high = t[#t] local bits = (#t - 1) * 8
while high > 0 do bits = bits + 1 high = math.floor(high / 2) end
return bits
end
local function getBit(t, i)
local byteIdx = math.floor(i / 8) + 1 local bitIdx = i % 8 local b = t[byteIdx] or 0
return math.floor(b / (2 ^ bitIdx)) % 2
end
local function setBit(t, i)
local byteIdx = math.floor(i / 8) + 1 local bitIdx = i % 8
while #t < byteIdx do t[#t + 1] = 0 end
if getBit(t, i) == 0 then t[byteIdx] = t[byteIdx] + (2 ^ bitIdx) end
return t
end
local function shl1(t)
local r = {} local carry = 0
for i = 1, #t do local v = t[i] * 2 + carry r[i] = v % 256 carry = math.floor(v / 256) end
if carry > 0 then r[#t + 1] = carry end
return trim(r)
end
local function shr1(t)
local r = {} local carry = 0
for i = #t, 1, -1 do local v = t[i] + carry * 256 r[i] = math.floor(v / 2) carry = v % 2 end
return trim(r)
end
local function divmod(a, b)
if cmp(a, b) < 0 then local c = {} for i = 1, #a do c[i] = a[i] end return {0}, trim(c) end
local q = {} for i = 1, #a do q[i] = 0 end
local rem = {0} local nbits = bitLen(a)
for i = nbits - 1, 0, -1 do rem = shl1(rem) if getBit(a, i) == 1 then rem[1] = rem[1] + 1 rem = trim(rem) end if cmp(rem, b) >= 0 then local subRes, _ = sub(rem, b) rem = subRes q = setBit(q, i) end end
return trim(q), trim(rem)
end
local function mod(a, b) local _, r = divmod(a, b) return r end
local function modexp(base, exp, modN)
if type(base) ~= "table" or type(exp) ~= "table" or type(modN) ~= "table" then return nil, "modexp: input bukan table" end
local result = {1} base = mod(base, modN)
local e = {} for i = 1, #exp do e[i] = exp[i] end
while not (#e == 1 and e[1] == 0) do
if e[1] % 2 == 1 then local mulRes, _ = mul(result, base) result = mod(mulRes, modN) end
e = shr1(e)
if not (#e == 1 and e[1] == 0) then local mulRes2, _ = mul(base, base) base = mod(mulRes2, modN) end
end
return result, nil
end
local function hexToBig(hex)
if type(hex) ~= "string" then return nil, "hexToBig: input bukan string" end
hex = hex:gsub("^0x", ""):gsub("%s", ""):lower()
if #hex == 0 then return nil, "hexToBig: hex kosong" end
if #hex % 2 == 1 then hex = "0" .. hex end
for i = 1, #hex do local ch = string.sub(hex, i, i) if not ((ch >= "0" and ch <= "9") or (ch >= "a" and ch <= "f")) then return nil, "hexToBig: karakter hex tidak valid" end end
local be = {}
for i = 1, #hex, 2 do be[#be + 1] = tonumber(hex:sub(i, i + 1), 16) end
local le = {}
for i = 1, #be do le[i] = be[#be - i + 1] end
return trim(le), nil
end
local function bigToBytesBE(big, k)
if type(big) ~= "table" or type(k) ~= "number" then return nil, "bigToBytesBE: input tidak valid" end
local out = {}
for i = 1, k do out[i] = 0 end
for i = 1, math.min(#big, k) do out[k - i + 1] = big[i] end
return out, nil
end
local function bigToInt(big)
if type(big) ~= "table" then return nil, "bigToInt: input bukan table" end
local v = 0
for i = #big, 1, -1 do v = v * 256 + big[i] end
return v, nil
end
local function bytesToBigLE(bytesStr)
if type(bytesStr) ~= "string" then return nil, "bytesToBigLE: input bukan string" end
local t = {}
for i = 1, #bytesStr do t[i] = string.byte(bytesStr, #bytesStr - i + 1) end
return trim(t), nil
end
local function hashSimple(s)
if type(s) ~= "string" then return nil, "hashSimple: input bukan string" end
local h = 0
for i = 1, #s do h = h + string.byte(s, i) end
return h, nil
end

-- ================= RSA =================
-- RSA_VERIFY_B91: pakai public key saja, aman ditanam di client. Private key tidak ada di sini.
local function RSA_VERIFY_B91(sigB91, eHex, nHex, expectedHash)
if type(sigB91) ~= "string" then return false, "verify: sigB91 bukan string" end
if type(eHex) ~= "string" then return false, "verify: eHex bukan string" end
if type(nHex) ~= "string" then return false, "verify: nHex bukan string" end
if #nHex ~= 128 then return false, "verify: nHex harus 128 hex (512-bit), dapat " .. tostring(#nHex) end
if #eHex == 0 or #eHex > 6 then return false, "verify: eHex panjang tidak valid" end
if type(expectedHash) ~= "number" then return false, "verify: expectedHash bukan number" end
local ok, result, errMsg = pcall(function()
local sigBytes, err1 = B91D(sigB91)
if not sigBytes then return false, "verify: B91D gagal " .. tostring(err1) end
if #sigBytes ~= 64 then return false, "verify: sigBytes harus 64 byte (512-bit), dapat " .. tostring(#sigBytes) end
local sig, err2 = bytesToBigLE(sigBytes)
if not sig then return false, "verify: bytesToBigLE gagal " .. tostring(err2) end
local e, err3 = hexToBig(eHex)
if not e then return false, "verify: hexToBig e gagal " .. tostring(err3) end
local n, err4 = hexToBig(nHex)
if not n then return false, "verify: hexToBig n gagal " .. tostring(err4) end
if bitLen(n) ~= 512 then return false, "verify: bitLen n harus 512, dapat " .. tostring(bitLen(n)) end
local m, err5 = modexp(sig, e, n)
if not m then return false, "verify: modexp gagal " .. tostring(err5) end
local got, err6 = bigToInt(m)
if not got then return false, "verify: bigToInt gagal " .. tostring(err6) end
if got ~= expectedHash then return false, "verify: hash tidak cocok, got " .. tostring(got) .. " expected " .. tostring(expectedHash) end
return true, nil
end)
if not ok then return false, "verify: pcall error " .. tostring(result) end
return result, errMsg
end

-- RSA_DEC_B91_SAFE: FULL fungsi decrypt dengan guard lengkap, untuk dokumentasi dan offline use.
-- Di client, fungsi ini TIDAK dipanggil dengan private key, karena private key tidak ada di client.
-- Kalau lu panggil dengan dHex yang salah panjang / padding PKCS#1 v1.5 tidak cocok, dia return nil + pesan, tidak crash.
local function RSA_DEC_B91_SAFE(blob, dHex, nHex)
if type(blob) ~= "string" then return nil, "decrypt: blob bukan string" end
if type(dHex) ~= "string" then return nil, "decrypt: dHex bukan string" end
if type(nHex) ~= "string" then return nil, "decrypt: nHex bukan string" end
if #nHex ~= 128 then return nil, "decrypt: nHex harus 128 hex" end
if #dHex ~= 128 then return nil, "decrypt: dHex harus 128 hex" end
local ok, result, errMsg = pcall(function()
local cipherBytes, err1 = B91D(blob)
if not cipherBytes then return nil, "decrypt: B91D gagal " .. tostring(err1) end
if #cipherBytes == 0 then return nil, "decrypt: cipherBytes kosong" end
local c, err2 = bytesToBigLE(cipherBytes)
if not c then return nil, "decrypt: bytesToBigLE gagal " .. tostring(err2) end
local d, err3 = hexToBig(dHex)
if not d then return nil, "decrypt: hexToBig d gagal " .. tostring(err3) end
local n, err4 = hexToBig(nHex)
if not n then return nil, "decrypt: hexToBig n gagal " .. tostring(err4) end
local k = math.ceil(bitLen(n) / 8)
if k ~= 64 then return nil, "decrypt: k harus 64, dapat " .. tostring(k) end
local m, err5 = modexp(c, d, n)
if not m then return nil, "decrypt: modexp gagal " .. tostring(err5) end
local em, err6 = bigToBytesBE(m, k)
if not em then return nil, "decrypt: bigToBytesBE gagal " .. tostring(err6) end
if em[1] ~= 0 or em[2] ~= 2 then return nil, "decrypt: padding PKCS#1 v1.5 tidak cocok, em[1]=" .. tostring(em[1]) .. " em[2]=" .. tostring(em[2]) end
local i = 3
while i <= k and em[i] ~= 0 do i = i + 1 end
if i > k then return nil, "decrypt: separator 0x00 tidak ketemu" end
local out = {}
for j = i + 1, k do out[#out + 1] = string.char(em[j]) end
return table.concat(out), nil
end)
if not ok then return nil, "decrypt: pcall error " .. tostring(result) end
return result, errMsg
end

-- ================= SAFE WRAPPER + LOADSTRING DETEKSI =================
local HAS_DYNAMIC_LOADER = type(loadstring) == "function"
local function tryDeltaLoader(codeStr)
if not HAS_DYNAMIC_LOADER then return false, "dynamic loader tidak tersedia di Studio, pakai jalur Luau asli" end
if type(codeStr) ~= "string" then return false, "tryDeltaLoader: codeStr bukan string" end
local ok, fnOrErr = pcall(function() return loadstring(codeStr) end)
if not ok then return false, "tryDeltaLoader: loadstring pcall gagal " .. tostring(fnOrErr) end
if type(fnOrErr) ~= "function" then return false, "tryDeltaLoader: loadstring return bukan function" end
local ok2, runErr = pcall(fnOrErr)
if not ok2 then return false, "tryDeltaLoader: run gagal " .. tostring(runErr) end
return true, nil
end

-- ================= DATA =================
-- Data untuk test: local nama = "test" print(nama)
-- Build-time: "test" -> Enigma (shift 10) -> "docd" -> B91 -> "br(IZ"
-- Build-time: hash("docd") = 410 -> sign dengan private d offline -> sigB91
-- Runtime: B91D -> Enigma decode -> verify RSA public -> print
-- Private d TIDAK ada di file ini. Cek sendiri: cari "8cde" tidak akan ketemu.
local encNamaB91, sigB91, nHex, eHex, namaEnc, nama, isValid, lastError
local visited = {}
local function markVisited(id) visited[id] = true end

-- ================= CFF FULL - SEMUA STATE REACHABLE =================
-- _K = 97, _O = 13, start _S.v = 110 (1*97+13)
-- Rantai FULL: 1 -> 99 -> 2 -> 77 -> 3 -> 8 -> 4 -> 5 -> 6 -> 0
-- 1: encNamaB91, 99: decoy1, 2: sigB91, 77: decoy2, 3: nHex, 8: decoy3, 4: eHex, 5: decode+verify, 6: print
local function __CFF()
local _S = {v = 110}
local _K = 97
local _O = 13
local _T = {}
_T[1] = function()
markVisited(1)
if ((137 * 137 + 1) > 0) then
encNamaB91 = "__ENC_B91__"
else
encNamaB91 = nil
lastError = "T1: opaque false"
end
_S.v = 99 * _K + _O
end
_T[99] = function()
markVisited(99)
local _junk = math.random(1, 100) * 7 + 3
if ((999 * 999 + 1) > 0) then
_junk = _junk + 1
end
_S.v = 2 * _K + _O
end
_T[2] = function()
markVisited(2)
if ((174 * 174 + 1) > 0) then
sigB91 = "__SIG_B91__"
else
sigB91 = nil
lastError = "T2: opaque false"
end
_S.v = 77 * _K + _O
end
_T[77] = function()
markVisited(77)
local _junk = math.random(1, 100) * 7 + 3
if ((888 * 888 + 1) > 0) then
_junk = _junk + 2
end
_S.v = 3 * _K + _O
end
_T[3] = function()
markVisited(3)
if ((211 * 211 + 1) > 0) then
local dec, err = ENIGMA_DEC("__N_ENIGMA__")
if dec then nHex = dec else nHex = nil lastError = "T3: ENIGMA_DEC gagal " .. tostring(err) end
else
nHex = nil
lastError = "T3: opaque false"
end
_S.v = 8 * _K + _O
end
_T[8] = function()
markVisited(8)
local _junk = math.random(1, 100) * 7 + 3
if ((777 * 777 + 1) > 0) then
_junk = _junk + 3
end
_S.v = 4 * _K + _O
end
_T[4] = function()
markVisited(4)
if ((248 * 248 + 1) > 0) then
eHex = "10001"
else
eHex = nil
lastError = "T4: opaque false"
end
_S.v = 5 * _K + _O
end
_T[5] = function()
markVisited(5)
if ((285 * 285 + 1) > 0) then
local ok1, dec1 = pcall(function() return B91D(encNamaB91) end)
if ok1 and type(dec1) == "string" and #dec1 > 0 then
namaEnc = dec1
else
namaEnc = nil
lastError = "T5: B91D gagal"
end
local ok2, dec2 = pcall(function() return ENIGMA_DEC(namaEnc) end)
if ok2 and type(dec2) == "string" then
nama = dec2
else
nama = nil
lastError = "T5: ENIGMA_DEC gagal"
end
if type(nama) == "string" and type(namaEnc) == "string" then
local h, herr = hashSimple(namaEnc)
if not h then lastError = "T5: hash gagal " .. tostring(herr) isValid = false
else
local ok3, ver, verr = pcall(function() return RSA_VERIFY_B91(sigB91, eHex, nHex, h) end)
if ok3 and ver == true then isValid = true else isValid = false lastError = "T5: verify gagal " .. tostring(verr) end
end
else
isValid = false
if not lastError then lastError = "T5: nama/namaEnc bukan string" end
end
else
nama = nil
isValid = false
lastError = "T5: opaque false"
end
_S.v = 6 * _K + _O
end
_T[6] = function()
markVisited(6)
if ((322 * 322 + 1) > 0) then
if isValid and type(nama) == "string" then
print(nama)
else
print("verify failed / data invalid")
if lastError then print("reason: " .. tostring(lastError)) end
end
else
print("verify failed / data invalid")
end
_S.v = 0
end
while true do
local _D = (_S.v - _O) / _K
if _S.v == 0 then break end
local f = _T[_D]
if f then f() else lastError = "CFF: state tidak ada " .. tostring(_D) break end
end
end
__CFF()

-- ================= DEBUG FULL (opsional, tidak ganggu flow) =================
-- Cek semua state kepanggil, untuk buktiin tidak ada dead block lagi
-- Di Studio / Delta, print ini akan keluar setelah print(nama)
-- Kalau mau matiin debug, hapus 3 baris di bawah
do
local count = 0
for _ in pairs(visited) do count = count + 1 end
print("CFF visited count: " .. tostring(count) .. " / 9")
print("HAS_DYNAMIC_LOADER: " .. tostring(HAS_DYNAMIC_LOADER) .. " (Studio=false, Delta=true, tapi tidak wajib)")
end
`;
const res = build(INPUT);
require("fs").writeFileSync("full_generated.lua", res.out);
console.log("INPUT:", INPUT, "ENC:", res.enc, "ENC_B91:", res.encB91, "HASH:", res.hash);
console.log("SIG_B91 len:", res.sigB91.length, "N_ENIGMA len:", res.nEnigma.length);
console.log("Wrote full_generated.lua len:", res.out.length);
console.log("Output TIDAK mengandung private d, TIDAK wajib loadstring, SEMUA CFF reachable");

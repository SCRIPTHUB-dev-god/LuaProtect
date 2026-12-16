// GEN V2 - Build-time only. Private key d stays HERE (offline tool), NEVER in output.
// Output only contains public key (e, n), sigB91, encNamaB91, Enigma + CFF.
// No dynamic loader in output, no dHex in output, no dead blocks.
const KEYS = {
  nHex: "ae8633cf36fd179a21328171a5f9e636203ab1ebb6122352b5b7e1693bb45b09d4e9835f51a65c3e27c898ba54c1b07eb57960f0a2c2a046a9dc426c758b7441",
  eHex: "10001",
  // PRIVATE - offline only, do not copy to client
  dHex: "8cde90452aea81398ca03ab1a43a21230142bf48364f4fa9bc39ef3d44cee047aaf3a8792b9c25443e85e52a1a13cafa9797bb48459aa15080df39e181568b11"
};
function enigmaEnc(s) {
  let o = "";
  for (let ch of s) {
    let c = ch.charCodeAt(0);
    if (c >= 97 && c <= 122) o += String.fromCharCode(97 + (c - 97 + 10) % 26);
    else if (c >= 65 && c <= 90) o += String.fromCharCode(65 + (c - 65 + 10) % 26);
    else o += ch;
  }
  return o;
}
const B91C = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!#$%&()*+,./:;<=>?@[]^_-{|}~" + String.fromCharCode(39);
function b91Encode(bytes) {
  let b = 0, n = 0, o = "";
  for (let byte of bytes) {
    b |= byte << n; n += 8;
    if (n > 13) {
      let v = b & 8191;
      if (v > 88) { b >>= 13; n -= 13; } else { v = b & 16383; b >>= 14; n -= 14; }
      o += B91C[v % 91] + B91C[Math.floor(v / 91)];
    }
  }
  if (n > 0) { o += B91C[b % 91]; if (n > 7 || b > 90) o += B91C[Math.floor(b / 91)]; }
  return o;
}
function hashSimple(s) { let h = 0; for (let ch of s) h += ch.charCodeAt(0); return h; }
function hexToBytesBE(hex) {
  if (hex.length % 2 === 1) hex = "0" + hex;
  let out = [];
  for (let i = 0; i < hex.length; i += 2) out.push(parseInt(hex.slice(i, i + 2), 16));
  return out;
}
function modPow(base, exp, mod) {
  // BigInt for build-time only (Node / browser with BigInt)
  let b = BigInt("0x" + base), e = BigInt("0x" + exp), m = BigInt("0x" + mod);
  let r = 1n; b %= m;
  while (e > 0n) { if (e & 1n) r = (r * b) % m; e >>= 1n; b = (b * b) % m; }
  let hex = r.toString(16).padStart(128, "0");
  return hexToBytesBE(hex);
}
// Example: local nama = "test" print(nama)
function buildForTest() {
  const plainVal = "test";
  const enc = enigmaEnc(plainVal); // "docd"
  const encB91 = b91Encode(Buffer.from(enc, "utf8")); // "br(IZ"
  const h = hashSimple(enc); // 410
  const sigBytes = modPow(h.toString(16), KEYS.dHex, KEYS.nHex);
  const sigB91 = b91Encode(sigBytes);
  const nEnigma = enigmaEnc(KEYS.nHex);
  return { enc, encB91, sigB91, nEnigma, hash: h };
}
console.log(buildForTest());
console.log("Output Lua must contain: eHex=10001, nHex=enigma, sigB91, encNamaB91");
console.log("Output Lua must NOT contain: dHex, loadstring, _T[99], _T[77], _T[8]");

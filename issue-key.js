// Local dev tool: generate a tenant block for VAUTH_SCRIPTS_JSON.
// usage: node tools/issue-keys.js <scriptId>

import { randomBytes } from "node:crypto";

const scriptId = process.argv[2] || "demo";
const b64 = (length) => randomBytes(length).toString("base64url");

const block = {
  [scriptId]: {
    clientKey: "ck_" + b64(18),
    hmacSecret: "sk_" + b64(32),
    maxTtlSec: 300,
    enabled: true,
  },
};

console.log("VAUTH_SCRIPTS_JSON value (paste into Vercel Project -> Settings -> Env):\n");
console.log(JSON.stringify({ scripts: block }, null, 2));
console.log("\nThen place your payload at: public/payloads/" + scriptId + ".lua");
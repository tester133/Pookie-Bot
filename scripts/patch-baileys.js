// WhatsApp Business mode needs one small change inside Baileys:
// node_modules/@whiskeysockets/baileys/lib/Utils/validate-connection.js
//
// That change used to exist only inside node_modules, so `npm install`,
// `npm ci` or deleting node_modules silently removed it and Business mode
// quietly turned into a normal Personal device. This script puts it back.
// It runs automatically (postinstall and before `npm start`) and does
// nothing when the patch is already there.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
);

const target = process.argv[2] || path.join(
    projectRoot,
    "node_modules/@whiskeysockets/baileys/lib/Utils/validate-connection.js"
);

const MARKER = "POOKIE_WA_ACCOUNT_TYPE";

const ORIGINAL = /\?(\s*)proto\.ClientPayload\.UserAgent\.Platform\.ANDROID(\s*):(\s*)proto\.ClientPayload\.UserAgent\.Platform\.WEB/;

const PATCHED =
    "? (process.env.POOKIE_WA_ACCOUNT_TYPE === 'business'\n" +
    "                ? proto.ClientPayload.UserAgent.Platform.SMB_ANDROID\n" +
    "                : proto.ClientPayload.UserAgent.Platform.ANDROID)\n" +
    "            : proto.ClientPayload.UserAgent.Platform.WEB";

if (!fs.existsSync(target)) {
    // Dependencies are not installed yet - nothing to patch.
    process.exit(0);
}

const source = fs.readFileSync(target, "utf8");

if (source.includes(MARKER)) {
    process.exit(0);
}

if (!ORIGINAL.test(source)) {
    console.warn(
        "⚠️  Could not apply the WhatsApp Business patch to Baileys " +
        "(its code has changed). Business mode will behave like Personal."
    );

    process.exit(0);
}

fs.writeFileSync(target, source.replace(ORIGINAL, PATCHED), "utf8");

console.log("🔧 Applied the WhatsApp Business patch to Baileys.");

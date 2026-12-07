import makeWASocket, {
    Browsers,
    DisconnectReason,
    useMultiFileAuthState
} from "@whiskeysockets/baileys";

import { handleGroupEvents } from "./src/handlers/groupEvents.js";
import { Boom } from "@hapi/boom";
import qrcode from "qrcode-terminal";
import pino from "pino";
import readline from "readline/promises";
import { stdin as input, stdout as output } from "process";
import { rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";

import { config } from "./config.js";
import { handleMessages } from "./src/handlers/messages.js";

import {
    getStoredMessage
} from "./src/core/messageEdits.js";

const logger = pino({ level: "silent" });

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

const ACCOUNT_LABELS = {
    personal: "Personal WhatsApp",
    business: "WhatsApp Business"
};

let reconnectTimer = null;
let isStarting = false;
let reconnectAttempts = 0;
let selectedAccountType = "personal";

// Keep personal and Business linked-device sessions separate.
// The path is resolved from the PROJECT folder, not from the folder the bot
// was started in. Otherwise starting POOKIE from somewhere else (pm2, a VPS
// script, a shortcut) would look for the session in the wrong place, find
// nothing and ask to link the device again.
const getSessionPath = (accountType = selectedAccountType) => {
    const base = path.resolve(projectRoot, config.sessionPath);

    return accountType === "business" ? `${base}-business` : base;
};

function useAccountType(accountType) {
    selectedAccountType = accountType;

    // Read by the patched Baileys (validate-connection.js) to tell WhatsApp
    // whether this linked device is Personal or Business.
    process.env.POOKIE_WA_ACCOUNT_TYPE = accountType;
}

// A single failed WhatsApp/network call must never kill the whole bot.
process.on("unhandledRejection", reason => {
    console.error("Unhandled promise rejection:", reason);
});

process.on("uncaughtException", error => {
    console.error("Uncaught exception:", error);
});

// Warn at startup if an external program needed by some commands is missing.
function checkTool(name, versionArg, usedBy) {
    execFile(name, [versionArg], error => {
        if (error) {
            console.warn(`⚠️  '${name}' was not found - ${usedBy} will not work.`);
        }
    });
}

function checkExternalTools() {
    checkTool("ffmpeg", "-version", ".sticker (video) and .tts");
    checkTool("yt-dlp", "--version", ".video and .audio");
    checkTool("python3", "--version", ".img search (also needs: pip install ddgs)");
}

async function ask(question) {
    const rl = readline.createInterface({ input, output });
    const answer = await rl.question(question);
    rl.close();
    return answer.trim();
}

async function chooseAccountType() {
    console.log("\nSelect WhatsApp account type:");
    console.log("1. Personal WhatsApp");
    console.log("2. WhatsApp Business\n");

    const choice = await ask("Select account type (1/2): ");

    if (choice !== "1" && choice !== "2") {
        console.log("Invalid option. Please restart POOKIE.");
        process.exit(1);
    }

    return choice === "2" ? "business" : "personal";
}

async function chooseLoginMethod() {
    console.log("\n🎀 WELCOME TO POOKIE\n");
    console.log("1. Login with QR Code");
    console.log("2. Login with Pairing Code (8 characters)\n");

    const choice = await ask("Select login method (1/2): ");

    if (choice === "1") {
        return { method: "qr" };
    }

    if (choice === "2") {
        const phone = await ask(
            "\nEnter WhatsApp number with country code (e.g. 923001234567): "
        );

        if (!/^\d{10,15}$/.test(phone)) {
            console.log("Invalid number. Use country code and digits only.");
            process.exit(1);
        }

        return { method: "pair", phone };
    }

    console.log("Invalid option. Please restart POOKIE.");
    process.exit(1);
}

// A damaged session cannot be used again. It is moved aside (never deleted
// blindly) so a fresh device link can be made.
async function quarantineSession(folder, error) {
    const backup = `${folder}.corrupt-${Date.now()}`;

    console.error(`\n⚠️ The saved WhatsApp session is damaged (${error.message}).`);
    console.error(
        `Saving it as ${path.basename(backup)} - the device has to be linked again.`
    );

    try {
        await rename(folder, backup);
    } catch (renameError) {
        console.error("Could not move the damaged session:", renameError.message);

        await rm(folder, { recursive: true, force: true }).catch(() => {});
    }
}

// True when this account type already has a linked WhatsApp device saved on
// disk. Nothing is created and nobody is asked anything here.
async function hasLinkedSession(accountType) {
    const folder = getSessionPath(accountType);
    const folderInfo = await stat(folder).catch(() => null);

    if (!folderInfo?.isDirectory()) return false;

    try {
        const { state } = await useMultiFileAuthState(folder);

        // NOT creds.registered: Baileys only sets that flag for the pairing
        // CODE login. After a QR login it stays false, so QR users were asked
        // the account type on every start. creds.me is filled in by WhatsApp
        // when the device is really linked, for both login methods.
        return Boolean(state.creds.me?.id);
    } catch (error) {
        if (error?.name === "AuthFileCorruptError") {
            await quarantineSession(folder, error);
            return false;
        }

        throw error;
    }
}

/**
 * Decides how POOKIE connects.
 *
 *  - A linked session is saved  -> NO questions, it just connects. (If
 *    WhatsApp later says the device was unlinked, the bot clears the session
 *    and calls this again with autoConnect: false.)
 *  - Nothing is linked          -> asks for the account type and the login
 *    method so the device can be linked again.
 */
async function setupConnection({ autoConnect = true } = {}) {
    if (autoConnect) {
        const linked = [];

        for (const accountType of ["personal", "business"]) {
            if (await hasLinkedSession(accountType)) linked.push(accountType);
        }

        if (linked.length === 1) {
            useAccountType(linked[0]);

            console.log(
                `\n✅ Saved ${ACCOUNT_LABELS[linked[0]]} session found. Connecting...`
            );

            return { method: "saved" };
        }

        if (linked.length > 1) {
            console.log(
                "\nBoth a Personal and a Business WhatsApp session are saved."
            );
        }
    }

    const accountType = await chooseAccountType();

    useAccountType(accountType);

    if (await hasLinkedSession(accountType)) {
        console.log(
            `\n✅ Saved ${ACCOUNT_LABELS[accountType]} session found. Connecting...`
        );

        return { method: "saved" };
    }

    return await chooseLoginMethod();
}

function scheduleReconnect(login) {
    // 3s, 6s, 12s ... up to 60s instead of hammering WhatsApp.
    const delay = Math.min(
        3000 * 2 ** reconnectAttempts,
        60000
    );

    reconnectAttempts++;

    console.log(
        `Reconnecting POOKIE in ${delay / 1000} seconds...`
    );

    clearTimeout(reconnectTimer);

    reconnectTimer = setTimeout(() => {
        isStarting = false;
        startPOOKIE(login).catch(console.error);
    }, delay);
}

async function startPOOKIE(login) {
    if (isStarting) return;
    isStarting = true;

    try {
        const { state, saveCreds } =
            await useMultiFileAuthState(getSessionPath());

        const sock = makeWASocket({
            auth: state,
            logger,

            // Register as a PHONE-class linked device (Android). Since the
            // November 2026 WhatsApp update, view-once media is only sent to
            // phone-class companions; the default "Ubuntu/Chrome" web-class
            // device only receives an empty message. The device class is
            // fixed when the device is linked, so changing this needs a
            // fresh login (delete sessions/pookie and link again).
            // Keep Android 13 phone-class identity for .vv compatibility.
            // Business mode changes only Baileys' internal UserAgent platform
            // to SMB_ANDROID (scripts/patch-baileys.js applies that patch to
            // validate-connection.js automatically).
            browser: Browsers.android("13"),

            markOnlineOnConnect: false,

            getMessage: async (key) => {
                return getStoredMessage(key);
            }
        });

        let pairingRequested = false;
        let reconnectScheduled = false;

        sock.ev.on("creds.update", saveCreds);

        handleMessages(sock);
        handleGroupEvents(sock);

        sock.ev.on("connection.update", async (update) => {
            const { connection, lastDisconnect, qr } = update;

            if (qr && !state.creds.registered) {
                if (login.method === "qr") {
                    console.log("\nScan this QR code with WhatsApp:\n");
                    qrcode.generate(qr, { small: true });
                }

                if (login.method === "pair" && !pairingRequested) {
                    pairingRequested = true;

                    try {
                        const code = await sock.requestPairingCode(login.phone);

                        console.log("\n🎀 POOKIE PAIRING CODE:\n");
                        console.log("       " + code);
                        console.log("\nWhatsApp > Linked Devices");
                        console.log("Select Link with phone number instead.");
                        console.log("Enter the code shown above.\n");
                    } catch (error) {
                        console.error("Pairing code error:", error.message);
                    }
                }
            }

            if (connection === "connecting") {
                console.log("POOKIE is connecting...");
            }

            if (connection === "open") {
                isStarting = false;
                reconnectAttempts = 0;
                console.log("\n🎀 POOKIE CONNECTED SUCCESSFULLY!");
                console.log(
                    `WhatsApp bot is now online (${ACCOUNT_LABELS[selectedAccountType]}).\n`
                );
            }

            if (connection === "close" && !reconnectScheduled) {
                const statusCode =
                    new Boom(lastDisconnect?.error)?.output?.statusCode;

                console.log("Connection closed:", statusCode);

                // The device was unlinked (from the phone, or WhatsApp ended
                // the session). Clear the old session and ask to link again.
                if (statusCode === DisconnectReason.loggedOut) {
                    // Only ever one "link again" prompt, even if WhatsApp
                    // reports the closed connection twice.
                    reconnectScheduled = true;
                    isStarting = false;

                    console.log("\n⚠️ WhatsApp session logged out.");
                    console.log("🗑️ Clearing old POOKIE session...");

                    try {
                        await rm(getSessionPath(), {
                            recursive: true,
                            force: true
                        });

                        console.log("✅ Old session cleared successfully.");

                        console.log("\n🎀 Set up your new POOKIE connection.");

                        // Not connected any more, so this asks again:
                        // account type, then login method.
                        const newLogin = await setupConnection({
                            autoConnect: false
                        });

                        await startPOOKIE(newLogin);

                    } catch (error) {
                        console.error(
                            "Session clearing or login error:",
                            error
                        );
                    }

                    return;
                }

                // The same account was opened somewhere else (another PC, VPS,
                // second copy of the bot). Reconnecting would start an endless
                // fight between both sessions, so stop here.
                if (statusCode === DisconnectReason.connectionReplaced) {
                    isStarting = false;

                    console.log(
                        "\n⚠️ This WhatsApp session was opened by another device/instance."
                    );
                    console.log(
                        "Close the other POOKIE instance and start this one again."
                    );

                    process.exit(1);
                }

                // WhatsApp refuses this account (restricted / banned).
                // Retrying forever would only make things worse.
                if (statusCode === DisconnectReason.forbidden) {
                    isStarting = false;

                    console.log(
                        "\n🚫 WhatsApp refused this connection (403)."
                    );
                    console.log(
                        "The account may be restricted. Check it on your phone, then start POOKIE again."
                    );

                    process.exit(1);
                }

                reconnectScheduled = true;

                scheduleReconnect(login);
            }
        });

    } catch (error) {
        isStarting = false;

        // The session files were damaged while the bot was running.
        if (error?.name === "AuthFileCorruptError") {
            await quarantineSession(getSessionPath(), error);

            const newLogin = await setupConnection({ autoConnect: false });

            await startPOOKIE(newLogin);

            return;
        }

        // Used to leave the bot dead after one failed start.
        console.error("POOKIE startup error:", error);

        scheduleReconnect(login);
    }
}

async function main() {
    // Saved session -> connects straight away, no questions.
    // No session / logged out -> asks for account type and login method.
    const login = await setupConnection();

    await startPOOKIE(login);
}

console.log("🎀 Starting POOKIE...");
checkExternalTools();

main().catch(error => {
    console.error("POOKIE failed to start:", error);
    process.exitCode = 1;
});

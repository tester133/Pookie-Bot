import { WAMessageStubType } from "@whiskeysockets/baileys";

import { handleCommand } from "./commands.js";
import { handleDownloaderSelection } from "../commands/downloader/index.js";
import { handleRecoverySelection } from "../commands/group/recover.js";
import { handleVvEmoji } from "../commands/tools/vv.js";

import {
    isGroupAdmin,
    isBotAdmin
} from "../core/groupPermissions.js";

import {
    getGroupSettings,
    isBotEnabled
} from "../database/settings.js";

import { detectSpam } from "../core/antiSpam.js";

import {
    cacheMessage,
    markMessageDeleted
} from "../core/messageRecovery.js";

import {
    cacheOriginalMessage,
    recordMessageEdit
} from "../core/messageEdits.js";

import { cacheMediaMessage } from "../core/mediaCache.js";
import { config } from "../../config.js";

import {
    getMessageText,
    getSenderJid,
    isViewOnceMessage,
    isViewOnceTextMessage,
    unwrapMessage
} from "../utils/messageUtils.js";

// Prints what really arrives from WhatsApp for every message. It was left ON
// permanently (flooding the console), so it now only runs when the bot is
// started with POOKIE_DEBUG=1.
const RAW_DEBUG = process.env.POOKIE_DEBUG === "1";

// Real links only. The old pattern treated ANY "word.word" as a link, so
// "acha.theek", "ok.thanks", "Rs 2.5" or "file.txt" got deleted.
const COMMON_TLDS = [
    "com", "net", "org", "io", "co", "me", "pk", "in", "info", "biz", "xyz",
    "app", "dev", "tv", "gg", "ly", "link", "site", "online", "store", "shop",
    "live", "club", "top", "cc", "ai", "us", "uk", "ca", "de", "fr", "ru",
    "cn", "ae", "sa", "ws", "to", "fm", "icu", "vip", "fun", "win", "asia"
].join("|");

const LINK_PATTERN = new RegExp(
    [
        "(?:https?:\\/\\/|www\\.)\\S+",
        "\\b(?:chat\\.whatsapp\\.com|wa\\.me|t\\.me|bit\\.ly|tinyurl\\.com)\\/\\S*",
        `\\b[a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.(?:${COMMON_TLDS})\\b(?:\\/\\S*)?`
    ].join("|"),
    "i"
);

function containsLink(text) {
    return LINK_PATTERN.test(text);
}

function isIgnoredChat(chat) {
    return (
        chat === "status@broadcast" ||
        chat.endsWith("@broadcast") ||
        chat.endsWith("@newsletter")
    );
}

function runCommand(sock, message, text) {
    // Not awaited: a slow command (download, OCR, TTS) must not block the
    // protection checks for the other messages in the same batch.
    handleCommand(sock, message, text).catch(error => {
        console.error("Command handler error:", error);
    });
}

async function protectGroup(sock, message, chat, text) {
    const settings = getGroupSettings(chat);

    if (settings.antilink !== true && settings.antispam !== true) return;

    const senders = [
        message.key.participant,
        message.key.participantAlt
    ];

    if (settings.antilink === true && containsLink(text)) {
        if (await isGroupAdmin(sock, chat, senders)) return;

        if (!await isBotAdmin(sock, chat)) {
            console.log("Anti-Link: POOKIE is not a group admin.");
            return;
        }

        await sock.sendMessage(chat, { delete: message.key });

        await sock.sendMessage(chat, {
            text: [
                "╭━━━━〔 ANTI-LINK 〕━━━━╮",
                "",
                "🚫 Links are not allowed in this group.",
                "⚠️ Message removed.",
                "",
                "╰━━━━━━━━━━━━━━━━━━━━╯"
            ].join("\n")
        });

        return;
    }

    if (settings.antispam === true && text) {
        // Cheap local check first; the admin lookup only happens for real spam.
        const result = detectSpam(
            chat,
            getSenderJid(message),
            text,
            message.key
        );

        if (!result.spam) return;

        if (await isGroupAdmin(sock, chat, senders)) return;

        if (!await isBotAdmin(sock, chat)) {
            console.log("Anti-Spam: POOKIE is not a group admin.");
            return;
        }

        for (const spamMessage of result.messages) {
            try {
                await sock.sendMessage(chat, { delete: spamMessage });
            } catch (deleteError) {
                console.error(
                    "Could not delete spam message:",
                    deleteError.message
                );
            }
        }

        await sock.sendMessage(chat, {
            text: [
                "╭━━━━〔 ANTI-SPAM 〕━━━━╮",
                "",
                "🚫 Spam detected!",
                "⚠️ Repeated messages or flooding are not allowed.",
                "🗑️ Spam messages removed.",
                "",
                "╰━━━━━━━━━━━━━━━━━━━━╯"
            ].join("\n")
        });

        console.log("Spam detected in group:", chat);
    }
}

async function processMessage(sock, message, type) {
    const chat = message.key?.remoteJid || "";

    if (!chat || isIgnoredChat(chat)) return;

    if (RAW_DEBUG && !message.key.fromMe) {
        console.log(
            "[RAW]",
            `type=${type}`,
            `chat=${chat}`,
            `top=${Object.keys(message.message || {}).join(",") || "(none)"}`,
            `inner=${Object.keys(unwrapMessage(message.message)).join(",") || "(none)"}`,
            `viewOnce=${isViewOnceMessage(message.message)}`,
            `stub=${message.messageStubType ?? "-"}`,
            message.messageStubParameters?.join("|") || ""
        );
    }

    if (!message.message) return;

    const protocolMessage = message.message.protocolMessage;

    if (protocolMessage?.type === 0 && protocolMessage.key?.id) {
        markMessageDeleted(
            protocolMessage.key.remoteJid || chat,
            protocolMessage.key.id
        );

        return;
    }

    if (protocolMessage?.editedMessage) {
        recordMessageEdit({ message: message.message });
        return;
    }

    const enabled = isBotEnabled(chat);

    // Most common reason for .vv "no cached media": POOKIE was OFF in this
    // chat when the view-once arrived, so nothing was saved.
    if (
        !enabled &&
        type === "notify" &&
        !message.key.fromMe &&
        isViewOnceMessage(message.message)
    ) {
        console.log(
            "👁️ View-once received but POOKIE is OFF in this chat, so it was " +
            "NOT cached. Send .bot on in this chat first:",
            chat
        );
    }

    // POOKIE is OFF by default: nothing from a chat is stored unless the owner
    // enabled the bot there. (The bot's own messages are always kept in the
    // edit cache because Baileys needs them to resend failed messages.)
    if (enabled) {
        cacheMessage(message);
    }

    if (enabled || message.key.fromMe) {
        cacheOriginalMessage(message);
    }

    // View-once media is cached too (it can only be downloaded when it
    // arrives, a reply later no longer contains the media data). Only the
    // owner can get it back, via .vv.
    if (enabled && type === "notify" && !message.key.fromMe) {
        // Downloaded in the background so it never delays commands.
        cacheMediaMessage(message).catch(error => {
            console.error("Media cache error:", error.message);
        });
    }

    if (type !== "notify") return;

    const text = getMessageText(message.message).trim();

    // handleCommand itself ignores everything except ".bot" while disabled.
    if (text.startsWith(config.prefix)) {
        runCommand(sock, message, text);
        return;
    }

    if (!enabled) return;

    // Owner replies to a view-once with the emoji -> media goes to own number.
    if (text && await handleVvEmoji(sock, message, text)) return;

    if (text && await handleRecoverySelection(sock, message, text)) return;
    if (text && await handleDownloaderSelection(sock, message, text)) return;

    if (message.key.fromMe) return;

    // View-once MEDIA is skipped here. View-once TEXT is not: it is plain
    // text, so anti-link / anti-spam must still see it.
    if (
        isViewOnceMessage(message.message) &&
        !isViewOnceTextMessage(message.message)
    ) return;

    if (chat.endsWith("@g.us")) {
        try {
            await protectGroup(sock, message, chat, text);
        } catch (error) {
            console.error("Group Protection Error:", error.message);
        }
    }
}

export function handleMessages(sock) {
    sock.ev.on("messages.update", updates => {
        try {
            for (const item of updates) {
                if (
                    item.update?.messageStubType ===
                    WAMessageStubType.REVOKE
                ) {
                    markMessageDeleted(
                        item.key?.remoteJid,
                        item.key?.id
                    );

                    continue;
                }

                if (
                    item.update?.message?.editedMessage ||
                    item.update?.message?.protocolMessage?.editedMessage
                ) {
                    recordMessageEdit(item);
                }
            }
        } catch (error) {
            console.error("Message update error:", error);
        }
    });

    sock.ev.on("messages.upsert", async ({ messages, type }) => {
        if (type !== "notify" && type !== "append") return;

        for (const message of messages) {
            // One broken message must never crash the bot or stop the batch.
            try {
                await processMessage(sock, message, type);
            } catch (error) {
                console.error("Message handler error:", error);
            }
        }
    });
}
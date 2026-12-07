
import {
    downloadMediaMessage
} from "@whiskeysockets/baileys";

import {
    getDeletedUsers,
    getDeletedMessagesByUser,
    setRecoverySession,
    getRecoverySession,
    clearRecoverySession
} from "../../core/messageRecovery.js";

import {
    getSenderJid,
    isViewOnceMessage,
    unwrapMessage
} from "../../utils/messageUtils.js";

function getUserLabel(user) {
    return `@${user.jid.split("@")[0]}`;
}

function getRecoveryCaption(originalCaption, sender) {
    return [
        originalCaption || "",
        "",
        "✅ Message recovered successfully.",
        `👤 Original Sender: @${sender.split("@")[0]}`
    ].filter(Boolean).join("\n");
}

async function sendRecoveredMessage(sock, chat, saved, user) {
    const content = unwrapMessage(saved.message.message);
    const sender = user.jid;

    const caption = getRecoveryCaption(
        content.imageMessage?.caption ||
        content.videoMessage?.caption ||
        content.documentMessage?.caption ||
        content.extendedTextMessage?.text ||
        "",
        sender
    );

    // Text message
    if (
        content.conversation ||
        content.extendedTextMessage?.text
    ) {
        const originalText =
            content.conversation ||
            content.extendedTextMessage.text;

        await sock.sendMessage(chat, {
            text: [
                originalText,
                "",
                "✅ Message recovered successfully.",
                `👤 Original Sender: @${sender.split("@")[0]}`
            ].join("\n"),
            mentions: [sender]
        });

        return;
    }

    // Sticker messages do not support captions.
    if (content.stickerMessage) {
        const buffer = await downloadMediaMessage(
            saved.message,
            "buffer",
            {},
            {
                logger: sock.logger,
                reuploadRequest: sock.updateMediaMessage
            }
        );

        await sock.sendMessage(chat, {
            sticker: buffer
        });

        return;
    }

    const mediaType = [
        "imageMessage",
        "videoMessage",
        "documentMessage",
        "audioMessage"
    ].find(type => content[type]);

    if (!mediaType) {
        throw new Error("Unsupported message type");
    }

    const media = content[mediaType];

    const buffer = await downloadMediaMessage(
        saved.message,
        "buffer",
        {},
        {
            logger: sock.logger,
            reuploadRequest: sock.updateMediaMessage
        }
    );

    let outgoing;

    if (mediaType === "imageMessage") {
        outgoing = {
            image: buffer,
            caption,
            mimetype: media.mimetype
        };
    } else if (mediaType === "videoMessage") {
        outgoing = {
            video: buffer,
            caption,
            mimetype: media.mimetype
        };
    } else if (mediaType === "documentMessage") {
        outgoing = {
            document: buffer,
            caption,
            mimetype: media.mimetype,
            fileName: media.fileName || "recovered-file"
        };
    } else {
        outgoing = {
            audio: buffer,
            mimetype: media.mimetype,
            ptt: media.ptt || false
        };
    }

    await sock.sendMessage(chat, {
        ...outgoing,
        mentions: [sender]
    });
}

export const recoverCommand = {
    name: "recover",
    description: "Recover deleted messages",
    role: "user",

    async execute(sock, message) {
        const chat = message.key.remoteJid;
        const requester = getSenderJid(message);

        if (!chat.endsWith("@g.us")) {
            await sock.sendMessage(chat, {
                text: "❌ This command can only be used in groups."
            });
            return;
        }

        const users = getDeletedUsers(chat);

        if (users.length === 0) {
            await sock.sendMessage(chat, {
                text: "❌ No deleted messages found."
            });
            return;
        }

        setRecoverySession(chat, requester, {
            step: "user",
            users
        });

        const lines = [
            "╭━━━━〔 RECOVER MESSAGES 〕━━━━╮",
            "",
            "👥 Select a user:",
            ""
        ];

        users.forEach((user, index) => {
            lines.push(
                `${index + 1}. ${getUserLabel(user)} (${user.count} deleted)`
            );
        });

        lines.push(
            "",
            "╰━━━━━━━━━━━━━━━━━━━━━━━━╯",
            "Reply with a number to select a user."
        );

        await sock.sendMessage(chat, {
            text: lines.join("\n"),
            mentions: users.map(user => user.jid)
        });
    }
};

export async function handleRecoverySelection(sock, message, text) {
    const chat = message.key.remoteJid;
    const requester = getSenderJid(message);

    const session = getRecoverySession(chat, requester);

    if (!session) return false;

    const selection = text.trim();

    if (!/^\d+$/.test(selection)) return false;

    const selectedNumber = Number(selection);

    if (session.step === "user") {
        const user = session.users[selectedNumber - 1];

        if (!user) {
            await sock.sendMessage(chat, {
                text: "⚠️ Invalid user number. Please select a number from the list."
            });
            return true;
        }

        const deletedMessages = getDeletedMessagesByUser(
            chat,
            user.jid
        );

        if (deletedMessages.length === 0) {
            clearRecoverySession(chat, requester);

            await sock.sendMessage(chat, {
                text: "❌ No deleted messages are available for this user."
            });

            return true;
        }

        setRecoverySession(chat, requester, {
            step: "message",
            user,
            messages: deletedMessages
        });

        const lines = [
            "╭━━━━〔 DELETED MESSAGES 〕━━━━╮",
            "",
            `👤 User: ${getUserLabel(user)}`,
            "",
            "Select a message:",
            ""
        ];

        deletedMessages.forEach((saved, index) => {
            lines.push(`${index + 1}. ${saved.preview}`);
        });

        lines.push(
            "",
            "╰━━━━━━━━━━━━━━━━━━━━━━━━╯",
            "Reply with a number to recover a message."
        );

        await sock.sendMessage(chat, {
            text: lines.join("\n"),
            mentions: [user.jid]
        });

        return true;
    }

    if (session.step === "message") {
        const saved = session.messages[selectedNumber - 1];

        if (!saved) {
            await sock.sendMessage(chat, {
                text: "⚠️ Invalid message number. Please select a number from the list."
            });
            return true;
        }

        if (isViewOnceMessage(saved.message.message)) {
            await sock.sendMessage(chat, {
                text: "⚠️ View Once messages cannot be recovered."
            });

            clearRecoverySession(chat, requester);
            return true;
        }

        try {
            await sendRecoveredMessage(
                sock,
                chat,
                saved,
                session.user
            );
        } catch (error) {
            console.error("Recover command error:", error);

            await sock.sendMessage(chat, {
                text: "❌ Could not recover this message."
            });
        }

        clearRecoverySession(chat, requester);
        return true;
    }

    return false;
}
import {
    getTargetJid as getReplyOrMention
} from "../../utils/messageUtils.js";

import { normalizeJid } from "../../utils/jid.js";

function getTargetJid(sock, message) {
    const chat = message.key.remoteJid;

    // Mentioned user, else replied-to user, else the command sender.
    const mentionedOrReplied = getReplyOrMention(message);

    if (mentionedOrReplied) return mentionedOrReplied;
    if (message.key.participant) return message.key.participant;

    // The owner's own message in a group has no participant, so this used to
    // fall through to the GROUP id and .getpp returned the group picture.
    if (message.key.fromMe && chat?.endsWith("@g.us")) {
        return normalizeJid(sock.user?.id) || chat;
    }

    return chat;
}

export const getppCommand = {
    name: "getpp",
    description: "Get a user's profile picture",
    role: "user",

    async execute(sock, message) {
        const chat = message.key.remoteJid;
        const targetJid = getTargetJid(sock, message);

        try {
            const profileUrl = await sock.profilePictureUrl(
                targetJid,
                "image"
            );

            if (!profileUrl) {
                throw new Error("PROFILE_NOT_FOUND");
            }

            await sock.sendMessage(chat, {
                image: { url: profileUrl },
                caption: "╭━━━━〔 PROFILE PICTURE 〕━━━━╮\n\n👤 User profile picture\n\n╰━━━━━━━━━━━━━━━━━━━━╯"
            }, { quoted: message });

        } catch (err) {
            console.error("GetPP Error:", err);

            await sock.sendMessage(chat, {
                text: "❌ Profile picture not found or unavailable. The user may not have a profile picture or may have restricted its visibility."
            }, { quoted: message });
        }
    }
};

export const groupdpCommand = {
    name: "groupdp",
    description: "Get the current group's profile picture",
    role: "user",

    async execute(sock, message) {
        const chat = message.key.remoteJid;

        if (!chat.endsWith("@g.us")) {
            await sock.sendMessage(chat, {
                text: "❌ This command can only be used in groups."
            }, { quoted: message });

            return;
        }

        try {
            const groupUrl = await sock.profilePictureUrl(
                chat,
                "image"
            );

            if (!groupUrl) {
                throw new Error("GROUP_DP_NOT_FOUND");
            }

            await sock.sendMessage(chat, {
                image: { url: groupUrl },
                caption: "╭━━━━〔 GROUP PROFILE 〕━━━━╮\n\n👥 Group profile picture\n\n╰━━━━━━━━━━━━━━━━━━━━╯"
            }, { quoted: message });

        } catch (err) {
            console.error("GroupDP Error:", err);

            await sock.sendMessage(chat, {
                text: "❌ Group profile picture not found or unavailable."
            }, { quoted: message });
        }
    }
};

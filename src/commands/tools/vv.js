
import { getCachedMedia } from "../../core/mediaCache.js";
import { getContextInfo } from "../../utils/messageUtils.js";
import { normalizeJid } from "../../utils/jid.js";

// Replying to a view-once message with this emoji sends the media to the
// owner's own number (see handleVvEmoji).
export const VV_EMOJI = "🌚";

// Send the original sender as a separate real WhatsApp mention.
function buildSenderNotice(media) {
    const senderJid = normalizeJid(media.senderJid);

    if (!senderJid) {
        return {
            text: "👤 Original sender: " + (media.senderName || "Unknown")
        };
    }

    const number = senderJid.split("@")[0].split(":")[0];

    return {
        text: `👤 Original sender: @${number}`,
        mentions: [senderJid]
    };
}

// Cached media -> a normal (not view-once) WhatsApp message.
function buildMediaPayload(media) {
    if (media.type === "text") {
        return { text: media.text };
    }

    if (media.type === "image") {
        return {
            image: media.buffer,
            caption: media.caption
        };
    }

    if (media.type === "video") {
        return {
            video: media.buffer,
            caption: media.caption,
            mimetype: media.mimetype || "video/mp4"
        };
    }

    if (media.type === "audio") {
        return {
            audio: media.buffer,
            mimetype: media.mimetype || "audio/mpeg",
            ptt: media.ptt
        };
    }

    return {
        document: media.buffer,
        mimetype: media.mimetype || "application/octet-stream",
        fileName: media.fileName
    };
}

/**
 * The owner replied to a view-once message with the emoji: the cached media
 * is sent to the owner's OWN number as normal media. Nothing is sent to the
 * chat the media came from, so nobody there sees anything.
 * Returns true when the message was handled.
 */
export async function handleVvEmoji(sock, message, text) {
    if (!message.key.fromMe || text.trim() !== VV_EMOJI) return false;

    const quotedId = getContextInfo(message).stanzaId;

    // A plain emoji that is not a reply is just a normal message.
    if (!quotedId) return false;

    const chat = message.key.remoteJid;
    const ownJid = normalizeJid(sock.user?.id);

    if (!ownJid) return false;

    const media = getCachedMedia(chat, quotedId);

    try {
        if (!media) {
            console.log("VV emoji: nothing cached for", chat, quotedId);

            await sock.sendMessage(ownJid, {
                text: [
                    "⚠️ POOKIE could not find that media.",
                    "",
                    "POOKIE must be ON in that chat (.bot on) BEFORE the media",
                    "arrives. Media is kept for 30 minutes, max 15 MB."
                ].join("\n")
            });

            return true;
        }

        // First send the recovered content.
        await sock.sendMessage(ownJid, buildMediaPayload(media));

        // Then send original sender attribution.
        await sock.sendMessage(ownJid, buildSenderNotice(media));

    } catch (error) {
        console.error("VV emoji error:", error);
    }

    return true;
}

export const vvCommand = {
    name: "vv",
    description: "Resend a received view-once / cached media as normal media (owner only)",
    role: "owner",

    async execute(sock, message) {
        const chat = message.key.remoteJid;

        const contextInfo = getContextInfo(message);

        // WhatsApp strips the media out of a quoted view-once message,
        // so only the id of the replied message is needed.
        const quotedId = contextInfo.stanzaId;

        if (!quotedId) {
            await sock.sendMessage(chat, {
                text: "❌ Reply to a previously received media message with .vv."
            }, { quoted: message });

            return;
        }

        const media = getCachedMedia(chat, quotedId);

        if (!media) {
            console.log("VV: nothing cached for", chat, quotedId);

            await sock.sendMessage(chat, {
                text: [
                    "╭━━━━〔 POOKIE VV 〕━━━━╮",
                    "",
                    "⚠️ No cached media found.",
                    "",
                    "POOKIE must be ON in this chat (.bot on) BEFORE the media arrives.",
                    "Media is kept for 30 minutes, max 15 MB.",
                    "",
                    "╰━━━━━━━━━━━━━━━━━━━━╯"
                ].join("\n")
            }, { quoted: message });

            return;
        }

        try {
            // First send the recovered content.
            const payload = buildMediaPayload(media);

            await sock.sendMessage(chat, payload, {
                quoted: message
            });

            // Then send original sender attribution as a separate message.
            await sock.sendMessage(chat, buildSenderNotice(media), {
                quoted: message
            });

        } catch (error) {
            console.error("VV Command Error:", error);

            await sock.sendMessage(chat, {
                text: "❌ Could not resend the cached media."
            }, { quoted: message });
        }
    }
};
import { normalizeMessageContent } from "@whiskeysockets/baileys";

const MEDIA_TYPES = [
    "imageMessage",
    "videoMessage",
    "audioMessage",
    "documentMessage"
];

// WhatsApp can now also send TEXT as view-once (ExtendedTextMessage.viewOnce),
// so text counts here as well - not only media.
const VIEW_ONCE_TYPES = [...MEDIA_TYPES, "extendedTextMessage"];

const WRAPPERS = [
    "ephemeralMessage",
    "viewOnceMessage",
    "viewOnceMessageV2",
    "viewOnceMessageV2Extension",
    "documentWithCaptionMessage",
    "editedMessage"
];

/**
 * Removes WhatsApp wrapper layers (disappearing messages, view once, ...)
 * and returns the real message content. Always returns an object.
 *
 * NOTE: Baileys does NOT unwrap `message.message` before emitting it, so in
 * groups with disappearing messages enabled every command that read
 * `message.message.extendedTextMessage` directly used to fail.
 */
export function unwrapMessage(content) {
    return normalizeMessageContent(content) || {};
}

export function isViewOnceMessage(content) {
    let msg = content;

    for (let depth = 0; depth < 6 && msg; depth++) {
        if (
            msg.viewOnceMessage ||
            msg.viewOnceMessageV2 ||
            msg.viewOnceMessageV2Extension
        ) {
            return true;
        }

        if (VIEW_ONCE_TYPES.some(type => msg[type]?.viewOnce === true)) {
            return true;
        }

        const wrapper = WRAPPERS.find(key => msg[key]?.message);

        if (!wrapper) break;

        msg = msg[wrapper].message;
    }

    return false;
}

/** A view-once message that is plain text (no media inside). */
export function isViewOnceTextMessage(content) {
    if (!isViewOnceMessage(content)) return false;

    const msg = unwrapMessage(content);

    if (MEDIA_TYPES.some(type => msg[type])) return false;

    return Boolean(msg.conversation || msg.extendedTextMessage?.text);
}

export function getMessageText(content) {
    const msg = unwrapMessage(content);

    return (
        msg.conversation ||
        msg.extendedTextMessage?.text ||
        msg.imageMessage?.caption ||
        msg.videoMessage?.caption ||
        msg.documentMessage?.caption ||
        ""
    );
}

export function getMessagePreview(content, maxLength = 100) {
    const msg = unwrapMessage(content);

    const text = getMessageText(msg);

    if (text) {
        return text.length > maxLength
            ? `${text.slice(0, maxLength)}...`
            : text;
    }

    if (msg.imageMessage) return "[Image]";
    if (msg.videoMessage) return "[Video]";
    if (msg.audioMessage) return "[Audio]";
    if (msg.documentMessage) return "[Document]";
    if (msg.stickerMessage) return "[Sticker]";
    if (msg.contactMessage) return "[Contact]";
    if (msg.locationMessage) return "[Location]";

    return "[Media / Non-text message]";
}

/**
 * contextInfo (mentions, replied-to message, ...) of a full WhatsApp message.
 * Works for text, image/video captions and disappearing-message chats.
 * Always returns an object.
 */
export function getContextInfo(message) {
    const msg = unwrapMessage(message?.message);

    for (const value of Object.values(msg)) {
        if (value && typeof value === "object" && value.contextInfo) {
            return value.contextInfo;
        }
    }

    return {};
}

export function getQuotedMessage(message) {
    return getContextInfo(message).quotedMessage;
}

/**
 * Target of a command: first mentioned user, otherwise (optionally) the
 * author of the replied-to message.
 */
export function getTargetJid(message, { allowReply = true } = {}) {
    const context = getContextInfo(message);

    if (context.mentionedJid?.length) {
        return context.mentionedJid[0];
    }

    if (allowReply && context.stanzaId && context.participant) {
        return context.participant;
    }

    return null;
}

export function getSenderJid(message) {
    return message.key?.participant || message.key?.remoteJid;
}

export async function streamToBuffer(stream, maxBytes = Infinity) {
    const chunks = [];
    let size = 0;

    for await (const chunk of stream) {
        size += chunk.length;

        if (size > maxBytes) {
            throw new Error("FILE_TOO_LARGE");
        }

        chunks.push(chunk);
    }

    return Buffer.concat(chunks);
}

import { downloadContentFromMessage } from "@whiskeysockets/baileys";
import {
    isViewOnceMessage,
    isViewOnceTextMessage,
    unwrapMessage,
    getSenderJid
} from "../utils/messageUtils.js";

const mediaCache = new Map();

const MAX_FILE_SIZE = 15 * 1024 * 1024;
const MAX_CACHE_SIZE = 80 * 1024 * 1024;
const MAX_ITEMS = 100;
const CACHE_TTL = 30 * 60 * 1000;

let totalSize = 0;

function removeCacheItem(key) {
    const item = mediaCache.get(key);

    if (!item) return;

    totalSize -= item.buffer.length;
    mediaCache.delete(key);
}

function cleanExpiredItems() {
    const now = Date.now();

    for (const [key, item] of mediaCache) {
        if (now - item.createdAt > CACHE_TTL) {
            removeCacheItem(key);
        }
    }
}

function storeItem(chat, id, item) {
    cleanExpiredItems();

    const key = `${chat}:${id}`;

    if (mediaCache.has(key)) {
        removeCacheItem(key);
    }

    while (
        mediaCache.size >= MAX_ITEMS ||
        totalSize + item.buffer.length > MAX_CACHE_SIZE
    ) {
        const oldestKey = mediaCache.keys().next().value;

        if (!oldestKey) return false;

        removeCacheItem(oldestKey);
    }

    mediaCache.set(key, { ...item, createdAt: Date.now() });

    totalSize += item.buffer.length;

    return true;
}

async function downloadMedia(media, type) {
    const stream = await downloadContentFromMessage(media, type);

    const chunks = [];
    let size = 0;

    for await (const chunk of stream) {
        size += chunk.length;

        if (size > MAX_FILE_SIZE) {
            return null;
        }

        chunks.push(chunk);
    }

    return Buffer.concat(chunks);
}

export async function cacheMediaMessage(message) {
    const chat = message.key?.remoteJid;
    const id = message.key?.id;

    if (!chat || !id || message.key?.fromMe) return;

    const viewOnce = isViewOnceMessage(message.message);

    if (viewOnce) {
        console.log("👁️ View-once message received, trying to cache it:", chat);
    }

    // unwrapMessage also removes the view-once wrapper, so the real media
    // (with its mediaKey) is found.
    const media = unwrapMessage(message.message);

    // View-once TEXT: nothing to download, the text is already here.
    if (viewOnce && isViewOnceTextMessage(message.message)) {
        const text = media.conversation || media.extendedTextMessage?.text || "";

        const stored = storeItem(chat, id, {
            buffer: Buffer.from(text, "utf8"),
            type: "text",
            text,
            caption: "",
            mimetype: "",
            fileName: "",
            ptt: false,
            viewOnce: true,

            // Original sender information
            senderJid: getSenderJid(message),
            senderName: message.pushName || getSenderJid(message)
        });

        if (stored) {
            console.log("🎀 Cached view-once text:", chat);
        }

        return;
    }

    let mediaMessage;
    let type;

    if (media?.imageMessage) {
        mediaMessage = media.imageMessage;
        type = "image";
    } else if (media?.videoMessage) {
        mediaMessage = media.videoMessage;
        type = "video";
    } else if (media?.audioMessage) {
        mediaMessage = media.audioMessage;
        type = "audio";
    } else if (media?.documentMessage) {
        mediaMessage = media.documentMessage;
        type = "document";
    } else {
        if (viewOnce) {
            console.log("👁️ View-once message has no downloadable media inside.");
        }

        return;
    }

    try {
        const buffer = await downloadMedia(mediaMessage, type);

        if (!buffer?.length) {
            console.log(
                "⚠️ Media not cached (empty download or larger than 15 MB)."
            );

            return;
        }

        const stored = storeItem(chat, id, {
            buffer,
            type,
            caption: mediaMessage.caption || "",
            mimetype: mediaMessage.mimetype || "",
            fileName: mediaMessage.fileName || "document",
            ptt: mediaMessage.ptt || false,
            viewOnce,

            // Original sender information
            senderJid: getSenderJid(message),
            senderName: message.pushName || getSenderJid(message)
        });

        if (!stored) return;

        console.log(
            `🎀 Cached ${type}${viewOnce ? " (view-once)" : ""}: ` +
            `${Math.round(buffer.length / 1024)} KB`
        );

    } catch (error) {
        console.error("Media Cache Error:", error.message);
    }
}

export function getCachedMedia(chat, messageId) {
    cleanExpiredItems();

    const exact = mediaCache.get(`${chat}:${messageId}`);

    if (exact) return exact;

    // Baileys 7 can describe the same chat as ...@lid or ...@s.whatsapp.net,
    // so also look the message up by its (unique) id only.
    for (const [key, item] of mediaCache) {
        if (key.endsWith(`:${messageId}`)) return item;
    }

    return null;
}
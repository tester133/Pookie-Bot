import { debug } from "../utils/debug.js";

import {
    getMessagePreview,
    getSenderJid
} from "../utils/messageUtils.js";

const editedMessages = new Map();

const MAX_CACHED_MESSAGES = 2000;

function getCacheKey(chat, messageId) {
    return `${chat}:${messageId}`;
}

function clone(value) {
    return structuredClone(value);
}

export function cacheOriginalMessage(message) {
    const chat = message.key?.remoteJid;
    const messageId = message.key?.id;

    if (!chat || !messageId || !message.message) return;

    if (message.message.protocolMessage) return;
    if (message.message.secretEncryptedMessage) return;

    const key = getCacheKey(chat, messageId);

    if (editedMessages.has(key)) return;

    const sender = getSenderJid(message);

    editedMessages.set(key, {
        chat,
        messageId,
        fromMe: message.key?.fromMe === true,
        sender,
        senderName: message.pushName || sender,

        // Preserve the complete original message, including messageSecret.
        originalMessage: clone(message.message),

        currentMessage: clone(message.message),
        previousVersion: null,
        editedAt: null
    });

    if (editedMessages.size > MAX_CACHED_MESSAGES) {
        const oldestKey = editedMessages.keys().next().value;
        editedMessages.delete(oldestKey);
    }
}

// Used by Baileys getMessage for encrypted edit decryption.
export function getStoredMessage(requestedKey) {
    const chat = requestedKey?.remoteJid;
    const messageId = requestedKey?.id;
    const fromMe = requestedKey?.fromMe === true;

    if (!chat || !messageId) return undefined;

    const saved = editedMessages.get(
        getCacheKey(chat, messageId)
    );

    if (!saved) return undefined;

    // Never return a message from another conversation or direction.
    if (
        saved.chat !== chat ||
        saved.messageId !== messageId ||
        saved.fromMe !== fromMe
    ) {
        return undefined;
    }

    return clone(saved.originalMessage);
}

export function recordMessageEdit(updateItem) {
    const protocol =
        updateItem.message?.protocolMessage ||
        updateItem.update?.message?.protocolMessage;

    const editContainer =
        updateItem.update?.message?.editedMessage ||
        updateItem.message?.editedMessage ||
        protocol?.editedMessage;

    const originalKey =
        protocol?.key ||
        updateItem.key;

    const chat = originalKey?.remoteJid;
    const messageId = originalKey?.id;

    const newContent =
        editContainer?.message ||
        editContainer;

    debug("🎀 POOKIE: Checking edit event:", {
        chat,
        messageId,
        hasEditedContent: Boolean(newContent)
    });

    if (!chat || !messageId || !newContent) {
        debug("🎀 POOKIE: Edit event missing original key or content.");
        return false;
    }

    const saved = editedMessages.get(getCacheKey(chat, messageId));

    if (!saved || !saved.currentMessage) {
        debug(
            "🎀 POOKIE: Original message not found in edit cache:",
            messageId
        );
        return false;
    }

    saved.previousVersion = clone(saved.currentMessage);
    saved.editedAt = Date.now();
    saved.currentMessage = clone(newContent);

    debug("🎀 POOKIE: Previous version saved successfully:", messageId);

    return true;
}

export function getPreviousVersion(chat, messageId) {
    if (!chat || !messageId) return null;

    const saved = editedMessages.get(
        getCacheKey(chat, messageId)
    );

    if (!saved || !saved.previousVersion) return null;

    return {
        messageId: saved.messageId,
        sender: saved.sender,
        senderName: saved.senderName,
        previousMessage: clone(saved.previousVersion),
        editedAt: saved.editedAt
    };
}

export function getPreviousVersionText(message) {
    return getMessagePreview(message, Infinity);
}

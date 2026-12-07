import {
    getMessagePreview,
    getSenderJid,
    isViewOnceMessage
} from "../utils/messageUtils.js";

const messageCache = new Map();
const recoverySessions = new Map();

const MAX_CACHED_MESSAGES = 2000;
const MAX_MESSAGES_PER_USER = 5;
const MAX_USERS_DISPLAYED = 10;
const SESSION_TIMEOUT = 2 * 60 * 1000;

function getCacheKey(chat, messageId) {
    return `${chat}:${messageId}`;
}

function getSessionKey(chat, requester) {
    return `${chat}:${requester}`;
}

export function cacheMessage(message) {
    const chat = message.key?.remoteJid;
    const messageId = message.key?.id;

    if (!chat || !messageId || !message.message) return;

    const key = getCacheKey(chat, messageId);

    // Never overwrite an entry: a re-delivered message must not clear the
    // "deleted" flag of a message that was already revoked.
    if (messageCache.has(key)) return;

    const sender = getSenderJid(message);

    messageCache.set(key, {
        message,
        chat,
        messageId,
        sender,
        senderName: message.pushName || sender,
        // A view-once text must not be readable in the .recover list.
        preview: isViewOnceMessage(message.message)
            ? "[View once]"
            : getMessagePreview(message.message),
        deleted: false,
        deletedAt: null
    });

    // Keep only the latest cached messages.
    if (messageCache.size > MAX_CACHED_MESSAGES) {
        const oldestKey = messageCache.keys().next().value;
        messageCache.delete(oldestKey);
    }
}

export function markMessageDeleted(chat, messageId) {
    if (!chat || !messageId) return false;

    const key = getCacheKey(chat, messageId);
    const saved = messageCache.get(key);

    if (!saved || saved.deleted) return false;

    saved.deleted = true;
    saved.deletedAt = Date.now();

    console.log(
        "🎀 POOKIE: Deleted message saved:",
        messageId,
        "Sender:",
        saved.sender
    );

    return true;
}

export function getDeletedUsers(chat) {
    const users = new Map();

    for (const saved of messageCache.values()) {
        if (!saved.deleted || saved.chat !== chat) continue;

        const sender = saved.sender;

        if (!sender) continue;

        const existing = users.get(sender);

        if (!existing) {
            users.set(sender, {
                jid: sender,
                name: saved.senderName || sender,
                count: 1,
                latestDeletion: saved.deletedAt
            });
        } else {
            existing.count++;

            if (saved.deletedAt > existing.latestDeletion) {
                existing.latestDeletion = saved.deletedAt;
                existing.name = saved.senderName || sender;
            }
        }
    }

    return [...users.values()]
        .sort((a, b) => b.latestDeletion - a.latestDeletion)
        .slice(0, MAX_USERS_DISPLAYED);
}

export function getDeletedMessagesByUser(chat, userJid) {
    return [...messageCache.values()]
        .filter(saved =>
            saved.deleted &&
            saved.chat === chat &&
            saved.sender === userJid
        )
        .sort((a, b) => b.deletedAt - a.deletedAt)
        .slice(0, MAX_MESSAGES_PER_USER);
}

function sweepExpiredSessions() {
    const now = Date.now();

    for (const [key, session] of recoverySessions) {
        if (session.expiresAt <= now) {
            recoverySessions.delete(key);
        }
    }
}

export function setRecoverySession(chat, requester, session) {
    sweepExpiredSessions();

    recoverySessions.set(getSessionKey(chat, requester), {
        ...session,
        expiresAt: Date.now() + SESSION_TIMEOUT
    });
}

// A session used to live forever, so a plain "1" typed hours after .recover
// was still treated as a menu choice.
export function getRecoverySession(chat, requester) {
    const key = getSessionKey(chat, requester);
    const session = recoverySessions.get(key);

    if (!session) return undefined;

    if (session.expiresAt <= Date.now()) {
        recoverySessions.delete(key);
        return undefined;
    }

    return session;
}

export function clearRecoverySession(chat, requester) {
    recoverySessions.delete(
        getSessionKey(chat, requester)
    );
}
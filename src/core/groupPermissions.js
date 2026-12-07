
import {
    findParticipant,
    getBotJids,
    isAdminParticipant
} from "../utils/jid.js";

import { messages } from "../utils/messages.js";

// Group metadata is a network request. Admin checks used to fetch it again for
// every single message (anti-spam) which risks WhatsApp rate limits.
const CACHE_TTL = 30 * 1000;
const MAX_CACHED_GROUPS = 200;

const metadataCache = new Map();

export function invalidateGroupInfo(jid) {
    metadataCache.delete(jid);
}

export async function getGroupInfo(sock, jid, { fresh = false } = {}) {
    if (!jid?.endsWith("@g.us")) {
        throw new Error(messages.errors.groupOnly);
    }

    const cached = metadataCache.get(jid);

    if (!fresh && cached && cached.expiresAt > Date.now()) {
        return cached.metadata;
    }

    const metadata = await sock.groupMetadata(jid);

    metadataCache.delete(jid);

    metadataCache.set(jid, {
        metadata,
        expiresAt: Date.now() + CACHE_TTL
    });

    if (metadataCache.size > MAX_CACHED_GROUPS) {
        metadataCache.delete(metadataCache.keys().next().value);
    }

    return metadata;
}

/**
 * @param senders one JID or a list of JIDs (e.g. key.participant and
 *                key.participantAlt, which hold the LID and the phone number).
 */
export async function isGroupAdmin(sock, jid, senders) {
    const metadata = await getGroupInfo(sock, jid);

    return [senders]
        .flat()
        .filter(Boolean)
        .some(sender => isAdminParticipant(findParticipant(metadata, sender)));
}

export async function isBotAdmin(sock, jid) {
    const metadata = await getGroupInfo(sock, jid);

    return getBotJids(sock).some(botJid =>
        isAdminParticipant(findParticipant(metadata, botJid))
    );
}

export async function canManageGroup(sock, message) {
    const jid = message.key.remoteJid;

    if (!jid?.endsWith("@g.us")) return false;
    if (message.key.fromMe) return true;

    return await isGroupAdmin(sock, jid, [
        message.key.participant,
        message.key.participantAlt
    ]);
}

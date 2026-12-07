import { jidNormalizedUser } from "@whiskeysockets/baileys";

/** "923001234567:12@s.whatsapp.net" -> "923001234567@s.whatsapp.net" */
export function normalizeJid(jid) {
    if (!jid || typeof jid !== "string") return "";

    try {
        return jidNormalizedUser(jid);
    } catch {
        return "";
    }
}

/** "923001234567:12@s.whatsapp.net" -> "923001234567" */
export function jidNumber(jid) {
    return jid?.split("@")[0]?.split(":")[0] || "";
}

export function getBotJids(sock) {
    return [sock.user?.id, sock.user?.lid]
        .map(normalizeJid)
        .filter(Boolean);
}

export function isBotJid(sock, jid) {
    const target = normalizeJid(jid);

    return Boolean(target) && getBotJids(sock).includes(target);
}

/**
 * Finds a group participant by any of its identities.
 * In Baileys 7 a participant can be addressed by phone number (id/phoneNumber)
 * or by LID (id/lid) depending on the group, so all of them are checked.
 */
export function findParticipant(metadata, jid) {
    const target = normalizeJid(jid);

    if (!target) return undefined;

    return metadata.participants.find(participant =>
        [participant.id, participant.lid, participant.phoneNumber]
            .some(candidate => normalizeJid(candidate) === target)
    );
}

export function isAdminParticipant(participant) {
    return participant?.admin === "admin" ||
           participant?.admin === "superadmin";
}

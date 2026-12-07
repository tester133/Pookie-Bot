
import {
    canManageGroup,
    isBotAdmin
} from "../../core/groupPermissions.js";

import { design } from "../../utils/designs.js";
import { messages } from "../../utils/messages.js";
import { getContextInfo } from "../../utils/messageUtils.js";
import { isBotJid, jidNumber } from "../../utils/jid.js";

export const delCommand = {
    name: "del",
    description: "Delete a replied message (admins only)",
    role: "user",

    async execute(sock, message) {
        const chat = message.key.remoteJid;

        // This command is for groups only.
        if (!chat.endsWith("@g.us")) {
            await sock.sendMessage(chat, {
                text: messages.errors.groupOnly
            });
            return;
        }

        // SECURITY FIX: there was no permission check here, so ANY member
        // could make POOKIE delete anybody's messages.
        if (!await canManageGroup(sock, message)) {
            await sock.sendMessage(chat, {
                text: design("ACCESS DENIED", [
                    "❌ Only group admins can use this command."
                ])
            });
            return;
        }

        const contextInfo = getContextInfo(message);

        const quotedId = contextInfo.stanzaId;
        const quotedParticipant = contextInfo.participant;

        if (!quotedId || !quotedParticipant) {
            await sock.sendMessage(chat, {
                text: design("DELETE MESSAGE", [
                    "⚠️ Please reply to the message you want to delete."
                ])
            });
            return;
        }

        if (!await isBotAdmin(sock, chat)) {
            await sock.sendMessage(chat, {
                text: "❌ POOKIE must be a group admin to delete messages."
            });
            return;
        }

        const targetKey = {
            remoteJid: chat,
            fromMe: isBotJid(sock, quotedParticipant),
            id: quotedId,
            participant: quotedParticipant
        };

        // Delete the original message for everyone.
        await sock.sendMessage(chat, { delete: targetKey });

        const requester =
            message.key.participant || sock.user?.lid || sock.user?.id;

        await sock.sendMessage(chat, {
            text: design("MESSAGE DELETED", [
                "🗑️ Message deleted successfully.",
                `👤 Requested by: @${jidNumber(requester)}`
            ]),
            mentions: requester ? [requester] : []
        });
    }
};

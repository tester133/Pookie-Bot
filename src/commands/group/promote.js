import {
    canManageGroup,
    getGroupInfo,
    invalidateGroupInfo,
    isBotAdmin
} from "../../core/groupPermissions.js";

import { design } from "../../utils/designs.js";
import { messages } from "../../utils/messages.js";
import { getTargetJid } from "../../utils/messageUtils.js";
import { findParticipant, jidNumber } from "../../utils/jid.js";

export const promoteCommand = {
    name: "promote",
    description: "Promote a member to admin",
    role: "user",

    async execute(sock, message) {
        const jid = message.key.remoteJid;

        if (!jid.endsWith("@g.us")) {
            return sock.sendMessage(jid, {
                text: messages.errors.groupOnly
            });
        }

        if (!await canManageGroup(sock, message)) {
            return sock.sendMessage(jid, {
                text: design("ACCESS DENIED", [
                    "❌ Only group admins can use this command."
                ])
            });
        }

        if (!await isBotAdmin(sock, jid)) {
            return sock.sendMessage(jid, {
                text: design("PERMISSION ERROR", [
                    "❌ POOKIE must be a group admin."
                ])
            });
        }

        const target = getTargetJid(message, { allowReply: false });

        if (!target) {
            return sock.sendMessage(jid, {
                text: design("INVALID TARGET", [
                    "⚠️ Please mention a group member.",
                    "",
                    "Usage: .promote @user"
                ])
            });
        }

        const group = await getGroupInfo(sock, jid, { fresh: true });
        const member = findParticipant(group, target);

        if (!member) {
            return sock.sendMessage(jid, {
                text: "❌ Member not found in this group."
            });
        }

        if (member.admin) {
            return sock.sendMessage(jid, {
                text: "⚠️ This member is already an admin."
            });
        }

        const [result] = await sock.groupParticipantsUpdate(
            jid,
            [member.id],
            "promote"
        );

        invalidateGroupInfo(jid);

        // WhatsApp refusals are returned as a status, they do not throw.
        if (String(result?.status) !== "200") {
            return sock.sendMessage(jid, {
                text: "❌ WhatsApp refused the request (" +
                    (result?.status ?? "unknown") + ")."
            });
        }

        await sock.sendMessage(jid, {
            text: design("MEMBER PROMOTED", [
                `👤 Member: @${jidNumber(member.id)}`,
                "👑 Status: Group Admin",
                "✅ Successfully promoted."
            ]),
            mentions: [member.id]
        });
    }
};

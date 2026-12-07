import {
    canManageGroup,
    getGroupInfo,
    invalidateGroupInfo,
    isBotAdmin
} from "../../core/groupPermissions.js";

import { design } from "../../utils/designs.js";
import { messages } from "../../utils/messages.js";
import { getTargetJid } from "../../utils/messageUtils.js";
import { findParticipant, isBotJid, jidNumber } from "../../utils/jid.js";

export const kickCommand = {
    name: "kick",
    description: "Remove a group member",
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

        // Kicking is destructive, so it stays mention-only (no reply target).
        const target = getTargetJid(message, { allowReply: false });

        if (!target) {
            return sock.sendMessage(jid, {
                text: design("INVALID TARGET", [
                    "⚠️ Please mention the member you want to remove.",
                    "",
                    "Usage: .kick @user"
                ])
            });
        }

        const group = await getGroupInfo(sock, jid, { fresh: true });
        const member = findParticipant(group, target);

        if (!member) {
            return sock.sendMessage(jid, {
                text: "❌ This user is not a member of this group."
            });
        }

        // The old check compared against "number:device@..." and never matched.
        if (isBotJid(sock, member.id) || isBotJid(sock, target)) {
            return sock.sendMessage(jid, {
                text: "❌ POOKIE cannot remove itself."
            });
        }

        if (member.admin === "superadmin") {
            return sock.sendMessage(jid, {
                text: "❌ The group creator cannot be removed."
            });
        }

        const [result] = await sock.groupParticipantsUpdate(
            jid,
            [member.id],
            "remove"
        );

        invalidateGroupInfo(jid);

        // groupParticipantsUpdate does not throw when WhatsApp refuses; it
        // returns a status. "Successfully removed" used to be sent regardless.
        if (String(result?.status) !== "200") {
            return sock.sendMessage(jid, {
                text: design("REMOVAL FAILED", [
                    `👤 Member: @${jidNumber(member.id)}`,
                    `❌ WhatsApp refused the request (${result?.status ?? "unknown"}).`
                ]),
                mentions: [member.id]
            });
        }

        await sock.sendMessage(jid, {
            text: design("MEMBER REMOVED", [
                `👤 Member: @${jidNumber(member.id)}`,
                "✅ Successfully removed from the group."
            ]),
            mentions: [member.id]
        });
    }
};

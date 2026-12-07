
import {
    canManageGroup,
    getGroupInfo,
    isBotAdmin
} from "../../core/groupPermissions.js";

import {
    getWarningCount,
    clearWarnings
} from "../../database/settings.js";

import { design } from "../../utils/designs.js";
import { getTargetJid } from "../../utils/messageUtils.js";
import { findParticipant, jidNumber } from "../../utils/jid.js";

export const resetwarnCommand = {
    name: "resetwarn",
    description: "Reset a member's warnings",
    role: "user",

    async execute(sock, message) {
        const jid = message.key.remoteJid;

        if (!jid?.endsWith("@g.us")) {
            await sock.sendMessage(jid, {
                text: "❌ This command can only be used in groups."
            });
            return;
        }

        // POOKIE must be a group admin.
        if (!await isBotAdmin(sock, jid)) {
            await sock.sendMessage(jid, {
                text: "❌ POOKIE must be a group admin to reset warnings."
            }, { quoted: message });
            return;
        }

        // Only admins of this group can reset warnings.
        if (!await canManageGroup(sock, message)) {
            await sock.sendMessage(jid, {
                text: "❌ Only group admins can reset warnings."
            }, { quoted: message });
            return;
        }

        const target = getTargetJid(message);

        if (!target) {
            await sock.sendMessage(jid, {
                text: design("RESET WARNINGS", [
                    "⚠️ Please mention or reply to a group member.",
                    "",
                    "Usage:",
                    "➤ .resetwarn @user",
                    "➤ Reply to a message with .resetwarn"
                ])
            });
            return;
        }

        const metadata = await getGroupInfo(sock, jid, { fresh: true });
        const member = findParticipant(metadata, target);

        if (!member) {
            await sock.sendMessage(jid, {
                text: "❌ This user is not a member of this group."
            });
            return;
        }

        const warnings = getWarningCount(jid, member.id);

        if (warnings === 0) {
            await sock.sendMessage(jid, {
                text: "ℹ️ This member has no active warnings."
            });
            return;
        }

        clearWarnings(jid, member.id);

        await sock.sendMessage(jid, {
            text: design("WARNINGS RESET", [
                `👤 Member: @${jidNumber(member.id)}`,
                `📊 Previous Warnings: ${warnings}/3`,
                "✅ Warning count has been reset to 0/3."
            ]),
            mentions: [member.id]
        });
    }
};

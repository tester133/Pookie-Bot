import {
    canManageGroup,
    getGroupInfo,
    invalidateGroupInfo,
    isBotAdmin
} from "../../core/groupPermissions.js";

import {
    addWarning,
    clearWarnings
} from "../../database/settings.js";

import { design } from "../../utils/designs.js";
import { getTargetJid } from "../../utils/messageUtils.js";

import {
    findParticipant,
    isAdminParticipant,
    isBotJid,
    jidNumber,
    normalizeJid
} from "../../utils/jid.js";

export const warnCommand = {
    name: "warn",
    description: "Warn a group member",
    role: "user",

    async execute(sock, message, args) {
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
                text: "❌ POOKIE must be a group admin to use the warning system."
            }, { quoted: message });

            return;
        }

        // Only admins of this group can issue warnings.
        if (!await canManageGroup(sock, message)) {
            await sock.sendMessage(jid, {
                text: "❌ Only group admins can issue warnings."
            }, { quoted: message });

            return;
        }

        const target = getTargetJid(message);

        if (!target) {
            await sock.sendMessage(jid, {
                text: design("WARN MEMBER", [
                    "⚠️ Please mention or reply to a group member.",
                    "",
                    "Usage:",
                    "➤ .warn @user",
                    "➤ Reply to a message with .warn"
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

        // Prevent POOKIE from warning itself.
        if (isBotJid(sock, member.id) || isBotJid(sock, target)) {
            await sock.sendMessage(jid, {
                text: "❌ POOKIE cannot warn itself."
            });
            return;
        }

        // Prevent admins from warning themselves.
        const senderIds = [
            message.key.participant,
            message.key.participantAlt
        ].map(normalizeJid);

        // NOTE: do NOT check message.key.fromMe here. The bot runs on the
        // owner's own account, so the owner's messages are always fromMe and
        // would be blocked from warning anyone. POOKIE itself is already
        // excluded above with isBotJid().
        if (senderIds.includes(normalizeJid(member.id))) {
            await sock.sendMessage(jid, {
                text: "❌ You cannot issue a warning to yourself."
            });
            return;
        }

        // Group admins cannot receive warnings.
        if (isAdminParticipant(member)) {
            await sock.sendMessage(jid, {
                text: "❌ Group admins cannot be warned."
            });
            return;
        }

        const reason = args
            .filter(arg => !arg.startsWith("@"))
            .join(" ")
            .trim();

        // Warnings are stored under the member's group ID, so a user warned
        // through a mention (phone number) and through a reply (LID) is still
        // the same person.
        const warnings = addWarning(jid, member.id);
        const tag = `@${jidNumber(member.id)}`;

        // Third warning: automatically remove the member.
        if (warnings >= 3) {
            let removed = false;

            try {
                const [result] = await sock.groupParticipantsUpdate(
                    jid,
                    [member.id],
                    "remove"
                );

                removed = String(result?.status) === "200";
            } catch (error) {
                console.error("Warning removal error:", error);
            }

            invalidateGroupInfo(jid);

            if (removed) {
                clearWarnings(jid, member.id);

                await sock.sendMessage(jid, {
                    text: design("MEMBER REMOVED", [
                        `👤 Member: ${tag}`,
                        "⚠️ Warning limit reached: 3/3",
                        "🚫 Automatically removed from the group.",
                        reason ? `📝 Reason: ${reason}` : ""
                    ].filter(Boolean)),
                    mentions: [member.id]
                });
            } else {
                // Warnings stay at 3/3 so the next .warn tries the removal again.
                await sock.sendMessage(jid, {
                    text: design("REMOVAL FAILED", [
                        `👤 Member: ${tag}`,
                        "⚠️ Warning limit reached: 3/3",
                        "❌ POOKIE could not remove this member.",
                        "Please check POOKIE's group permissions."
                    ]),
                    mentions: [member.id]
                });
            }

            return;
        }

        // First and second warnings.
        await sock.sendMessage(jid, {
            text: design("MEMBER WARNING", [
                `👤 Member: ${tag}`,
                `⚠️ Warning: ${warnings}/3`,
                reason ? `📝 Reason: ${reason}` : "",
                "",
                warnings === 2
                    ? "🚨 One more warning will result in removal."
                    : "Please follow the group rules."
            ].filter(Boolean)),
            mentions: [member.id]
        });
    }
};
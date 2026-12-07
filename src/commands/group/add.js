
import {
    canManageGroup,
    invalidateGroupInfo,
    isBotAdmin
} from "../../core/groupPermissions.js";

import { config } from "../../../config.js";
import { design } from "../../utils/designs.js";
import { getContextInfo } from "../../utils/messageUtils.js";
import { jidNumber } from "../../utils/jid.js";

export const addCommand = {
    name: "add",
    description: "Add a member to the group",
    role: "user",

    async execute(sock, message, args) {
        const chat = message.key.remoteJid;
        if (!chat?.endsWith("@g.us")) {
            await sock.sendMessage(chat, {
                text: "❌ This command can only be used in groups."
            });
            return;
        }

        if (!await isBotAdmin(sock, chat)) {
            await sock.sendMessage(chat, {
                text: "❌ POOKIE must be a group admin to add members."
            }, { quoted: message });
            return;
        }

        if (!await canManageGroup(sock, message)) {
            await sock.sendMessage(chat, {
                text: "❌ Only group admins can add members."
            }, { quoted: message });
            return;
        }

        const mentionedJid = getContextInfo(message).mentionedJid?.[0];

        let target;

        if (mentionedJid) {
            target = mentionedJid;
        } else {
            let number = args[0]?.replace(/\D/g, "");

            // Local format (03001234567) -> international (923001234567).
            if (number?.startsWith("0")) {
                number = config.defaultCountryCode + number.replace(/^0+/, "");
            }

            if (!number || number.length < 8 || number.length > 15) {
                await sock.sendMessage(chat, {
                    text: design("ADD MEMBER", [
                        "⚠️ Please mention a member or provide a valid phone number.",
                        "",
                        "Usage:",
                        "➤ .add @user",
                        "➤ .add 923001234567"
                    ])
                }, { quoted: message });
                return;
            }

            target = `${number}@s.whatsapp.net`;
        }

        try {
            const results = await sock.groupParticipantsUpdate(
                chat,
                [target],
                "add"
            );

            invalidateGroupInfo(chat);

            const result = results?.[0];
            const status = Number(result?.status);

            if (status === 200 || status === 201) {
                await sock.sendMessage(chat, {
                    text: design("MEMBER ADDED", [
                        `👤 Member: @${jidNumber(target)}`,
                        "✅ Member added successfully."
                    ]),
                    mentions: [target]
                });
                return;
            }

            if (status === 409) {
                await sock.sendMessage(chat, {
                    text: "ℹ️ This member is already in the group."
                });
                return;
            }

            if (status === 403) {
                await sock.sendMessage(chat, {
                    text: design("INVITE REQUIRED", [
                        "⚠️ WhatsApp did not allow direct addition.",
                        "🔗 The member may need to join using a group invite link.",
                        "",
                        "Please share the group invite link manually."
                    ])
                });
                return;
            }

            if (status === 408) {
                await sock.sendMessage(chat, {
                    text: "❌ This phone number may not have a WhatsApp account."
                });
                return;
            }

            await sock.sendMessage(chat, {
                text: `❌ Could not add this member. WhatsApp response: ${status || "Unknown"}`
            });

        } catch (error) {
            console.error("POOKIE Add Member Error:", error);

            await sock.sendMessage(chat, {
                text: "❌ An error occurred while adding this member."
            });
        }
    }
};

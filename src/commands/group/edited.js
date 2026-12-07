
import {
    getPreviousVersion,
    getPreviousVersionText
} from "../../core/messageEdits.js";

import { getContextInfo } from "../../utils/messageUtils.js";
import { jidNumber } from "../../utils/jid.js";

export const editedCommand = {
    name: "edited",
    description: "Show the previous version of an edited message",
    role: "user",

    async execute(sock, message) {
        const chat = message.key.remoteJid;

        const quotedId = getContextInfo(message).stanzaId;

        if (!quotedId) {
            await sock.sendMessage(chat, {
                text: [
                    "╭━━━━〔 EDIT HISTORY 〕━━━━╮",
                    "",
                    "⚠️ Please reply to an edited message.",
                    "",
                    "Then send .edited",
                    "",
                    "╰━━━━━━━━━━━━━━━━━━━━╯"
                ].join("\n")
            }, { quoted: message });

            return;
        }

        const previous = getPreviousVersion(chat, quotedId);

        if (!previous) {
            await sock.sendMessage(chat, {
                text: [
                    "╭━━━━〔 EDIT HISTORY 〕━━━━╮",
                    "",
                    "❌ Previous version not found.",
                    "",
                    "Possible reasons:",
                    "• POOKIE was offline when the original message arrived.",
                    "• The message was edited before POOKIE cached it.",
                    "• The message is no longer in cache.",
                    "",
                    "╰━━━━━━━━━━━━━━━━━━━━╯"
                ].join("\n")
            }, { quoted: message });

            return;
        }

        const previousText = getPreviousVersionText(
            previous.previousMessage
        );

        const sender = previous.sender;

        const senderTag = sender
            ? `@${jidNumber(sender)}`
            : "Unknown";

        await sock.sendMessage(chat, {
            text: [
                "╭━━━━〔 EDIT HISTORY 〕━━━━╮",
                "",
                "📝 Previous Message:",
                "",
                previousText,
                "",
                "👤 Original Sender: " + senderTag,
                "",
                "╰━━━━━━━━━━━━━━━━━━━━╯"
            ].join("\n"),
            mentions: sender ? [sender] : []
        }, { quoted: message });
    }
};
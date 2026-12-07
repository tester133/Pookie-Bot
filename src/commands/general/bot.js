
import {
    isBotEnabled,
    setBotEnabled
} from "../../database/settings.js";

export const botCommand = {
    name: "bot",
    description: "Enable or disable POOKIE in this chat",
    role: "owner",

    async execute(sock, message, args) {
        const chat = message.key.remoteJid;
        const action = args[0]?.toLowerCase();

        if (!["on", "off"].includes(action)) {
            const status = isBotEnabled(chat) ? "ON" : "OFF";

            await sock.sendMessage(chat, {
                text: [
                    "╭━━━━〔 BOT SETTINGS 〕━━━━╮",
                    "",
                    `🤖 Current Status: ${status}`,
                    "",
                    "📝 Usage:",
                    "➤ .bot on",
                    "➤ .bot off",
                    "",
                    "╰━━━━━━━━━━━━━━━━━━━━╯"
                ].join("\n")
            }, { quoted: message });

            return;
        }

        const enabled = action === "on";

        if (isBotEnabled(chat) === enabled) {
            await sock.sendMessage(chat, {
                text: enabled
                    ? "✅ POOKIE is already enabled in this chat."
                    : "⚠️ POOKIE is already disabled in this chat."
            }, { quoted: message });

            return;
        }

        setBotEnabled(chat, enabled);

        await sock.sendMessage(chat, {
            text: enabled
                ? [
                    "╭━━━━〔 POOKIE ENABLED 〕━━━━╮",
                    "",
                    "✅ POOKIE is now active in this chat.",
                    "🎀 All features are enabled.",
                    "",
                    "╰━━━━━━━━━━━━━━━━━━━━╯"
                ].join("\n")
                : [
                    "╭━━━━〔 POOKIE DISABLED 〕━━━━╮",
                    "",
                    "🔕 POOKIE is now disabled in this chat.",
                    "⚠️ Commands and automatic features are paused.",
                    "",
                    "╰━━━━━━━━━━━━━━━━━━━━╯"
                ].join("\n")
        }, { quoted: message });
    }
};
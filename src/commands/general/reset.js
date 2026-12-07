
import { resetChatSettings } from "../../database/settings.js";
import { design } from "../../utils/designs.js";

export const resetCommand = {
    name: "reset",
    description: "Reset all POOKIE settings in this chat",
    role: "owner",

    async execute(sock, message) {
        const chat = message.key.remoteJid;

        resetChatSettings(chat);

        await sock.sendMessage(chat, {
            text: design("SETTINGS RESET", [
                "✅ All settings have been reset successfully.",
                "",
                "🤖 Bot Status: OFF",
                "🔗 Anti-Link: OFF",
                "🎀 Welcome: OFF",
                "🛡️ Antispam: OFF",
                "⚠️ Warnings: Cleared",
                "",
                "📋 All settings are now at their defaults."
            ])
        }, { quoted: message });
    }
};
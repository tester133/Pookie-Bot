
import { design } from "../../utils/designs.js";
import { config } from "../../../config.js";

export const menuCommand = {
    name: "menu",
    description: "Display command menu",
    role: "user",

    async execute(sock, message) {
        const menu = design("MENU", [
            `🤖 Bot: ${config.botName}`,
            `📦 Version: ${config.version}`,
            "",
            "╭─〔 GENERAL 〕",
            `│ ⚡ ${config.prefix}ping`,
            `│ 🤖 ${config.prefix}alive`,
            `│ 👑 ${config.prefix}owner`,
            `│ 📋 ${config.prefix}menu`,
            `│ 🔛 ${config.prefix}bot on/off`,
            `│ ♻️ ${config.prefix}reset`,
            "╰━━━━━━━━━━━━",
            "",
            "╭─〔 GROUP 〕",
            `│ 📊 ${config.prefix}groupinfo`,
            `│ 👥 ${config.prefix}admins`,
            `│ 📢 ${config.prefix}tagall`,
            `│ 🔕 ${config.prefix}hidetag`,
            `│ 🚪 ${config.prefix}kick`,
            `│ ➕ ${config.prefix}add`,
            `│ ⬆️ ${config.prefix}promote`,
            `│ ⬇️ ${config.prefix}demote`,
            `│ ⚠️ ${config.prefix}warn`,
            `│ 🔄 ${config.prefix}resetwarn`,
            `│ 🔗 ${config.prefix}antilink`,
            `│ 🎀 ${config.prefix}welcome`,
            `│ 🛡️ ${config.prefix}antispam`,
            `│ 🗑️ ${config.prefix}del`,
            `│ ♻️ ${config.prefix}recover`,
            `│ 📝 ${config.prefix}edited`,
            "╰━━━━━━━━━━━━",
            "",
            "╭─〔 TOOLS 〕",
            `│ 🖼️ ${config.prefix}vv`,
            `│ 🎨 ${config.prefix}sticker`,
            `│ ✨ ${config.prefix}enhance`,
            `│ 📝 ${config.prefix}ocr`,
            `│ 🗣️ ${config.prefix}tts`,
            `│ 🔗 ${config.prefix}shorturl`,
            `│ 👤 ${config.prefix}getpp`,
            `│ 🏘️ ${config.prefix}groupdp`,
            "╰━━━━━━━━━━━━",
            "",
            "╭─〔 DOWNLOADERS 〕",
            `│ 🎬 ${config.prefix}video`,
            `│ 🎵 ${config.prefix}audio`,
            `│ 🖼️ ${config.prefix}img`,
            "╰━━━━━━━━━━━━"
        ]);

        await sock.sendMessage(message.key.remoteJid, {
            text: menu
        });
    }
};

import { design } from "../../utils/designs.js";
import { config } from "../../../config.js";

export const aliveCommand = {
    name: "alive",
    description: "Check bot status",
    role: "user",

    async execute(sock, message) {
        await sock.sendMessage(message.key.remoteJid, {
            text: design("BOT STATUS", [
                `Name: ${config.botName}`,
                `Version: ${config.version}`,
                "Status: Online"
            ])
        });
    }
};
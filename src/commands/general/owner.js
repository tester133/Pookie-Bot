
import { design } from "../../utils/designs.js";
import { config } from "../../../config.js";
import { jidNumber } from "../../utils/jid.js";

export const ownerCommand = {
    name: "owner",
    description: "Display bot owner information",
    role: "user",

    async execute(sock, message) {
        const number = jidNumber(sock.user?.id);

        await sock.sendMessage(message.key.remoteJid, {
            text: design("OWNER", [
                `Bot: ${config.botName}`,
                `Owner: ${config.ownerName}`,
                `Contact: ${number ? `+${number}` : "Unavailable"}`
            ])
        });
    }
};

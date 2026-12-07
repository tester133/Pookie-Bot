
import { design } from "../../utils/designs.js";

export const pingCommand = {
    name: "ping",
    description: "Check bot response speed",
    role: "user",

    async execute(sock, message) {
        const chat = message.key.remoteJid;

        // The old version measured the time BEFORE sending, so it always
        // showed ~0 ms. Now the real send round-trip is measured.
        const start = Date.now();

        const sent = await sock.sendMessage(chat, {
            text: design("PING", ["Status: Pinging..."])
        }, { quoted: message });

        const text = design("PING", [
            "Status: Pong!",
            `Response: ${Date.now() - start} ms`
        ]);

        try {
            await sock.sendMessage(chat, { text, edit: sent.key });
        } catch {
            await sock.sendMessage(chat, { text });
        }
    }
};

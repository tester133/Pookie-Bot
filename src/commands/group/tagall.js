
import { canManageGroup, getGroupInfo } from "../../core/groupPermissions.js";
import { design } from "../../utils/designs.js";
import { messages } from "../../utils/messages.js";

export const tagallCommand = {
    name: "tagall",
    description: "Mention all group members (admins only)",
    role: "user",

    async execute(sock, message, args) {
        const jid = message.key.remoteJid;

        if (!jid.endsWith("@g.us")) {
            return sock.sendMessage(jid, {
                text: messages.errors.groupOnly
            });
        }

        // Without this check any member could ping the whole group.
        if (!await canManageGroup(sock, message)) {
            return sock.sendMessage(jid, {
                text: design("ACCESS DENIED", [
                    "❌ Only group admins can use this command."
                ])
            });
        }

        const group = await getGroupInfo(sock, jid, { fresh: true });
        const members = group.participants;

        const text = [
            "🎀 POOKIE TAG ALL",
            "",
            args.join(" ") || "Attention everyone!",
            "",
            ...members.map(p => `♡ @${p.id.split("@")[0]}`)
        ].join("\n");

        await sock.sendMessage(jid, {
            text,
            mentions: members.map(p => p.id)
        });
    }
};

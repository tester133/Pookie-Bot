
import { canManageGroup, getGroupInfo } from "../../core/groupPermissions.js";
import { design, hideTagDesign } from "../../utils/designs.js";
import { messages } from "../../utils/messages.js";

export const hidetagCommand = {
    name: "hidetag",
    description: "Mention all group members without listing them (admins only)",
    role: "user",

    async execute(sock, message, args) {
        const jid = message.key.remoteJid;

        if (!jid.endsWith("@g.us")) {
            return sock.sendMessage(jid, {
                text: messages.errors.groupOnly
            });
        }

        if (!await canManageGroup(sock, message)) {
            return sock.sendMessage(jid, {
                text: design("ACCESS DENIED", [
                    "❌ Only group admins can use this command."
                ])
            });
        }

        const group = await getGroupInfo(sock, jid, { fresh: true });

        await sock.sendMessage(jid, {
            text: hideTagDesign(args.join(" ")),
            mentions: group.participants.map(p => p.id)
        });
    }
};

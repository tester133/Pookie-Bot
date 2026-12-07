
import { getGroupInfo } from "../../core/groupPermissions.js";
import { messages } from "../../utils/messages.js";
import { isAdminParticipant } from "../../utils/jid.js";

export const adminsCommand = {
    name: "admins",
    description: "Show group admins",
    role: "user",

    async execute(sock, message) {
        const jid = message.key.remoteJid;

        if (!jid.endsWith("@g.us")) {
            return sock.sendMessage(jid, {
                text: messages.errors.groupOnly
            });
        }

        const group = await getGroupInfo(sock, jid);

        const admins = group.participants.filter(isAdminParticipant);

        const list = admins.map(
            (p, i) => `${i + 1}. @${p.id.split("@")[0]}`
        ).join("\n");

        await sock.sendMessage(jid, {
            text: `👑 GROUP ADMINS\n\n${list || messages.general.noAdmins}`,
            mentions: admins.map(p => p.id)
        });
    }
};

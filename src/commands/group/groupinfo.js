
import { getGroupInfo } from "../../core/groupPermissions.js";
import { groupInfoDesign } from "../../utils/designs.js";
import { messages } from "../../utils/messages.js";
import { isAdminParticipant } from "../../utils/jid.js";

export const groupinfoCommand = {
    name: "groupinfo",
    description: "Show group information",
    role: "user",

    async execute(sock, message) {
        const jid = message.key.remoteJid;

        if (!jid.endsWith("@g.us")) {
            return sock.sendMessage(jid, {
                text: messages.errors.groupOnly
            });
        }

        const group = await getGroupInfo(sock, jid);

        const admins = group.participants.filter(isAdminParticipant).length;

        await sock.sendMessage(jid, {
            text: groupInfoDesign(group, admins)
        });
    }
};

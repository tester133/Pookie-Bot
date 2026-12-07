
import { canManageGroup } from "../../core/groupPermissions.js";
import {
    getGroupSettings,
    updateGroupSetting
} from "../../database/settings.js";
import { design } from "../../utils/designs.js";
import { messages } from "../../utils/messages.js";

// .antilink, .antispam and .welcome were three identical files.
export function createToggleCommand({
    name,
    description,
    settingKey,
    title,
    icon
}) {
    return {
        name,
        description,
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

            const action = args[0]?.toLowerCase();

            if (!["on", "off"].includes(action)) {
                const current = getGroupSettings(jid)[settingKey] === true
                    ? "ON"
                    : "OFF";

                return sock.sendMessage(jid, {
                    text: design(`${title} SETTINGS`, [
                        `${icon} Current: ${current}`,
                        "",
                        "⚙️ Usage:",
                        `.${name} on`,
                        `.${name} off`
                    ])
                });
            }

            updateGroupSetting(jid, settingKey, action === "on");

            await sock.sendMessage(jid, {
                text: design(`${title} UPDATED`, [
                    `${icon} ${title}: ${action.toUpperCase()}`,
                    "✅ Group settings saved successfully."
                ])
            });
        }
    };
}

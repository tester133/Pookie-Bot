
import {
    getGroupSettings,
    isBotEnabled
} from "../database/settings.js";

import {
    getGroupInfo,
    invalidateGroupInfo
} from "../core/groupPermissions.js";

export function handleGroupEvents(sock) {
    console.log("🎀 POOKIE Group Events Handler Loaded");

    // Admin/member changes must not be served from the metadata cache.
    sock.ev.on("group-participants.update", ({ id }) => {
        invalidateGroupInfo(id);
    });

    sock.ev.on("groups.update", updates => {
        for (const update of updates) {
            if (update.id) invalidateGroupInfo(update.id);
        }
    });

    sock.ev.on("group-participants.update", async (update) => {
        const { id, participants, action } = update;

        if (action !== "add") return;

        // Automatic features stay paused when POOKIE is disabled.
        if (!isBotEnabled(id)) return;

        const settings = getGroupSettings(id);

        if (settings.welcome !== true) return;

        try {
            const group = await getGroupInfo(sock, id, { fresh: true });

            for (const participant of participants) {
                const memberId = typeof participant === "string"
                    ? participant
                    : participant.id;

                const phone = typeof participant === "object"
                    ? participant.phoneNumber
                    : null;

                const mentionId = phone || memberId;

                await sock.sendMessage(id, {
                    text: [
                        "╭━━━━〔 WELCOME 〕━━━━╮",
                        "",
                        "🎀 Welcome to the group!",
                        "",
                        `👤 Member: @${mentionId.split("@")[0]}`,
                        `🏷️ Group: ${group.subject}`,
                        "",
                        "✨ Enjoy your stay!",
                        "",
                        "╰━━━━━━━━━━━━━━━━━━━━╯"
                    ].join("\n"),
                    mentions: [mentionId]
                });

                console.log("Welcome message sent:", memberId);
            }
        } catch (error) {
            console.error("Welcome System Error:", error);
        }
    });
}

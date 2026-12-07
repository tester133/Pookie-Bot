import { createToggleCommand } from "./toggle.js";

export const antispamCommand = createToggleCommand({
    name: "antispam",
    description: "Enable or disable anti-spam",
    settingKey: "antispam",
    title: "ANTI-SPAM",
    icon: "🛡️"
});

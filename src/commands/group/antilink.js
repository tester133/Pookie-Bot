import { createToggleCommand } from "./toggle.js";

export const antilinkCommand = createToggleCommand({
    name: "antilink",
    description: "Enable or disable anti-link",
    settingKey: "antilink",
    title: "ANTI-LINK",
    icon: "🔗"
});

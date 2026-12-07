import { createToggleCommand } from "./toggle.js";

export const welcomeCommand = createToggleCommand({
    name: "welcome",
    description: "Enable or disable welcome messages",
    settingKey: "welcome",
    title: "WELCOME",
    icon: "🎀"
});

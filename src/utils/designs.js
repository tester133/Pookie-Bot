
export function design(title, lines = []) {
    return [
        `╭━━━━〔 ${title.toUpperCase()} 〕━━━━╮`,
        "",
        ...lines,
        "",
        "╰━━━━━━━━━━━━━━━━━━━━╯"
    ].join("\n");
}

export function error(message) {
    return design("ERROR", [`❌ ${message}`]);
}

export function groupInfoDesign(group, admins) {
    return design("GROUP INFO", [
        `📛 Name: ${group.subject}`,
        `🆔 ID: ${group.id}`,
        `👥 Members: ${group.participants.length}`,
        `👑 Admins: ${admins}`,
        `📝 Description: ${group.desc || "No description"}`
    ]);
}

export function hideTagDesign(message) {
    return design("HIDDEN TAG", [
        message || "Attention everyone!"
    ]);
}

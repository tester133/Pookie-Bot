export function isOwner(message) {
    // Linked WhatsApp account ke apne messages owner ke hain
    return message?.key?.fromMe === true;
}

export function hasPermission(message, requiredRole = "user") {
    if (requiredRole === "owner") {
        return isOwner(message);
    }

    return true;
}

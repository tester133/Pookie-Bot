
const userMessages = new Map();

const TIME_WINDOW = 5000;
const MAX_MESSAGES = 4;
const MAX_REPEATS = 3;
const MAX_SAVED_MESSAGES = 5;

const CLEANUP_INTERVAL = 100;
const INACTIVE_TIMEOUT = 60000;

let messageCounter = 0;

function cleanupInactiveUsers(now) {
    messageCounter++;

    if (messageCounter < CLEANUP_INTERVAL) return;

    messageCounter = 0;

    for (const [key, data] of userMessages.entries()) {
        if (now - data.lastSeen > INACTIVE_TIMEOUT) {
            userMessages.delete(key);
        }
    }
}

export function detectSpam(groupId, sender, text, messageKey) {
    const key = `${groupId}:${sender}`;
    const now = Date.now();

    cleanupInactiveUsers(now);

    const normalizedText = text.trim().toLowerCase();

    if (!normalizedText) {
        return { spam: false, messages: [] };
    }

    let data = userMessages.get(key);

    if (!data || now - data.firstMessage > TIME_WINDOW) {
        data = {
            firstMessage: now,
            lastSeen: now,
            messages: [],
            lastText: "",
            repeats: 0
        };
    }

    data.messages = data.messages.filter(
        item => now - item.timestamp <= TIME_WINDOW
    );

    data.messages.push({
        timestamp: now,
        key: messageKey
    });

    data.lastSeen = now;

    if (normalizedText === data.lastText) {
        data.repeats++;
    } else {
        data.lastText = normalizedText;
        data.repeats = 1;
    }

    if (
        data.messages.length >= MAX_MESSAGES ||
        data.repeats >= MAX_REPEATS
    ) {
        const spamMessages = data.messages
            .slice(-MAX_SAVED_MESSAGES)
            .map(item => item.key);

        userMessages.delete(key);

        return {
            spam: true,
            messages: spamMessages
        };
    }

    userMessages.set(key, data);

    return {
        spam: false,
        messages: []
    };
}

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));

const databasePath = path.join(
    currentDirectory,
    "groups.json"
);

const temporaryPath = `${databasePath}.${process.pid}.tmp`;

// groups.json is read for every incoming message, so it is cached in memory
// and only re-read when the file actually changes on disk.
let cache = null;

function quarantineCorruptDatabase(reason) {
    const backupPath = `${databasePath}.corrupt-${Date.now()}`;

    console.error(
        `POOKIE database problem (${reason}). ` +
        `Saving the broken file as ${path.basename(backupPath)} and starting empty.`
    );

    try {
        fs.renameSync(databasePath, backupPath);
    } catch (error) {
        console.error("Could not move the broken database:", error.message);
    }
}

function readDatabase() {
    if (!fs.existsSync(databasePath)) {
        fs.mkdirSync(currentDirectory, { recursive: true });
        fs.writeFileSync(databasePath, "{}", "utf8");
    }

    const { mtimeMs } = fs.statSync(databasePath);

    if (cache && cache.mtimeMs === mtimeMs) {
        return cache.data;
    }

    let data;

    try {
        data = JSON.parse(fs.readFileSync(databasePath, "utf8"));

        if (!data || typeof data !== "object" || Array.isArray(data)) {
            throw new Error("database must contain a JSON object");
        }
    } catch (error) {
        // A damaged file used to throw on EVERY message and crash the bot.
        // Settings default to "bot OFF", so starting empty is the safe choice.
        quarantineCorruptDatabase(error.message);

        data = {};
        fs.writeFileSync(databasePath, "{}", "utf8");
    }

    cache = {
        mtimeMs: fs.statSync(databasePath).mtimeMs,
        data
    };

    return data;
}

// Callers that change settings work on a copy, so a failed write can never
// leave half-applied changes in the cache.
function readDatabaseForWrite() {
    return structuredClone(readDatabase());
}

function saveDatabase(data) {
    fs.mkdirSync(currentDirectory, { recursive: true });

    const content = JSON.stringify(data, null, 4);

    try {
        fs.writeFileSync(temporaryPath, content, "utf8");
        fs.renameSync(temporaryPath, databasePath);
    } catch (error) {
        try {
            if (fs.existsSync(temporaryPath)) {
                fs.unlinkSync(temporaryPath);
            }
        } catch {
            // Preserve the original database write error.
        }

        throw error;
    }

    cache = {
        mtimeMs: fs.statSync(databasePath).mtimeMs,
        data
    };
}

export function getGroupSettings(groupId) {
    return readDatabase()[groupId] || {};
}

export function updateGroupSetting(groupId, key, value) {
    const database = readDatabaseForWrite();

    if (!database[groupId]) {
        database[groupId] = {};
    }

    database[groupId][key] = value;

    saveDatabase(database);

    return database[groupId];
}

// POOKIE is OFF by default in every chat.
export function isBotEnabled(chatId) {
    return getGroupSettings(chatId).botEnabled === true;
}

export function setBotEnabled(chatId, enabled) {
    return updateGroupSetting(chatId, "botEnabled", enabled);
}

// Warning system
export function getWarningCount(groupId, userId) {
    const settings = getGroupSettings(groupId);

    return settings.warnings?.[userId] || 0;
}

export function addWarning(groupId, userId) {
    const database = readDatabaseForWrite();

    if (!database[groupId]) {
        database[groupId] = {};
    }

    if (!database[groupId].warnings) {
        database[groupId].warnings = {};
    }

    const current = database[groupId].warnings[userId] || 0;
    const updated = Math.min(current + 1, 3);

    database[groupId].warnings[userId] = updated;

    saveDatabase(database);

    return updated;
}

export function clearWarnings(groupId, userId) {
    const database = readDatabaseForWrite();

    if (!database[groupId]?.warnings) return;

    delete database[groupId].warnings[userId];

    saveDatabase(database);
}

// Reset ALL settings for one chat/group.
export function resetChatSettings(chatId) {
    const database = readDatabaseForWrite();

    delete database[chatId];

    saveDatabase(database);
}

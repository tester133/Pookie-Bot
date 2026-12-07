
import { addCommand } from "../commands/group/add.js";
import { resetwarnCommand } from "../commands/group/resetwarn.js";
import { resetCommand } from "../commands/general/reset.js";

import { stickerCommand } from "../commands/tools/sticker.js";
import { enhanceCommand } from "../commands/tools/enhance.js";
import { ocrCommand } from "../commands/tools/ocr.js";
import { vvCommand } from "../commands/tools/vv.js";
import { ttsCommand } from "../commands/tools/tts.js";
import { shorturlCommand } from "../commands/tools/shorturl.js";

import {
    getppCommand,
    groupdpCommand
} from "../commands/tools/profile.js";

import {
    videoCommand,
    audioCommand,
    imgCommand
} from "../commands/downloader/index.js";

import { antispamCommand } from "../commands/group/antispam.js";
import { welcomeCommand } from "../commands/group/welcome.js";
import { antilinkCommand } from "../commands/group/antilink.js";
import { promoteCommand } from "../commands/group/promote.js";
import { demoteCommand } from "../commands/group/demote.js";
import { kickCommand } from "../commands/group/kick.js";
import { warnCommand } from "../commands/group/warn.js";
import { delCommand } from "../commands/group/del.js";
import { recoverCommand } from "../commands/group/recover.js";
import { editedCommand } from "../commands/group/edited.js";

import { hasPermission } from "../core/permissions.js";
import { error } from "../utils/designs.js";
import { messages } from "../utils/messages.js";
import { config } from "../../config.js";

import { menuCommand } from "../commands/general/menu.js";
import { pingCommand } from "../commands/general/ping.js";
import { aliveCommand } from "../commands/general/alive.js";
import { ownerCommand } from "../commands/general/owner.js";
import { botCommand } from "../commands/general/bot.js";

import { isBotEnabled } from "../database/settings.js";

import { groupinfoCommand } from "../commands/group/groupinfo.js";
import { adminsCommand } from "../commands/group/admins.js";
import { tagallCommand } from "../commands/group/tagall.js";
import { hidetagCommand } from "../commands/group/hidetag.js";

const commands = {
    // General
    menu: menuCommand,
    help: menuCommand,
    ping: pingCommand,
    alive: aliveCommand,
    owner: ownerCommand,
    bot: botCommand,
    reset: resetCommand,

    // Tools
    sticker: stickerCommand,
    enhance: enhanceCommand,
    ocr: ocrCommand,
    vv: vvCommand,
    tts: ttsCommand,
    shorturl: shorturlCommand,
    getpp: getppCommand,
    groupdp: groupdpCommand,

    // Downloaders
    video: videoCommand,
    audio: audioCommand,
    img: imgCommand,

    // Group
    groupinfo: groupinfoCommand,
    admins: adminsCommand,
    tagall: tagallCommand,
    hidetag: hidetagCommand,
    kick: kickCommand,
    add: addCommand,
    warn: warnCommand,
    resetwarn: resetwarnCommand,
    promote: promoteCommand,
    demote: demoteCommand,
    antilink: antilinkCommand,
    welcome: welcomeCommand,
    antispam: antispamCommand,
    del: delCommand,
    recover: recoverCommand,
    edited: editedCommand
};

async function safeReply(sock, chat, text) {
    try {
        await sock.sendMessage(chat, { text });
    } catch (error) {
        console.error("Could not send reply:", error.message);
    }
}

export async function handleCommand(sock, message, text) {
    const prefix = config.prefix;

    if (!text || !text.startsWith(prefix)) return;

    const args = text.slice(prefix.length).trim().split(/\s+/);
    const commandName = args.shift()?.toLowerCase();

    // Ignore "...", "..", ".5" and similar chat text. Only letters can be a
    // command name (this used to make the bot answer "Command not found"
    // to every message that started with a dot).
    if (!commandName || !/^[a-z]+$/.test(commandName)) return;

    const chat = message.key.remoteJid;

    if (
        !isBotEnabled(chat) &&
        commandName !== "bot"
    ) {
        return;
    }

    // hasOwn: names like "constructor" must not resolve to Object.prototype.
    if (!Object.hasOwn(commands, commandName)) {
        await safeReply(sock, chat, error(messages.errors.unknownCommand));
        return;
    }

    const command = commands[commandName];

    if (!hasPermission(message, command.role || "user")) {
        await safeReply(sock, chat, error(messages.errors.ownerOnly));
        return;
    }

    try {
        await command.execute(sock, message, args);
    } catch (err) {
        console.error(`Command error (${commandName}):`, err);

        await safeReply(sock, chat, error(messages.errors.commandFailed));
    }
}


import { EdgeTTS } from "node-edge-tts";
import { romanToUrdu } from "urdu-toolkit";

import { execFile } from "child_process";
import { promisify } from "util";
import fs from "fs/promises";
import os from "os";
import path from "path";

import { getMessageText, getQuotedMessage } from "../../utils/messageUtils.js";

const execFileAsync = promisify(execFile);

const VOICES = {
    en: {
        voice: "en-US-GuyNeural",
        lang: "en-US"
    },
    ur: {
        voice: "ur-PK-AsadNeural",
        lang: "ur-PK"
    },
    hi: {
        voice: "hi-IN-MadhurNeural",
        lang: "hi-IN"
    },
    ar: {
        voice: "ar-SA-HamedNeural",
        lang: "ar-SA"
    }
};

const RETRY_DELAYS = [5000, 15000, 30000];

function wait(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function isRateLimitError(error) {
    const details = [
        error?.message,
        error?.cause?.message,
        error?.statusCode,
        error?.code
    ].join(" ").toLowerCase();

    return details.includes("429") ||
        details.includes("too many requests");
}

function getQuotedText(message) {
    return getMessageText(getQuotedMessage(message)).trim();
}

function parseInput(args, quotedText) {
    let lang = "en";
    let text = args.join(" ").trim();

    // hasOwn: ".tts constructor hello" used to pick Object.prototype as the
    // "language" and the voice generation then failed.
    if (args[0] && Object.hasOwn(VOICES, args[0].toLowerCase())) {
        lang = args[0].toLowerCase();
        text = args.slice(1).join(" ").trim();
    }

    if (!text) {
        text = quotedText;
    }

    return { lang, text };
}

function prepareText(text, lang) {
    if (lang !== "ur") {
        return text;
    }

    const hasUrduScript = /[\u0600-\u06FF]/.test(text);

    if (hasUrduScript) {
        return text;
    }

    return romanToUrdu(text);
}

async function generateVoice(text, lang, folder) {
    const voiceSettings = VOICES[lang] || VOICES.en;

    const mp3Path = path.join(folder, "voice.mp3");
    const oggPath = path.join(folder, "voice.ogg");

    let generated = false;

    for (let attempt = 0; attempt <= RETRY_DELAYS.length; attempt++) {
        try {
            const tts = new EdgeTTS({
                voice: voiceSettings.voice,
                lang: voiceSettings.lang,
                outputFormat: "audio-24khz-48kbitrate-mono-mp3",
                timeout: 30000,
                rate: "default",
                pitch: "default",
                volume: "default"
            });

            await tts.ttsPromise(text, mp3Path);

            generated = true;
            break;

        } catch (error) {
            if (!isRateLimitError(error)) {
                throw error;
            }

            if (attempt === RETRY_DELAYS.length) {
                throw error;
            }

            const delay = RETRY_DELAYS[attempt];

            console.log(
                `🎀 POOKIE TTS: Rate limited. Retrying in ${delay / 1000} seconds...`
            );

            await wait(delay);
        }
    }

    if (!generated) {
        throw new Error("Voice generation failed.");
    }

    await execFileAsync("ffmpeg", [
        "-y",
        "-i", mp3Path,
        "-vn",
        "-c:a", "libopus",
        "-b:a", "32k",
        "-ar", "48000",
        "-ac", "1",
        "-application", "voip",
        oggPath
    ], {
        maxBuffer: 10 * 1024 * 1024
    });

    const audio = await fs.readFile(oggPath);

    if (!audio.length) {
        throw new Error("Generated audio is empty.");
    }

    return audio;
}

export const ttsCommand = {
    name: "tts",
    description: "Convert text into a natural voice message",
    role: "user",

    async execute(sock, message, args) {
        const chat = message.key.remoteJid;
        const quotedText = getQuotedText(message);

        const { lang, text } = parseInput(args, quotedText);

        if (!text) {
            await sock.sendMessage(chat, {
                text: [
                    "╭━━━━〔 TEXT TO SPEECH 〕━━━━╮",
                    "",
                    "🗣️ Convert text into a natural voice message.",
                    "",
                    "📝 Usage:",
                    "➤ .tts Hello everyone!",
                    "➤ Reply to a text with .tts",
                    "➤ .tts ur kaise ho",
                    "➤ .tts ur آپ کیسے ہو؟",
                    "➤ .tts en Hello everyone",
                    "",
                    "🎙️ Default Voice: English Male",
                    "🎙️ Urdu Voice: Pakistani Male",
                    "",
                    "╰━━━━━━━━━━━━━━━━━━━━╯"
                ].join("\n")
            }, { quoted: message });

            return;
        }

        const finalText = prepareText(text, lang);

        if (finalText.length > 3000) {
            await sock.sendMessage(chat, {
                text: "❌ Text is too long. Please keep it under 3000 characters."
            }, { quoted: message });

            return;
        }

        const folder = await fs.mkdtemp(
            path.join(os.tmpdir(), "pookie-tts-")
        );

        try {
            await sock.sendMessage(chat, {
                text: "🎙️ Creating your natural voice message..."
            }, { quoted: message });

            const audio = await generateVoice(
                finalText,
                lang,
                folder
            );

            await sock.sendMessage(chat, {
                audio,
                mimetype: "audio/ogg; codecs=opus",
                ptt: true
            }, { quoted: message });

            console.log("🎀 POOKIE Neural TTS generated successfully.");

        } catch (error) {
            console.error("TTS Command Error:", error);

            if (isRateLimitError(error)) {
                await sock.sendMessage(chat, {
                    text: [
                        "╭━━━━〔 TTS TEMPORARILY BUSY 〕━━━━╮",
                        "",
                        "⚠️ The voice service is receiving too many requests.",
                        "🕒 Please wait a minute and try again.",
                        "",
                        "╰━━━━━━━━━━━━━━━━━━━━━━━━╯"
                    ].join("\n")
                }, { quoted: message });
            } else {
                await sock.sendMessage(chat, {
                    text: [
                        "╭━━━━〔 TTS ERROR 〕━━━━╮",
                        "",
                        "❌ Could not generate the voice message.",
                        "⚠️ Please try again later.",
                        "",
                        "╰━━━━━━━━━━━━━━━━━━━━╯"
                    ].join("\n")
                }, { quoted: message });
            }

        } finally {
            await fs.rm(folder, {
                recursive: true,
                force: true
            }).catch(() => {});
        }
    }
};
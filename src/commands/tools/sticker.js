
import {
    downloadContentFromMessage
} from "@whiskeysockets/baileys";

import {
    sendSoundSticker
} from "wa-sound-sticker";

import sharp from "sharp";
import { execFile } from "child_process";
import { promisify } from "util";
import fs from "fs/promises";
import os from "os";
import path from "path";

import {
    getQuotedMessage,
    isViewOnceMessage,
    streamToBuffer,
    unwrapMessage
} from "../../utils/messageUtils.js";

import { createLimiter } from "../../utils/limiter.js";

// ffmpeg is heavy: at most 2 conversions at the same time.
const limitSticker = createLimiter(2);
const MAX_MEDIA_SIZE = 25 * 1024 * 1024;

const execFileAsync = promisify(execFile);

async function createImageSticker(buffer) {
    return sharp(buffer, {
        failOn: "none"
    })
        .rotate()
        .resize(512, 512, {
            fit: "contain",
            background: {
                r: 0,
                g: 0,
                b: 0,
                alpha: 0
            }
        })
        .webp({
            quality: 80
        })
        .toBuffer();
}

async function createVideoSticker(inputPath) {
    const outputPath = path.join(path.dirname(inputPath), "output.webp");

    const qualityLevels = [
        { quality: 50, fps: 12 },
        { quality: 40, fps: 10 },
        { quality: 30, fps: 8 }
    ];

    for (const settings of qualityLevels) {
        await execFileAsync("ffmpeg", [
            "-y",
            "-i", inputPath,
            "-t", "6",
            "-an",
            "-vf",
            `fps=${settings.fps},scale=512:512:force_original_aspect_ratio=decrease:flags=lanczos,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000,format=yuva420p`,
            "-c:v", "libwebp_anim",
            "-loop", "0",
            "-q:v", String(settings.quality),
            "-compression_level", "6",
            "-f", "webp",
            outputPath
        ], {
            maxBuffer: 10 * 1024 * 1024,
            timeout: 120000
        });

        const stats = await fs.stat(outputPath);

        if (stats.size <= 500 * 1024) {
            return await fs.readFile(outputPath);
        }
    }

    throw new Error(
        "Video is too large to convert into a WhatsApp sticker."
    );
}

async function hasAudioTrack(filePath) {
    try {
        const { stdout } = await execFileAsync("ffprobe", [
            "-v", "error",
            "-select_streams", "a:0",
            "-show_entries", "stream=codec_type",
            "-of", "default=noprint_wrappers=1:nokey=1",
            filePath
        ]);

        return stdout.trim() === "audio";
    } catch {
        return false;
    }
}

async function createSoundSticker(sock, chat, inputPath) {
    await sendSoundSticker(sock, chat, {
        filePath: inputPath,
        useVideoAudio: true,
        fit: "cover",
        packName: "POOKIE",
        publisher: "POOKIE",
        emojis: ["🔊"]
    });
}

export const stickerCommand = {
    name: "sticker",
    description: "Convert images and videos into stickers",
    role: "user",

    async execute(sock, message) {
        const chat = message.key.remoteJid;
        const quoted = getQuotedMessage(message);

        if (!quoted) {
            await sock.sendMessage(chat, {
                text: [
                    "╭━━━━〔 STICKER 〕━━━━╮",
                    "",
                    "🖼️ Reply to an image, video or GIF",
                    "with the .sticker command.",
                    "",
                    "╰━━━━━━━━━━━━━━━━━━━━╯"
                ].join("\n")
            }, { quoted: message });

            return;
        }

        if (isViewOnceMessage(quoted)) {
            await sock.sendMessage(chat, {
                text: "⚠️ View Once media cannot be converted into a sticker."
            }, { quoted: message });

            return;
        }

        const media = unwrapMessage(quoted);

        const isImage = Boolean(media.imageMessage);
        const isVideo = Boolean(media.videoMessage);

        if (!isImage && !isVideo) {
            await sock.sendMessage(chat, {
                text: "❌ Unsupported media. Please reply to a normal image, video or GIF."
            }, { quoted: message });

            return;
        }

        let folder;

        try {
            await sock.sendMessage(chat, {
                text: "🎨 Creating your sticker..."
            }, { quoted: message });

            const mediaType = isImage ? "image" : "video";

            const mediaContent = isImage
                ? media.imageMessage
                : media.videoMessage;

            const stream = await downloadContentFromMessage(
                mediaContent,
                mediaType
            );

            const buffer = await streamToBuffer(stream, MAX_MEDIA_SIZE);

            if (!buffer.length) {
                throw new Error("Downloaded media is empty.");
            }

            if (isImage) {
                const sticker = await limitSticker(
                    () => createImageSticker(buffer)
                );

                await sock.sendMessage(chat, {
                    sticker
                }, { quoted: message });

                console.log("🎀 Image sticker created successfully.");

                return;
            }

            // One temp file for the whole video flow (it used to be written
            // to disk three separate times).
            folder = await fs.mkdtemp(
                path.join(os.tmpdir(), "pookie-sticker-")
            );

            const inputPath = path.join(folder, "input.mp4");

            await fs.writeFile(inputPath, buffer);

            await limitSticker(async () => {
                if (await hasAudioTrack(inputPath)) {
                    await createSoundSticker(sock, chat, inputPath);

                    console.log("🎀 Sound sticker created successfully.");

                    return;
                }

                const sticker = await createVideoSticker(inputPath);

                await sock.sendMessage(chat, {
                    sticker
                }, { quoted: message });

                console.log("🎀 Animated sticker created successfully.");
            });

        } catch (error) {
            console.error("Sticker Command Error:", error);

            await sock.sendMessage(chat, {
                text: [
                    "╭━━━━〔 STICKER ERROR 〕━━━━╮",
                    "",
                    "❌ Could not create the sticker.",
                    "⚠️ Try another image or a shorter video.",
                    "",
                    "╰━━━━━━━━━━━━━━━━━━━━╯"
                ].join("\n")
            }, { quoted: message });

        } finally {
            if (folder) {
                await fs.rm(folder, {
                    recursive: true,
                    force: true
                }).catch(() => {});
            }
        }
    }
};
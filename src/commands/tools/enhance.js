
import {
    downloadContentFromMessage
} from "@whiskeysockets/baileys";

import sharp from "sharp";

import {
    getQuotedMessage,
    isViewOnceMessage,
    streamToBuffer,
    unwrapMessage
} from "../../utils/messageUtils.js";
import { createLimiter } from "../../utils/limiter.js";

const limitEnhance = createLimiter(2);

async function enhanceImage(buffer) {
    const image = sharp(buffer, {
        failOn: "none",
        limitInputPixels: 40000000
    });

    const metadata = await image.metadata();

    if (!metadata.width || !metadata.height) {
        throw new Error("Invalid image dimensions.");
    }

    const pipeline = image
        .rotate()
        .normalise()
        .modulate({
            brightness: 1.03,
            saturation: 1.08
        })
        .sharpen({
            sigma: 1,
            m1: 0.5,
            m2: 1
        });

    if (metadata.hasAlpha) {
        return pipeline
            .png({
                compressionLevel: 8
            })
            .toBuffer();
    }

    return pipeline
        .jpeg({
            quality: 92,
            mozjpeg: true
        })
        .toBuffer();
}

export const enhanceCommand = {
    name: "enhance",
    description: "Enhance image quality",
    role: "user",

    async execute(sock, message) {
        const chat = message.key.remoteJid;
        const quoted = getQuotedMessage(message);

        if (!quoted) {
            await sock.sendMessage(chat, {
                text: [
                    "╭━━━━〔 IMAGE ENHANCER 〕━━━━╮",
                    "",
                    "🖼️ Reply to a normal image",
                    "with the .enhance command.",
                    "",
                    "✨ Image sharpness and colours",
                    "will be improved.",
                    "",
                    "╰━━━━━━━━━━━━━━━━━━━━╯"
                ].join("\n")
            }, { quoted: message });

            return;
        }

        if (isViewOnceMessage(quoted)) {
            await sock.sendMessage(chat, {
                text: "⚠️ View Once media cannot be enhanced."
            }, { quoted: message });

            return;
        }

        const media = unwrapMessage(quoted);

        if (!media.imageMessage) {
            await sock.sendMessage(chat, {
                text: "❌ Unsupported media. Please reply to a normal image."
            }, { quoted: message });

            return;
        }

        try {
            await sock.sendMessage(chat, {
                text: "🎨 Enhancing your image..."
            }, { quoted: message });

            const stream = await downloadContentFromMessage(
                media.imageMessage,
                "image"
            );

            const buffer = await streamToBuffer(stream, 20 * 1024 * 1024);

            if (!buffer.length) {
                throw new Error("Downloaded image is empty.");
            }

            const enhanced = await limitEnhance(() => enhanceImage(buffer));

            await sock.sendMessage(chat, {
                image: enhanced,
                mimetype: enhanced[0] === 0x89
                    ? "image/png"
                    : "image/jpeg",
                caption: [
                    "╭━━━━〔 IMAGE ENHANCED 〕━━━━╮",
                    "",
                    "✅ Your image has been enhanced!",
                    "✨ Sharpness and colours improved.",
                    "",
                    "🎀 Powered by POOKIE",
                    "",
                    "╰━━━━━━━━━━━━━━━━━━━━╯"
                ].join("\n")
            }, { quoted: message });

            console.log("🎀 Image enhanced successfully.");

        } catch (error) {
            console.error("POOKIE Enhance Error:", error);

            await sock.sendMessage(chat, {
                text: [
                    "╭━━━━〔 ENHANCE ERROR 〕━━━━╮",
                    "",
                    "❌ Could not enhance this image.",
                    "⚠️ Please try another image.",
                    "",
                    "╰━━━━━━━━━━━━━━━━━━━━╯"
                ].join("\n")
            }, { quoted: message });
        }
    }
};

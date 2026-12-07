
import {
    downloadContentFromMessage
} from "@whiskeysockets/baileys";

import { createWorker } from "tesseract.js";

import {
    getQuotedMessage,
    isViewOnceMessage,
    streamToBuffer,
    unwrapMessage
} from "../../utils/messageUtils.js";
import { createLimiter } from "../../utils/limiter.js";

// One OCR job at a time: every job loads a Tesseract worker (lots of RAM).
const limitOcr = createLimiter(1);
const OCR_TIMEOUT = 90 * 1000;

function splitText(text, maxLength = 3500) {
    const chunks = [];

    while (text.length > maxLength) {
        let splitAt = text.lastIndexOf("\n", maxLength);

        if (splitAt < maxLength * 0.5) {
            splitAt = maxLength;
        }

        chunks.push(text.slice(0, splitAt));
        text = text.slice(splitAt).trimStart();
    }

    if (text) {
        chunks.push(text);
    }

    return chunks;
}

export const ocrCommand = {
    name: "ocr",
    description: "Extract text from an image",
    role: "user",

    async execute(sock, message, args) {
        const chat = message.key.remoteJid;
        const quoted = getQuotedMessage(message);

        const language = args[0]?.toLowerCase() || "eng";

        const supportedLanguages = [
            "eng",
            "urd",
            "eng+urd"
        ];

        if (!supportedLanguages.includes(language)) {
            await sock.sendMessage(chat, {
                text: [
                    "╭━━━━〔 OCR 〕━━━━╮",
                    "",
                    "⚠️ Unsupported language.",
                    "",
                    "Available languages:",
                    "➤ .ocr eng",
                    "➤ .ocr urd",
                    "➤ .ocr eng+urd",
                    "",
                    "╰━━━━━━━━━━━━━━━━╯"
                ].join("\n")
            }, { quoted: message });

            return;
        }

        if (!quoted) {
            await sock.sendMessage(chat, {
                text: [
                    "╭━━━━〔 IMAGE TO TEXT 〕━━━━╮",
                    "",
                    "🖼️ Reply to an image with .ocr",
                    "",
                    "Language options:",
                    "➤ .ocr       (English)",
                    "➤ .ocr eng   (English)",
                    "➤ .ocr urd   (Urdu)",
                    "➤ .ocr eng+urd",
                    "",
                    "╰━━━━━━━━━━━━━━━━━━━━╯"
                ].join("\n")
            }, { quoted: message });

            return;
        }

        if (isViewOnceMessage(quoted)) {
            await sock.sendMessage(chat, {
                text: "⚠️ View Once media cannot be processed."
            }, { quoted: message });

            return;
        }

        const media = unwrapMessage(quoted);

        if (!media.imageMessage) {
            await sock.sendMessage(chat, {
                text: "❌ Please reply to a normal image."
            }, { quoted: message });

            return;
        }

        let worker;

        try {
            await sock.sendMessage(chat, {
                text: "🔍 Reading text from your image..."
            }, { quoted: message });

            const stream = await downloadContentFromMessage(
                media.imageMessage,
                "image"
            );

            const buffer = await streamToBuffer(stream, 15 * 1024 * 1024);

            if (!buffer.length) {
                throw new Error("Downloaded image is empty.");
            }

            const result = await limitOcr(async () => {
                worker = await createWorker(language);

                let timer;

                const timeout = new Promise((_, reject) => {
                    timer = setTimeout(
                        () => reject(new Error("OCR timed out.")),
                        OCR_TIMEOUT
                    );
                });

                try {
                    return await Promise.race([
                        worker.recognize(buffer),
                        timeout
                    ]);
                } finally {
                    clearTimeout(timer);
                    await worker.terminate().catch(() => {});
                    worker = null;
                }
            });

            const extractedText = result.data.text?.trim();

            if (!extractedText) {
                await sock.sendMessage(chat, {
                    text: [
                        "╭━━━━〔 OCR RESULT 〕━━━━╮",
                        "",
                        "⚠️ No readable text was found.",
                        "Try a clearer image.",
                        "",
                        "╰━━━━━━━━━━━━━━━━━━━━╯"
                    ].join("\n")
                }, { quoted: message });

                return;
            }

            const chunks = splitText(extractedText);

            for (let i = 0; i < chunks.length; i++) {
                const header = i === 0
                    ? "╭━━━━〔 EXTRACTED TEXT 〕━━━━╮\n\n"
                    : "";

                const footer = i === chunks.length - 1
                    ? "\n\n🎀 Powered by POOKIE"
                    : "";

                await sock.sendMessage(chat, {
                    text: header + chunks[i] + footer
                }, { quoted: message });
            }

            console.log("🎀 OCR completed successfully.");

        } catch (error) {
            console.error("POOKIE OCR Error:", error);

            await sock.sendMessage(chat, {
                text: [
                    "╭━━━━〔 OCR ERROR 〕━━━━╮",
                    "",
                    "❌ Could not extract text.",
                    "⚠️ Please try another image.",
                    "",
                    "╰━━━━━━━━━━━━━━━━━━━━╯"
                ].join("\n")
            }, { quoted: message });

        } finally {
            if (worker) {
                await worker.terminate().catch(() => {});
            }
        }
    }
};

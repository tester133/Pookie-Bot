import {
    getMessageText,
    getQuotedMessage
} from "../../utils/messageUtils.js";

function extractURL(text) {
    if (!text) return null;

    const match = text.match(/https?:\/\/[^\s]+/i);

    if (!match) return null;

    return match[0].replace(/[),.!?]+$/, "");
}

export const shorturlCommand = {
    name: "shorturl",
    description: "Shorten a URL directly or from a replied message",
    role: "user",

    async execute(sock, message, args) {
        const chat = message.key.remoteJid;

        let url = args.join(" ").trim();

        // If no URL was provided, check the replied message.
        if (!url) {
            const quotedText = getMessageText(getQuotedMessage(message));

            url = extractURL(quotedText) || "";
        }

        // Extract URL from the provided text.
        url = extractURL(url) || "";

        if (!url) {
            await sock.sendMessage(chat, {
                text: [
                    "╭━━━━〔 SHORT URL 〕━━━━╮",
                    "",
                    "⚠️ No URL found.",
                    "",
                    "Usage:",
                    "➤ .shorturl https://example.com",
                    "",
                    "Or reply to a message containing a URL:",
                    "➤ .shorturl",
                    "",
                    "╰━━━━━━━━━━━━━━━━━━━━╯"
                ].join("\n")
            }, { quoted: message });

            return;
        }

        let parsedURL;

        try {
            parsedURL = new URL(url);

            if (!["http:", "https:"].includes(parsedURL.protocol)) {
                throw new Error("Invalid protocol");
            }
        } catch {
            await sock.sendMessage(chat, {
                text: "❌ Please provide a valid HTTP or HTTPS URL."
            }, { quoted: message });

            return;
        }

        try {
            const apiURL = new URL(
                "https://tinyurl.com/api-create.php"
            );

            apiURL.searchParams.set("url", parsedURL.href);

            const response = await fetch(apiURL, {
                signal: AbortSignal.timeout(20000)
            });

            if (!response.ok) {
                throw new Error(
                    `TinyURL API returned ${response.status}`
                );
            }

            const shortURL = (await response.text()).trim();

            if (
                !/^https:\/\/tinyurl\.com\/[a-zA-Z0-9]+$/.test(shortURL)
            ) {
                throw new Error(
                    `Invalid API response: ${shortURL}`
                );
            }

            await sock.sendMessage(chat, {
                text: [
                    "╭━━━━〔 URL SHORTENER 〕━━━━╮",
                    "",
                    "✅ Your link is ready!",
                    "",
                    "🔗 Short URL:",
                    shortURL,
                    "",
                    "╰━━━━━━━━━━━━━━━━━━━━╯"
                ].join("\n")
            }, { quoted: message });

        } catch (error) {
            console.error("POOKIE Short URL Error:", error);

            await sock.sendMessage(chat, {
                text: "❌ Could not shorten this URL. Please try again later."
            }, { quoted: message });
        }
    }
};
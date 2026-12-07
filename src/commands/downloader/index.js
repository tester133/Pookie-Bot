
import { execFile } from "child_process";
import { promisify } from "util";
import fs from "fs/promises";
import os from "os";
import path from "path";

import { createLimiter } from "../../utils/limiter.js";
import { assertPublicUrl, fetchPublic, readBodyWithLimit } from "../../utils/safeUrl.js";

const execFileAsync = promisify(execFile);
const pendingSelections = new Map();

// At most 2 downloads at once, the rest wait in a queue.
const limitDownloads = createLimiter(2);

const MAX_SIZE = 50 * 1024 * 1024;
const IMAGE_MAX_SIZE = 8 * 1024 * 1024;
const SELECTION_TIMEOUT = 2 * 60 * 1000;

function getSelectionKey(message) {
    const chat = message.key.remoteJid;
    const sender = message.key.participant || chat;

    return `${chat}:${sender}`;
}

function isUrl(value) {
    try {
        const url = new URL(value);

        return url.protocol === "http:" || url.protocol === "https:";
    } catch {
        return false;
    }
}

function getVideoUrl(entry) {
    if (entry.webpage_url) return entry.webpage_url;
    if (entry.original_url) return entry.original_url;

    if (entry.id && entry.extractor_key?.toLowerCase().includes("youtube")) {
        return `https://www.youtube.com/watch?v=${entry.id}`;
    }

    return entry.url || "";
}

function formatDuration(seconds) {
    if (!seconds || !Number.isFinite(Number(seconds))) {
        return "Unknown";
    }

    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);

    return `${mins}:${String(secs).padStart(2, "0")}`;
}

async function searchVideos(query) {
    const { stdout } = await execFileAsync("yt-dlp", [
        "--dump-single-json",
        "--flat-playlist",
        "--no-warnings",
        `ytsearch5:${query}`
    ], {
        timeout: 60000,
        maxBuffer: 15 * 1024 * 1024
    });

    const data = JSON.parse(stdout);

    return (data.entries || [])
        .filter(item => getVideoUrl(item))
        .slice(0, 5)
        .map(item => ({
            title: item.title || "Untitled",
            url: getVideoUrl(item),
            duration: formatDuration(item.duration),
            uploader: item.uploader || item.channel || "Unknown"
        }));
}

async function searchImages(query) {
    const script = `
import json
import sys
from ddgs import DDGS

query = sys.argv[1]

backends = ["auto", "yandex", "bing", "google"]
results = []
errors = []

for backend in backends:
    try:
        with DDGS(timeout=12) as ddgs:
            found = ddgs.images(
                query,
                max_results=5,
                safesearch="moderate",
                backend=backend
            )

        if found:
            results = [
                {
                    "title": item.get("title", "Image"),
                    "image": item.get("image", ""),
                    "url": item.get("url", "")
                }
                for item in found
            ]

            break

    except Exception as error:
        errors.append(f"{backend}: {str(error)}")

print(json.dumps({
    "results": results,
    "errors": errors
}))
`;

    const { stdout } = await execFileAsync(
        "python3",
        ["-c", script, query],
        {
            timeout: 70000,
            maxBuffer: 10 * 1024 * 1024
        }
    );

    const data = JSON.parse(stdout);

    const results = (data.results || [])
        .filter(item => isUrl(item.image))
        .slice(0, 5);

    if (!results.length && data.errors?.length === 4) {
        console.error("POOKIE Image Search Errors:", data.errors);
        throw new Error("IMAGE_SEARCH_UNAVAILABLE");
    }

    return results;
}

async function sendImage(sock, chat, imageUrl, quoted) {
    // fetchPublic refuses localhost / private network addresses (also on
    // redirects), readBodyWithLimit stops oversized or endless responses.
    const response = await fetchPublic(imageUrl, {
        signal: AbortSignal.timeout(20000),
        headers: {
            "User-Agent": "Mozilla/5.0 POOKIE WhatsApp Bot"
        }
    });

    if (!response.ok) {
        throw new Error(`Image request failed: ${response.status}`);
    }

    const contentType = response.headers.get("content-type") || "";

    if (!contentType.startsWith("image/")) {
        await response.body?.cancel().catch(() => {});
        throw new Error("The link does not point to an image.");
    }

    const buffer = await readBodyWithLimit(response, IMAGE_MAX_SIZE);

    if (!buffer.length) {
        throw new Error("Image is empty.");
    }

    await sock.sendMessage(chat, {
        image: buffer,
        caption: "🖼️ Image delivered by POOKIE"
    }, { quoted });
}

async function downloadAndSend(sock, message, url, type) {
    const chat = message.key.remoteJid;

    await assertPublicUrl(url);

    const isAudio = type === "audio";

    const folder = await fs.mkdtemp(
        path.join(os.tmpdir(), "pookie-download-")
    );

    try {
        await sock.sendMessage(chat, {
            text: type === "video"
                ? "🎬 Downloading your video..."
                : "🎵 Downloading your audio..."
        }, { quoted: message });

        const output = path.join(folder, "%(id)s.%(ext)s");

        const args = [
            "--no-playlist",
            "--no-warnings",
            "--max-filesize", "50M",
            "-o", output
        ];

        if (isAudio) {
            args.push(
                "-x",
                "--audio-format", "mp3",
                "--audio-quality", "5"
            );
        } else {
            args.push(
                "-f", "bv*[height<=720]+ba/b[height<=720]/b",
                "--merge-output-format", "mp4"
            );
        }

        args.push(url);

        const { stdout } = await execFileAsync("yt-dlp", args, {
            timeout: 180000,
            maxBuffer: 15 * 1024 * 1024
        });

        // yt-dlp exits normally when --max-filesize skips a download.
        if (/larger than max-filesize/i.test(stdout)) {
            throw new Error("FILE_TOO_LARGE");
        }

        const files = await fs.readdir(folder);

        const extensionPattern =
            isAudio
                ? /\.mp3$/i
                : /\.(mp4|mkv|webm|mov)$/i;

        const file = files.find(name => extensionPattern.test(name));

        if (!file) {
            throw new Error("Downloaded file was not found.");
        }

        const filePath = path.join(folder, file);
        const stats = await fs.stat(filePath);

        if (stats.size > MAX_SIZE) {
            throw new Error("FILE_TOO_LARGE");
        }

        const buffer = await fs.readFile(filePath);

        if (isAudio) {
            await sock.sendMessage(chat, {
                audio: buffer,
                mimetype: "audio/mpeg",
                fileName: "POOKIE-Audio.mp3",
                ptt: false
            }, { quoted: message });
        } else {
            const mimetype = file.toLowerCase().endsWith(".webm")
                ? "video/webm"
                : file.toLowerCase().endsWith(".mov")
                    ? "video/quicktime"
                    : file.toLowerCase().endsWith(".mkv")
                        ? "video/x-matroska"
                        : "video/mp4";

            await sock.sendMessage(chat, {
                video: buffer,
                mimetype,
                fileName: file,
                caption: "🎬 Downloaded by POOKIE"
            }, { quoted: message });
        }

        console.log(`🎀 POOKIE ${type} download completed.`);

    } finally {
        await fs.rm(folder, {
            recursive: true,
            force: true
        }).catch(() => {});
    }
}

async function showVideoResults(sock, message, query, type) {
    const chat = message.key.remoteJid;
    const results = await searchVideos(query);

    if (!results.length) {
        await sock.sendMessage(chat, {
            text: "❌ No results found. Try another search."
        }, { quoted: message });

        return;
    }

    const now = Date.now();

    for (const [key, pending] of pendingSelections) {
        if (pending.expiresAt <= now) pendingSelections.delete(key);
    }

    pendingSelections.set(getSelectionKey(message), {
        type,
        results,
        expiresAt: Date.now() + SELECTION_TIMEOUT
    });

    const lines = results.map((item, index) => [
        `${index + 1}. ${item.title}`,
        `   👤 ${item.uploader}`,
        `   ⏱️ ${item.duration}`
    ].join("\n"));

    await sock.sendMessage(chat, {
        text: [
            `╭━━━━〔 ${type.toUpperCase()} SEARCH 〕━━━━╮`,
            "",
            ...lines,
            "",
            "Reply with a number from 1 to 5.",
            "⏳ Selection expires in 2 minutes.",
            "",
            "╰━━━━━━━━━━━━━━━━━━━━╯"
        ].join("\n")
    }, { quoted: message });
}

async function sendRandomImage(sock, message, query) {
    const chat = message.key.remoteJid;
    const results = await searchImages(query);

    if (!results.length) {
        await sock.sendMessage(chat, {
            text: "❌ No images found. Try another search."
        }, { quoted: message });

        return;
    }

    const randomIndex = Math.floor(Math.random() * results.length);
    const selected = results[randomIndex];

    await sendImage(
        sock,
        chat,
        selected.image,
        message
    );
}

function downloadErrorText(error) {
    if (error.message === "FILE_TOO_LARGE") {
        return "❌ This file is larger than 50 MB.";
    }

    if (error.message === "UNSAFE_URL") {
        return "❌ This link is not allowed.";
    }

    return "❌ Could not download this result. Please try another one.";
}

async function runDownload(sock, message, url, type) {
    try {
        await limitDownloads(
            () => downloadAndSend(sock, message, url, type)
        );
    } catch (error) {
        console.error("Downloader Error:", error);

        await sock.sendMessage(message.key.remoteJid, {
            text: downloadErrorText(error)
        }, { quoted: message }).catch(() => {});
    }
}

function createDownloaderCommand(type) {
    return {
        name: type,
        description: `Search or download ${type}`,
        role: "user",

        async execute(sock, message, args) {
            const query = args.join(" ").trim();
            const chat = message.key.remoteJid;

            if (!query) {
                await sock.sendMessage(chat, {
                    text: `❌ Usage: .${type} <title or link>`
                }, { quoted: message });

                return;
            }

            if (isUrl(query)) {
                await runDownload(sock, message, query, type);
                return;
            }

            await sock.sendMessage(chat, {
                text: `🔎 Searching ${type} results...`
            }, { quoted: message });

            await showVideoResults(sock, message, query, type);
        }
    };
}

export const videoCommand = createDownloaderCommand("video");
export const audioCommand = createDownloaderCommand("audio");

export const imgCommand = {
    name: "img",
    description: "Search or send images",
    role: "user",

    async execute(sock, message, args) {
        const chat = message.key.remoteJid;
        const query = args.join(" ").trim();

        if (!query) {
            await sock.sendMessage(chat, {
                text: [
                    "╭━━━━〔 IMAGE SEARCH 〕━━━━╮",
                    "",
                    "🖼️ Search images:",
                    "➤ .img funny cat",
                    "",
                    "🔗 Send image directly:",
                    "➤ .img https://example.com/image.jpg",
                    "",
                    "╰━━━━━━━━━━━━━━━━━━━━╯"
                ].join("\n")
            }, { quoted: message });

            return;
        }

        try {
            if (isUrl(query)) {
                await sendImage(sock, chat, query, message);
                return;
            }

            await sock.sendMessage(chat, {
                text: "🔎 Searching for a random image..."
            }, { quoted: message });

            await sendRandomImage(sock, message, query);

        } catch (error) {
            console.error("POOKIE Image Command Error:", error);

            const errorText =
                error.message === "IMAGE_SEARCH_UNAVAILABLE"
                    ? "❌ Image search is temporarily unavailable. Please try again later."
                    : error.message === "UNSAFE_URL"
                        ? "❌ This link is not allowed."
                        : "❌ Could not retrieve or send the image. Please try another search.";

            await sock.sendMessage(chat, {
                text: errorText
            }, { quoted: message }).catch(() => {});
        }
    }
};

export async function handleDownloaderSelection(sock, message, text) {
    if (!/^[1-5]$/.test(text.trim())) {
        return false;
    }

    const key = getSelectionKey(message);
    const pending = pendingSelections.get(key);

    if (!pending) {
        return false;
    }

    if (Date.now() > pending.expiresAt) {
        pendingSelections.delete(key);

        await sock.sendMessage(message.key.remoteJid, {
            text: "⌛ This selection has expired. Please search again."
        }, { quoted: message });

        return true;
    }

    const selected = pending.results[Number(text) - 1];

    if (!selected) {
        return false;
    }

    pendingSelections.delete(key);

    // Not awaited: a long download must not block other incoming messages.
    runDownload(sock, message, selected.url, pending.type);

    return true;
}

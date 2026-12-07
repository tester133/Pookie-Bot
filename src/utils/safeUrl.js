import dns from "node:dns/promises";
import net from "node:net";

/**
 * Protection against SSRF: users can send links to commands such as .img or
 * .video, and the bot must never be tricked into requesting addresses on its
 * own machine / local network (localhost, 192.168.x.x, cloud metadata, ...).
 */

function isPrivateIPv4(ip) {
    const [a, b] = ip.split(".").map(Number);

    return (
        a === 0 ||
        a === 10 ||
        a === 127 ||
        (a === 100 && b >= 64 && b <= 127) ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) ||
        (a === 192 && b === 0) ||
        (a === 198 && (b === 18 || b === 19)) ||
        a >= 224
    );
}

function isPrivateIPv6(ip) {
    const value = ip.toLowerCase();

    if (value === "::" || value === "::1") return true;

    const mappedDotted = value.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);

    if (mappedDotted) return isPrivateIPv4(mappedDotted[1]);

    const mappedHex = value.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);

    if (mappedHex) {
        const high = parseInt(mappedHex[1], 16);
        const low = parseInt(mappedHex[2], 16);

        return isPrivateIPv4(
            `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`
        );
    }

    // fc00::/7 (unique local) and fe80::/10 (link local)
    return /^f[cd]/.test(value) || /^fe[89ab]/.test(value);
}

function isPrivateAddress(ip) {
    return net.isIPv4(ip) ? isPrivateIPv4(ip) : isPrivateIPv6(ip);
}

export async function assertPublicUrl(value) {
    const url = new URL(value);

    if (url.protocol !== "http:" && url.protocol !== "https:") {
        throw new Error("UNSAFE_URL");
    }

    const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();

    if (
        host === "localhost" ||
        host.endsWith(".localhost") ||
        host.endsWith(".local") ||
        host.endsWith(".internal")
    ) {
        throw new Error("UNSAFE_URL");
    }

    if (net.isIP(host)) {
        if (isPrivateAddress(host)) throw new Error("UNSAFE_URL");

        return url;
    }

    const addresses = await dns.lookup(host, { all: true });

    if (
        addresses.length === 0 ||
        addresses.some(entry => isPrivateAddress(entry.address))
    ) {
        throw new Error("UNSAFE_URL");
    }

    return url;
}

/**
 * fetch() that validates the address of every redirect hop as well.
 */
export async function fetchPublic(value, options = {}, maxRedirects = 3) {
    let current = value;

    for (let hop = 0; hop <= maxRedirects; hop++) {
        await assertPublicUrl(current);

        const response = await fetch(current, {
            ...options,
            redirect: "manual"
        });

        const location = response.headers.get("location");

        if (response.status >= 300 && response.status < 400 && location) {
            await response.body?.cancel().catch(() => {});
            current = new URL(location, current).href;
            continue;
        }

        return response;
    }

    throw new Error("Too many redirects");
}

/**
 * Reads a response body but stops as soon as it grows past `maxBytes`
 * (a server can ignore/forge Content-Length and stream forever).
 */
export async function readBodyWithLimit(response, maxBytes) {
    const declared = Number(response.headers.get("content-length") || 0);

    if (declared > maxBytes) {
        await response.body?.cancel().catch(() => {});
        throw new Error("FILE_TOO_LARGE");
    }

    if (!response.body) return Buffer.alloc(0);

    const chunks = [];
    let size = 0;

    for await (const chunk of response.body) {
        size += chunk.length;

        if (size > maxBytes) {
            throw new Error("FILE_TOO_LARGE");
        }

        chunks.push(chunk);
    }

    return Buffer.concat(chunks);
}

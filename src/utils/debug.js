// Extra console output is only printed when POOKIE_DEBUG=1 is set.
const DEBUG = process.env.POOKIE_DEBUG === "1";

export function debug(...args) {
    if (DEBUG) console.log(...args);
}

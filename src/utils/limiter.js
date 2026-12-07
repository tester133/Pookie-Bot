/**
 * Runs at most `maxConcurrent` tasks at the same time; the rest wait in a queue.
 * Used for heavy jobs (OCR, image/video processing, downloads) so that several
 * users can't exhaust the bot's RAM/CPU at once.
 */
export function createLimiter(maxConcurrent) {
    let active = 0;
    const queue = [];

    function next() {
        if (active >= maxConcurrent || queue.length === 0) return;

        active++;

        const { task, resolve, reject } = queue.shift();

        Promise.resolve()
            .then(task)
            .then(resolve, reject)
            .finally(() => {
                active--;
                next();
            });
    }

    return function run(task) {
        return new Promise((resolve, reject) => {
            queue.push({ task, resolve, reject });
            next();
        });
    };
}

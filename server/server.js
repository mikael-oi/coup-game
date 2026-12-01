const http = require('http');
const fs = require('fs');
const path = require('path');
const { handleApi, sendJson, advanceDecisionTimers } = require('./socket/events');
const { rooms } = require('./rooms/roomManager');

const PORT = Number(process.env.PORT || 4173);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const ASSET_ROOTS = new Map([
    ['/assets/', path.resolve(PROJECT_ROOT, 'client', 'assets')],
    ['/logos/', path.resolve(PROJECT_ROOT, 'client', 'assets', 'logos')],
    ['/avatar/', path.resolve(PROJECT_ROOT, 'client', 'assets', 'avatar')],
    ['/characters/', path.resolve(PROJECT_ROOT, 'characters')],
    ['/coins/', path.resolve(PROJECT_ROOT, 'coins')],
    ['/rules_and_reference/', path.resolve(PROJECT_ROOT, 'rules_and_reference')]
]);
const STATIC_FILES = new Map([
    ['/', 'client/index.html'],
    ['/index.html', 'client/index.html'],
    ['/css/style.css', 'client/css/style.css'],
    ['/css/menu.css', 'client/css/menu.css'],
    ['/css/table.css', 'client/css/table.css'],
    ['/css/arena.css', 'client/css/arena.css'],
    ['/js/main.js', 'client/js/main.js'],
    ['/js/lobby.js', 'client/js/lobby.js'],
    ['/js/game.js', 'client/js/game.js'],
    ['/js/socket.js', 'client/js/socket.js'],
    ['/js/ui.js', 'client/js/ui.js']
]);
const CONTENT_TYPES = {
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.jfif': 'image/jpeg',
    '.mp3': 'audio/mpeg',
    '.ogg': 'audio/ogg',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.wav': 'audio/wav',
    '.webp': 'image/webp'
};

function serveStatic(req, res) {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    const relativePath = STATIC_FILES.get(pathname);
    let filePath = relativePath ? path.resolve(PROJECT_ROOT, relativePath) : null;
    if (!filePath) {
        for (const [prefix, assetRoot] of ASSET_ROOTS) {
            if (pathname.startsWith(prefix)) {
                const requestedAsset = path.resolve(assetRoot, pathname.slice(prefix.length));
                const assetPath = path.relative(assetRoot, requestedAsset);
                if (assetPath && !assetPath.startsWith('..') && !path.isAbsolute(assetPath)) {
                    filePath = requestedAsset;
                }
                break;
            }
        }
    }
    if (!filePath) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
    }

    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
    }

    const stream = fs.createReadStream(filePath);
    stream.on('error', error => {
        console.error(error);
        if (!res.headersSent) {
            res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('Unable to load requested file');
        } else {
            res.destroy();
        }
    });
    res.writeHead(200, {
        'Content-Type': CONTENT_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-cache'
    });
    stream.pipe(res);
}

const server = http.createServer(async (req, res) => {
    if (req.url.startsWith('/api/')) {
        try {
            await handleApi(req, res);
        } catch (error) {
            console.error(error);
            if (!res.headersSent) {
                sendJson(res, error.status || 500, {
                    error: error.status ? 'طلب غير صالح' : 'حدث خطأ في الخادم'
                });
            }
        }
        return;
    }
    if (req.method !== 'GET') {
        res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Method Not Allowed');
        return;
    }
    serveStatic(req, res);
});

setInterval(() => {
    for (const [code, room] of rooms) {
        if (Date.now() - (room.touched || 0) > 6 * 3600e3) rooms.delete(code);
    }
}, 600000).unref();

setInterval(advanceDecisionTimers, 500).unref();

server.listen(PORT, () => console.log(`Coup multiplayer server listening on port ${PORT}`));

module.exports = server;

const { MAX_PLAYERS, cleanName } = require('../security/validation');

const rooms = new Map();
const DEFAULT_AVATAR_ID = 'avatar-01';
const AVATAR_IDS = new Set(Array.from({ length: 15 }, (_, index) => `avatar-${String(index + 1).padStart(2, '0')}`));
const BOT_NAMES = [
    { ar: 'الجنرال فكتور', en: 'General Victor' },
    { ar: 'البارونة سيلين', en: 'Baroness Celine' },
    { ar: 'المستشار أورين', en: 'Counselor Oren' },
    { ar: 'الملك راكان', en: 'King Rakan' },
    { ar: 'ليليان', en: 'Lilian' }
];

function createCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code;
    do {
        code = '';
        for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
    } while (rooms.has(code));
    return code;
}

function findRoom(code) {
    const room = rooms.get(String(code || '').trim().toUpperCase());
    if (room) room.touched = Date.now();
    return room;
}

function getPlayerId(room, token) {
    if (!room || typeof token !== 'string' || !token) return null;
    return (room.players.find(player => player.token === token) || {}).id || null;
}

function isValidAvatarId(avatarId) {
    return AVATAR_IDS.has(avatarId);
}

function normalizeAvatarId(avatarId) {
    if (avatarId === undefined) return DEFAULT_AVATAR_ID;
    return isValidAvatarId(avatarId) ? avatarId : null;
}

function createRoom(rawName, rawAvatarId) {
    const name = cleanName(rawName);
    if (!name) return { error: 'الاسم مطلوب', status: 400 };
    const avatarId = normalizeAvatarId(rawAvatarId);
    if (!avatarId) return { error: 'الصورة المختارة غير صالحة', status: 400 };

    const code = createCode();
    const id = `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
    const token = `t${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
    const room = {
        code, hostId: id, started: false, deck: [], players: [],
        turnIndex: 0, phase: 'LOBBY', pendingInfluence: null,
        pending: null, exchange: null, continuation: null, reactions: {},
        treasury: 30, log: ['تم إنشاء الغرفة'], winnerId: null, lastAction: null
    };
    room.players.push({ id, token, name, avatarId, coins: 2, cards: [], eliminated: false });
    rooms.set(code, room);
    return { roomCode: code, playerId: token };
}

function joinRoom(rawCode, rawName, rawAvatarId) {
    const room = findRoom(rawCode);
    if (!room) return { error: 'كود الغرفة غير صحيح', status: 404 };
    if (room.started) return { error: 'الجولة بدأت بالفعل', status: 400 };
    if (room.players.length >= MAX_PLAYERS) return { error: 'الغرفة ممتلئة', status: 400 };

    const name = cleanName(rawName);
    if (!name) return { error: 'الاسم مطلوب', status: 400 };
    const avatarId = normalizeAvatarId(rawAvatarId);
    if (!avatarId) return { error: 'الصورة المختارة غير صالحة', status: 400 };
    if (room.players.some(player => player.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
        return { error: 'الاسم مستخدم في هذه الغرفة', status: 400 };
    }

    const id = `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
    const token = `t${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
    room.players.push({ id, token, name, avatarId, coins: 2, cards: [], eliminated: false });
    return { roomCode: room.code, playerId: token, playerName: name };
}

function leaveRoom(rawCode, token) {
    const room = findRoom(rawCode);
    if (!room) return { error: 'الغرفة غير موجودة', status: 404 };

    const player = room.players.find(item => item.token === token);
    if (!player) return { error: 'جلسة اللاعب غير موجودة', status: 404 };

    if (room.started) {
        const remainingHumans = room.players.filter(item => item.id !== player.id && !item.isBot);
        if (remainingHumans.length === 0) {
            rooms.delete(room.code);
            return { ok: true, roomEnded: true };
        }

        player.isBot = true;
        player.token = null;
        player.name = 'Bot';
        player.nameAr = 'بوت مغادر';
        player.nameEn = 'Departed bot';
        if (room.hostId === player.id) room.hostId = remainingHumans[0].id;
        room.touched = Date.now();
        return { ok: true, room, player };
    }

    room.players = room.players.filter(item => item.id !== player.id);
    if (room.hostId === player.id) {
        const nextHost = room.players.find(item => !item.isBot);
        if (!nextHost) {
            rooms.delete(room.code);
            return { ok: true, roomEnded: true };
        }
        room.hostId = nextHost.id;
    }
    if (room.players.length === 0) rooms.delete(room.code);
    room.touched = Date.now();
    return { ok: true, room };
}

function addBot(room) {
    if (room.started) return { error: 'لا يمكن إضافة بوت بعد بدء الجولة', status: 400 };
    if (room.players.length >= MAX_PLAYERS) return { error: 'الغرفة ممتلئة', status: 400 };

    const availableNames = BOT_NAMES.filter(candidate => !room.players.some(player => {
        const names = [player.name, player.nameAr, player.nameEn]
            .filter(Boolean)
            .map(name => name.toLocaleLowerCase());
        return names.includes(candidate.ar.toLocaleLowerCase()) ||
            names.includes(candidate.en.toLocaleLowerCase());
    }));
    if (availableNames.length === 0) return { error: 'لا توجد أسماء بوتات متاحة', status: 400 };

    const name = availableNames[Math.floor(Math.random() * availableNames.length)];
    const id = `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
    const bot = {
        id,
        isBot: true,
        name: name.ar,
        nameAr: name.ar,
        nameEn: name.en,
        coins: 2,
        cards: [],
        eliminated: false
    };
    room.players.push(bot);
    room.touched = Date.now();
    return { bot };
}

module.exports = { addBot, createRoom, findRoom, getPlayerId, isValidAvatarId, joinRoom, leaveRoom, rooms };

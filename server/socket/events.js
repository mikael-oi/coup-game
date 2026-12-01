const { addBot, createRoom, findRoom, getPlayerId, isValidAvatarId, joinRoom, leaveRoom, rooms } = require('../rooms/roomManager');
const { ACTION_COSTS, ACTION_TYPES, TARGET_ACTIONS } = require('../security/validation');
const { shuffle } = require('../game/deck');
const { CHAR_AR, activeCards, addLog, alive, allResponded, blockEligible, stateFor } = require('../game/rules');
const { advanceBots } = require('../game/bots');
const { advanceAfterActionClaim, performAction, resolveAction, resolveChallenge, startGame, resetLobby } = require('../game/gameEngine');
const { finishTurn } = require('../game/turnManager');

function advanceDecisionTimers() {
    for (const room of rooms.values()) {
        if (!room.started || !room.decisionDeadline || room.phase === 'GAME_OVER') continue;
        if (Date.now() < room.decisionDeadline) continue;

        if (room.phase === 'PLAYER_TURN') {
            const actor = room.players[room.turnIndex];
            if (actor?.isBot) {
                room.decisionDeadline = null;
                advanceBots(room);
            } else if (actor) {
                performAction(room, actor, 'income', null);
                addLog(room, `انتهت مهلة ${actor.name}، لذلك نفّذ دخلاً تلقائياً.`);
                advanceBots(room);
            }
        } else if (room.phase === 'ACTION_CHALLENGE' || room.phase === 'BLOCK_CHALLENGE') {
            const pending = room.pending;
            const claimantId = room.phase === 'ACTION_CHALLENGE' ? pending?.actorId : pending?.blockerId;
            for (const player of alive(room)) {
                if (player.isBot || player.id === claimantId || pending.responded.has(player.id)) continue;
                pending.responded.add(player.id);
                player.reaction = 'pass';
                room.reactions[player.id] = 'pass';
                addLog(room, `انتهت مهلة ${player.name}، وتم اعتبار رده موافقة.`);
            }
            room.decisionDeadline = null;
            if (room.phase === 'ACTION_CHALLENGE' && allResponded(room, claimantId)) {
                advanceAfterActionClaim(room);
            } else if (room.phase === 'BLOCK_CHALLENGE') {
                const remainingHumans = alive(room).filter(player => !player.isBot && player.id !== claimantId);
                if (remainingHumans.every(player => pending.responded.has(player.id))) finishTurn(room);
            }
            advanceBots(room);
        } else if (room.phase === 'BLOCK_RESPONSE' && room.pending) {
            const eligible = blockEligible(room, room.pending);
            for (const player of eligible) {
                if (player.isBot || room.pending.responded.has(player.id)) continue;
                room.pending.responded.add(player.id);
                room.reactions[player.id] = 'pass';
                addLog(room, `انتهت مهلة ${player.name}، ولم يصدر عنّه صدّ.`);
            }
            room.decisionDeadline = null;
            if (eligible.every(player => room.pending.responded.has(player.id))) resolveAction(room);
            advanceBots(room);
        } else if (room.phase === 'LOSE_INFLUENCE' && room.pendingInfluence) {
            const player = room.players.find(item => item.id === room.pendingInfluence.playerId);
            const card = player ? activeCards(player)[0] : null;
            room.decisionDeadline = null;
            if (card) {
                card.revealed = true;
                player.eliminated = player.cards.every(item => item.revealed);
                addLog(room, `انتهت مهلة ${player.name}، واختار النظام بطاقة مفقودة.`);
                if (player.eliminated) addLog(room, `تم إقصاء ${player.name}.`);
                const continuation = room.continuation;
                room.continuation = null;
                room.pendingInfluence = null;
                if (continuation) continuation();
            }
            advanceBots(room);
        } else if (room.phase === 'EXCHANGE_SELECTION' && room.exchange) {
            const exchange = room.exchange;
            const player = room.players.find(item => item.id === exchange.playerId);
            if (player) {
                exchange.indices.forEach((cardIndex, index) => {
                    player.cards[cardIndex].char = exchange.pool[index];
                });
                exchange.pool.slice(exchange.keepCount).forEach(char => room.deck.push(char));
                shuffle(room.deck);
                addLog(room, `انتهت مهلة ${player.name}، واختار النظام بطاقات التبادل.`);
            }
            room.exchange = null;
            room.decisionDeadline = null;
            finishTurn(room);
            advanceBots(room);
        }
    }
}

function readJson(req) {
    return new Promise((resolve, reject) => {
        let body = '';
        req.on('data', chunk => {
            body += chunk;
            if (body.length > 100000) req.destroy();
        });
        req.on('end', () => {
            try { resolve(body ? JSON.parse(body) : {}); }
            catch (error) { error.status = 400; reject(error); }
        });
    });
}

function sendJson(res, status, value) {
    res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Allow-Methods': 'GET,POST,OPTIONS'
    });
    res.end(JSON.stringify(value));
}

async function handleApi(req, res) {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (req.method === 'OPTIONS') return sendJson(res, 204, {});
    if (req.method === 'GET' && url.pathname === '/api/health') {
        return sendJson(res, 200, { ok: true, rooms: rooms.size });
    }
    if (req.method === 'POST' && url.pathname === '/api/create') {
        const body = await readJson(req);
        const result = createRoom(body.name, body.avatarId);
        if (result.error) return sendJson(res, result.status, { error: result.error });
        return sendJson(res, 200, result);
    }
    if (req.method === 'POST' && url.pathname === '/api/join') {
        const body = await readJson(req);
        const result = joinRoom(body.roomCode, body.name, body.avatarId);
        if (result.error) return sendJson(res, result.status, { error: result.error });
        addLog(findRoom(result.roomCode), `انضم ${result.playerName} إلى الغرفة.`);
        return sendJson(res, 200, { roomCode: result.roomCode, playerId: result.playerId });
    }
    if (req.method === 'POST' && url.pathname === '/api/avatar') {
        const body = await readJson(req);
        const room = findRoom(body.roomCode);
        if (!room) return sendJson(res, 404, { error: 'الغرفة غير موجودة' });
        const player = room.players.find(item => item.token === body.playerId);
        if (!player || player.isBot) return sendJson(res, 403, { error: 'جلسة اللاعب غير صالحة' });
        if (!isValidAvatarId(body.avatarId)) return sendJson(res, 400, { error: 'الصورة المختارة غير صالحة' });
        player.avatarId = body.avatarId;
        room.touched = Date.now();
        return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'POST' && url.pathname === '/api/leave') {
        const body = await readJson(req);
        const result = leaveRoom(body.roomCode, body.playerId);
        if (result.error) return sendJson(res, result.status, { error: result.error });
        if (result.room && result.room.started) {
            const pendingInfluence = result.room.pendingInfluence;
            if (pendingInfluence?.playerId === result.player.id) {
                const activeCards = result.player.cards.filter(card => !card.revealed);
                const card = activeCards[Math.floor(Math.random() * activeCards.length)];
                if (card) {
                    card.revealed = true;
                    result.player.eliminated = result.player.cards.every(item => item.revealed);
                    addLog(result.room, `كشف ${result.player.name} بطاقة ${CHAR_AR[card.char]}.`);
                    if (result.player.eliminated) addLog(result.room, `تم إقصاء ${result.player.name}.`);
                }
                const continuation = result.room.continuation;
                result.room.continuation = null;
                result.room.pendingInfluence = null;
                if (continuation) continuation();
            }
            advanceBots(result.room);
        }
        return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'POST' && url.pathname === '/api/bot') {
        const body = await readJson(req);
        const room = findRoom(body.roomCode);
        if (!room) return sendJson(res, 404, { error: 'الغرفة غير موجودة' });
        if (room.hostId !== getPlayerId(room, body.playerId)) return sendJson(res, 403, { error: 'فقط المضيف يستطيع إضافة بوت' });
        const result = addBot(room);
        if (result.error) return sendJson(res, result.status, { error: result.error });
        addLog(room, `انضم ${result.bot.name} إلى الغرفة.`);
        return sendJson(res, 200, { ok: true, bot: { id: result.bot.id, name: result.bot.name } });
    }
    if (req.method === 'GET' && url.pathname === '/api/state') {
        const room = findRoom(url.searchParams.get('room'));
        const playerId = url.searchParams.get('player');
        if (!room || !room.players.some(player => player.token === playerId)) {
            return sendJson(res, 404, { error: 'الغرفة أو الجلسة غير موجودة' });
        }
        return sendJson(res, 200, { room: stateFor(room, playerId) });
    }
    if (req.method === 'POST' && url.pathname === '/api/start') {
        const body = await readJson(req);
        const room = findRoom(body.roomCode);
        if (!room) return sendJson(res, 404, { error: 'الغرفة غير موجودة' });
        if (room.hostId !== getPlayerId(room, body.playerId)) return sendJson(res, 403, { error: 'فقط المضيف يبدأ الجولة' });
        if (room.started) return sendJson(res, 400, { error: 'الجولة بدأت بالفعل' });
        if (room.players.length < 2) return sendJson(res, 400, { error: 'يلزم لاعبان على الأقل' });
        startGame(room);
        advanceBots(room);
        return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'POST' && url.pathname === '/api/action') {
        const body = await readJson(req);
        const room = findRoom(body.roomCode);
        if (!room || room.phase !== 'PLAYER_TURN') return sendJson(res, 400, { error: 'ليس دورك الآن' });
        const actor = room.players[room.turnIndex];
        if (!actor || actor.id !== getPlayerId(room, body.playerId) || actor.eliminated) return sendJson(res, 403, { error: 'ليس دورك الآن' });
        const type = String(body.type || '');
        if (!ACTION_TYPES.has(type)) {
            return sendJson(res, 400, { error: 'حركة غير صحيحة' });
        }
        if (actor.coins >= 10 && type !== 'coup') return sendJson(res, 400, { error: 'الانقلاب إجباري عند 10 عملات' });
        if (ACTION_COSTS[type] && actor.coins < ACTION_COSTS[type]) return sendJson(res, 400, { error: 'ليس لديك عملات كافية' });
        let targetId = body.targetId || null;
        if (TARGET_ACTIONS.has(type)) {
            const target = room.players.find(player => player.id === targetId && !player.eliminated && player.id !== actor.id);
            if (!target) return sendJson(res, 400, { error: 'اختر هدفاً صحيحاً' });
            targetId = target.id;
        } else if (targetId) {
            return sendJson(res, 400, { error: 'هذه الحركة لا تقبل هدفاً' });
        }
        performAction(room, actor, type, targetId);
        advanceBots(room);
        return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'POST' && url.pathname === '/api/respond') {
        const body = await readJson(req);
        const room = findRoom(body.roomCode);
        const decision = body.decision;
        if (!room || !['ACTION_CHALLENGE', 'BLOCK_CHALLENGE', 'BLOCK_RESPONSE'].includes(room.phase) || !room.pending) {
            return sendJson(res, 400, { error: 'لا توجد نافذة تفاعل حالية' });
        }
        const player = room.players.find(item => item.id === getPlayerId(room, body.playerId));
        const pending = room.pending;
        const claimantId = room.phase === 'ACTION_CHALLENGE' ? pending.actorId
            : room.phase === 'BLOCK_CHALLENGE' ? pending.blockerId : pending.actorId;
        const canChallenge = room.phase !== 'BLOCK_RESPONSE' && player && !player.eliminated && player.id !== claimantId;
        if (!player || player.eliminated || player.id === claimantId) return sendJson(res, 403, { error: 'لا يمكنك التفاعل في هذه المرحلة' });
        if (room.phase === 'BLOCK_RESPONSE' && !blockEligible(room, pending).some(item => item.id === player.id)) {
            return sendJson(res, 403, { error: 'لا يحق لك صد هذه الحركة' });
        }
        if (pending.responded.has(player.id) && decision === 'challenge') return sendJson(res, 400, { error: 'لقد سجلت ردك بالفعل' });
        if (decision === 'challenge') {
            if (!canChallenge) return sendJson(res, 400, { error: 'هذا الادعاء لا يمكن تحديه الآن' });
            const char = room.phase === 'ACTION_CHALLENGE' ? pending.claimedChar : pending.blockChar;
            const stage = room.phase;
            room.reactions[player.id] = 'challenge';
            addLog(room, `تحدّى ${player.name} ادعاء ${room.players.find(p => p.id === claimantId).name}.`);
            resolveChallenge(room, player.id, claimantId, char, stage);
            advanceBots(room);
            return sendJson(res, 200, { ok: true });
        }
        if (decision !== 'pass') return sendJson(res, 400, { error: 'اختيار تفاعل غير صالح' });
        if (pending.responded.has(player.id)) return sendJson(res, 400, { error: 'لقد سجلت ردك بالفعل' });
        pending.responded.add(player.id);
        room.reactions[player.id] = 'pass';
        if (room.phase === 'BLOCK_RESPONSE') {
            const eligible = blockEligible(room, pending);
            if (eligible.every(item => pending.responded.has(item.id))) resolveAction(room);
        } else if (allResponded(room, claimantId)) {
            if (room.phase === 'ACTION_CHALLENGE') advanceAfterActionClaim(room);
            else finishTurn(room);
        }
        advanceBots(room);
        return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'POST' && url.pathname === '/api/block') {
        const body = await readJson(req);
        const room = findRoom(body.roomCode);
        if (!room || room.phase !== 'BLOCK_RESPONSE' || !room.pending) {
            return sendJson(res, 400, { error: 'لا يمكن صد الحركة الآن' });
        }
        const blocker = room.players.find(player => player.id === getPlayerId(room, body.playerId));
        const action = room.pending;
        if (!blocker || blocker.eliminated || blocker.id === action.actorId) return sendJson(res, 403, { error: 'لا يمكنك صد هذه الحركة' });
        const allowed = action.type === 'foreign_aid'
            ? blocker.id !== action.actorId && body.char === 'duke'
            : action.targetId === blocker.id && (
                (action.type === 'assassinate' && body.char === 'contessa') ||
                (action.type === 'steal' && ['captain', 'ambassador'].includes(body.char))
            );
        if (!allowed) return sendJson(res, 400, { error: 'هذه الشخصية لا تستطيع صد الحركة' });
        action.blockerId = blocker.id;
        action.blockChar = body.char;
        action.responded = new Set();
        room.reactions = {};
        room.phase = 'BLOCK_CHALLENGE';
        room.decisionDeadline = Date.now() + 30000;
        addLog(room, `صدّ ${blocker.name} الحركة مدعياً ${CHAR_AR[body.char]}.`);
        if (alive(room).every(player => player.id === blocker.id)) finishTurn(room);
        advanceBots(room);
        return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'POST' && url.pathname === '/api/lose') {
        const body = await readJson(req);
        const room = findRoom(body.roomCode);
        if (!room || room.phase !== 'LOSE_INFLUENCE' || !room.pendingInfluence) {
            return sendJson(res, 400, { error: 'لا يوجد نفوذ مطلوب كشفه' });
        }
        if (room.pendingInfluence.playerId !== getPlayerId(room, body.playerId)) return sendJson(res, 403, { error: 'ليس دورك للكشف' });
        const player = room.players.find(item => item.id === getPlayerId(room, body.playerId));
        const card = player?.cards[Number(body.cardIndex)];
        if (!card || card.revealed) return sendJson(res, 400, { error: 'بطاقة غير صالحة' });
        card.revealed = true;
        player.eliminated = player.cards.every(item => item.revealed);
        addLog(room, `كشف ${player.name} بطاقة ${CHAR_AR[card.char]}.`);
        if (player.eliminated) addLog(room, `تم إقصاء ${player.name}.`);
        const continuation = room.continuation;
        room.continuation = null;
        room.pendingInfluence = null;
        continuation();
        advanceBots(room);
        return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'POST' && url.pathname === '/api/exchange') {
        const body = await readJson(req);
        const room = findRoom(body.roomCode);
        const exchange = room?.exchange;
        if (!room || room.phase !== 'EXCHANGE_SELECTION' || !exchange || exchange.playerId !== getPlayerId(room, body.playerId)) {
            return sendJson(res, 400, { error: 'لا يوجد تبادل مطلوب منك' });
        }
        const selected = body.selectedIndices;
        if (!Array.isArray(selected) || selected.length !== exchange.keepCount ||
            new Set(selected).size !== selected.length ||
            selected.some(index => !Number.isInteger(index) || index < 0 || index >= exchange.pool.length)) {
            return sendJson(res, 400, { error: 'اختيار بطاقات غير صالح' });
        }
        const player = room.players.find(item => item.id === exchange.playerId);
        const selectedSet = new Set(selected);
        exchange.indices.forEach((cardIndex, index) => {
            player.cards[cardIndex].char = exchange.pool[selected[index]];
        });
        exchange.pool.forEach((char, index) => {
            if (!selectedSet.has(index)) room.deck.push(char);
        });
        shuffle(room.deck);
        room.exchange = null;
        addLog(room, `أكمل ${player.name} تبادل النفوذ.`);
        finishTurn(room);
        advanceBots(room);
        return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'POST' && url.pathname === '/api/restart') {
        const body = await readJson(req);
        const room = findRoom(body.roomCode);
        if (!room) return sendJson(res, 404, { error: 'الغرفة غير موجودة' });
        if (room.hostId !== getPlayerId(room, body.playerId)) return sendJson(res, 403, { error: 'فقط المضيف يستطيع إعادة الجولة' });
        if (room.phase !== 'GAME_OVER') return sendJson(res, 400, { error: 'لا يمكن إعادة الجولة قبل انتهائها' });
        resetLobby(room);
        return sendJson(res, 200, { ok: true });
    }
    return sendJson(res, 404, { error: 'المسار غير موجود' });
}

module.exports = { handleApi, sendJson, advanceDecisionTimers };

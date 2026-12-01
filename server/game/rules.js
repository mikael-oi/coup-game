const { getPlayerId } = require('../rooms/roomManager');

const CHAR_AR = {
    duke: 'الدوق',
    assassin: 'القاتل',
    captain: 'القبطان',
    ambassador: 'السفير',
    contessa: 'الكونتيسة'
};
const ACTION_AR = {
    tax: 'الضريبة',
    assassinate: 'الاغتيال',
    steal: 'السرقة',
    exchange: 'التبادل',
    foreign_aid: 'المساعدة الخارجية'
};

function alive(room) {
    return room.players.filter(player => !player.eliminated);
}

function activeCards(player) {
    return player.cards.filter(card => !card.revealed);
}

function addLog(room, message) {
    room.log.unshift(message);
    if (room.log.length > 40) room.log.pop();
}

function blockEligible(room, action) {
    if (action.type === 'foreign_aid') return alive(room).filter(player => player.id !== action.actorId);
    const target = room.players.find(player => player.id === action.targetId);
    return target && !target.eliminated ? [target] : [];
}

function awaiting(room) {
    const action = room.pending;
    if (!action || !['ACTION_CHALLENGE', 'BLOCK_CHALLENGE', 'BLOCK_RESPONSE'].includes(room.phase)) return [];
    const players = room.phase === 'BLOCK_RESPONSE'
        ? blockEligible(room, action)
        : alive(room).filter(player => player.id !== (room.phase === 'ACTION_CHALLENGE' ? action.actorId : action.blockerId));
    return players.filter(player => !action.responded.has(player.id)).map(player => player.id);
}

function stateFor(room, viewerToken) {
    const viewerId = getPlayerId(room, viewerToken);
    const viewerIndex = room.players.findIndex(player => player.id === viewerId);
    const ordered = [...room.players.slice(viewerIndex), ...room.players.slice(0, viewerIndex)];
    const pending = room.pending;
    return {
        code: room.code,
        hostId: room.hostId,
        started: room.started,
        deckCount: room.deck.length,
        treasury: room.treasury,
        phase: room.phase,
        decisionDeadline: room.decisionDeadline || null,
        reactions: { ...(room.reactions || {}) },
        turnIndex: ordered.findIndex(player => room.players[room.turnIndex]?.id === player.id),
        turnPlayerId: room.players[room.turnIndex]?.id || null,
        winnerId: room.winnerId,
        lastAction: room.lastAction || null,
        lastChallenge: room.lastChallenge || null,
        pendingInfluence: room.pendingInfluence,
        pendingAction: pending ? {
            type: pending.type,
            actorId: pending.actorId,
            targetId: pending.targetId,
            claimedChar: pending.claimedChar,
            blockerId: pending.blockerId,
            blockChar: pending.blockChar,
            reactedPlayerIds: [...pending.responded]
        } : null,
        exchange: room.exchange?.playerId === viewerId ? {
            pool: room.exchange.pool,
            keepCount: room.exchange.keepCount
        } : null,
        awaiting: awaiting(room),
        log: room.log,
        viewerId,
        players: ordered.map(player => ({
            id: player.id,
            name: player.name,
            nameAr: player.nameAr || player.name,
            nameEn: player.nameEn || player.name,
            isBot: Boolean(player.isBot),
            isHuman: !player.isBot,
            avatar: player.isBot ? '🤖' : '👤',
            avatarId: player.avatarId || null,
            coins: player.coins,
            eliminated: player.eliminated,
            cards: player.cards.map(card => player.id === viewerId || card.revealed
                ? { char: card.char, revealed: card.revealed }
                : { char: null, revealed: false }),
            speech: player.speech || ''
        }))
    };
}

function allResponded(room, excludedId) {
    return alive(room).every(player => player.id === excludedId || room.pending.responded.has(player.id));
}

module.exports = {
    ACTION_AR,
    CHAR_AR,
    activeCards,
    addLog,
    alive,
    allResponded,
    awaiting,
    blockEligible,
    stateFor
};

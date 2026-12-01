const { createDeck, shuffle } = require('./deck');
const { ACTION_AR, CHAR_AR, activeCards, addLog, alive, blockEligible } = require('./rules');
const { continueAfterActionClaim, finishTurn } = require('./turnManager');

function loseInfluence(room, playerId, reason, continuation) {
    const player = room.players.find(item => item.id === playerId);
    const cards = player ? activeCards(player) : [];
    if (!player || player.eliminated || cards.length === 0) {
        continuation();
        return;
    }
    if (cards.length === 1) {
        cards[0].revealed = true;
        player.eliminated = true;
        addLog(room, `تم إقصاء ${player.name}.`);
        continuation();
        return;
    }
    if (player.isBot) {
        const card = cards[Math.floor(Math.random() * cards.length)];
        card.revealed = true;
        player.eliminated = player.cards.every(item => item.revealed);
        addLog(room, `كشف ${player.name} بطاقة ${CHAR_AR[card.char]}.`);
        if (player.eliminated) addLog(room, `تم إقصاء ${player.name}.`);
        continuation();
        return;
    }
    room.phase = 'LOSE_INFLUENCE';
    room.pendingInfluence = { playerId, reason };
    room.continuation = continuation;
    room.decisionDeadline = Date.now() + 30000;
}

function replaceClaimedCard(room, player, char) {
    const index = player.cards.findIndex(card => !card.revealed && card.char === char);
    if (index < 0) return false;
    room.deck.push(player.cards[index].char);
    shuffle(room.deck);
    player.cards[index].char = room.deck.pop();
    return true;
}

function advanceAfterActionClaim(room) {
    continueAfterActionClaim(room, resolveAction);
}

function resolveAction(room) {
    const action = room.pending;
    const actor = room.players.find(player => player.id === action.actorId);
    const target = action.targetId ? room.players.find(player => player.id === action.targetId) : null;
    if (!actor || actor.eliminated) return finishTurn(room);

    if (action.type === 'income') {
        const coinsBefore = actor.coins;
        const amount = Math.min(1, room.treasury);
        actor.coins += amount;
        room.treasury -= amount;
        addLog(room, `حصل ${actor.name} على ${amount} عملة.`);
        room.lastAction = { type: action.type, actorId: actor.id, targetId: null, amount, coinsBefore, coinsAfter: actor.coins };
    } else if (action.type === 'foreign_aid') {
        const coinsBefore = actor.coins;
        const amount = Math.min(2, room.treasury);
        actor.coins += amount;
        room.treasury -= amount;
        addLog(room, `حصل ${actor.name} على ${amount} عملة كمساعدة خارجية.`);
        room.lastAction = { type: action.type, actorId: actor.id, targetId: null, amount, coinsBefore, coinsAfter: actor.coins };
    } else if (action.type === 'tax') {
        const coinsBefore = actor.coins;
        const amount = Math.min(3, room.treasury);
        actor.coins += amount;
        room.treasury -= amount;
        addLog(room, `حصل ${actor.name} على ${amount} عملة بالضريبة.`);
        room.lastAction = { type: action.type, actorId: actor.id, targetId: null, amount, coinsBefore, coinsAfter: actor.coins };
    } else if (action.type === 'steal' && target && !target.eliminated) {
        const actorCoinsBefore = actor.coins;
        const targetCoinsBefore = target.coins;
        const amount = Math.min(2, target.coins);
        target.coins -= amount;
        actor.coins += amount;
        addLog(room, `سرق ${actor.name} ${amount} عملة من ${target.name}.`);
        room.lastAction = {
            type: action.type, actorId: actor.id, targetId: target.id,
            amount, actorCoinsBefore, actorCoinsAfter: actor.coins,
            targetCoinsBefore, targetCoinsAfter: target.coins
        };
    } else if ((action.type === 'coup' || action.type === 'assassinate') && target && !target.eliminated) {
        addLog(room, action.type === 'coup'
            ? `نفذ ${actor.name} انقلاباً ضد ${target.name}.`
            : `اغتال ${actor.name} نفوذاً لدى ${target.name}.`);
        const reason = action.type === 'coup'
            ? `نفذ ${actor.name} انقلاباً ضدك!`
            : `تم اغتيالك بواسطة ${actor.name}!`;
        loseInfluence(room, target.id, reason, () => finishTurn(room));
        return;
    } else if (action.type === 'exchange') {
        const active = activeCards(actor);
        const pool = active.map(card => card.char);
        for (let i = 0; i < 2; i++) {
            const drawn = room.deck.pop();
            if (drawn) pool.push(drawn);
        }
        room.exchange = {
            playerId: actor.id,
            indices: actor.cards.map((card, index) => !card.revealed ? index : -1).filter(index => index >= 0),
            pool,
            keepCount: active.length
        };
        room.phase = 'EXCHANGE_SELECTION';
        room.decisionDeadline = Date.now() + 30000;
        addLog(room, `بدأ ${actor.name} تبادل النفوذ مع رزمة الكروت.`);
        return;
    }
    finishTurn(room);
}

function resolveChallenge(room, challengerId, claimantId, char, claimStage) {
    const claimant = room.players.find(player => player.id === claimantId);
    const challenger = room.players.find(player => player.id === challengerId);
    const action = room.pending;
    room.players.forEach(player => { player.speech = ''; });
    if (challenger) challenger.speech = 'أتحدّى ادعاءك!';
    const truthful = claimant && activeCards(claimant).some(card => card.char === char);
    action.responded = new Set();
    room.lastChallenge = {
        truthful,
        challengerId,
        claimantId,
        char,
        stage: claimStage
    };
    if (truthful) {
        claimant.speech = `هذه بطاقتي ${CHAR_AR[char]}!`;
        replaceClaimedCard(room, claimant, char);
        addLog(room, `ثبت ${claimant.name} امتلاكه بطاقة ${CHAR_AR[char]}، فاستبدلها وخسر المتحدي نفوذاً.`);
        loseInfluence(room, challengerId, `فشل تحديك لادعاء ${claimant.name}.`, () => {
            if (claimStage === 'ACTION_CHALLENGE') advanceAfterActionClaim(room);
            else finishTurn(room);
        });
    } else {
        claimant.speech = 'تم كشف ادّعائي!';
        addLog(room, `كان ادعاء ${claimant.name} بامتلاك ${CHAR_AR[char]} كاذباً.`);
        if (claimStage === 'ACTION_CHALLENGE' && action.type === 'assassinate') {
            claimant.coins += 3;
            room.treasury -= 3;
        }
        loseInfluence(room, claimantId, `ثبت كذب ادعائك أمام ${room.players.find(player => player.id === challengerId).name}.`, () => {
            if (claimStage === 'ACTION_CHALLENGE') finishTurn(room);
            else resolveAction(room);
        });
    }
}

function startGame(room) {
    room.deck = createDeck();
    room.players.forEach(player => {
        player.coins = 2;
        player.eliminated = false;
        player.cards = [
            { char: room.deck.pop(), revealed: false },
            { char: room.deck.pop(), revealed: false }
        ];
    });
    room.treasury = 30;
    room.started = true;
    room.pendingInfluence = null;
    room.continuation = null;
    room.turnIndex = 0;
    room.phase = 'PLAYER_TURN';
    room.pending = null;
    room.exchange = null;
    room.reactions = {};
    room.winnerId = null;
    room.lastAction = null;
    room.lastChallenge = null;
    room.lastChallenge = null;
    room.decisionDeadline = Date.now() + 30000;
    room.log = ['بدأت جولة جديدة!'];
}

function resetLobby(room) {
    room.started = false;
    room.phase = 'LOBBY';
    room.deck = [];
    room.pendingInfluence = null;
    room.continuation = null;
    room.turnIndex = 0;
    room.pending = null;
    room.exchange = null;
    room.reactions = {};
    room.winnerId = null;
    room.lastAction = null;
    room.treasury = 30;
    room.players.forEach(player => {
        player.coins = 2;
        player.eliminated = false;
        player.cards = [];
    });
    room.log = ['انتهت الجولة؛ بانتظار المضيف لبدء جولة جديدة!'];
}

function performAction(room, actor, type, targetId) {
    room.reactions = {};
    room.lastAction = null;
    room.lastChallenge = null;
    room.players.forEach(player => { player.speech = ''; });
    const actionText = {
        income: 'أعلن دخلاً',
        foreign_aid: 'طلب مساعدة خارجية',
        tax: 'أعلن ضريبة الدوق',
        steal: 'أعلن السرقة',
        assassinate: 'أعلن اغتيالاً',
        coup: 'نفّذ انقلاباً',
        exchange: 'أعلن التبادل'
    };
    actor.speech = actionText[type] || 'نفّذ حركة';
    room.decisionDeadline = Date.now() + 30000;
    if (type === 'income') {
        room.pending = { type, actorId: actor.id, targetId: null, responded: new Set() };
        resolveAction(room);
    } else if (type === 'coup') {
        actor.coins -= 7;
        room.treasury += 7;
        room.pending = { type, actorId: actor.id, targetId, responded: new Set() };
        resolveAction(room);
    } else if (type === 'foreign_aid') {
        room.pending = { type, actorId: actor.id, targetId: null, responded: new Set() };
        addLog(room, `طلب ${actor.name} مساعدة خارجية.`);
        room.phase = 'BLOCK_RESPONSE';
        if (blockEligible(room, room.pending).length === 0) resolveAction(room);
    } else {
        if (type === 'assassinate') {
            actor.coins -= 3;
            room.treasury += 3;
        }
        const claims = { tax: 'duke', assassinate: 'assassin', steal: 'captain', exchange: 'ambassador' };
        room.pending = { type, actorId: actor.id, targetId, claimedChar: claims[type], responded: new Set() };
        addLog(room, `أعلن ${actor.name} ${ACTION_AR[type]} (يدّعي ${CHAR_AR[claims[type]]})${targetId ? ' ضد ' + room.players.find(player => player.id === targetId).name : ''}.`);
        room.phase = 'ACTION_CHALLENGE';
        if (alive(room).every(player => player.id === actor.id)) advanceAfterActionClaim(room);
    }
}

module.exports = {
    advanceAfterActionClaim,
    finishTurn,
    loseInfluence,
    performAction,
    resolveAction,
    resolveChallenge,
    startGame,
    resetLobby
};

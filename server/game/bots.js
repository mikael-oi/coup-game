const {
    activeCards,
    addLog,
    alive,
    allResponded,
    blockEligible,
    CHAR_AR
} = require('./rules');
const {
    advanceAfterActionClaim,
    finishTurn,
    performAction,
    resolveAction,
    resolveChallenge
} = require('./gameEngine');

const { shuffle } = require('./deck');
const EXCHANGE_PRIORITY = { duke: 5, captain: 4, assassin: 3, contessa: 2, ambassador: 1 };

function hasCard(player, character) {
    return activeCards(player).some(card => card.char === character);
}

function chooseTarget(room, bot) {
    return alive(room)
        .filter(player => player.id !== bot.id)
        .sort((left, right) => {
            if (left.isBot !== right.isBot) return left.isBot ? 1 : -1;
            return right.coins - left.coins;
        })[0];
}

// Copies of a character the bot can be sure about: its own hidden cards plus every revealed card
function knownCopies(room, bot, char) {
    let count = activeCards(bot).filter(card => card.char === char).length;
    room.players.forEach(player => {
        player.cards.forEach(card => { if (card.revealed && card.char === char) count++; });
    });
    return count;
}

function shouldChallenge(room, bot, char, isTarget) {
    if (knownCopies(room, bot, char) >= 3) return Math.random() < 0.95; // all copies accounted for: certain bluff
    return Math.random() < (isTarget ? 0.25 : 0.1);
}

function chooseBotBlock(bot, action) {
    const options = action.type === 'foreign_aid' ? ['duke']
        : action.targetId !== bot.id ? []
        : action.type === 'assassinate' ? ['contessa']
        : action.type === 'steal' ? ['captain', 'ambassador'] : [];
    if (!options.length) return null;
    const owned = options.find(char => hasCard(bot, char));
    if (owned) return owned;
    // occasional bluff block
    const bluffChance = action.type === 'assassinate' ? 0.3 : 0.12;
    return Math.random() < bluffChance ? options[Math.floor(Math.random() * options.length)] : null;
}

function playBotTurn(room, bot) {
    const target = chooseTarget(room, bot);
    if (!target) {
        finishTurn(room);
        return;
    }

    const bluff = chance => Math.random() < chance;
    if (bot.coins >= 10 || (bot.coins >= 7 && bluff(0.85))) {
        performAction(room, bot, 'coup', target.id);
    } else if (bot.coins >= 3 && (hasCard(bot, 'assassin') || bluff(0.15))) {
        performAction(room, bot, 'assassinate', target.id);
    } else if (target.coins > 0 && (hasCard(bot, 'captain') || bluff(0.15))) {
        performAction(room, bot, 'steal', target.id);
    } else if (hasCard(bot, 'duke') || bluff(0.2)) {
        performAction(room, bot, 'tax', null);
    } else if (hasCard(bot, 'ambassador') && bluff(0.4)) {
        performAction(room, bot, 'exchange', null);
    } else {
        performAction(room, bot, 'foreign_aid', null);
    }
}

function advanceBots(room) {
    for (let step = 0; step < 200; step++) {
        if (room.phase === 'GAME_OVER') return;

        if (room.phase === 'PLAYER_TURN') {
            const bot = room.players[room.turnIndex];
            if (!bot || !bot.isBot || bot.eliminated) return;
            playBotTurn(room, bot);
            continue;
        }

        if (room.phase === 'ACTION_CHALLENGE' || room.phase === 'BLOCK_CHALLENGE') {
            const stage = room.phase;
            const claimantId = stage === 'ACTION_CHALLENGE' ? room.pending.actorId : room.pending.blockerId;
            const char = stage === 'ACTION_CHALLENGE' ? room.pending.claimedChar : room.pending.blockChar;
            let challenged = false;
            for (const bot of alive(room)) {
                if (!bot.isBot || bot.id === claimantId || room.pending.responded.has(bot.id)) continue;
                const isTarget = room.pending.targetId === bot.id;
                if (shouldChallenge(room, bot, char, isTarget)) {
                    const claimant = room.players.find(player => player.id === claimantId);
                    room.reactions[bot.id] = 'challenge';
                    room.players.forEach(player => { player.speech = ''; });
                    bot.speech = 'أتحدّى ادعاءك!';
                    addLog(room, `تحدّى ${bot.name} ادعاء ${claimant.name} (${CHAR_AR[char]}).`);
                    resolveChallenge(room, bot.id, claimantId, char, stage);
                    challenged = true;
                    break;
                }
                room.pending.responded.add(bot.id);
                room.reactions[bot.id] = 'pass';
            }
            if (challenged) continue;
            if (!allResponded(room, claimantId)) return;
            if (room.phase === 'ACTION_CHALLENGE') advanceAfterActionClaim(room, resolveAction);
            else finishTurn(room);
            continue;
        }

        if (room.phase === 'EXCHANGE_SELECTION') {
            const exchange = room.exchange;
            const bot = exchange && room.players.find(player => player.id === exchange.playerId);
            if (!bot || !bot.isBot) return;
            const pool = [...exchange.pool].sort((a, b) => EXCHANGE_PRIORITY[b] - EXCHANGE_PRIORITY[a]);
            const kept = pool.slice(0, exchange.keepCount);
            exchange.indices.forEach((cardIndex, i) => { bot.cards[cardIndex].char = kept[i]; });
            room.deck.push(...pool.slice(exchange.keepCount));
            shuffle(room.deck);
            room.exchange = null;
            addLog(room, `أكمل ${bot.name} تبادل النفوذ.`);
            finishTurn(room);
            continue;
        }

        if (room.phase === 'BLOCK_RESPONSE') {
            const eligible = blockEligible(room, room.pending);
            const bot = eligible.find(player => player.isBot && !room.pending.responded.has(player.id));
            if (bot) {
                const blockChar = chooseBotBlock(bot, room.pending);
                if (blockChar) {
                    room.players.forEach(player => { player.speech = ''; });
                    bot.speech = `أصدّ الحركة ببطاقة ${CHAR_AR[blockChar]}!`;
                    room.pending.blockerId = bot.id;
                    room.pending.blockChar = blockChar;
                    room.pending.responded = new Set();
                    room.reactions = {};
                    room.phase = 'BLOCK_CHALLENGE';
                    addLog(room, `صدّ ${bot.name} الحركة مدعياً ${CHAR_AR[blockChar]}.`);
                } else {
                    room.pending.responded.add(bot.id);
                    room.reactions[bot.id] = 'pass';
                }
                continue;
            }
            if (!eligible.every(player => room.pending.responded.has(player.id))) return;
            resolveAction(room);
            continue;
        }

        return;
    }

    throw new Error('Bot processing exceeded the turn limit');
}

module.exports = { advanceBots };

const { addLog, alive, blockEligible } = require('./rules');

function finishTurn(room) {
    room.pending = null;
    room.pendingInfluence = null;
    room.continuation = null;
    room.decisionDeadline = null;
    const players = alive(room);
    if (players.length === 1) {
        room.phase = 'GAME_OVER';
        room.winnerId = players[0].id;
        addLog(room, `الفائز هو ${players[0].name}!`);
        return;
    }
    let checked = 0;
    do {
        room.turnIndex = (room.turnIndex + 1) % room.players.length;
        checked++;
    } while (room.players[room.turnIndex].eliminated && checked < room.players.length);
    room.phase = 'PLAYER_TURN';
    room.decisionDeadline = Date.now() + 30000;
}

function continueAfterActionClaim(room, resolveAction) {
    const action = room.pending;
    if (action.type === 'foreign_aid' || action.type === 'assassinate' || action.type === 'steal') {
        room.phase = 'BLOCK_RESPONSE';
        action.responded = new Set();
        room.decisionDeadline = Date.now() + 30000;
        if (blockEligible(room, action).length === 0) resolveAction(room);
        return;
    }
    resolveAction(room);
}

module.exports = { continueAfterActionClaim, finishTurn };

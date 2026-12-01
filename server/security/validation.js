const MAX_PLAYERS = 6;
const ACTION_TYPES = new Set([
    'income', 'foreign_aid', 'tax', 'steal', 'coup', 'assassinate', 'exchange'
]);
const ACTION_COSTS = { coup: 7, assassinate: 3 };
const TARGET_ACTIONS = new Set(['coup', 'assassinate', 'steal']);

function cleanName(value) {
    return String(value || '').replace(/[<>&"'`\u0000-\u001f]/g, '').trim().slice(0, 20);
}

module.exports = {
    ACTION_COSTS,
    ACTION_TYPES,
    MAX_PLAYERS,
    TARGET_ACTIONS,
    cleanName
};

const TYPES = ['duke', 'assassin', 'captain', 'ambassador', 'contessa'];

function shuffle(items) {
    for (let i = items.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
}

function createDeck() {
    return shuffle(TYPES.flatMap(type => [type, type, type]));
}

module.exports = { createDeck, shuffle, TYPES };

const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const { spawn } = require('node:child_process');
const path = require('node:path');

const { createDeck, shuffle, TYPES } = require('../server/game/deck');
const { activeCards, alive, blockEligible, stateFor } = require('../server/game/rules');
const { startGame, resetLobby, performAction, resolveChallenge, advanceAfterActionClaim, resolveAction } = require('../server/game/gameEngine');
const { finishTurn } = require('../server/game/turnManager');
const { createRoom, joinRoom, leaveRoom, addBot, findRoom, rooms } = require('../server/rooms/roomManager');
const { cleanName } = require('../server/security/validation');

test('cleanName removes unsafe characters and enforces length', () => {
  assert.equal(cleanName('  A<b>&"x`  '), 'Abx');
  assert.equal(cleanName('x'.repeat(30)), 'x'.repeat(20));
});

test('deck contains five characters with three cards each', () => {
  const deck = createDeck();
  assert.equal(deck.length, 15);
  for (const character of TYPES) {
    assert.equal(deck.filter(card => card === character).length, 3);
  }
  const original = ['a', 'b', 'c'];
  assert.deepEqual([...shuffle(original)].sort(), ['a', 'b', 'c']);
});

test('room lifecycle: create, join, duplicate name, bot, and start', () => {
  const first = createRoom('Host');
  assert.equal(first.error, undefined);
  const room = findRoom(first.roomCode);

  const joined = joinRoom(first.roomCode, 'Guest');
  assert.equal(joined.error, undefined);
  assert.equal(room.players.length, 2);

  assert.equal(joinRoom(first.roomCode, 'guest').status, 400);
  assert.equal(addBot(room).bot.isBot, true);
  assert.equal(room.players.length, 3);

  startGame(room);
  assert.equal(room.started, true);
  assert.equal(room.phase, 'PLAYER_TURN');
  assert.equal(room.players.length, 3);
  for (const player of room.players) {
    assert.equal(player.cards.length, 2);
    assert.equal(player.coins, 2);
  }

  rooms.delete(first.roomCode);
});

test('leaving lobby promotes the next host and leaving a started game converts the player to a bot', () => {
  const lobby = createRoom('Leaving Host');
  const guest = joinRoom(lobby.roomCode, 'Remaining Guest');
  const lobbyRoom = findRoom(lobby.roomCode);
  const removed = leaveRoom(lobby.roomCode, lobby.playerId);
  assert.equal(removed.ok, true);
  assert.equal(lobbyRoom.players.length, 1);
  assert.equal(lobbyRoom.hostId, lobbyRoom.players[0].id);
  assert.equal(lobbyRoom.players[0].token, guest.playerId);
  rooms.delete(lobby.roomCode);

  const started = createRoom('Departing Host');
  const otherGuest = joinRoom(started.roomCode, 'Other Guest');
  const startedRoom = findRoom(started.roomCode);
  startGame(startedRoom);
  const converted = leaveRoom(started.roomCode, started.playerId);
  assert.equal(converted.ok, true);
  assert.equal(converted.player.isBot, true);
  assert.equal(converted.player.token, null);
  assert.equal(startedRoom.hostId, startedRoom.players[1].id);
  assert.equal(startedRoom.players[0].cards.length, 2);
  assert.equal(findRoom(started.roomCode).players[1].token, otherGuest.playerId);
  rooms.delete(started.roomCode);
});

test('income resolves and advances the turn', () => {
  const room = makeRoom(['host', 'guest']);
  startGame(room);
  const actor = room.players[0];
  performAction(room, actor, 'income', null);

  assert.equal(actor.coins, 3);
  assert.equal(room.phase, 'PLAYER_TURN');
  assert.equal(room.turnIndex, 1);
});

test('steal transfers at most two coins from target', () => {
  const room = makeRoom(['host', 'guest']);
  startGame(room);
  const actor = room.players[0];
  const target = room.players[1];
  target.coins = 1;
  performAction(room, actor, 'steal', target.id);
  room.pending.responded.add(target.id);
  advanceAfterActionClaim(room);
  room.pending.responded.add(target.id);
  resolveAction(room);

  assert.equal(actor.coins, 3);
  assert.equal(target.coins, 0);
});

test('coup deducts seven coins and removes influence', () => {
  const room = makeRoom(['host', 'guest']);
  startGame(room);
  const actor = room.players[0];
  const target = room.players[1];
  actor.coins = 7;
  performAction(room, actor, 'coup', target.id);

  assert.equal(actor.coins, 0);
  assert.equal(room.phase, 'LOSE_INFLUENCE');
  assert.equal(room.pendingInfluence.playerId, target.id);

  const card = activeCards(target)[0];
  card.revealed = true;
  target.eliminated = target.cards.every(item => item.revealed);
  room.pendingInfluence = null;
  room.continuation();
});

test('block eligibility is action-specific', () => {
  const room = makeRoom(['host', 'guest', 'third']);
  startGame(room);
  const actor = room.players[0];
  const target = room.players[1];
  const foreignAid = { type: 'foreign_aid', actorId: actor.id };
  assert.equal(blockEligible(room, foreignAid).length, 2);

  const assassination = { type: 'assassinate', actorId: actor.id, targetId: target.id };
  assert.deepEqual(blockEligible(room, assassination).map(player => player.id), [target.id]);
});

test('truthful challenge replaces claimant card and loses challenger influence', () => {
  const room = makeRoom(['host', 'guest']);
  startGame(room);
  const claimant = room.players[0];
  const challenger = room.players[1];
  claimant.cards = [{ char: 'duke', revealed: false }, { char: 'captain', revealed: false }];
  room.pending = { type: 'tax', actorId: claimant.id, targetId: null, claimedChar: 'duke', responded: new Set() };
  room.phase = 'ACTION_CHALLENGE';

  resolveChallenge(room, challenger.id, claimant.id, 'duke', 'ACTION_CHALLENGE');

  assert.equal(challenger.cards.every(card => card.revealed), false);
  assert.equal(activeCards(claimant).length, 2);
  assert.equal(room.lastChallenge.truthful, true);
});

test('finishTurn skips eliminated players and finds the winner', () => {
  const room = makeRoom(['host', 'guest']);
  room.players[0].eliminated = false;
  room.players[1].eliminated = true;
  room.turnIndex = 0;
  room.phase = 'PLAYER_TURN';
  finishTurn(room);

  assert.equal(room.phase, 'GAME_OVER');
  assert.equal(room.winnerId, room.players[0].id);
});

test('resetLobby returns an ended round to lobby without starting it', () => {
  const room = makeRoom(['host', 'guest']);
  startGame(room);
  room.phase = 'GAME_OVER';
  room.winnerId = room.players[0].id;

  resetLobby(room);

  assert.equal(room.started, false);
  assert.equal(room.phase, 'LOBBY');
  assert.equal(room.winnerId, null);
  assert.equal(room.players.every(player => player.cards.length === 0), true);
});

function makeRoom(names) {
  const room = {
    code: `TEST${Math.random()}`,
    hostId: 'p0',
    started: false,
    deck: [],
    players: names.map((name, index) => ({
      id: `p${index}`,
      token: `t${index}`,
      name,
      coins: 2,
      cards: [],
      eliminated: false
    })),
    turnIndex: 0,
    phase: 'LOBBY',
    pendingInfluence: null,
    pending: null,
    exchange: null,
    reactions: {},
    continuation: null,
    treasury: 30,
    log: [],
    winnerId: null
  };
  return room;
}

let server;
let baseUrl;
let serverOutput = '';

before(async () => {
  const port = 45000 + Math.floor(Math.random() * 1000);
  baseUrl = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [path.resolve(__dirname, '../server/server.js')], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  server.stdout.on('data', chunk => { serverOutput += chunk.toString(); });
  server.stderr.on('data', chunk => { serverOutput += chunk.toString(); });

  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      const response = await fetch(`${baseUrl}/api/health`);
      if (response.ok) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error(`Server did not start:\n${serverOutput}`);
});

after(() => {
  if (server && !server.killed) server.kill();
});

test('HTTP API health, static page, validation, and room flow', async () => {
  const health = await fetch(`${baseUrl}/api/health`);
  assert.equal(health.status, 200);
  assert.equal((await health.json()).ok, true);

  const page = await fetch(`${baseUrl}/`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.match(await page.text(), /انقلاب/);

  const missingPage = await fetch(`${baseUrl}/not-found`);
  assert.equal(missingPage.status, 404);

  for (const logo of ['duke', 'assassin', 'contessa', 'captain', 'ambassador', 'inquisitor']) {
    const response = await fetch(`${baseUrl}/logos/${logo}.png`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /image\/png/);
    assert.deepEqual([...new Uint8Array(await response.arrayBuffer()).slice(0, 8)], [
      137, 80, 78, 71, 13, 10, 26, 10
    ]);
  }

  const logoSheet = await fetch(`${baseUrl}/logos/all_6_logos_sheet.png`);
  assert.equal(logoSheet.status, 200);
  assert.match(logoSheet.headers.get('content-type'), /image\/png/);

  for (const character of ['duke', 'assassin', 'contessa', 'captain', 'ambassador']) {
    const response = await fetch(`${baseUrl}/characters/${character}_card.jfif`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /image\/jpeg/);
    assert.deepEqual([...new Uint8Array(await response.arrayBuffer()).slice(0, 3)], [255, 216, 255]);
  }

  for (const reference of ['gameplay_reference_en.png', 'gameplay_reference_ar.png']) {
    const response = await fetch(`${baseUrl}/rules_and_reference/${reference}`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /image\/png/);
  }
  const generatedReference = await fetch(`${baseUrl}/rules_and_reference/Code_Generated_Image.png`);
  assert.equal(generatedReference.status, 200);
  assert.match(generatedReference.headers.get('content-type'), /image\/png/);

  const invalidName = await fetch(`${baseUrl}/api/create`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: ' ' })
  });
  assert.equal(invalidName.status, 400);

  const created = await postJson('/api/create', { name: 'HTTP Host' });
  assert.equal(created.status, 200);
  const body = await created.json();
  assert.match(body.roomCode, /^[A-Z2-9]{6}$/);

  const joined = await postJson('/api/join', { roomCode: body.roomCode, name: 'HTTP Guest' });
  assert.equal(joined.status, 200);
  const guest = await joined.json();

  const unauthorized = await postJson('/api/start', { roomCode: body.roomCode, playerId: guest.playerId });
  assert.equal(unauthorized.status, 403);

  const started = await postJson('/api/start', { roomCode: body.roomCode, playerId: body.playerId });
  assert.equal(started.status, 200);

  const hostState = await fetch(`${baseUrl}/api/state?room=${body.roomCode}&player=${body.playerId}`);
  assert.equal(hostState.status, 200);
  const hostRoom = (await hostState.json()).room;
  assert.equal(hostRoom.started, true);
  assert.equal(hostRoom.players.length, 2);
  assert.equal(hostRoom.players.find(player => player.id === hostRoom.viewerId).cards.length, 2);

  const guestState = await fetch(`${baseUrl}/api/state?room=${body.roomCode}&player=${guest.playerId}`);
  assert.equal(guestState.status, 200);
  const guestRoom = (await guestState.json()).room;
  const opponent = guestRoom.players.find(player => player.id !== guestRoom.viewerId);
  assert.equal(opponent.cards.every(card => card.char === null), true);

  const unauthorizedCoup = await postJson('/api/action', {
    roomCode: body.roomCode,
    playerId: body.playerId,
    type: 'coup'
  });
  assert.equal(unauthorizedCoup.status, 400);

  const income = await postJson('/api/action', {
    roomCode: body.roomCode,
    playerId: body.playerId,
    type: 'income'
  });
  assert.equal(income.status, 200);

  const guestTax = await postJson('/api/action', {
    roomCode: body.roomCode,
    playerId: guest.playerId,
    type: 'tax'
  });
  assert.equal(guestTax.status, 200);
  const hostAccept = await postJson('/api/respond', {
    roomCode: body.roomCode,
    playerId: body.playerId,
    decision: 'pass'
  });
  assert.equal(hostAccept.status, 200);

  const acceptedState = await fetch(`${baseUrl}/api/state?room=${body.roomCode}&player=${guest.playerId}`);
  const acceptedRoom = (await acceptedState.json()).room;
  assert.equal(acceptedRoom.reactions[hostRoom.viewerId], 'pass');

  const hostTax = await postJson('/api/action', {
    roomCode: body.roomCode,
    playerId: body.playerId,
    type: 'tax'
  });
  assert.equal(hostTax.status, 200);
  const guestChallenge = await postJson('/api/respond', {
    roomCode: body.roomCode,
    playerId: guest.playerId,
    decision: 'challenge'
  });
  assert.equal(guestChallenge.status, 200);

  const challengedState = await fetch(`${baseUrl}/api/state?room=${body.roomCode}&player=${guest.playerId}`);
  const challengedRoom = (await challengedState.json()).room;
  assert.equal(challengedRoom.reactions[hostRoom.viewerId], undefined);
  assert.equal(challengedRoom.reactions[challengedRoom.viewerId], 'challenge');
});

test('HTTP leave returns the player to the lobby and promotes a new host', async () => {
  const created = await postJson('/api/create', { name: 'Leaving Host' });
  const host = await created.json();
  const joined = await postJson('/api/join', { roomCode: host.roomCode, name: 'Next Host' });
  const guest = await joined.json();

  const left = await postJson('/api/leave', { roomCode: host.roomCode, playerId: host.playerId });
  assert.equal(left.status, 200);

  const formerHostState = await fetch(`${baseUrl}/api/state?room=${host.roomCode}&player=${host.playerId}`);
  assert.equal(formerHostState.status, 404);
  const guestState = await fetch(`${baseUrl}/api/state?room=${host.roomCode}&player=${guest.playerId}`);
  assert.equal(guestState.status, 200);
  const room = (await guestState.json()).room;
  assert.equal(room.hostId, room.viewerId);
  assert.equal(room.players.length, 1);

  const guestLeft = await postJson('/api/leave', { roomCode: host.roomCode, playerId: guest.playerId });
  assert.equal(guestLeft.status, 200);
  const endedRoom = await fetch(`${baseUrl}/api/state?room=${host.roomCode}&player=${guest.playerId}`);
  assert.equal(endedRoom.status, 404);
});

test('HTTP avatar choices are served, validated, and synchronized with room state', async () => {
  const avatarFiles = [
    ...Array.from({ length: 11 }, (_, index) => `avatar-${String(index + 1).padStart(2, '0')}.png`),
    '0e9ec51706760294d4eebf24751b6fb0.jpg',
    '1c82d72369b741dbed1faebdcd5d4637.jpg',
    '3b8e5762a27579ceab474368b1fc2ec9.jpg',
    'a1959de80c883caea2cf561b7ab09932.jpg'
  ];
  for (const avatarFile of avatarFiles) {
    const image = await fetch(`${baseUrl}/avatar/${avatarFile}`);
    assert.equal(image.status, 200);
    assert.match(image.headers.get('content-type'), avatarFile.endsWith('.png') ? /image\/png/ : /image\/jpeg/);
  }

  const invalid = await postJson('/api/create', { name: 'Invalid Avatar', avatarId: 'avatar-16' });
  assert.equal(invalid.status, 400);

  const created = await postJson('/api/create', { name: 'Avatar Host', avatarId: 'avatar-03' });
  assert.equal(created.status, 200);
  const host = await created.json();
  const joined = await postJson('/api/join', {
    roomCode: host.roomCode,
    name: 'Avatar Guest',
    avatarId: 'avatar-11'
  });
  assert.equal(joined.status, 200);
  const guest = await joined.json();

  const initialState = await fetch(`${baseUrl}/api/state?room=${host.roomCode}&player=${host.playerId}`);
  const initialRoom = (await initialState.json()).room;
  assert.equal(initialRoom.players.find(player => player.id === initialRoom.viewerId).avatarId, 'avatar-03');
  assert.equal(initialRoom.players.find(player => player.id !== initialRoom.viewerId).avatarId, 'avatar-11');

  const unauthorized = await postJson('/api/avatar', {
    roomCode: host.roomCode,
    playerId: 'not-a-player-token',
    avatarId: 'avatar-04'
  });
  assert.equal(unauthorized.status, 403);

  const invalidUpdate = await postJson('/api/avatar', {
    roomCode: host.roomCode,
    playerId: host.playerId,
    avatarId: 'not-an-avatar'
  });
  assert.equal(invalidUpdate.status, 400);

  const updated = await postJson('/api/avatar', {
    roomCode: host.roomCode,
    playerId: host.playerId,
    avatarId: 'avatar-15'
  });
  assert.equal(updated.status, 200);
  const updatedState = await fetch(`${baseUrl}/api/state?room=${host.roomCode}&player=${guest.playerId}`);
  const updatedRoom = (await updatedState.json()).room;
  assert.equal(updatedRoom.players.find(player => player.id !== updatedRoom.viewerId).avatarId, 'avatar-15');

  await postJson('/api/leave', { roomCode: host.roomCode, playerId: host.playerId });
  await postJson('/api/leave', { roomCode: host.roomCode, playerId: guest.playerId });
});

test('HTTP leave during a started game hands the player over to a bot', async () => {
  const created = await postJson('/api/create', { name: 'Departing Host' });
  const host = await created.json();
  const joined = await postJson('/api/join', { roomCode: host.roomCode, name: 'Remaining Player' });
  const guest = await joined.json();
  const started = await postJson('/api/start', { roomCode: host.roomCode, playerId: host.playerId });
  assert.equal(started.status, 200);

  const left = await postJson('/api/leave', { roomCode: host.roomCode, playerId: host.playerId });
  assert.equal(left.status, 200);

  const formerHostState = await fetch(`${baseUrl}/api/state?room=${host.roomCode}&player=${host.playerId}`);
  assert.equal(formerHostState.status, 404);
  const guestState = await fetch(`${baseUrl}/api/state?room=${host.roomCode}&player=${guest.playerId}`);
  assert.equal(guestState.status, 200);
  const room = (await guestState.json()).room;
  assert.equal(room.hostId, room.viewerId);
  assert.equal(room.players.find(player => player.id !== room.viewerId).isBot, true);
});

async function postJson(pathname, body) {
  return fetch(`${baseUrl}${pathname}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

test('a bot that picks Exchange completes it without stalling the game', () => {
  const { advanceBots } = require('../server/game/bots');
  const created = createRoom('Host');
  const room = findRoom(created.roomCode);
  addBot(room);
  startGame(room);
  const bot = room.players[1];
  room.turnIndex = 1;
  room.phase = 'PLAYER_TURN';
  performAction(room, bot, 'exchange', null);
  room.pending.responded.add(room.players[0].id); // human lets the claim through
  advanceAfterActionClaim(room);
  assert.equal(room.phase, 'EXCHANGE_SELECTION');
  advanceBots(room);
  assert.equal(room.exchange, null);
  assert.equal(room.phase, 'PLAYER_TURN');
  assert.equal(room.deck.length + room.players.reduce((n, p) => n + p.cards.length, 0), 15);
  rooms.delete(created.roomCode);
});

test('bots challenge a claim when all three copies are accounted for', () => {
  const { advanceBots } = require('../server/game/bots');
  const created = createRoom('Host');
  const room = findRoom(created.roomCode);
  addBot(room);
  startGame(room);
  const [human, bot] = room.players;
  // give the human a duke claim while the bot itself holds/sees all three dukes
  human.cards = [{ char: 'contessa', revealed: false }, { char: 'captain', revealed: false }];
  bot.cards = [{ char: 'duke', revealed: false }, { char: 'duke', revealed: true }];
  room.players.push({ id: 'x', name: 'x', cards: [{ char: 'duke', revealed: true }, { char: 'assassin', revealed: false }], coins: 2, eliminated: false, isBot: false });
  room.turnIndex = 0;
  room.phase = 'PLAYER_TURN';
  const originalRandom = Math.random;
  Math.random = () => 0; // always below any challenge probability
  try {
    performAction(room, human, 'tax', null);
    advanceBots(room);
  } finally {
    Math.random = originalRandom;
  }
  assert.equal(room.phase, 'LOSE_INFLUENCE', 'the exposed bluffer must now choose a card to lose');
  assert.equal(room.pendingInfluence.playerId, human.id);
  rooms.delete(created.roomCode);
});

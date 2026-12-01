// setTimeout that is ignored if a new game was started in the meantime
        function later(fn, ms) {
            const id = gameId;
            return setTimeout(() => { if (id === gameId) fn(); }, ms);
        }

let localDecisionTimer = null;
let localDecisionInterval = null;

function clearLocalDecisionTimer() {
    clearTimeout(localDecisionTimer);
    clearInterval(localDecisionInterval);
    localDecisionTimer = null;
    localDecisionInterval = null;
    const timer = document.getElementById('action-timer');
    if (timer) timer.classList.add('hidden');
}

function startLocalDecisionTimer(callback) {
    clearLocalDecisionTimer();
    const timer = document.getElementById('action-timer');
    if (!timer) return;
    let remaining = 30;
    timer.textContent = `${remaining}s`;
    timer.classList.remove('hidden');
    timer.classList.toggle('timer-danger', false);
    localDecisionInterval = setInterval(() => {
        remaining = Math.max(0, remaining - 1);
        timer.textContent = `${remaining}s`;
        timer.classList.toggle('timer-danger', remaining <= 10);
    }, 1000);
    localDecisionTimer = setTimeout(() => {
        clearLocalDecisionTimer();
        callback();
    }, 30000);
}

        /* ==========================================
           Local game setup and turn flow
           ========================================== */
        function createDeck() {
            const types = ['duke', 'assassin', 'captain', 'ambassador', 'contessa'];
            let deck = [];
            types.forEach(t => {
                for (let i = 0; i < 3; i++) deck.push(t);
            });
            return shuffle(deck);
        }

        function shuffle(array) {
            const arr = [...array];
            for (let i = arr.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [arr[i], arr[j]] = [arr[j], arr[i]];
            }
            return arr;
        }

        function startLocalNewGame() {
            clearLocalDecisionTimer();
            if (networkRoomCode) {
                if (state.phase === 'GAME_OVER') networkRestart(); else startNetworkGame();
                return;
            }
            gameId++;
            clearTimeout(aiTimer);
            closeAllModals();

            state.deck = createDeck();
            state.treasury = undefined;
            state.canAddBot = false;
            state.players = [
                { id: 0, name: humanPlayerName, isHuman: true, avatarId: selectedAvatarId, coins: 2, cards: [], eliminated: false, speech: '' },
                { id: 1, name: currentLanguage === 'ar' ? 'الجنرال فكتور' : 'General Victor', isHuman: false, isBot: true, isLocalBot: true, avatar: '🦾', personality: 'aggressive', coins: 2, cards: [], eliminated: false, speech: '' },
                { id: 2, name: currentLanguage === 'ar' ? 'البارونة سيلين' : 'Baroness Celine', isHuman: false, isBot: true, isLocalBot: true, avatar: '🎭', personality: 'deceptive', coins: 2, cards: [], eliminated: false, speech: '' },
                { id: 3, name: currentLanguage === 'ar' ? 'المستشار أورين' : 'Counselor Oren', isHuman: false, isBot: true, isLocalBot: true, avatar: '🧠', personality: 'cautious', coins: 2, cards: [], eliminated: false, speech: '' },
                { id: 4, name: currentLanguage === 'ar' ? 'الملك راكان' : 'King Rakan', isHuman: false, isBot: true, isLocalBot: true, avatar: '♛', personality: 'aggressive', coins: 2, cards: [], eliminated: false, speech: '' },
                { id: 5, name: currentLanguage === 'ar' ? 'ليليان' : 'Lilian', isHuman: false, isBot: true, isLocalBot: true, avatar: '🦊', personality: 'deceptive', coins: 2, cards: [], eliminated: false, speech: '' }
            ];

            // Deal 2 cards to each player
            state.players.forEach(p => {
                p.cards = [
                    { char: state.deck.pop(), revealed: false },
                    { char: state.deck.pop(), revealed: false }
                ];
            });

            state.turnIndex = Math.floor(Math.random() * state.players.length);
            state.pendingAction = null;
            state.pendingBlock = null;
            state.pendingInfluenceLoss = null;

            document.getElementById('game-log').innerHTML = '';
            addLog(currentLanguage === 'ar' ? '🎬 بدأت جولة جديدة في عالم المقاومة!' : '🎬 A new round begins in the Resistance World!', 'text-amber-400 font-bold');
            
            renderAll();
            startTurn();
        }

        /* ==========================================
           5. TURN MANAGEMENT
           ========================================== */
        function startTurn() {
            if (checkWinCondition()) return;

            // Clear old speech bubbles
            state.players.forEach(p => p.speech = '');

            let currentPlayer = state.players[state.turnIndex];
            while (currentPlayer.eliminated) {
                state.turnIndex = (state.turnIndex + 1) % state.players.length;
                currentPlayer = state.players[state.turnIndex];
            }

            renderAll();

            if (currentPlayer.isHuman) {
                state.phase = 'PLAYER_TURN';
                updateStage(currentLanguage === 'ar' ? 'دورك الآن يا قائد!' : 'It is your turn!',
                    currentPlayer.coins >= 10
                        ? (currentLanguage === 'ar' ? 'لديك 10 عملات أو أكثر: يجب عليك تنفيذ الانقلاب فوراً!' : 'You have 10 or more coins: you must launch a Coup now!')
                        : (currentLanguage === 'ar' ? 'اختر حركتك من لوحة التحكم بالأسفل.' : 'Choose your action from the control panel below.'));
                renderAll();
                startLocalDecisionTimer(() => {
                    if (state.phase !== 'PLAYER_TURN') return;
                    const human = state.players[0];
                    if (human.coins >= 10) {
                        const target = state.players.find(p => p.id !== 0 && !p.eliminated);
                        if (target) declareLocalAction(0, 'coup', target.id);
                    }
                    else declareLocalAction(0, 'income', null);
                });
            } else {
                state.phase = 'BOT_THINKING';
                updateStage(currentLanguage === 'ar' ? `دور ${currentPlayer.name}...` : `${currentPlayer.name}'s turn...`,
                    currentLanguage === 'ar' ? 'يفكر في خطوته القادمة.' : 'Considering the next move.');
                renderAll();
                aiTimer = later(() => executeBotTurn(currentPlayer), 1300);
            }
        }

        function nextTurn() {
            if (checkWinCondition()) return;
            state.pendingAction = null;
            state.pendingBlock = null;
            state.turnIndex = (state.turnIndex + 1) % state.players.length;
            startTurn();
        }

        function checkWinCondition() {
            const alive = state.players.filter(p => !p.eliminated);
            if (alive.length === 1) {
                state.phase = 'GAME_OVER';
                const winner = alive[0];
                SFX.win();
                addLog(currentLanguage === 'ar'
                    ? `🏆 انتهت اللعبة! الفائز هو ${winner.name}!`
                    : `🏆 The game is over! ${winner.name} wins!`, 'text-amber-400 font-black');
                
                const modal = document.getElementById('modal-gameover');
                document.getElementById('gameover-icon').textContent = winner.isHuman ? '👑' : '💀';
                document.getElementById('gameover-title').textContent = winner.isHuman
                    ? (currentLanguage === 'ar' ? 'انتصار ساحق!' : 'A decisive victory!')
                    : (currentLanguage === 'ar' ? `فاز ${winner.name}` : `${winner.name} wins`);
                document.getElementById('gameover-desc').textContent = winner.isHuman
                    ? (currentLanguage === 'ar'
                        ? 'بذكائك وخداعك أصبحت الحاكم المطلق للبلاط!'
                        : 'With your wit and deception, you have become the absolute ruler of the court!')
                    : (currentLanguage === 'ar'
                        ? 'تم القضاء على نفوذك بالكامل. حاول مجدداً!'
                        : 'All of your influence has been eliminated. Try again!');
                modal.classList.remove('hidden');
                modal.classList.add('flex');
                renderAll();
                return true;
            }
            return false;
        }

        /* ==========================================
           6. HUMAN ACTION INITIATION
           ========================================== */
        function initiateAction(actionType) {
            initiateLocalAction(actionType);
        }

        function initiateLocalAction(actionType) {
            if (networkRoomCode) {
                const meta = ACTION_META[actionType];
                if (meta.targetRequired) {
                    openTargetModal(actionType);
                } else {
                    networkAction(actionType);
                }
                return;
            }
            if (state.phase !== 'PLAYER_TURN') return;
            const human = state.players[0];
            const meta = ACTION_META[actionType];

            if (human.coins >= 10 && actionType !== 'coup') {
                addLog(currentLanguage === 'ar'
                    ? '⚠️ لديك 10+ عملات! الانقلاب إجباري.'
                    : '⚠️ You have 10+ coins! You must launch a Coup.', 'text-red-400');
                return;
            }

            if (human.coins < meta.cost) return;

            if (meta.targetRequired) {
                state.selectedActionForTarget = actionType;
                openTargetModal(actionType);
            } else {
                declareLocalAction(0, actionType, null);
            }
        }

        function openTargetModal(actionType) {
            const meta = ACTION_META[actionType];
            document.getElementById('target-modal-title').textContent = currentLanguage === 'ar'
                ? `اختر هدف حركة: ${getMetaName(meta)}`
                : `Choose target for: ${getMetaName(meta)}`;
            document.getElementById('target-modal-desc').textContent = actionType === 'steal' 
                ? (currentLanguage === 'ar' ? 'اختر لاعباً لسرقة ما يصل إلى عملتين منه:' : 'Choose a player to steal up to two coins from:')
                : (currentLanguage === 'ar' ? 'اختر لاعباً لإسقاط إحدى بطاقات نفوذه:' : 'Choose a player to remove one influence card from:');

            const list = document.getElementById('target-list');
            list.innerHTML = '';

            state.players.forEach(p => {
                if (p.id === 0 || p.eliminated) return;
                const activeCardsCount = p.cards.filter(c => !c.revealed).length;
                const btn = document.createElement('button');
                btn.className = 'w-full bg-slate-800 hover:bg-red-950/60 border border-slate-600 hover:border-red-500 p-3.5 rounded-xl flex items-center justify-between transition';
                btn.innerHTML = `
                    <div class="flex items-center gap-3">
                        <div class="target-player-avatar">${playerAvatarMarkup(p)}</div>
                        <div class="text-right">
                            <div class="font-bold text-white">${p.name}</div>
                            <div class="text-xs text-slate-400">${currentLanguage === 'ar' ? 'النفوذ المتبقي:' : 'Influence remaining:'} ${activeCardsCount}</div>
                        </div>
                    </div>
                    <div class="bg-slate-950 px-3 py-1 rounded-lg border border-amber-500/30 text-amber-400 font-bold text-sm">
                        <span class="action-coin"><span>${p.coins}</span><img src="/coins/coin_1.png" alt=""></span>
                    </div>
                `;
                btn.onclick = () => {
                    closeTargetModal();
                    if (networkRoomCode) {
                        networkAction(actionType, p.serverId);
                    } else {
                        declareLocalAction(0, actionType, p.id);
                    }
                };
                list.appendChild(btn);
            });

            const modal = document.getElementById('modal-target');
            modal.classList.remove('hidden');
            modal.classList.add('flex');
        }

        function closeTargetModal() {
            const modal = document.getElementById('modal-target');
            modal.classList.add('hidden');
            modal.classList.remove('flex');
        }

        /* ==========================================
           7. ACTION DECLARATION & REACTION PIPELINE
           ========================================== */
        function getMetaName(meta) {
            return currentLanguage === 'ar' ? meta.name : meta.nameEn;
        }

        function declareLocalAction(actorId, actionType, targetId) {
            clearLocalDecisionTimer();
            const actor = state.players[actorId];
            const target = targetId !== null ? state.players[targetId] : null;
            const meta = ACTION_META[actionType];
            state.reactions = {};
            state.phase = 'RESOLVING';
            hideReactionControls();

            // Pay upfront costs (Coup = 7, Assassinate = 3)
            if (meta.cost > 0) {
                actor.coins -= meta.cost;
                SFX.coin();
            }

            state.pendingAction = {
                type: actionType,
                actorId: actorId,
                targetId: targetId,
                claimedChar: meta.char
            };

            const targetText = target
                ? (currentLanguage === 'ar' ? ` ضد <strong>${target.name}</strong>` : ` against <strong>${target.name}</strong>`)
                : '';
            const claimName = meta.char
                ? (currentLanguage === 'ar'
                    ? ({duke:'الدوق', assassin:'القاتل', captain:'القبطان', ambassador:'السفير', contessa:'الكونتيسة'}[meta.char])
                    : ({duke:'Duke', assassin:'Assassin', captain:'Captain', ambassador:'Ambassador', contessa:'Contessa'}[meta.char]))
                : '';
            const claimText = meta.char
                ? (currentLanguage === 'ar' ? ` (يدّعي <strong>${claimName}</strong>)` : ` (claims <strong>${claimName}</strong>)`)
                : '';
            
            actor.speech = getActionSpeech(actionType, target);
            addLog(currentLanguage === 'ar'
                ? `⚡ <strong>${actor.name}</strong> أعلن: <strong>${getMetaName(meta)}</strong>${targetText}${claimText}`
                : `⚡ <strong>${actor.name}</strong> declares: <strong>${getMetaName(meta)}</strong>${targetText}${claimText}`, 'text-sky-300');
            showGameEvent(
                currentLanguage === 'ar' ? 'حركة جديدة' : 'NEW ACTION',
                `${actor.name} — ${getMetaName(meta)}`,
                target ? (currentLanguage === 'ar' ? `الهدف: ${target.name}` : `Target: ${target.name}`) : (claimName || (currentLanguage === 'ar' ? 'لا يوجد هدف' : 'No target')),
                actionType === 'coup' || actionType === 'assassinate' ? 'danger' : 'gold'
            );
            animatePlayerImpact(actor.name);
            if (meta.cost > 0) animateBurst('coin', '🪙');
            
            if (actionType === 'coup') SFX.coup();
            renderAll();

            // Check if action can be challenged or blocked
            if (!meta.challengeable && meta.blockableBy.length === 0) {
                // Unblockable & unchallengeable (Income or Coup)
                later(() => resolvePendingAction(), 900);
            } else {
                enterActionReactionPhase();
            }
        }

        function characterName(charKey) {
            const names = currentLanguage === 'ar'
                ? {duke:'الدوق', assassin:'القاتل', captain:'القبطان', ambassador:'السفير', contessa:'الكونتيسة'}
                : {duke:'Duke', assassin:'Assassin', captain:'Captain', ambassador:'Ambassador', contessa:'Contessa'};
            return names[charKey];
        }

        function enterActionReactionPhase() {
            const act = state.pendingAction;
            const meta = ACTION_META[act.type];
            // Official order: first the challenge window, then the block window.
            if (!meta.challengeable) return enterBlockPhase();

            state.phase = 'REACTION_ACTION';
            const actor = state.players[act.actorId];
            const target = act.targetId !== null ? state.players[act.targetId] : null;
            const title = currentLanguage === 'ar'
                ? `الدور الحالي: ${actor.name}`
                : `Current turn: ${actor.name}`;
            const desc = currentLanguage === 'ar'
                ? `أعلن ${actor.name} ${getMetaName(meta)}${target ? ` ضد ${target.name}` : ''} (يدّعي ${characterName(meta.char)})`
                : `${actor.name} declared ${getMetaName(meta)}${target ? ` against ${target.name}` : ''} (claims ${characterName(meta.char)})`;

            if (act.actorId !== 0 && !state.players[0].eliminated) {
                updateStage(title, desc);
                showHumanReactionButtonsForAction();
                startLocalDecisionTimer(() => {
                    if (state.phase !== 'REACTION_ACTION') return;
                    hideReactionControls();
                    state.reactions[0] = 'pass';
                    renderAll();
                    evaluateBotsReactionToAction();
                });
            } else {
                updateStage(title, L('بانتظار رد الخصوم (تحدٍ)...', 'Waiting for opponents to challenge...'));
                aiTimer = later(() => evaluateBotsReactionToAction(), 1400);
            }
            renderAll();
        }

        function showHumanReactionButtonsForAction() {
            const container = document.getElementById('reaction-controls');
            container.innerHTML = '';
            container.classList.remove('hidden');
            container.classList.add('flex');
            const act = state.pendingAction;

            const btnChallenge = document.createElement('button');
            btnChallenge.className = 'bg-red-600 hover:bg-red-500 text-white px-5 py-2.5 rounded-xl font-black text-sm shadow-lg transition';
            btnChallenge.innerHTML = currentLanguage === 'ar' ? '🔍 تحدّي! (كشف الكذب)' : '🔍 Challenge!';
            btnChallenge.onclick = () => {
                hideReactionControls();
                handleChallenge(0, act.actorId, act.claimedChar, 'ACTION');
            };
            container.appendChild(btnChallenge);

            const btnPass = document.createElement('button');
            btnPass.className = 'bg-slate-700 hover:bg-slate-600 text-white px-5 py-2.5 rounded-xl font-bold text-sm transition';
            btnPass.innerHTML = currentLanguage === 'ar' ? '✅ سماح (تمرير)' : '✅ Allow (pass)';
            btnPass.onclick = () => {
                hideReactionControls();
                state.reactions[0] = 'pass';
                renderAll();
                evaluateBotsReactionToAction();
            };
            container.appendChild(btnPass);
        }

        // Players who may block the pending action (Foreign Aid: anyone but the actor; Steal/Assassinate: the target only)
        function eligibleBlockers(act) {
            const meta = ACTION_META[act.type];
            if (!meta.blockableBy.length) return [];
            if (act.type === 'foreign_aid') {
                return state.players.filter(p => !p.eliminated && p.id !== act.actorId);
            }
            const target = act.targetId !== null ? state.players[act.targetId] : null;
            return target && !target.eliminated ? [target] : [];
        }

        // Block window: opens only after the claim (if any) survived the challenge window
        function enterBlockPhase() {
            const act = state.pendingAction;
            if (!act) return nextTurn();
            const meta = ACTION_META[act.type];
            const blockers = eligibleBlockers(act);
            state.reactions = {};
            if (blockers.length === 0) {
                if (meta.blockableBy.length === 0 && !meta.challengeable) {
                    later(() => resolvePendingAction(), 900);
                } else {
                    resolvePendingAction();
                }
                return;
            }

            state.phase = 'REACTION_ACTION';
            const actor = state.players[act.actorId];
            const target = act.targetId !== null ? state.players[act.targetId] : null;
            const title = currentLanguage === 'ar'
                ? `${actor.name}: ${getMetaName(meta)}${target ? ` ضد ${target.name}` : ''}`
                : `${actor.name}: ${getMetaName(meta)}${target ? ` vs ${target.name}` : ''}`;
            const humanCanBlock = !state.players[0].eliminated && blockers.some(p => p.id === 0);

            if (humanCanBlock) {
                updateStage(title, currentLanguage === 'ar'
                    ? `يمكنك صدّ هذه الحركة بواسطة (${meta.blockableBy.map(characterName).join(' أو ')}) أو السماح بها.`
                    : `You may block this with (${meta.blockableBy.map(characterName).join(' or ')}) or let it through.`);
                startLocalDecisionTimer(() => {
                    if (state.phase !== 'REACTION_ACTION') return;
                    hideReactionControls();
                    state.reactions[0] = 'pass';
                    renderAll();
                    evaluateBotsBlockDecision();
                });
                const container = document.getElementById('reaction-controls');
                container.innerHTML = '';
                container.classList.remove('hidden');
                container.classList.add('flex');
                meta.blockableBy.forEach(charKey => {
                    const btnBlock = document.createElement('button');
                    btnBlock.className = 'bg-amber-600 hover:bg-amber-500 text-slate-950 px-5 py-2.5 rounded-xl font-black text-sm shadow-lg transition';
                    btnBlock.innerHTML = currentLanguage === 'ar' ? `🛡️ صدّ ب${characterName(charKey)}` : `🛡️ Block as ${characterName(charKey)}`;
                    btnBlock.onclick = () => { hideReactionControls(); declareBlock(0, charKey); };
                    container.appendChild(btnBlock);
                });
                const btnPass = document.createElement('button');
                btnPass.className = 'bg-slate-700 hover:bg-slate-600 text-white px-5 py-2.5 rounded-xl font-bold text-sm transition';
                btnPass.innerHTML = currentLanguage === 'ar' ? '✅ سماح (تمرير)' : '✅ Allow (pass)';
                btnPass.onclick = () => {
                    hideReactionControls();
                    state.reactions[0] = 'pass';
                    renderAll();
                    evaluateBotsBlockDecision();
                };
                container.appendChild(btnPass);
            } else {
                updateStage(title, L('بانتظار رد الخصوم (صدّ)...', 'Waiting for opponents to block...'));
                aiTimer = later(() => evaluateBotsBlockDecision(), 1300);
            }
            renderAll();
        }

        function hideReactionControls() {
            clearLocalDecisionTimer();
            const container = document.getElementById('reaction-controls');
            container.classList.add('hidden');
            container.classList.remove('flex');
            container.innerHTML = '';
        }

        /* ==========================================
           8. BLOCKING & BLOCK REACTION PIPELINE
           ========================================== */
        function declareBlock(blockerId, claimedChar) {
            const blocker = state.players[blockerId];
            state.reactions = {};
            state.pendingBlock = {
                blockerId: blockerId,
                claimedChar: claimedChar
            };

            blocker.speech = L(`أصدّ الحركة بصفتي ${characterName(claimedChar)}!`, `I block this as the ${characterName(claimedChar)}!`);
            SFX.block();
            addLog(currentLanguage === 'ar'
                ? `🛡️ <strong>${blocker.name}</strong> صدّ الحركة مدّعيًا بطاقة <strong>${characterName(claimedChar)}</strong>!`
                : `🛡️ <strong>${blocker.name}</strong> blocked the action claiming <strong>${characterName(claimedChar)}</strong>!`, 'text-amber-300');
            showGameEvent(
                currentLanguage === 'ar' ? 'نافذة صدّ' : 'BLOCK',
                `${blocker.name} صدّ بالحركة`,
                currentLanguage === 'ar' ? `ادعى امتلاك بطاقة ${characterName(claimedChar)}` : `Claims ${characterName(claimedChar)}`,
                'gold'
            );
            animatePlayerImpact(blocker.name);
            renderAll();

            state.phase = 'REACTION_BLOCK';
            const title = currentLanguage === 'ar'
                ? `${blocker.name} صدّ الحركة بـ (${characterName(claimedChar)})!`
                : `${blocker.name} blocked with (${characterName(claimedChar)})!`;
            
            if (blockerId !== 0 && !state.players[0].eliminated) {
                // Human can challenge the bot's block
                updateStage(title, currentLanguage === 'ar'
                    ? 'هل تصدّق أنه يملك هذه البطاقة أم تتحدّى الصد؟'
                    : 'Do you believe they hold this card or challenge the block?');
                startLocalDecisionTimer(() => {
                    if (state.phase !== 'REACTION_BLOCK') return;
                    hideReactionControls();
                    state.reactions[0] = 'pass';
                    renderAll();
                    evaluateBotsReactionToBlock();
                });
                const container = document.getElementById('reaction-controls');
                container.innerHTML = '';
                container.classList.remove('hidden');
                container.classList.add('flex');

                const btnChallenge = document.createElement('button');
                btnChallenge.className = 'bg-red-600 hover:bg-red-500 text-white px-5 py-2.5 rounded-xl font-black text-sm shadow-lg transition';
                btnChallenge.innerHTML = currentLanguage === 'ar' ? '🔍 تحدّي الصد!' : '🔍 Challenge the block';
                btnChallenge.onclick = () => {
                    hideReactionControls();
                    handleChallenge(0, blockerId, claimedChar, 'BLOCK');
                };

                const btnPass = document.createElement('button');
                btnPass.className = 'bg-slate-700 hover:bg-slate-600 text-white px-5 py-2.5 rounded-xl font-bold text-sm transition';
                btnPass.innerHTML = currentLanguage === 'ar' ? '✅ قبول الصد' : '✅ Accept block';
                btnPass.onclick = () => {
                    hideReactionControls();
                    state.reactions[0] = 'pass';
                    renderAll();
                    evaluateBotsReactionToBlock();
                };

                container.appendChild(btnChallenge);
                container.appendChild(btnPass);
            } else {
                // Human blocked -> Bots decide if they challenge the human's block
                updateStage(title, L('بانتظار رد الخصوم على الصد...', 'Waiting for opponents to respond to the block...'));
                aiTimer = later(() => evaluateBotsReactionToBlock(), 1300);
            }
        }

        /* ==========================================
           9. CHALLENGE RESOLUTION SYSTEM
           ========================================== */
        function handleChallenge(challengerId, claimantId, claimedChar, context) {
            state.reactions[challengerId] = 'challenge';
            renderAll();
            const challenger = state.players[challengerId];
            const claimant = state.players[claimantId];

            challenger.speech = L('أتحداك! اكشف أوراقك!', 'I challenge you! Reveal your card!');
            SFX.challenge();
            addLog(L(`🔍 <strong>${challenger.name}</strong> يتحدى ادعاء <strong>${claimant.name}</strong> (${characterName(claimedChar)})!`, `🔍 <strong>${challenger.name}</strong> challenges <strong>${claimant.name}</strong>'s claim (${characterName(claimedChar)})!`), 'text-red-400 font-bold');
            showGameEvent(
                L('تحدّي', 'CHALLENGE'),
                `${challenger.name} → ${claimant.name}`,
                L(`طلب كشف بطاقة ${characterName(claimedChar)}`, `Demands ${characterName(claimedChar)}`),
                'danger'
            );
            animatePlayerImpact(challenger.name);
            animatePlayerImpact(claimant.name);
            updateStage(
                L(`تحدّي من ${challenger.name}!`, `${challenger.name} issued a challenge!`),
                L(`${challenger.name} طلب كشف بطاقة ${characterName(claimedChar)} من ${claimant.name}.`, `${challenger.name} demands that ${claimant.name} reveal ${characterName(claimedChar)}.`)
            );
            renderAll();

            // Check if claimant actually holds an unrevealed copy of claimedChar
            const matchingCardIndex = claimant.cards.findIndex(c => !c.revealed && c.char === claimedChar);

            later(() => {
                if (matchingCardIndex !== -1) {
                    // CLAIMANT WAS TRUTHFUL!
                    claimant.speech = L(`هذه هي بطاقة ${characterName(claimedChar)}!`, `Here is my ${characterName(claimedChar)}!`);
                    addLog(L(`✅ <strong>${claimant.name}</strong> كان صادقاً وكشف <strong>${characterName(claimedChar)}</strong>!`, `✅ <strong>${claimant.name}</strong> was honest and revealed the <strong>${characterName(claimedChar)}</strong>!`), 'text-emerald-400');
                    showGameEvent(L('ثبت الادعاء', 'CLAIM VERIFIED'), `${claimant.name} صادق`, L(`كشف بطاقة ${characterName(claimedChar)}. يخسر المتحدّي نفوذاً`, `Revealed ${characterName(claimedChar)}. Challenger loses influence`), 'success');
                    animateBurst('card', '🃏');
                    animatePlayerImpact(claimant.name);
                    updateStage(
                        L('الادعاء كان صادقاً!', 'The claim was truthful!'),
                        L(`${claimant.name} يملك فعلاً بطاقة ${characterName(claimedChar)}. يخسر المتحدّي نفوذاً.`, `${claimant.name} does hold ${characterName(claimedChar)}. The challenger loses influence.`)
                    );

                    // Claimant shuffles revealed card back into deck and draws a new one
                    state.deck.push(claimant.cards[matchingCardIndex].char);
                    state.deck = shuffle(state.deck);
                    claimant.cards[matchingCardIndex].char = state.deck.pop();
                    SFX.card();
                    addLog(L(`🔄 قام <strong>${claimant.name}</strong> بخلط بطاقته وسحب بديلة من رزمة الكروت.`, `🔄 <strong>${claimant.name}</strong> shuffled the card back and drew a replacement.`), 'text-slate-400');
                    renderAll();

                    // Challenger loses 1 influence, THEN the original action/block succeeds!
                    promptLoseInfluence(challengerId, L(`خسرت التحدي ضد ${claimant.name}!`, `You lost the challenge against ${claimant.name}!`), () => {
                        if (context === 'ACTION') {
                            enterBlockPhase();
                        } else if (context === 'BLOCK') {
                            addLog(L(`🛡️ نجح صد <strong>${claimant.name}</strong> وتم إحباط الحركة!`, `🛡️ <strong>${claimant.name}</strong>'s block succeeds and the action is stopped!`), 'text-amber-300');
                            nextTurn();
                        }
                    });

                } else {
                    // CLAIMANT WAS BLUFFING (CAUGHT LYING)!
                    claimant.speech = L('تباً... لقد كُشفت!', 'Damn... I was caught!');
                    addLog(L(`❌ <strong>${claimant.name}</strong> كان يخدع ولا يملك <strong>${characterName(claimedChar)}</strong>!`, `❌ <strong>${claimant.name}</strong> was bluffing and has no <strong>${characterName(claimedChar)}</strong>!`), 'text-red-400 font-bold');
                    showGameEvent(L('تم كشف الخداع', 'BLUFF EXPOSED'), `${claimant.name} كان يخدع`, L(`لا يملك بطاقة ${characterName(claimedChar)}. يخسر نفوذاً`, `Does not hold ${characterName(claimedChar)}. Loses influence`), 'danger');
                    animateBurst('card', '💀');
                    animatePlayerImpact(claimant.name);
                    updateStage(
                        L('تم كشف الخداع!', 'The bluff was exposed!'),
                        L(`${claimant.name} لا يملك بطاقة ${characterName(claimedChar)}. يخسر النفوذ وتلغي الحركة.`, `${claimant.name} does not hold ${characterName(claimedChar)}. They lose influence and the action is cancelled.`)
                    );
                    renderAll();

                    // Claimant loses 1 influence, AND their action/block FAILS!
                    promptLoseInfluence(claimantId, L(`تم كشف خداعك! لا تملك بطاقة ${characterName(claimedChar)}.`, `Your bluff was exposed! You do not hold the ${characterName(claimedChar)}.`), () => {
                        if (context === 'ACTION') {
                            addLog(L(`🚫 فشلت حركة <strong>${claimant.name}</strong>.`, `🚫 <strong>${claimant.name}</strong>'s action failed.`), 'text-slate-400');
                            if (state.pendingAction && state.pendingAction.type === 'assassinate') {
                                claimant.coins += ACTION_META.assassinate.cost;
                                addLog(L(`🪙 أُعيدت ${ACTION_META.assassinate.cost} عملات إلى <strong>${claimant.name}</strong> لأن حركته أُبطلت بالتحدي.`, `🪙 ${ACTION_META.assassinate.cost} coins were refunded to <strong>${claimant.name}</strong> because the action was cancelled by the challenge.`), 'text-slate-400');
                            }
                            nextTurn();
                        } else if (context === 'BLOCK') {
                            addLog(L('💥 فشل الصد! تستمر الحركة الأصلية.', '💥 The block failed! The original action goes ahead.'), 'text-sky-300');
                            resolvePendingAction();
                        }
                    });
                }
            }, 1100);
        }

        /* ==========================================
           10. RESOLVING ACTIONS & LOSING INFLUENCE
           ========================================== */
        function resolvePendingAction() {
            const act = state.pendingAction;
            if (!act) return nextTurn();

            const actor = state.players[act.actorId];
            const target = act.targetId !== null ? state.players[act.targetId] : null;

            // If actor was eliminated during challenge resolution, abort
            if (actor.eliminated) return nextTurn();

            switch (act.type) {
                case 'income':
                    actor.coins += 1;
                    SFX.coin();
                    addLog(L(`🪙 حصل <strong>${actor.name}</strong> على عملة واحدة (الدخل).`, `🪙 <strong>${actor.name}</strong> took 1 coin (Income).`), 'text-slate-200');
                    updateStage(L('تم تنفيذ الدخل', 'Income resolved'), L(`حصل ${actor.name} على عملة واحدة.`, `${actor.name} received 1 coin.`));
                    showGameEvent(L('تم تنفيذ الدخل', 'INCOME'), `${actor.name} +1`, L('الرصيد ارتفع عملة واحدة', 'Balance increased by 1 coin'), 'gold');
                    animateBurst('coin', '🪙');
                    animatePlayerImpact(actor.name);
                    renderAll();
                    later(nextTurn, 700);
                    break;

                case 'foreign_aid':
                    actor.coins += 2;
                    SFX.coin();
                    addLog(L(`🪙 حصل <strong>${actor.name}</strong> على عملتين (مساعدة خارجية).`, `🪙 <strong>${actor.name}</strong> took 2 coins (Foreign Aid).`), 'text-slate-200');
                    updateStage(L('نجحت المساعدة الخارجية', 'Foreign Aid resolved'), L(`حصل ${actor.name} على عملتين.`, `${actor.name} received 2 coins.`));
                    showGameEvent(L('نجحت المساعدة الخارجية', 'FOREIGN AID'), `${actor.name} +2`, L('تمت إضافة عملتين إلى الرصيد', 'Added 2 coins'), 'gold');
                    animateBurst('coin', '🪙🪙');
                    animatePlayerImpact(actor.name);
                    renderAll();
                    later(nextTurn, 700);
                    break;

                case 'tax':
                    actor.coins += 3;
                    SFX.coin();
                    addLog(L(`👑 حصل <strong>${actor.name}</strong> على 3 عملات (ضريبة الدوق).`, `👑 <strong>${actor.name}</strong> collected 3 coins (Duke's tax).`), 'text-purple-300');
                    updateStage(L('نجحت ضريبة الدوق', 'Duke tax resolved'), L(`حصل ${actor.name} على 3 عملات.`, `${actor.name} received 3 coins.`));
                    showGameEvent(L('نجحت ضريبة الدوق', 'DUKE TAX'), `${actor.name} +3`, L('تمت إضافة 3 عملات إلى الرصيد', 'Added 3 coins'), 'gold');
                    animateBurst('coin', '🪙 🪙 🪙');
                    animatePlayerImpact(actor.name);
                    renderAll();
                    later(nextTurn, 700);
                    break;

                case 'steal':
                    if (target && !target.eliminated) {
                        const stolen = Math.min(2, target.coins);
                        target.coins -= stolen;
                        actor.coins += stolen;
                        SFX.coin();
                        addLog(L(`⚓ سرق <strong>${actor.name}</strong> ${stolen} عملة من <strong>${target.name}</strong>!`, `⚓ <strong>${actor.name}</strong> stole ${stolen} coin(s) from <strong>${target.name}</strong>!`), 'text-sky-300');
                        updateStage(L('نجحت السرقة', 'Steal resolved'), L(`سرق ${actor.name} ${stolen} عملة من ${target.name}.`, `${actor.name} stole ${stolen} coin(s) from ${target.name}.`));
                        showGameEvent(L('نجحت السرقة', 'STEAL'), `${actor.name} سرق ${stolen}`, `${target.name} ← -${stolen}`, 'gold');
                        animateBurst('coin', '🪙');
                        animatePlayerImpact(actor.name);
                        animatePlayerImpact(target.name);
                    }
                    renderAll();
                    later(nextTurn, 700);
                    break;

                case 'coup':
                    if (target && !target.eliminated) {
                        addLog(L(`💥 نفّذ <strong>${actor.name}</strong> انقلاباً ساحقاً ضد <strong>${target.name}</strong>!`, `💥 <strong>${actor.name}</strong> launched a Coup against <strong>${target.name}</strong>!`), 'text-red-400 font-bold');
                        updateStage(L('تم تنفيذ الانقلاب', 'Coup resolved'), L(`${actor.name} نفّذ انقلاباً ضد ${target.name}. يجب عليه كشف نفوذ.`, `${actor.name} launched a Coup against ${target.name}. ${target.name} must lose influence.`));
                        showGameEvent(L('انقلاب!', 'COUP'), `${actor.name} → ${target.name}`, L('يجب على الهدف خسار نفوذه', 'Target must lose influence'), 'danger');
                        animateBurst('card', '💥');
                        animatePlayerImpact(target.name);
                        promptLoseInfluence(target.id, L(`نفّذ ${actor.name} انقلاباً ضدك!`, `${actor.name} launched a Coup against you!`), () => nextTurn());
                    } else {
                        nextTurn();
                    }
                    break;

                case 'assassinate':
                    if (target && !target.eliminated) {
                        addLog(L(`🗡️ نجح اغتيال <strong>${actor.name}</strong> ضد <strong>${target.name}</strong>!`, `🗡️ <strong>${actor.name}</strong>'s assassination of <strong>${target.name}</strong> succeeds!`), 'text-red-400 font-bold');
                        updateStage(L('نجح الاغتيال', 'Assassination resolved'), L(`${actor.name} اغتال ${target.name}. يجب عليه كشف نفوذ.`, `${actor.name} assassinated ${target.name}. ${target.name} must lose influence.`));
                        showGameEvent(L('نجح الاغتيال', 'ASSASSINATION'), `${actor.name} → ${target.name}`, L('يجب على الهدف كشف بطاقة', 'Target must reveal a card'), 'danger');
                        animateBurst('card', '🗡️');
                        animatePlayerImpact(target.name);
                        promptLoseInfluence(target.id, L(`تم اغتيالك بواسطة ${actor.name}!`, `You were assassinated by ${actor.name}!`), () => nextTurn());
                    } else {
                        nextTurn();
                    }
                    break;

                case 'exchange':
                    executeAmbassadorExchange(actor);
                    break;
            }
        }

        function promptLoseInfluence(playerId, reason, callback) {
            const player = state.players[playerId];
            const unrevealedIndices = player.cards
                .map((c, idx) => (!c.revealed ? idx : -1))
                .filter(idx => idx !== -1);

            if (unrevealedIndices.length === 0) {
                player.eliminated = true;
                callback();
                return;
            }

            // If player only has 1 unrevealed card left, auto-reveal it and eliminate them
            if (unrevealedIndices.length === 1) {
                revealCardAndEliminateCheck(playerId, unrevealedIndices[0], callback);
                return;
            }

            if (player.isHuman) {
                state.phase = 'LOSE_INFLUENCE';
                state.pendingInfluenceLoss = { playerId, reason, callback };

                document.getElementById('lose-influence-reason').textContent = reason;
                const container = document.getElementById('lose-influence-cards');
                container.innerHTML = '';

                unrevealedIndices.forEach(idx => {
                    const cardObj = player.cards[idx];
                    const cardEl = createCardElement(cardObj.char, false, true);
                    cardEl.classList.add('cursor-pointer', 'ring-2', 'ring-red-500');
                    cardEl.onclick = () => {
                        const modal = document.getElementById('modal-lose-influence');
                        modal.classList.add('hidden');
                        modal.classList.remove('flex');
                        revealCardAndEliminateCheck(0, idx, callback);
                    };
                    container.appendChild(cardEl);
                });

                const modal = document.getElementById('modal-lose-influence');
                modal.classList.remove('hidden');
                modal.classList.add('flex');
                startLocalDecisionTimer(() => {
                    if (state.phase !== 'LOSE_INFLUENCE') return;
                    modal.classList.add('hidden');
                    modal.classList.remove('flex');
                    revealCardAndEliminateCheck(playerId, unrevealedIndices[0], callback);
                });
            } else {
                // Bot loses the less valuable card
                const priority = { contessa: 1, ambassador: 2, assassin: 3, captain: 4, duke: 5 };
                unrevealedIndices.sort((a, b) => priority[player.cards[a].char] - priority[player.cards[b].char]);
                later(() => {
                    revealCardAndEliminateCheck(playerId, unrevealedIndices[0], callback);
                }, 700);
            }
        }

        function revealCardAndEliminateCheck(playerId, cardIndex, callback) {
            clearLocalDecisionTimer();
            const player = state.players[playerId];
            const card = player.cards[cardIndex];
            card.revealed = true;
            SFX.card();

            addLog(L(`💀 كشف <strong>${player.name}</strong> بطاقة <strong>${characterName(card.char)}</strong> وخسرها!`, `💀 <strong>${player.name}</strong> revealed and lost the <strong>${characterName(card.char)}</strong>!`), 'text-red-400');
            showGameEvent(L('خسارة نفوذ', 'INFLUENCE LOST'), player.name, L(`أصبح ${characterName(card.char)} مقتولاً ومغطى`, `${characterName(card.char)} revealed and covered`), 'danger');
            animateBurst('card', '💀');
            animatePlayerImpact(player.name);

            const remaining = player.cards.filter(c => !c.revealed).length;
            if (remaining === 0) {
                player.eliminated = true;
                addLog(L(`☠️ تم إقصاء <strong>${player.name}</strong> من اللعبة نهائياً!`, `☠️ <strong>${player.name}</strong> has been eliminated from the game!`), 'text-red-500 font-black');
            }

            renderAll();
            if (!checkWinCondition()) {
                later(callback, 600);
            }
        }

        /* ==========================================
           11. AMBASSADOR EXCHANGE SYSTEM
           ========================================== */
        function executeAmbassadorExchange(actor) {
            const unrevealedIndices = actor.cards
                .map((c, idx) => (!c.revealed ? idx : -1))
                .filter(idx => idx !== -1);

            const keepCount = unrevealedIndices.length;
            const drawn = [state.deck.pop(), state.deck.pop()];
            const pool = [...unrevealedIndices.map(i => actor.cards[i].char), ...drawn];

            SFX.card();
            addLog(L(`📜 سحب <strong>${actor.name}</strong> بطاقتين من رزمة الكروت للتبادل.`, `📜 <strong>${actor.name}</strong> drew two cards from the deck to exchange.`), 'text-emerald-300');
            showGameEvent(L('تبادل النفوذ', 'AMBASSADOR EXCHANGE'), actor.name, L('تم سحب بطاقتين للاختيار', 'Two cards drawn for selection'), 'success');
            animateBurst('card', '📜');

            if (actor.isHuman) {
                state.phase = 'EXCHANGE';
                state.exchangeState = {
                    pool: pool,
                    keepCount: keepCount,
                    unrevealedIndices: unrevealedIndices,
                    selectedIndices: []
                };

                document.getElementById('exchange-instruction').textContent = L(`اختر (${keepCount}) بطاقة للاحتفاظ بها، وسيُعاد الباقي إلى رزمة الكروت:`, `Choose ${keepCount} card(s) to keep; the rest return to the card deck:`);
                renderExchangePool();

                const modal = document.getElementById('modal-exchange');
                modal.classList.remove('hidden');
                modal.classList.add('flex');
                startLocalDecisionTimer(() => {
                    if (state.phase !== 'EXCHANGE') return;
                    const ex = state.exchangeState;
                    ex.selectedIndices = ex.pool.slice(0, ex.keepCount).map((_, index) => index);
                    confirmExchange();
                });
            } else {
                // Bot picks the best cards based on priority
                const priority = { duke: 5, captain: 4, assassin: 3, contessa: 2, ambassador: 1 };
                pool.sort((a, b) => priority[b] - priority[a]);
                const kept = pool.slice(0, keepCount);
                const returned = pool.slice(keepCount);

                unrevealedIndices.forEach((cardIdx, i) => {
                    actor.cards[cardIdx].char = kept[i];
                });
                state.deck.push(...returned);
                state.deck = shuffle(state.deck);

                renderAll();
                later(nextTurn, 900);
            }
        }

        function renderExchangePool() {
            const container = document.getElementById('exchange-cards-pool');
            container.innerHTML = '';
            const ex = state.exchangeState;

            ex.pool.forEach((charKey, idx) => {
                const isSelected = ex.selectedIndices.includes(idx);
                const cardEl = createCardElement(charKey, false, true);
                cardEl.classList.add('cursor-pointer');
                if (isSelected) {
                    cardEl.classList.add('ring-4', 'ring-emerald-400', '-translate-y-2');
                } else {
                    cardEl.classList.add('opacity-75');
                }

                cardEl.onclick = () => {
                    if (isSelected) {
                        ex.selectedIndices = ex.selectedIndices.filter(i => i !== idx);
                    } else if (ex.selectedIndices.length < ex.keepCount) {
                        ex.selectedIndices.push(idx);
                    }
                    renderExchangePool();
                };
                container.appendChild(cardEl);
            });

            const btn = document.getElementById('btn-confirm-exchange');
            btn.disabled = ex.selectedIndices.length !== ex.keepCount;
        }

        function confirmExchange() {
            if (networkRoomCode) return networkConfirmExchange();
            clearLocalDecisionTimer();
            const ex = state.exchangeState;
            if (!ex || ex.selectedIndices.length !== ex.keepCount) return;

            const actor = state.players[0];
            const kept = [];
            const returned = [];

            ex.pool.forEach((charKey, idx) => {
                if (ex.selectedIndices.includes(idx)) kept.push(charKey);
                else returned.push(charKey);
            });

            ex.unrevealedIndices.forEach((cardIdx, i) => {
                actor.cards[cardIdx].char = kept[i];
            });

            state.deck.push(...returned);
            state.deck = shuffle(state.deck);
            SFX.card();

            const modal = document.getElementById('modal-exchange');
            modal.classList.add('hidden');
            modal.classList.remove('flex');

            renderAll();
            later(nextTurn, 600);
        }

        /* ==========================================
           12. SMART AI LOGIC (Bluffing, Challenging, Blocking)
           ========================================== */
        function botHasCard(bot, charKey) {
            return bot.cards.some(c => !c.revealed && c.char === charKey);
        }

        // copies of a character the bot can be sure about: its own hidden cards + all revealed cards
        function countKnownCopies(bot, charKey) {
            let n = bot.cards.filter(c => !c.revealed && c.char === charKey).length;
            state.players.forEach(p => {
                p.cards.forEach(c => {
                    if (c.revealed && c.char === charKey) n++;
                });
            });
            return n;
        }

        function executeBotTurn(bot) {
            if (bot.eliminated) return nextTurn();

            const targets = state.players.filter(p => p.id !== bot.id && !p.eliminated);
            // Pick strongest target (most cards, then most coins)
            targets.sort((a, b) => {
                const aCards = a.cards.filter(c => !c.revealed).length;
                const bCards = b.cards.filter(c => !c.revealed).length;
                if (bCards !== aCards) return bCards - aCards;
                return b.coins - a.coins;
            });
            const primaryTarget = targets[0];

            // 1. Mandatory Coup at 10+ coins, or voluntary Coup at 7+ coins
            if (bot.coins >= 10 || (bot.coins >= 7 && Math.random() < 0.8)) {
                declareLocalAction(bot.id, 'coup', primaryTarget.id);
                return;
            }

            // 2. Assassinate if bot has Assassin (or bluffs it) and has 3+ coins
            if (bot.coins >= 3) {
                const hasAssassin = botHasCard(bot, 'assassin');
                const bluffChance = bot.personality === 'deceptive' ? 0.35 : 0.15;
                if ((hasAssassin && Math.random() < 0.75) || (!hasAssassin && Math.random() < bluffChance)) {
                    declareLocalAction(bot.id, 'assassinate', primaryTarget.id);
                    return;
                }
            }

            // 3. Steal if someone has 2+ coins
            const richTargets = targets.filter(t => t.coins >= 2);
            if (richTargets.length > 0) {
                const hasCaptain = botHasCard(bot, 'captain');
                const bluffChance = bot.personality === 'aggressive' ? 0.35 : 0.18;
                if ((hasCaptain && Math.random() < 0.7) || (!hasCaptain && Math.random() < bluffChance)) {
                    declareLocalAction(bot.id, 'steal', richTargets[0].id);
                    return;
                }
            }

            // 4. Tax (Duke)
            const hasDuke = botHasCard(bot, 'duke');
            const dukeBluffChance = bot.personality === 'deceptive' ? 0.45 : 0.25;
            if ((hasDuke && Math.random() < 0.8) || (!hasDuke && Math.random() < dukeBluffChance)) {
                declareLocalAction(bot.id, 'tax', null);
                return;
            }

            // 5. Exchange (Ambassador) if bot has weak cards
            if (botHasCard(bot, 'ambassador') && Math.random() < 0.5) {
                declareLocalAction(bot.id, 'exchange', null);
                return;
            }

            // 6. Foreign Aid or Income
            if (Math.random() < 0.55) {
                declareLocalAction(bot.id, 'foreign_aid', null);
            } else {
                declareLocalAction(bot.id, 'income', null);
            }
        }

        function evaluateBotsReactionToAction() {
            const act = state.pendingAction;
            if (!act) return;
            const activeBots = state.players.filter(p => !p.isHuman && !p.eliminated && p.id !== act.actorId);

            for (let bot of activeBots) {
                const isTarget = act.targetId === bot.id;
                const knownCopies = countKnownCopies(bot, act.claimedChar);

                // All 3 copies accounted for -> the claim is certainly a bluff
                let challengeProb = knownCopies >= 3 ? 0.95 : (isTarget ? 0.28 : 0.14);
                if (bot.personality === 'aggressive') challengeProb += 0.08;
                if (bot.personality === 'cautious') challengeProb -= 0.06;

                const botAliveCards = bot.cards.filter(c => !c.revealed).length;
                if (act.type === 'assassinate' && isTarget && botAliveCards === 1 && !botHasCard(bot, 'contessa')) {
                    challengeProb = 0.75;
                }
                if (Math.random() < challengeProb) {
                    handleChallenge(bot.id, act.actorId, act.claimedChar, 'ACTION');
                    return;
                }
            }

            activeBots.forEach(bot => { state.reactions[bot.id] = 'pass'; });
            renderAll();
            enterBlockPhase();
        }

        function evaluateBotsBlockDecision() {
            const act = state.pendingAction;
            if (!act) return;
            const meta = ACTION_META[act.type];
            const blockers = eligibleBlockers(act).filter(p => !p.isHuman);

            for (let bot of blockers) {
                const ownedBlocker = meta.blockableBy.find(c => botHasCard(bot, c));
                if (ownedBlocker) {
                    if (Math.random() < 0.85) {
                        declareBlock(bot.id, ownedBlocker);
                        return;
                    }
                } else {
                    let bluffBlockProb = act.type === 'assassinate' ? 0.35 : 0.16;
                    if (bot.personality === 'deceptive') bluffBlockProb += 0.12;
                    if (Math.random() < bluffBlockProb) {
                        const randomBlocker = meta.blockableBy[Math.floor(Math.random() * meta.blockableBy.length)];
                        declareBlock(bot.id, randomBlocker);
                        return;
                    }
                }
            }

            blockers.forEach(bot => { state.reactions[bot.id] = 'pass'; });
            renderAll();
            resolvePendingAction();
        }

        function evaluateBotsReactionToBlock() {
            const blk = state.pendingBlock;
            if (!blk) return;
            const activeBots = state.players.filter(p => !p.isHuman && !p.eliminated && p.id !== blk.blockerId);

            for (let bot of activeBots) {
                const isOriginalActor = state.pendingAction && state.pendingAction.actorId === bot.id;
                const knownCopies = countKnownCopies(bot, blk.claimedChar);

                let challengeProb = knownCopies >= 3 ? 0.95 : (isOriginalActor ? 0.26 : 0.12);
                if (Math.random() < challengeProb) {
                    handleChallenge(bot.id, blk.blockerId, blk.claimedChar, 'BLOCK');
                    return;
                }
            }

            // Block stands unchallenged!
            activeBots.forEach(bot => { state.reactions[bot.id] = 'pass'; });
            renderAll();
            addLog(L('🛡️ نجح الصد! تم إيقاف الحركة.', '🛡️ The block stands! The action is stopped.'), 'text-amber-300');
            nextTurn();
        }

        function getActionSpeech(type, target) {
            const tName = target ? target.name : '';
            switch (type) {
                case 'income': return currentLanguage === 'ar' ? 'سآخذ عملة بهدوء.' : 'I will calmly take one coin.';
                case 'foreign_aid': return currentLanguage === 'ar' ? 'أطلب مساعدة خارجية (+2).' : 'I am requesting Foreign Aid (+2).';
                case 'coup': return currentLanguage === 'ar' ? `انتهى أمرك يا ${tName}! انقلاب!` : `Your turn is over, ${tName}! Coup!`;
                case 'tax': return currentLanguage === 'ar' ? 'بصفتي الدوق، أجمع الضرائب (+3).' : 'As the Duke, I collect taxes (+3).';
                case 'assassinate': return currentLanguage === 'ar' ? `القاتل في طريقه إليك يا ${tName}...` : `The Assassin is coming for you, ${tName}...`;
                case 'steal': return currentLanguage === 'ar' ? `عملاتك لي الآن يا ${tName}!` : `Those coins are mine now, ${tName}!`;
                case 'exchange': return currentLanguage === 'ar' ? 'سأعيد ترتيب أوراقي الدبلوماسية.' : 'I am rearranging my diplomatic cards.';
                default: return '';
            }
        }

        

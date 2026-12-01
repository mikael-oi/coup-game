async function apiPost(path, body) {
            let response;
            try {
                response = await fetch(path, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(body)
                });
            } catch (error) {
                if (error instanceof TypeError) throw new Error(t('serverUnavailable'));
                throw error;
            }

            let result;
            try {
                const responseText = await response.text();
                result = responseText ? JSON.parse(responseText) : null;
            } catch {
                throw new Error(t('serverUnavailable'));
            }
            if (!result || typeof result !== 'object') throw new Error(t('serverUnavailable'));
            if (!response.ok) throw new Error(result.error || t('serverUnavailable'));
            return result;
        }

        let lastLogKey = '', lastChallengeKey = '', lastWinnerKey = '', lastStageKey = '', netExchangeKey = '', netSelected = [], networkCardsDealt = false;
        const show = (id, on) => { const m = document.getElementById(id); m.classList.toggle('hidden', !on); m.classList.toggle('flex', on); };
        const netPost = async (path, extra = {}) => {
            if (typeof clearLocalDecisionTimer === 'function') clearLocalDecisionTimer();
            try { await apiPost(path, { roomCode: networkRoomCode, playerId: networkPlayerId, ...extra }); }
            catch (error) { updateStage(currentLanguage === 'ar' ? 'تعذر تنفيذ الطلب' : 'Request failed', error.message); }
            await syncNetworkState();
        };

        function updateStableStage(title, desc) {
            const key = `${title}\u0000${desc}`;
            if (key === lastStageKey) return;
            lastStageKey = key;
            updateStage(title, desc);
        }

        function networkLogClass(message) {
            if (/إقصاء|كشف خداع|كان ادعاء|خسر|فشل|انقلاب|اغتيال|كاذب/i.test(message)) {
                return 'log-event log-event-danger';
            }
            if (/نجح|نجحت|ثبت|صادق|حصل|اكمل|أكمل|انضم/i.test(message)) {
                return 'log-event log-event-success';
            }
            if (/سرق|عملة|عملتين|عملات|ضريبة/i.test(message)) {
                return 'log-event log-event-gold';
            }
            if (/أعلن|طلب مساعدة|تبادل|تحدّى|صدّ/i.test(message)) {
                return 'log-event log-event-action';
            }
            return 'log-event';
        }

        function renderReactions(room, me) {
            const box = document.getElementById('reaction-controls');
            const pa = room.pendingAction, ph = room.phase;
            const byId = id => room.players.find(p => p.id === id)?.name || '';
            const mine = room.awaiting.includes(me);
            const btn = (cls, label, fn) => `<button onclick="${fn}" class="${cls} text-white px-4 py-2 rounded-xl font-black">${label}</button>`;
            const actionNames = currentLanguage === 'ar'
                ? { income: 'الدخل', foreign_aid: 'المساعدة الخارجية', coup: 'انقلاب', tax: 'الضريبة', assassinate: 'الاغتيال', steal: 'السرقة', exchange: 'التبادل' }
                : { income: 'Income', foreign_aid: 'Foreign Aid', coup: 'Coup', tax: 'Tax', assassinate: 'Assassinate', steal: 'Steal', exchange: 'Exchange' };
            const latestEvent = room.log?.[0] ? `آخر حدث: ${room.log[0]}` : '';
            let title = '', desc = '', html = '';
            if (ph === 'ACTION_CHALLENGE' && pa) {
                title = currentLanguage === 'ar' ? 'هل الادعاء صادق؟' : 'Is the claim truthful?';
                desc = currentLanguage === 'ar'
                    ? `${byId(pa.actorId)}: ${actionNames[pa.type] || pa.type} • يدّعي ${characterName(pa.claimedChar)}`
                    : `${byId(pa.actorId)}: ${actionNames[pa.type] || pa.type} • claims ${characterName(pa.claimedChar)}`;
                if (mine) html = btn('bg-red-700 hover:bg-red-600', '✕ كاذب', "netPost('/api/respond',{decision:'challenge'})") + btn('bg-emerald-700 hover:bg-emerald-600', '✓ صادق', "netPost('/api/respond',{decision:'pass'})");
            } else if (ph === 'BLOCK_RESPONSE' && pa) {
                const opts = pa.type === 'foreign_aid' ? ['duke'] : pa.type === 'assassinate' ? ['contessa'] : ['captain', 'ambassador'];
                title = pa.type === 'foreign_aid'
                    ? (currentLanguage === 'ar' ? 'هل تريد صدّ المساعدة الخارجية؟' : 'Block Foreign Aid?')
                    : (currentLanguage === 'ar' ? 'هل تريد صدّ هذه الحركة؟' : 'Block this action?');
                desc = '';
                if (mine) html = opts.map(c => btn('bg-sky-700 hover:bg-sky-600', `🛡️ صدّ بـ${characterName(c)}`, `netPost('/api/block',{char:'${c}'})`)).join('') + btn('bg-slate-700 hover:bg-slate-600', 'لا صدّ', "netPost('/api/respond',{decision:'pass'})");
            } else if (ph === 'BLOCK_CHALLENGE' && pa) {
                title = currentLanguage === 'ar' ? 'هل الصدّ صادق؟' : 'Is the block truthful?';
                desc = `${byId(pa.blockerId)} • يدّعي ${characterName(pa.blockChar)}`;
                if (mine) html = btn('bg-red-700 hover:bg-red-600', '✕ كاذب', "netPost('/api/respond',{decision:'challenge'})") + btn('bg-emerald-700 hover:bg-emerald-600', '✓ صادق', "netPost('/api/respond',{decision:'pass'})");
            } else if (ph === 'LOSE_INFLUENCE') {
                title = 'كشف نفوذ'; desc = `بانتظار ${byId(room.pendingInfluence?.playerId)} ليختار البطاقة.`;
                if (latestEvent) desc = `${latestEvent}. ${desc}`;
            } else if (ph === 'EXCHANGE_SELECTION') {
                title = 'تبادل السفير'; desc = 'بانتظار اللاعب ليختار بطاقاته.';
            } else return false;
            updateStage(title, desc);
            box.innerHTML = html;
            box.classList.toggle('hidden', !html); box.classList.toggle('flex', !!html);
            return true;
        }

        function renderNetExchange(room) {
            const ex = room.exchange;
            if (!ex) { netExchangeKey = ''; show('modal-exchange', false); return; }
            const key = ex.pool.join(',');
            if (key !== netExchangeKey) { netExchangeKey = key; netSelected = []; }
            const box = document.getElementById('exchange-cards-pool');
            box.innerHTML = '';
            ex.pool.forEach((c, i) => {
                const el = createCardElement(c, false, true);
                el.classList.add('cursor-pointer');
                if (netSelected.includes(i)) el.classList.add('ring-4', 'ring-emerald-400');
                el.onclick = () => {
                    netSelected = netSelected.includes(i) ? netSelected.filter(x => x !== i) : [...netSelected, i];
                    if (netSelected.length > ex.keepCount) netSelected.shift();
                    renderNetExchange(room);
                };
                box.appendChild(el);
            });
            document.getElementById('exchange-instruction').textContent = `اختر ${ex.keepCount} بطاقة للاحتفاظ بها (${netSelected.length}/${ex.keepCount})`;
            document.getElementById('btn-confirm-exchange').disabled = netSelected.length !== ex.keepCount;
            show('modal-exchange', true);
        }
        function networkConfirmExchange() { return netPost('/api/exchange', { selectedIndices: netSelected }); }
        const networkRestart = () => netPost('/api/restart');

        async function syncNetworkState() {
            if (!networkRoomCode || !networkPlayerId) return;
            try {
                const response = await fetch(`/api/state?room=${encodeURIComponent(networkRoomCode)}&player=${encodeURIComponent(networkPlayerId)}`, { cache: 'no-store' });
                if (response.status === 404) {
                    clearInterval(networkPollTimer);
                    localStorage.removeItem('coupSession');
                    alert('انتهت الجلسة أو الغرفة لم تعد موجودة.');
                    location.reload();
                    return;
                }
                if (!response.ok) return;
                const room = (await response.json()).room;
                const me = room.viewerId;
                const AVATARS = ['🦊', '🐼', '🐯', '🦁', '🐸', '🐵', '🦄', '🐙', '🐧', '🐻'];
                const avatarFor = id => { let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return AVATARS[h % AVATARS.length]; };
                state.players = room.players.map((player, index) => ({
                    id: index, serverId: player.id,
                    name: player.isBot ? (currentLanguage === 'ar' ? player.nameAr : player.nameEn) : player.name,
                    isHuman: player.id === me, isBot: player.isBot, avatar: avatarFor(player.id),
                    avatarId: player.avatarId || null,
                    coins: player.coins, cards: player.cards, eliminated: player.eliminated, speech: player.speech || ''
                }));
                const currentPlayer = room.players.find(player => player.id === me);
                if (currentPlayer?.avatarId && PLAYER_AVATAR_IDS.includes(currentPlayer.avatarId)) {
                    selectedAvatarId = currentPlayer.avatarId;
                    localStorage.setItem('coupAvatar', selectedAvatarId);
                }
                state.turnIndex = room.turnIndex;
                state.phase = room.phase === 'PLAYER_TURN' ? (room.turnPlayerId === me ? 'PLAYER_TURN' : 'BOT_THINKING') : room.phase;
                state.deck = new Array(room.deckCount).fill('');
                state.treasury = room.treasury;
                state.reactions = room.reactions || {};
                state.lastAction = room.lastAction || null;
                state.lastChallenge = room.lastChallenge || null;
                state.canAddBot = !room.started && room.hostId === me && room.players.length < 6;
                if (room.phase !== 'GAME_OVER') lastWinnerKey = '';
                if (!room.started) {
                    networkCardsDealt = false;
                    state.cardsNeedDeal = false;
                } else if (!networkCardsDealt) {
                    networkCardsDealt = true;
                    state.cardsNeedDeal = true;
                }

                const roomStatus = document.getElementById('room-status');
                const botCount = room.players.filter(player => player.isBot).length;
                roomStatus.textContent = currentLanguage === 'ar'
                    ? `اللاعبون ${room.players.length}/6 • البوتات ${botCount}`
                    : `${room.players.length}/6 players • ${botCount} bots`;
                roomStatus.classList.remove('hidden');

                const timerElement = document.getElementById('action-timer');
                if (room.started && room.decisionDeadline) {
                    const remaining = Math.max(0, Math.ceil((room.decisionDeadline - Date.now()) / 1000));
                    if (remaining > 0) {
                        timerElement.textContent = `${remaining}s`;
                        timerElement.classList.remove('hidden');
                        timerElement.classList.toggle('timer-danger', remaining <= 10);
                    } else {
                        timerElement.textContent = '0s';
                        timerElement.classList.remove('hidden');
                        timerElement.classList.add('timer-danger');
                    }
                } else {
                    timerElement.textContent = '';
                    timerElement.classList.add('hidden');
                    timerElement.classList.remove('timer-danger');
                }

                const controls = document.getElementById('reaction-controls');
                if (!room.started) {
                    updateStableStage(`غرفة متعددة اللاعبين: ${room.code}`, `عدد اللاعبين: ${room.players.length}/6 (الحد الأدنى 2)`);
                    controls.classList.remove('hidden'); controls.classList.add('flex');
                    const addBotButton = room.hostId === me && room.players.length < 6
                        ? `<button onclick="addNetworkBot()" class="bg-violet-700 hover:bg-violet-600 text-white px-5 py-2.5 rounded-xl font-black">🤖 ${t('addBot')}</button>`
                        : '';
                    const startButton = room.hostId === me
                        ? `<button onclick="startNetworkGame()" ${room.players.length < 2 ? 'disabled' : ''} class="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white px-5 py-2.5 rounded-xl font-black">${t('startRound')}</button>`
                        : `<span class="text-slate-300 font-bold">${t('waitingHost')}</span>`;
                    controls.innerHTML = `${addBotButton}${startButton}<button onclick="copyRoomCode()" class="bg-sky-700 hover:bg-sky-600 text-white px-5 py-2.5 rounded-xl font-black">${t('copyRoomCode')}</button>`;
                } else if (room.phase === 'GAME_OVER') {
                    controls.classList.add('hidden'); controls.classList.remove('flex');
                    const winner = room.players.find(p => p.id === room.winnerId);
                    updateStableStage('انتهت الجولة', `الفائز: ${winner ? winner.name : ''}`);
                    const winnerKey = `${room.winnerId}-${room.code}`;
                    if (winnerKey !== lastWinnerKey) {
                        lastWinnerKey = winnerKey;
                        celebrateWinner();
                    }
                } else if (!renderReactions(room, me)) {
                    controls.classList.add('hidden'); controls.classList.remove('flex');
                    const preserveStageEvent = window.stageEventUntil && Date.now() < window.stageEventUntil;
                    const turnName = room.players.find(p => p.id === room.turnPlayerId)?.name || '';
                    const latestEvent = room.log?.[0] ? `آخر حدث: ${room.log[0]}` : '';
                    const lastAction = room.lastAction;
                    const challenge = room.lastChallenge;
                    if (!preserveStageEvent && challenge) {
                        const challenger = room.players.find(player => player.id === challenge.challengerId);
                        const claimant = room.players.find(player => player.id === challenge.claimantId);
                        const charName = characterName(challenge.char);
                        if (challenge.truthful) {
                            updateStableStage(
                                currentLanguage === 'ar' ? 'النتيجة: صادق ✓' : 'Result: Truthful ✓',
                                currentLanguage === 'ar'
                                    ? `${claimant?.name || ''} يملك بطاقة ${charName}. يخسر ${challenger?.name || 'المتحدّي'} النفوذ.`
                                    : `${claimant?.name || ''} holds ${charName}. ${challenger?.name || 'The challenger'} loses influence.`
                            );
                        } else {
                            updateStableStage(
                                currentLanguage === 'ar' ? 'النتيجة: كاذب ✕' : 'Result: Bluff ✕',
                                currentLanguage === 'ar'
                                    ? `${claimant?.name || ''} لا يملك بطاقة ${charName}. يخسر النفوذ وتلغي الحركة.`
                                    : `${claimant?.name || ''} does not hold ${charName}. Loses influence and the action is cancelled.`
                            );
                        }
                        const challengeKey = `${challenge.challengerId}-${challenge.claimantId}-${challenge.char}-${challenge.truthful}-${challenge.stage}-${room.log?.[0] || ''}`;
                        if (challengeKey !== lastChallengeKey) {
                            lastChallengeKey = challengeKey;
                            showGameEvent(
                                currentLanguage === 'ar' ? 'نتيجة التحدّي' : 'CHALLENGE RESULT',
                                currentLanguage === 'ar'
                                    ? (challenge.truthful ? 'صادق ✓' : 'كاذب ✕')
                                    : (challenge.truthful ? 'Truthful ✓' : 'Bluff ✕'),
                                `${claimant?.name || ''} • ${charName}`,
                                challenge.truthful ? 'success' : 'danger'
                            );
                            animateBurst('card', challenge.truthful ? '✓' : '✕');
                        }
                    } else if (!preserveStageEvent && lastAction) {
                        const actor = room.players.find(player => player.id === lastAction.actorId);
                        const actionNames = currentLanguage === 'ar'
                            ? { income: 'الدخل', foreign_aid: 'المساعدة الخارجية', tax: 'ضريبة الدوق', steal: 'السرقة', coup: 'الانقلاب', assassinate: 'الاغتيال', exchange: 'التبادل' }
                            : { income: 'Income', foreign_aid: 'Foreign Aid', tax: 'Duke Tax', steal: 'Steal', coup: 'Coup', assassinate: 'Assassinate', exchange: 'Exchange' };
                        const name = actor?.name || '';
                        let title = `${actionNames[lastAction.type] || lastAction.type} — نجحت الحركة`;
                        let desc = latestEvent;
                        if (lastAction.coinsBefore !== undefined) {
                            desc = `${name} أخذ ${lastAction.amount} ${currentLanguage === 'ar' ? 'عملة' : 'coin(s)'} — الرصيد: ${lastAction.coinsBefore} ← ${lastAction.coinsAfter}`;
                        } else if (lastAction.type === 'steal') {
                            desc = `${name} سرق ${lastAction.amount} عملة — رصيده: ${lastAction.actorCoinsBefore} ← ${lastAction.actorCoinsAfter}`;
                        }
                        updateStableStage(title, desc);
                    } else if (!preserveStageEvent) {
                        updateStableStage(`الدور الحالي: ${turnName}`,
                            `${room.turnPlayerId === me ? 'دورك الآن — اختر حركتك.' : 'بانتظار حركة اللاعب...'}` +
                            (latestEvent ? ` • ${latestEvent}` : ''));
                    }
                }

                // server log (newest first on the server)
                const logKey = room.log.join('|');
                if (logKey !== lastLogKey) {
                    lastLogKey = logKey;
                    document.getElementById('game-log').innerHTML = '';
                    [...room.log].reverse().forEach(m => addLog(m, networkLogClass(m)));
                    const latest = room.log?.[0] || '';
                    if (latest) {
                        const kind = /خداع|كاذب|تحدّى|اغتيال|انقلاب|إقصاء|مقتول/i.test(latest)
                            ? 'danger'
                            : /صادق|نجح|نجحت|حصل|سرق|ثبت|سحب/i.test(latest) ? 'success' : 'normal';
                        showGameEvent(
                            currentLanguage === 'ar' ? 'حدث جديد' : 'NEW EVENT',
                            latest.replace(/^[^:]*:\s*/, '').slice(0, 52),
                            currentLanguage === 'ar' ? 'تفاصيل الحدث من سجل الأحداث' : 'Details are in the event log',
                            kind
                        );
                        if (/عملة|عملتين|3 عملات|سرق/i.test(latest)) animateBurst('coin', '🪙');
                        if (/بطاقة|نفوذ|إقصاء|انقلاب|اغتيال/i.test(latest)) animateBurst('card', '🃏');
                    }
                }

                // modals
                const mustLose = room.phase === 'LOSE_INFLUENCE' && room.pendingInfluence?.playerId === me;
                if (mustLose) showNetworkLoseInfluence(room.pendingInfluence.reason); else show('modal-lose-influence', false);
                renderNetExchange(room);
                if (room.phase === 'GAME_OVER') {
                    const winner = room.players.find(p => p.id === room.winnerId);
                    document.getElementById('gameover-icon').textContent = room.winnerId === me ? '👑' : '💀';
                    document.getElementById('gameover-title').textContent = room.winnerId === me ? 'لقد فزت!' : `فاز ${winner ? winner.name : ''}`;
                    document.getElementById('gameover-desc').textContent = room.hostId === me
                        ? 'يمكنك العودة إلى غرفة الانتظار وبدء الجولة التالية.'
                        : 'بانتظار المضيف للعودة إلى غرفة الانتظار.';
                    const gameOverButton = document.querySelector('#modal-gameover button');
                    gameOverButton.textContent = currentLanguage === 'ar'
                        ? 'العودة إلى غرفة الانتظار 🔄'
                        : 'Back to waiting room 🔄';
                    gameOverButton.classList.toggle('hidden', room.hostId !== me);
                    show('modal-gameover', true);
                } else show('modal-gameover', false);
                renderAll();
            } catch (error) {}
        }

        async function startNetworkPolling() {
            clearInterval(networkPollTimer);
            await syncNetworkState();
            networkPollTimer = setInterval(syncNetworkState, 700);
        }

        async function startNetworkGame() {
            try {
                await apiPost('/api/start', { roomCode: networkRoomCode, playerId: networkPlayerId });
                await syncNetworkState();
            } catch (error) {
                updateStage(currentLanguage === 'ar' ? 'تعذر بدء الجولة' : 'Could not start the game', error.message);
            }
        }

        async function addNetworkBot() {
            try {
                await apiPost('/api/bot', { roomCode: networkRoomCode, playerId: networkPlayerId });
                await syncNetworkState();
            } catch (error) {
                const status = document.getElementById('human-status-badge');
                status.textContent = error.message;
                status.className = 'text-xs font-bold mt-0.5 text-red-400';
            }
        }

        async function networkAction(type, targetId = null) {
            try {
                await apiPost('/api/action', { roomCode: networkRoomCode, playerId: networkPlayerId, type, targetId });
                await syncNetworkState();
            } catch (error) {
                updateStage(currentLanguage === 'ar' ? 'تعذر تنفيذ الحركة' : 'Could not perform action', error.message);
            }
        }

        async function copyRoomCode() {
            if (!networkRoomCode) return;
            try { await navigator.clipboard.writeText(networkRoomCode); }
            catch (_) {}
        }

        function showNetworkLoseInfluence(reason) {
            const modal = document.getElementById('modal-lose-influence');
            if (!modal.classList.contains('hidden')) return;
            document.getElementById('lose-influence-reason').textContent = reason || '';
            const container = document.getElementById('lose-influence-cards');
            container.innerHTML = '';
            state.players[0].cards.forEach((card, index) => {
                if (card.revealed) return;
                const cardEl = createCardElement(card.char, false, true);
                cardEl.classList.add('cursor-pointer');
                cardEl.onclick = () => netPost('/api/lose', { cardIndex: index });
                container.appendChild(cardEl);
            });
            show('modal-lose-influence', true);
        }
        

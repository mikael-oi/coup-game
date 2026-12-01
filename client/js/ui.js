/* ==========================================
           13. UI RENDERING & HELPERS
           ========================================== */
        const CARD_IMG = {
            duke: '/characters/duke_card.jfif',
            assassin: '/characters/assassin_card.jfif',
            captain: '/characters/captain_card.jfif',
            ambassador: '/characters/ambassador_card.jfif',
            contessa: '/characters/contessa_card.jfif'
        };
        const CARD_BACK_IMG = '/characters/card_back.png';

        function createCardElement(charKey, isRevealed, showFace = true) {
            const div = document.createElement('div');
            const hidden = isRevealed || (!showFace && !isRevealed);
            const src = hidden || !CARD_IMG[charKey] ? CARD_BACK_IMG : CARD_IMG[charKey];
            const label = hidden ? (currentLanguage === 'ar' ? 'بطاقة مقتولة' : 'Eliminated Card') : characterName(charKey);
            div.className = 'coup-card hand-card' + (isRevealed ? ' card-revealed' : '');
            div.innerHTML = `<img src="${src}" alt="${label}" draggable="false">` +
                (isRevealed ? `<span class="hand-badge">${currentLanguage === 'ar' ? 'مقتولة' : 'Eliminated'}</span>` : '');
            return div;
        }

function createCoinDisplay(count, compact = false) {
            const safeCount = Math.max(0, Number(count) || 0);
            const label = safeCount + ' ' + (currentLanguage === 'ar' ? (safeCount === 1 ? 'عملة' : 'عملات') : (safeCount === 1 ? 'coin' : 'coins'));
    const denominations = [15, 10, 5, 1];
            let html = '<span class="coin-display" aria-label="' + label + '">';
            if (compact) {
        const denomination = denominations.find(value => safeCount >= value) || 1;
        html += '<span class="coin-chip coin-chip-image" style="width:20px;height:20px" aria-hidden="true"><img src="/coins/coin_' + denomination + '.png" alt=""></span>';
            } else {
        let remaining = safeCount;
        let visibleCount = 0;
        for (const denomination of denominations) {
            while (remaining >= denomination && visibleCount < 6) {
                html += '<span class="coin-chip coin-chip-image" aria-hidden="true"><img src="/coins/coin_' + denomination + '.png" alt=""></span>';
                remaining -= denomination;
                visibleCount++;
            }
                }
        if (remaining > 0) {
            html += '<span class="coin-chip-count">+' + remaining + '</span>';
                }
            }
            html += '<span class="font-black text-amber-300 text-sm ml-1">' + safeCount + '</span>';
            html += '</span>';
            return html;
        }

        // Small card used inside the opponents' seats
        function createMiniCard(charKey, revealed) {
            const div = document.createElement('div');
            div.className = 'mini-card' + (revealed ? ' is-revealed' : '');
            div.innerHTML = `<img src="${CARD_BACK_IMG}" alt="${revealed ? (currentLanguage === 'ar' ? 'بطاقة مقتولة' : 'Eliminated Card') : ''}" draggable="false">`;
            return div;
        }

        function createInfluencePips(player) {
            const active = player.cards.filter(card => !card.revealed).length;
            const total = player.cards.length;
            let html = '<span class="influence-pips" aria-label="' + active + ' ' + (currentLanguage === 'ar' ? 'نفوذ' : 'influence') + '">';
            for (let i = 0; i < active; i++) {
                html += '<span class="influence-pip" title="' + (currentLanguage === 'ar' ? 'بطاقة نفوذ نشطة' : 'Active influence card') + '"></span>';
            }
            html += '<span class="text-[10px] text-slate-300 font-bold">' + active + '/' + total + '</span>';
            html += '</span>';
            return html;
        }

        function reactionMarkMarkup(player) {
            const reaction = state.reactions && state.reactions[player.serverId || player.id];
            if (reaction !== 'pass' && reaction !== 'challenge') return '';
            const accepted = reaction === 'pass';
            const label = accepted ? t('reactionAccepted') : t('reactionChallenged');
            return `<span class="reaction-mark ${accepted ? 'is-accepted' : 'is-challenged'}" role="img" aria-label="${label}" title="${label}">${accepted ? '✓' : '×'}</span>`;
        }

        // Seat positions (percent of the table box). The human sits below the
        // table, so opponents are spread clockwise over the remaining arc.
        function seatPosition(index, total) {
            const wide = window.matchMedia('(min-width: 1000px)').matches;
            const start = wide ? 160 : 148, end = wide ? 380 : 392; // degrees, y axis points down (90 = bottom)
            const angle = total === 1 ? 270 : start + index * ((end - start) / (total - 1));
            const rad = angle * Math.PI / 180;
            return wide
                ? { left: 50 + 47 * Math.cos(rad), top: 49 + 47 * Math.sin(rad) }
                : { left: 50 + 44 * Math.cos(rad), top: 51 + 39 * Math.sin(rad) };
        }

        function renderAll() {
            // Update Deck Count
            document.getElementById('deck-count').textContent = state.deck.length;

            // Center of the table: treasury (online) or card deck (local)
            const hasTreasury = typeof state.treasury === 'number';
            document.getElementById('pot-label').textContent = hasTreasury ? t('treasury') : t('courtDeck');
            document.getElementById('pot-value').textContent = hasTreasury ? state.treasury : state.deck.length;
            document.getElementById('pot-sub').textContent = hasTreasury ? `${t('courtDeck')}: ${state.deck.length}` : '';

            // Update Turn Indicator
            const activePlayer = state.players[state.turnIndex];
            if (activePlayer) {
                document.getElementById('turn-indicator').textContent = `${t('turn')}: ${activePlayer.name}`;
            }

            // Render opponents (seats around the oval table)
            const botsContainer = document.getElementById('bots-container');
            botsContainer.innerHTML = '';
            const opponents = state.players.slice(1);

            opponents.forEach((bot, botIndex) => {
                const isTurn = state.turnIndex === bot.id && !bot.eliminated;
                const pos = seatPosition(botIndex, opponents.length);
                const botDiv = document.createElement('div');
                botDiv.className = 'table-seat' + (isTurn ? ' active-turn-glow' : '') + (bot.eliminated ? ' seat-out' : '');
                botDiv.dataset.seat = String(botIndex);
                botDiv.style.left = pos.left.toFixed(2) + '%';
                botDiv.style.top = pos.top.toFixed(2) + '%';

                const speechHtml = bot.speech && !bot.eliminated
                    ? `<div class="speech-bubble seat-speech">💬 ${bot.speech}</div>`
                    : '';
                const statusText = bot.eliminated ? '☠️ ' + t('outOfGame') : (isTurn ? '⚡ ' + t('thinking') : '');

                botDiv.innerHTML = `
                    <div class="seat-cards"></div>
                    <div class="seat-avatar-wrap">
                        <div class="seat-avatar">${playerAvatarMarkup(bot)}</div>
                        ${reactionMarkMarkup(bot)}
                        ${bot.isBot ? '<span class="seat-badge">BOT</span>' : ''}
                    </div>
                    <div class="seat-plate">
                        <span class="seat-name">${bot.name}</span>
                        <span class="seat-coins"><img src="/coins/coin_1.png" alt="">${bot.coins}</span>
                        ${statusText ? `<span class="seat-status">${statusText}</span>` : ''}
                    </div>
                    ${speechHtml}
                `;

                const cardsSlot = botDiv.querySelector('.seat-cards');
                bot.cards.forEach((c, cardIndex) => {
                    const miniCard = createMiniCard(c.char, c.revealed);
                    if (state.cardsNeedDeal) {
                        miniCard.classList.add('card-enter');
                        miniCard.style.animationDelay = `${cardIndex * 70}ms`;
                    }
                    cardsSlot.appendChild(miniCard);
                });
                botsContainer.appendChild(botDiv);
            });

            // "Add bot" shortcut on the table while waiting in a room lobby
            const addBotBtn = document.getElementById('floating-add-bot');
            if (addBotBtn) addBotBtn.classList.toggle('is-visible', !!state.canAddBot);

            // Render Human Section
            const human = state.players[0];
            const humanSection = document.getElementById('human-section');
            const humanTurn = state.turnIndex === 0 && !human.eliminated;
            humanSection.classList.toggle('active-turn-glow', humanTurn);
            document.getElementById('human-avatar-wrap').classList.toggle('is-turn', humanTurn);

            document.getElementById('human-coins').innerHTML = createCoinDisplay(human.coins);
            document.getElementById('human-player-name').textContent = human.name;
            const humanAvatar = document.querySelector('.human-avatar');
            const currentAvatarId = human.avatarId || selectedAvatarId;
            humanAvatar.innerHTML = `<img class="player-avatar-image" src="${avatarImageSrc(currentAvatarId)}" alt="" draggable="false">`;
            humanAvatar.setAttribute('aria-label', t('changeAvatar'));
            humanAvatar.title = t('changeAvatar');
            document.getElementById('human-avatar-wrap').querySelector('.reaction-mark')?.remove();
            const humanReaction = reactionMarkMarkup(human);
            if (humanReaction) document.getElementById('human-avatar-wrap').insertAdjacentHTML('beforeend', humanReaction);
            const statusBadge = document.getElementById('human-status-badge');
            statusBadge.textContent = human.eliminated
                ? `☠️ ${t('eliminated')}`
                : (state.phase === 'PLAYER_TURN'
                    ? `⚡ ${t('turnNow')}`
                    : (state.phase === 'BOT_THINKING' && activePlayer
                        ? `⏳ ${currentLanguage === 'ar' ? `دور ${activePlayer.name}` : `${activePlayer.name}'s turn`}`
                        : t('inGame')));
            const statusColor = human.eliminated ? 'text-red-500' : (state.phase === 'BOT_THINKING' ? 'text-amber-400' : 'text-emerald-400');
            statusBadge.className = `text-xs font-bold ${statusColor}`;
            document.getElementById('human-influence').innerHTML = createInfluencePips(human);

            const humanCardsContainer = document.getElementById('human-cards');
            humanCardsContainer.innerHTML = '';
            human.cards.forEach(c => {
                const card = createCardElement(c.char, c.revealed, true);
                if (state.cardsNeedDeal) card.classList.add('card-enter');
                humanCardsContainer.appendChild(card);
            });

            // Enable/Disable Action Buttons
            const isMyTurn = state.phase === 'PLAYER_TURN' && !human.eliminated;
            const mustCoup = human.coins >= 10;

            document.getElementById('mandatory-coup-warning').classList.toggle('hidden', !(isMyTurn && mustCoup));

            document.getElementById('act-income').disabled = !isMyTurn || mustCoup;
            document.getElementById('act-foreign_aid').disabled = !isMyTurn || mustCoup;
            document.getElementById('act-coup').disabled = !isMyTurn || human.coins < 7;
            document.getElementById('act-tax').disabled = !isMyTurn || mustCoup;
            document.getElementById('act-assassinate').disabled = !isMyTurn || mustCoup || human.coins < 3;
            document.getElementById('act-steal').disabled = !isMyTurn || mustCoup;
            document.getElementById('act-exchange').disabled = !isMyTurn || mustCoup;
            if (state.cardsNeedDeal) state.cardsNeedDeal = false;
        }

        function updateStage(title, desc) {
            document.getElementById('stage-title').textContent = title;
            document.getElementById('stage-desc').textContent = desc;
            const banner = document.querySelector('.stage-banner');
            if (banner) {
                banner.classList.remove('event-update');
                void banner.offsetWidth;
                banner.classList.add('event-update');
            }
        }

        let eventOverlayTimer = null;

        function showGameEvent(kicker, title, desc, kind = 'normal') {
            const overlay = document.getElementById('game-event-overlay');
            if (overlay) {
                overlay.className = 'game-event-overlay hidden';
            }
            updateStage(title, desc);
            clearTimeout(eventOverlayTimer);
        }

        function animateBurst(kind = 'coin', icon = '🪙') {
            const banner = document.querySelector('.stage-banner');
            if (!banner) return;
            const rect = banner.getBoundingClientRect();
            const burst = document.createElement('div');
            burst.className = kind === 'card' ? 'card-burst' : 'coin-burst';
            burst.textContent = icon;
            burst.style.left = `${rect.left + rect.width / 2}px`;
            burst.style.top = `${rect.top + rect.height / 2}px`;
            document.body.appendChild(burst);
            setTimeout(() => burst.remove(), 1200);
        }

        function animatePlayerImpact(playerName) {
            const seats = document.querySelectorAll('#bots-container .table-seat');
            for (const seat of seats) {
                const name = seat.querySelector('.seat-name')?.textContent;
                if (name === playerName) {
                    seat.classList.remove('seat-impact', 'action-pop');
                    void seat.offsetWidth;
                    seat.classList.add('seat-impact', 'action-pop');
                    setTimeout(() => seat.classList.remove('seat-impact', 'action-pop'), 720);
                    break;
                }
            }
            if (document.getElementById('human-player-name')?.textContent === playerName) {
                const human = document.getElementById('human-section');
                human?.classList.add('seat-impact', 'action-pop');
                setTimeout(() => human?.classList.remove('seat-impact', 'action-pop'), 720);
            }
        }

        function celebrateWinner() {
            const colors = ['#fbbf24', '#ef4444', '#22c55e', '#38bdf8', '#e879f9', '#ffffff'];
            for (let i = 0; i < 70; i++) {
                const piece = document.createElement('span');
                piece.className = 'winner-confetti';
                piece.style.left = `${Math.random() * 100}%`;
                piece.style.background = colors[i % colors.length];
                piece.style.setProperty('--confetti-x', `${(Math.random() - .5) * 260}px`);
                piece.style.setProperty('--confetti-spin', `${360 + Math.random() * 900}deg`);
                piece.style.setProperty('--confetti-duration', `${1.8 + Math.random() * 1.8}s`);
                piece.style.setProperty('--confetti-delay', `${Math.random() * .45}s`);
                document.body.appendChild(piece);
                setTimeout(() => piece.remove(), 4300);
            }
        }

        function addLog(htmlMsg, extraClass = 'text-slate-300') {
            const log = document.getElementById('game-log');
            const entry = document.createElement('div');
            entry.className = `border-r-2 border-slate-700 pr-2 py-0.5 leading-snug ${extraClass}`;
            entry.innerHTML = htmlMsg;
            log.appendChild(entry);
            log.scrollTop = log.scrollHeight;
        }

        function toggleModal(modalId) {
            const modal = document.getElementById(modalId);
            if (modal.classList.contains('hidden')) {
                modal.classList.remove('hidden');
                modal.classList.add('flex');
            } else {
                modal.classList.add('hidden');
                modal.classList.remove('flex');
            }
        }

        function toggleSideMenu(forceOpen) {
            const menu = document.getElementById('side-menu');
            const backdrop = document.getElementById('menu-backdrop');
            const toggle = document.getElementById('menu-toggle');
            const isOpen = typeof forceOpen === 'boolean'
                ? forceOpen
                : menu.getAttribute('aria-hidden') === 'true';

            menu.classList.toggle('is-open', isOpen);
            menu.setAttribute('aria-hidden', String(!isOpen));
            backdrop.classList.toggle('is-visible', isOpen);
            toggle.setAttribute('aria-expanded', String(isOpen));
            document.body.classList.toggle('menu-open', isOpen);
        }

        document.addEventListener('keydown', event => {
            if (event.key === 'Escape' && document.getElementById('side-menu').classList.contains('is-open')) {
                toggleSideMenu(false);
            }
        });

        function closeAllModals() {
            ['modal-target', 'modal-lose-influence', 'modal-exchange', 'modal-gameover', 'modal-guide', 'modal-library'].forEach(id => {
                const m = document.getElementById(id);
                m.classList.add('hidden');
                m.classList.remove('flex');
            });
            hideReactionControls();
        }

        

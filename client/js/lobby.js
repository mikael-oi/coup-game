function renderAvatarPickers() {
            const markup = PLAYER_AVATAR_IDS.map((avatarId, index) => {
                const label = t('avatarOption').replace('{number}', String(index + 1));
                const selected = avatarId === selectedAvatarId;
                return `<button type="button" class="avatar-picker-option" data-avatar-id="${avatarId}" aria-label="${label}" aria-pressed="${selected}" onclick="selectPlayerAvatar('${avatarId}')"><img src="${avatarImageSrc(avatarId)}" alt="" draggable="false"></button>`;
            }).join('');
            for (const id of ['welcome-avatar-options', 'avatar-picker-options']) {
                const container = document.getElementById(id);
                if (container) container.innerHTML = markup;
            }
        }

        async function selectPlayerAvatar(avatarId) {
            if (!PLAYER_AVATAR_IDS.includes(avatarId)) return;
            const previousAvatarId = selectedAvatarId;
            selectedAvatarId = avatarId;
            localStorage.setItem('coupAvatar', selectedAvatarId);
            if (state.players?.[0]) {
                state.players[0].avatarId = selectedAvatarId;
                renderAll();
            }
            renderAvatarPickers();

            if (networkRoomCode && networkPlayerId) {
                try {
                    await apiPost('/api/avatar', {
                        roomCode: networkRoomCode,
                        playerId: networkPlayerId,
                        avatarId: selectedAvatarId
                    });
                } catch (error) {
                    selectedAvatarId = previousAvatarId;
                    localStorage.setItem('coupAvatar', previousAvatarId);
                    if (state.players?.[0]) {
                        state.players[0].avatarId = previousAvatarId;
                        renderAll();
                    }
                    renderAvatarPickers();
                    updateStage(t('avatarSaveFailed'), error.message);
                    return;
                }
            }
            const picker = document.getElementById('modal-avatar-picker');
            if (!picker.classList.contains('hidden')) toggleModal('modal-avatar-picker');
        }

        function openAvatarPicker() {
            renderAvatarPickers();
            toggleModal('modal-avatar-picker');
        }

        function submitPlayerName(event) {
            event.preventDefault();
            const input = document.getElementById('player-name-input');
            const codeInput = document.getElementById('room-code-input');
            const error = document.getElementById('name-error');
            const roomError = document.getElementById('room-error');
            const name = input.value.trim();
            const action = event.submitter?.value || 'create';

            if (!name) {
                error.classList.remove('hidden');
                input.focus();
                return;
            }

            humanPlayerName = name.replace(/[<>]/g, '').slice(0, 20) || (currentLanguage === 'ar' ? 'القائد' : 'Leader');
            error.classList.add('hidden');
            roomError.classList.add('hidden');
            if (action === 'local') {
                clearInterval(networkPollTimer);
                networkPollTimer = null;
                networkRoomCode = null;
                networkPlayerId = null;
                document.getElementById('room-status').classList.add('hidden');
                localStorage.removeItem('coupSession');
                const welcome = document.getElementById('modal-welcome');
                welcome.classList.add('hidden');
                welcome.classList.remove('flex');
                startLocalNewGame();
                return;
            }

            const request = action === 'join'
                ? apiPost('/api/join', { roomCode: codeInput.value, name: humanPlayerName, avatarId: selectedAvatarId })
                : apiPost('/api/create', { name: humanPlayerName, avatarId: selectedAvatarId });
            request.then(result => {
                networkRoomCode = result.roomCode;
                networkPlayerId = result.playerId;
                localStorage.setItem('coupSession', JSON.stringify({ roomCode: networkRoomCode, playerId: networkPlayerId }));
                document.getElementById('menu-new-game')?.classList.add('hidden');
                document.getElementById('modal-welcome').classList.add('hidden');
                document.getElementById('modal-welcome').classList.remove('flex');
                startNetworkPolling();
            }).catch(requestError => {
                roomError.textContent = requestError.message;
                roomError.classList.remove('hidden');
            });
        }

        async function exitGame() {
            if (!window.confirm(t('exitGameConfirm'))) return;
            const exitButton = document.getElementById('menu-exit-game');
            exitButton.disabled = true;
            try {
                if (networkRoomCode && networkPlayerId) {
                    await apiPost('/api/leave', {
                        roomCode: networkRoomCode,
                        playerId: networkPlayerId
                    });
                }
                clearInterval(networkPollTimer);
                networkPollTimer = null;
                networkRoomCode = null;
                networkPlayerId = null;
                localStorage.removeItem('coupSession');
                location.reload();
            } catch (error) {
                updateStage(currentLanguage === 'ar' ? 'تعذر الخروج من اللعبة' : 'Could not exit the game', error.message);
                exitButton.disabled = false;
            }
        }

        window.onload = () => {
            const welcome = document.getElementById('modal-welcome');
            const savedAvatarId = localStorage.getItem('coupAvatar');
            if (PLAYER_AVATAR_IDS.includes(savedAvatarId)) selectedAvatarId = savedAvatarId;
            setLanguage('ar');
            renderAvatarPickers();
            try {
                const saved = JSON.parse(localStorage.getItem('coupSession') || 'null');
                if (saved) {
                    networkRoomCode = saved.roomCode; networkPlayerId = saved.playerId;
                    document.getElementById('menu-new-game')?.classList.add('hidden');
                    welcome.classList.add('hidden'); welcome.classList.remove('flex');
                    startNetworkPolling();
                    return;
                }
            } catch (_) {}
            welcome.classList.remove('hidden');
            welcome.classList.add('flex');
            document.getElementById('player-name-input').focus();
        };
    

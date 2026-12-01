/* ==========================================
           1. AUDIO ENGINE (Web Audio API - No External Files)
           ========================================== */
        let soundEnabled = true;
        let audioCtx = null;
        function getAudioCtx() {
            if (!audioCtx) {
                try {
                    const C = window.AudioContext || window.webkitAudioContext;
                    if (C) audioCtx = new C();
                } catch (e) {}
            }
            return audioCtx;
        }

        function toggleSound() {
            soundEnabled = !soundEnabled;
            document.getElementById('btn-sound').textContent = soundEnabled ? '🔊' : '🔇';
        }

        function playTone(freq, type, duration, vol = 0.1) {
            if (!soundEnabled) return;
            try {
                const audioCtx = getAudioCtx();
                if (!audioCtx) return;
                if (audioCtx.state === 'suspended') audioCtx.resume();
                const osc = audioCtx.createOscillator();
                const gain = audioCtx.createGain();
                osc.type = type;
                osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
                gain.gain.setValueAtTime(vol, audioCtx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
                osc.connect(gain);
                gain.connect(audioCtx.destination);
                osc.start();
                osc.stop(audioCtx.currentTime + duration);
            } catch (e) {}
        }

        const SFX = {
            coin: () => { playTone(987, 'sine', 0.12, 0.08); setTimeout(() => playTone(1318, 'sine', 0.2, 0.08), 80); },
            card: () => { playTone(320, 'triangle', 0.12, 0.1); },
            challenge: () => { playTone(220, 'sawtooth', 0.25, 0.12); setTimeout(() => playTone(180, 'sawtooth', 0.35, 0.12), 120); },
            block: () => { playTone(440, 'square', 0.15, 0.08); setTimeout(() => playTone(550, 'square', 0.2, 0.08), 100); },
            coup: () => { playTone(140, 'sawtooth', 0.45, 0.18); setTimeout(() => playTone(90, 'sawtooth', 0.5, 0.18), 150); },
            win: () => { [523, 659, 783, 1046].forEach((f, i) => setTimeout(() => playTone(f, 'triangle', 0.3, 0.1), i * 120)); }
        };

        let currentLanguage = 'ar';
        const PLAYER_AVATAR_FILES = [
            'avatar-01.png', 'avatar-02.png', 'avatar-03.png', 'avatar-04.png', 'avatar-05.png',
            'avatar-06.png', 'avatar-07.png', 'avatar-08.png', 'avatar-09.png', 'avatar-10.png',
            'avatar-11.png', '0e9ec51706760294d4eebf24751b6fb0.jpg',
            '1c82d72369b741dbed1faebdcd5d4637.jpg', '3b8e5762a27579ceab474368b1fc2ec9.jpg',
            'a1959de80c883caea2cf561b7ab09932.jpg'
        ];
        const PLAYER_AVATAR_IDS = PLAYER_AVATAR_FILES.map((_, index) => `avatar-${String(index + 1).padStart(2, '0')}`);
        let selectedAvatarId = 'avatar-01';

        function avatarImageSrc(avatarId) {
            const index = PLAYER_AVATAR_IDS.indexOf(avatarId);
            return `/avatar/${PLAYER_AVATAR_FILES[index < 0 ? 0 : index]}`;
        }

        function playerAvatarMarkup(player) {
            if (PLAYER_AVATAR_IDS.includes(player.avatarId)) {
                return `<img class="player-avatar-image" src="${avatarImageSrc(player.avatarId)}" alt="" draggable="false">`;
            }
            return `<span class="player-avatar-emoji">${player.avatar || '👤'}</span>`;
        }

        const I18N = {
            ar: {
                gameTitle: 'انقلاب', worldTitle: 'عالم المقاومة', subtitle: 'هويات سرية • استنتاج • خداع',
                courtDeck: 'الكروت', treasury: 'الخزينة', preparing: 'جاري التحضير...', welcomeStage: 'مرحباً بك في لعبة انقلاب!',
                welcomeDesc: 'اجمع العملات، اخدع خصومك، واقضِ على نفوذهم لتكون الناجي الأخير.',
                eventLog: '📡 سجل الأحداث', live: 'مباشر', you: 'أنت (القائد)', balance: 'الرصيد',
                income: 'دخل', incomeHint: 'آمن — لا يمكن صدّه أو تحديه',
                foreignAid: 'مساعدة خارجية', foreignAidHint: 'يمكن للدوق صدّها',
                coup: 'انقلاب (COUP)', coupHint: 'إسقاط نفوذ خصم فوراً — لا يمكن صدّه أو تحديه',
                tax: 'ضريبة (الدوق)', taxHint: 'ادّعِ أنك الدوق',
                assassinate: 'اغتيال (القاتل)', assassinateHint: 'تصدّه الكونتيسة',
                steal: 'سرقة (القبطان)', stealHint: 'يصدّها القبطان أو السفير',
                exchange: 'تبادل (السفير)', exchangeHint: 'اسحب بطاقتين وبدّل أوراقك',
                welcomeTitle: 'مرحباً بك في انقلاب', welcomePrompt: 'اكتب اسمك وأنشئ غرفة أو انضم برمز، أو العب مع البوتات.',
                playerName: 'اسم اللاعب', enterGame: 'دخول وبدء اللعبة',
                chooseAvatar: 'اختر صورتك', avatarChange: 'اضغط على صورتك الحالية لاختيار شكل آخر.',
                avatarOption: 'الشكل {number}', changeAvatar: 'تغيير صورة اللاعب',
                avatarSaveFailed: 'تعذر حفظ الصورة الجديدة.',
                createRoom: 'إنشاء غرفة', joinRoom: 'انضمام لغرفة', botGame: 'العب مع البوتات',
                serverUnavailable: 'تعذر الاتصال بخادم اللعبة. شغّل npm start داخل مجلد اللعبة ثم افتح http://localhost:4173 (وليس الملف مباشرةً أو Live Server).',
                turn: 'الدور الحالي', inGame: 'في اللعبة', turnNow: 'دورك الآن!', eliminated: 'تم إقصاؤك',
                reactionAccepted: 'قبل الادعاء', reactionChallenged: 'تحدّى الادعاء',
                chooseMove: 'اختر حركتك', newGame: 'لعبة جديدة', exitGame: 'الخروج من اللعبة', exitGameConfirm: 'هل تريد الخروج والعودة لشاشة الدخول؟', guide: 'دليل القوانين', gameMaterials: 'مواد اللعبة',
                addBot: 'إضافة بوت', startRound: 'بدء الجولة', copyRoomCode: 'نسخ رمز الغرفة', waitingHost: 'بانتظار المضيف...',
                influenceRemaining: 'النفوذ المتبقي', thinking: 'يفكر الآن...', waiting: 'في الانتظار',
                outOfGame: 'خارج اللعبة', discarded: 'مُقصى', coin: 'عملة', coins: 'عملات',
                cancel: 'إلغاء', loseTitle: 'لقد خسرت نفوذاً!', exchangeTitle: '📜 السفير - تبادل الكروت',
                confirmChoice: 'تأكيد الاختيار', playAgain: 'العب مجدداً 🔄', nameError: 'يرجى كتابة اسمك أولاً.',
                guideTitle: '📜 دليل الشخصيات وقوانين الانقلاب (Coup)',
                materialsTitle: 'مواد اللعبة', materialsIntro: 'بطاقات وعملات ومراجع جاهزة للعرض والطباعة.',
                charactersLabel: 'بطاقات الشخصيات', characterSheets: 'أوراق بطاقات الشخصيات للطباعة',
                coinsLabel: 'العملات', coinSheet: 'ورقة العملات للطباعة',
                referencesLabel: 'القواعد والمراجع', downloadArabicRules: 'تنزيل دليل القواعد بالعربية',
                gameplayReferenceEn: 'مرجع اللعب بالإنجليزية', gameplayReferenceAr: 'مرجع اللعب بالعربية',
                gotIt: 'فهمت، لنبدأ اللعب!'
            },
            en: {
                gameTitle: 'Coup', worldTitle: 'Resistance World', subtitle: 'Secret identities • Deduction • Deception',
                courtDeck: 'Card deck', treasury: 'Treasury', preparing: 'Preparing...', welcomeStage: 'Welcome to Coup!',
                welcomeDesc: 'Collect coins, outwit your opponents, and remove their influence to become the last survivor.',
                eventLog: '📡 Event Log', live: 'Live', you: 'You (The Leader)', balance: 'Balance',
                income: 'Income', incomeHint: 'Safe — cannot be blocked or challenged',
                foreignAid: 'Foreign Aid', foreignAidHint: 'May be blocked by the Duke',
                coup: 'Coup', coupHint: 'Immediately remove an opponent’s influence — cannot be blocked or challenged',
                tax: 'Tax (Duke)', taxHint: 'Claim to be the Duke',
                assassinate: 'Assassinate', assassinateHint: 'May be blocked by the Contessa',
                steal: 'Steal (Captain)', stealHint: 'May be blocked by the Captain or Ambassador',
                exchange: 'Exchange (Ambassador)', exchangeHint: 'Draw two cards and exchange your influence',
                welcomeTitle: 'Welcome to Coup', welcomePrompt: 'Enter your name to create or join a room, or play with bots.',
                playerName: 'Player Name', enterGame: 'Enter and Start',
                chooseAvatar: 'Choose your avatar', avatarChange: 'Select a new look for your player.',
                avatarOption: 'Avatar {number}', changeAvatar: 'Change player avatar',
                avatarSaveFailed: 'Could not save the new avatar.',
                createRoom: 'Create Room', joinRoom: 'Join Room', botGame: 'Play with bots',
                serverUnavailable: 'Could not reach the game server. Run npm start in the game folder, then open http://localhost:4173 (not the file directly or Live Server).',
                turn: 'Current turn', inGame: 'In the game', turnNow: 'Your turn!', eliminated: 'Eliminated',
                reactionAccepted: 'Accepted the claim', reactionChallenged: 'Challenged the claim',
                chooseMove: 'Choose your move', newGame: 'New Game', exitGame: 'Exit game', exitGameConfirm: 'Exit and return to the welcome screen?', guide: 'Rule Guide', gameMaterials: 'Game Materials',
                addBot: 'Add bot', startRound: 'Start round', copyRoomCode: 'Copy room code', waitingHost: 'Waiting for host...',
                influenceRemaining: 'Influence remaining', thinking: 'Thinking...', waiting: 'Waiting',
                outOfGame: 'Out of the game', discarded: 'Eliminated', coin: 'coin', coins: 'coins',
                cancel: 'Cancel', loseTitle: 'You lost influence!', exchangeTitle: '📜 Ambassador - Card Exchange',
                confirmChoice: 'Confirm choice', playAgain: 'Play again 🔄', nameError: 'Please enter your name first.',
                guideTitle: '📜 Characters & Coup Rules',
                materialsTitle: 'Game Materials', materialsIntro: 'Cards, coins, and references ready to view or print.',
                charactersLabel: 'Character cards', characterSheets: 'Printable character card sheets',
                coinsLabel: 'Coins', coinSheet: 'Printable coin sheet',
                referencesLabel: 'Rules & references', downloadArabicRules: 'Download Arabic rulebook',
                gameplayReferenceEn: 'Gameplay reference (English)', gameplayReferenceAr: 'Gameplay reference (Arabic)',
                gotIt: 'Got it, let\'s play!'
            }
        };

        // pick the string for the current language
        function L(ar, en) {
            return currentLanguage === 'ar' ? ar : en;
        }

        function t(key) {
            return I18N[currentLanguage][key] || I18N.ar[key] || key;
        }

        function setLanguage(language) {
            currentLanguage = language === 'en' ? 'en' : 'ar';
            const arabic = currentLanguage === 'ar';
            document.documentElement.lang = arabic ? 'ar' : 'en';
            document.documentElement.dir = arabic ? 'rtl' : 'ltr';
            document.title = arabic ? 'انقلاب (COUP) - عالم المقاومة' : 'Coup (COUP) - Resistance World';
            document.querySelector('#side-menu h2').textContent = arabic ? 'القائمة' : 'Menu';
            document.getElementById('menu-toggle').setAttribute('aria-label', arabic ? 'فتح القائمة' : 'Open menu');
            document.getElementById('side-menu').setAttribute('aria-label', arabic ? 'القائمة الجانبية' : 'Side menu');
            document.getElementById('side-menu-close').setAttribute('aria-label', arabic ? 'إغلاق القائمة' : 'Close menu');
            document.getElementById('lang-ar').classList.toggle('active', arabic);
            document.getElementById('lang-en').classList.toggle('active', !arabic);
            document.querySelectorAll('[data-i18n]').forEach(element => {
                element.textContent = t(element.dataset.i18n);
            });
            if (typeof renderAvatarPickers === 'function') renderAvatarPickers();
            if (typeof state !== 'undefined' && state.players) {
                const botNames = arabic
                    ? ['الجنرال فكتور','البارونة سيلين','المستشار أورين','الملك راكان','ليليان','الأسد سامر','نادية الظل']
                    : ['General Victor','Baroness Celine','Counselor Oren','King Rakan','Lilian','Lion Samer','Nadia the Shadow'];
                state.players.forEach((player, index) => {
                    if (player.isLocalBot) player.name = botNames[index - 1] || player.name;
                    else if (!player.isBot && (player.name === 'القائد' || player.name === 'Leader')) player.name = arabic ? 'القائد' : 'Leader';
                });
            }
            if (typeof state !== 'undefined' && state.players && state.players.length) {
                renderAll();
            }
        }

        /* ==========================================
           2. GAME CONSTANTS & CHARACTER DEFINITIONS
           ========================================== */
        const CHARACTERS = {
            duke: {
                id: 'duke',
                name: 'الدوق',
                en: 'DUKE',
                theme: 'theme-duke',
                badgeColor: 'text-purple-300',
                actionText: 'ضريبة (+3 عملات)',
                blockText: 'يصد المساعدة الخارجية',
                svg: `<svg viewBox="0 0 96 96" class="w-14 h-14 sm:w-16 sm:h-16 mx-auto drop-shadow-[0_8px_10px_rgba(0,0,0,.55)]">
                        <defs>
                            <radialGradient id="duke-bg"><stop stop-color="#e9d5ff"/><stop offset="1" stop-color="#581c87"/></radialGradient>
                        </defs>
                        <circle cx="48" cy="48" r="42" fill="url(#duke-bg)" stroke="#d8b4fe" stroke-width="2"/>
                        <path d="M31 42c2-17 30-17 34 0l-4 13H35z" fill="#f1f5f9"/>
                        <path d="M34 36l14-12 14 12-4 7H38z" fill="#a855f7"/>
                        <circle cx="48" cy="52" r="13" fill="#d97706"/>
                        <path d="M35 52c3-11 23-11 26 0-4-3-8-4-13-4s-9 1-13 4z" fill="#f8fafc"/>
                        <path d="M37 66c7-5 15-5 22 0l8 17H29z" fill="#3b0764"/>
                        <path d="M21 31l9 9m45-9-9 9" stroke="#facc15" stroke-width="5" stroke-linecap="round"/>
                        <circle cx="48" cy="20" r="5" fill="#facc15"/>
                        <circle cx="48" cy="52" r="3" fill="#111827"/>
                      </svg>`
            },
            assassin: {
                id: 'assassin',
                name: 'القاتل',
                en: 'ASSASSIN',
                theme: 'theme-assassin',
                badgeColor: 'text-red-400',
                actionText: 'اغتيال (-3 عملات)',
                blockText: 'لا يملك قدرة صد',
                svg: `<svg viewBox="0 0 96 96" class="w-14 h-14 sm:w-16 sm:h-16 mx-auto drop-shadow-[0_8px_10px_rgba(0,0,0,.55)]">
                        <circle cx="48" cy="48" r="42" fill="#18181b" stroke="#71717a" stroke-width="2"/>
                        <path d="M27 70V42c0-15 9-24 21-24s21 9 21 24v28H27z" fill="#27272a"/>
                        <path d="M30 43c8-12 28-12 36 0v20H30z" fill="#09090b"/>
                        <path d="M38 43l10 8 10-8-10 17z" fill="#fafafa" fill-opacity=".12"/>
                        <circle cx="39" cy="49" r="3" fill="#ef4444"/>
                        <circle cx="57" cy="49" r="3" fill="#ef4444"/>
                        <path d="M35 72l13-10 13 10 9 12H26z" fill="#450a0a"/>
                        <path d="M61 23l11 11-28 28-8-8z" fill="#e2e8f0"/>
                        <path d="M35 56l8 8-12 12z" fill="#94a3b8"/>
                      </svg>`
            },
            captain: {
                id: 'captain',
                name: 'القبطان',
                en: 'CAPTAIN',
                theme: 'theme-captain',
                badgeColor: 'text-sky-300',
                actionText: 'سرقة (+2 عملة)',
                blockText: 'يصد السرقة',
                svg: `<svg viewBox="0 0 96 96" class="w-14 h-14 sm:w-16 sm:h-16 mx-auto drop-shadow-[0_8px_10px_rgba(0,0,0,.55)]">
                        <circle cx="48" cy="48" r="42" fill="#075985" stroke="#38bdf8" stroke-width="2"/>
                        <path d="M25 44c3-17 15-26 23-26s20 9 23 26l-9 4H34z" fill="#0ea5e9"/>
                        <path d="M29 40h38l-5-7H34z" fill="#f8fafc" fill-opacity=".9"/>
                        <circle cx="48" cy="49" r="10" fill="#f59e0b"/>
                        <circle cx="48" cy="49" r="5" fill="#0c4a6e"/>
                        <path d="M30 60c10 8 26 8 36 0l10 24H20z" fill="#0c4a6e"/>
                        <path d="M48 59v25" stroke="#38bdf8" stroke-width="4"/>
                        <path d="M18 72h60" stroke="#38bdf8" stroke-width="5" stroke-linecap="round"/>
                      </svg>`
            },
            ambassador: {
                id: 'ambassador',
                name: 'السفير',
                en: 'AMBASSADOR',
                theme: 'theme-ambassador',
                badgeColor: 'text-emerald-300',
                actionText: 'تبادل البطاقات',
                blockText: 'يصد السرقة',
                svg: `<svg viewBox="0 0 96 96" class="w-14 h-14 sm:w-16 sm:h-16 mx-auto drop-shadow-[0_8px_10px_rgba(0,0,0,.55)]">
                        <circle cx="48" cy="48" r="42" fill="#064e3b" stroke="#34d399" stroke-width="2"/>
                        <path d="M32 70V43c0-14 7-23 16-23s16 9 16 23v27z" fill="#047857"/>
                        <path d="M35 39c2-10 24-10 26 0l-5 11H40z" fill="#d1fae5"/>
                        <circle cx="48" cy="47" r="12" fill="#fbbf24"/>
                        <path d="M41 43c4-5 10-5 14 0-3-1-5-1-7-1s-4 0-7 1z" fill="#78350f"/>
                        <path d="M30 70l18-8 18 8 8 14H22z" fill="#065f46"/>
                        <path d="M20 31l15 7m41-7L61 38" stroke="#34d399" stroke-width="4" stroke-linecap="round"/>
                        <circle cx="48" cy="82" r="4" fill="#facc15"/>
                      </svg>`
            },
            contessa: {
                id: 'contessa',
                name: 'الكونتيسة',
                en: 'CONTESSA',
                theme: 'theme-contessa',
                badgeColor: 'text-rose-300',
                actionText: 'حماية ملكية',
                blockText: 'تصد الاغتيال',
                svg: `<svg viewBox="0 0 96 96" class="w-14 h-14 sm:w-16 sm:h-16 mx-auto drop-shadow-[0_8px_10px_rgba(0,0,0,.55)]">
                        <circle cx="48" cy="48" r="42" fill="#7f1d1d" stroke="#fca5a5" stroke-width="2"/>
                        <path d="M29 70V44c0-15 8-25 19-25s19 10 19 25v26z" fill="#b91c1c"/>
                        <path d="M32 40c5-13 27-13 32 0l-6 12H38z" fill="#450a0a"/>
                        <circle cx="48" cy="48" r="12" fill="#fecaca"/>
                        <path d="M40 44c5-4 11-4 16 0-5-1-11-1-16 0z" fill="#7f1d1d"/>
                        <path d="M38 54c6 5 14 5 20 0" fill="none" stroke="#7f1d1d" stroke-width="3" stroke-linecap="round"/>
                        <path d="M27 70l21-9 21 9 9 15H18z" fill="#991b1b"/>
                        <path d="M25 24l8 9m38-9-8 9" stroke="#facc15" stroke-width="4" stroke-linecap="round"/>
                      </svg>`
            }
        };

        const ACTION_META = {
            income: { name: 'دخل', nameEn: 'Income', cost: 0, char: null, targetRequired: false, challengeable: false, blockableBy: [] },
            foreign_aid: { name: 'مساعدة خارجية', nameEn: 'Foreign Aid', cost: 0, char: null, targetRequired: false, challengeable: false, blockableBy: ['duke'] },
            coup: { name: 'انقلاب', nameEn: 'Coup', cost: 7, char: null, targetRequired: true, challengeable: false, blockableBy: [] },
            tax: { name: 'ضريبة (الدوق)', nameEn: 'Tax (Duke)', cost: 0, char: 'duke', targetRequired: false, challengeable: true, blockableBy: [] },
            assassinate: { name: 'اغتيال (القاتل)', nameEn: 'Assassinate', cost: 3, char: 'assassin', targetRequired: true, challengeable: true, blockableBy: ['contessa'] },
            steal: { name: 'سرقة (القبطان)', nameEn: 'Steal (Captain)', cost: 0, char: 'captain', targetRequired: true, challengeable: true, blockableBy: ['captain', 'ambassador'] },
            exchange: { name: 'تبادل (السفير)', nameEn: 'Exchange (Ambassador)', cost: 0, char: 'ambassador', targetRequired: false, challengeable: true, blockableBy: [] }
        };

        /* ==========================================
           3. GAME STATE
           ========================================== */
        let state = {
            deck: [],
            players: [],
            turnIndex: 0,
            phase: 'IDLE', // IDLE, PLAYER_TURN, BOT_THINKING, REACTION_ACTION, REACTION_BLOCK, LOSE_INFLUENCE, EXCHANGE, GAME_OVER
            pendingAction: null, // { type, actorId, targetId, claimedChar }
            pendingBlock: null,  // { blockerId, claimedChar }
            pendingInfluenceLoss: null, // { playerId, reason, callback }
            exchangeState: null, // { pool: [], keepCount: 0, selectedIndices: [] }
            reactions: {},
            cardsNeedDeal: false,
            selectedActionForTarget: null
        };

        let aiTimer = null;
        let gameId = 0;
        let humanPlayerName = 'القائد';
        let networkRoomCode = null;
        let networkPlayerId = null;
        let networkPollTimer = null;

        

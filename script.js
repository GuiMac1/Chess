function startApp() {
  const game = new Chess();
  let board = null;
  let stockfish = null;
  let playerColor = 'w'; // 'w' = White, 'b' = Black
  let isThinking = false;
  let isGameOver = false;
  let isAnalysisMode = false;
  let isPromoting = false;
  let pendingPromotion = null;
  let premoveQueue = [];
  let selectedSquare = null;
  let analysisIndex = 0;
  let latestWhiteCp = 20;
  let showBestArrow = true;
  let latestBestMoveArrow = null;
  let isVerifyingSacrifices = false;
  let sacrificeVerifyQueue = [];
  let summarySpeechText = "You warped reality and defeated Stockfish! Let's review the chaos.";

  // --- Chess.com Style Web Audio Sound Engine ---
  let audioCtx = null;

  function unlockAudio() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    if (!audioCtx) {
      audioCtx = new AudioContextClass();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  ['pointerdown', 'mousedown', 'touchstart', 'keydown'].forEach(evt => {
    window.addEventListener(evt, unlockAudio, { passive: true });
  });

  function playChessSound(type) {
    const ctx = unlockAudio();
    if (!ctx) return;

    const runSound = () => {
      const now = ctx.currentTime;

      if (type === 'move' || type === 'teleport') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';

        const startFreq = type === 'teleport' ? 440 : 340;
        const endFreq = type === 'teleport' ? 140 : 105;

        osc.frequency.setValueAtTime(startFreq, now);
        osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.065);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.45, now + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.08);
      } else if (type === 'premove') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';

        osc.frequency.setValueAtTime(480, now);
        osc.frequency.exponentialRampToValueAtTime(220, now + 0.045);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.3, now + 0.005);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.055);
      } else if (type === 'capture') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';

        osc.frequency.setValueAtTime(260, now);
        osc.frequency.exponentialRampToValueAtTime(60, now + 0.09);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.55, now + 0.005);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.1);
      } else if (type === 'check') {
        [587.33, 880].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          const t = now + idx * 0.06;

          osc.frequency.setValueAtTime(freq, t);
          gain.gain.setValueAtTime(0.001, t);
          gain.gain.linearRampToValueAtTime(0.32, t + 0.01);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);

          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.15);
        });
      } else if (type === 'checkmate-win') {
        [523.25, 659.25, 783.99, 1046.50].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          const t = now + idx * 0.075;

          osc.frequency.setValueAtTime(freq, t);
          gain.gain.setValueAtTime(0.001, t);
          gain.gain.linearRampToValueAtTime(0.35, t + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);

          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.48);
        });
      } else if (type === 'checkmate-loss') {
        [311.13, 220.00].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sawtooth';
          const t = now + idx * 0.16;

          osc.frequency.setValueAtTime(freq, t);
          gain.gain.setValueAtTime(0.001, t);
          gain.gain.linearRampToValueAtTime(0.2, t + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);

          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.4);
        });
      }
    };

    if (ctx.state === 'suspended') {
      ctx.resume().then(runSound).catch(() => {});
    } else {
      runSound();
    }
  }

  let moveHistory = [
    {
      fen: game.fen(),
      side: null,
      label: "Start",
      isTeleport: false,
      moveArrow: null,
      evalCp: 20,
      mateIn: null,
      classification: null,
      engineVerifiedSacrifice: null
    }
  ];

  const statusEl = document.getElementById('status');
  const undoBtn = document.getElementById('undoBtn');
  const resetBtn = document.getElementById('resetBtn');
  const fullscreenBtn = document.getElementById('fullscreenBtn');
  const openAnalysisBtn = document.getElementById('openAnalysisBtn');
  const liveMoveListEl = document.getElementById('liveMoveList');

  // Side selector buttons
  const playWhiteBtn = document.getElementById('playWhiteBtn');
  const playBlackBtn = document.getElementById('playBlackBtn');

  // Eval bar elements
  const evalBarContainerEl = document.querySelector('.eval-bar-container');
  const evalFillEl = document.getElementById('evalFill');
  const evalTextEl = document.getElementById('evalText');

  // Promotion modal elements
  const promoOverlayEl = document.getElementById('promoOverlay');
  const promoButtons = document.querySelectorAll('.promo-btn');
  const promoImgQ = document.getElementById('promoImgQ');
  const promoImgN = document.getElementById('promoImgN');
  const promoImgB = document.getElementById('promoImgB');
  const promoImgR = document.getElementById('promoImgR');

  // Game over modal elements
  const overlayEl = document.getElementById('gameOverOverlay');
  const modalIconEl = document.getElementById('modalIcon');
  const modalTitleEl = document.getElementById('modalTitle');
  const modalMsgEl = document.getElementById('modalMessage');
  const analyzeBtn = document.getElementById('analyzeBtn');
  const playAgainBtn = document.getElementById('playAgainBtn');
  const closeModalBtn = document.getElementById('closeModalBtn');

  // Chess.com Game Review elements
  const analysisPanelEl = document.getElementById('analysisPanel');
  const backToSummaryBtn = document.getElementById('backToSummaryBtn');
  const analysisCounterEl = document.getElementById('analysisCounter');
  const coachSpeechEl = document.getElementById('coachSpeech');
  const whitePlayerNameEl = document.getElementById('whitePlayerName');
  const blackPlayerNameEl = document.getElementById('blackPlayerName');
  const whiteAccuracyEl = document.getElementById('whiteAccuracy');
  const blackAccuracyEl = document.getElementById('blackAccuracy');
  const evalGraphCanvas = document.getElementById('evalGraph');
  const graphTooltipEl = document.getElementById('graphTooltip');
  const reviewSummaryViewEl = document.getElementById('reviewSummaryView');
  const breakdownTableEl = document.getElementById('breakdownTable');
  const startReviewBtn = document.getElementById('startReviewBtn');
  const reviewMovesViewEl = document.getElementById('reviewMovesView');
  const engineScorePillEl = document.getElementById('engineScorePill');
  const engineBestMoveEl = document.getElementById('engineBestMove');
  const toggleBestArrowBtn = document.getElementById('toggleBestArrowBtn');
  const moveListEl = document.getElementById('moveList');
  const boardBadgeEl = document.getElementById('boardBadge');

  const firstMoveBtn = document.getElementById('firstMoveBtn');
  const prevMoveBtn = document.getElementById('prevMoveBtn');
  const nextMoveBtn = document.getElementById('nextMoveBtn');
  const lastMoveBtn = document.getElementById('lastMoveBtn');

  let hoverIndex = null;

  // Right-click & Engine Arrow System
  const boardWrapperEl = document.getElementById('boardWrapper');
  const arrowOverlayEl = document.getElementById('arrowOverlay');
  let userArrows = [];
  let highlights = [];
  let systemArrows = [];
  let rightDragStartSquare = null;
  let leftMouseDownSquare = null;

  // --- Live Move List During Active Gameplay ---
  function renderLiveMoveList() {
    if (!liveMoveListEl) return;
    liveMoveListEl.innerHTML = '';

    for (let i = 1; i < moveHistory.length; i += 2) {
      const moveNum = Math.ceil(i / 2);
      const wEntry = moveHistory[i];
      const bEntry = moveHistory[i + 1];

      const row = document.createElement('div');
      row.className = 'move-row';

      const numSpan = document.createElement('span');
      numSpan.className = 'move-num';
      numSpan.textContent = `${moveNum}.`;
      row.appendChild(numSpan);

      const wCell = document.createElement('div');
      wCell.className = 'move-cell';
      wCell.innerHTML = `<span>${wEntry.label}</span>${wEntry.isTeleport ? '<span class="class-badge cls-warp">⚡</span>' : ''}`;
      row.appendChild(wCell);

      if (bEntry) {
        const bCell = document.createElement('div');
        bCell.className = 'move-cell';
        bCell.innerHTML = `<span>${bEntry.label}</span>${bEntry.isTeleport ? '<span class="class-badge cls-warp">⚡</span>' : ''}`;
        row.appendChild(bCell);
      } else {
        row.appendChild(document.createElement('div'));
      }

      liveMoveListEl.appendChild(row);
    }

    liveMoveListEl.scrollTop = liveMoveListEl.scrollHeight;
  }

  function refreshSystemArrows() {
    systemArrows = [];
    const currentEntry = moveHistory[analysisIndex];
    if (currentEntry && currentEntry.moveArrow) {
      systemArrows.push({
        from: currentEntry.moveArrow.from,
        to: currentEntry.moveArrow.to,
        color: currentEntry.isTeleport ? 'rgba(236, 72, 153, 0.75)' : 'rgba(59, 130, 246, 0.7)'
      });
    }
    if (showBestArrow && latestBestMoveArrow) {
      systemArrows.push({
        from: latestBestMoveArrow.from,
        to: latestBestMoveArrow.to,
        color: 'rgba(129, 182, 76, 0.9)'
      });
    }
    renderAnnotations();
  }

  // Helper: Returns true if the specified color's King is currently under attack
  function isKingStillInCheck(tempGame, color) {
    const fenParts = tempGame.fen().split(' ');
    fenParts[1] = color;
    fenParts[3] = '-';
    const checkTest = new Chess();
    if (!checkTest.load(fenParts.join(' '))) {
      return true;
    }
    return checkTest.in_check();
  }

  // Helper: Safely updates castling rights string in FEN based on actual King/Rook positions
  function sanitizeCastlingRights(boardGame, currentRights) {
    let rights = '';
    const wK = boardGame.get('e1');
    const wRh = boardGame.get('h1');
    const wRa = boardGame.get('a1');
    if (currentRights.includes('K') && wK && wK.type === 'k' && wK.color === 'w' && wRh && wRh.type === 'r' && wRh.color === 'w') {
      rights += 'K';
    }
    if (currentRights.includes('Q') && wK && wK.type === 'k' && wK.color === 'w' && wRa && wRa.type === 'r' && wRa.color === 'w') {
      rights += 'Q';
    }

    const bK = boardGame.get('e8');
    const bRh = boardGame.get('h8');
    const bRa = boardGame.get('a8');
    if (currentRights.includes('k') && bK && bK.type === 'k' && bK.color === 'b' && bRh && bRh.type === 'r' && bRh.color === 'b') {
      rights += 'k';
    }
    if (currentRights.includes('q') && bK && bK.type === 'k' && bK.color === 'b' && bRa && bRa.type === 'r' && bRa.color === 'b') {
      rights += 'q';
    }

    return rights || '-';
  }

  // --- Chess.com Style Visual Premove Preview Board (Supports Castling) ---
  function getPreviewPositionObject() {
    const pos = {};
    const files = 'abcdefgh';
    for (let r = 1; r <= 8; r++) {
      for (let f = 0; f < 8; f++) {
        const sq = files[f] + r;
        const piece = game.get(sq);
        if (piece) {
          pos[sq] = piece.color + piece.type.toUpperCase();
        }
      }
    }

    premoveQueue.forEach(pm => {
      const moving = pos[pm.from];
      if (!moving) return;

      const isWhiteCastle = moving === 'wK' && pm.from === 'e1' && (pm.to === 'g1' || pm.to === 'c1');
      const isBlackCastle = moving === 'bK' && pm.from === 'e8' && (pm.to === 'g8' || pm.to === 'c8');

      pos[pm.to] = moving;
      delete pos[pm.from];

      if (isWhiteCastle) {
        if (pm.to === 'g1' && pos['h1'] === 'wR') {
          pos['f1'] = 'wR';
          delete pos['h1'];
        } else if (pm.to === 'c1' && pos['a1'] === 'wR') {
          pos['d1'] = 'wR';
          delete pos['a1'];
        }
      } else if (isBlackCastle) {
        if (pm.to === 'g8' && pos['h8'] === 'bR') {
          pos['f8'] = 'bR';
          delete pos['h8'];
        } else if (pm.to === 'c8' && pos['a8'] === 'bR') {
          pos['d8'] = 'bR';
          delete pos['a8'];
        }
      }
    });

    return pos;
  }

  function syncBoardAndPremoveUI() {
    if (premoveQueue.length > 0) {
      board.position(getPreviewPositionObject(), false);
    } else {
      board.position(game.fen(), false);
    }

    if (!boardWrapperEl) return;
    const premoveSquares = new Set();
    premoveQueue.forEach(pm => {
      premoveSquares.add(pm.from);
      premoveSquares.add(pm.to);
    });

    boardWrapperEl.querySelectorAll('.square-55d63').forEach(el => {
      const sq = el.getAttribute('data-square');
      el.classList.toggle('premove-sq', premoveSquares.has(sq));
      el.classList.toggle('selected-sq', sq === selectedSquare);
    });
  }

  function clearPremoves(restoreBoard = true) {
    selectedSquare = null;
    if (premoveQueue.length === 0) {
      syncBoardAndPremoveUI();
      return;
    }
    premoveQueue = [];
    if (restoreBoard) {
      syncBoardAndPremoveUI();
      if (isThinking) {
        setStatus("Stockfish is thinking...", "#60a5fa");
      }
    }
  }

  function queuePremove(from, to) {
    const enemyColor = playerColor === 'w' ? 'b' : 'w';
    const previewPos = getPreviewPositionObject();
    const movingCode = previewPos[from];
    if (!movingCode || movingCode[0] !== playerColor) return false;

    const realTarget = game.get(to);
    if (realTarget && realTarget.type === 'k' && realTarget.color === enemyColor) {
      setStatus(`Can't premove onto ${enemyColor === 'b' ? "Black's" : "White's"} King!`, "#f87171");
      return false;
    }

    premoveQueue.push({ from, to });
    selectedSquare = null;
    syncBoardAndPremoveUI();
    playChessSound('premove');

    const chainText = premoveQueue.map(m => `${m.from}→${m.to}`).join(', ');
    setStatus(`Premove queued (${chainText}) — Right-click to cancel`, "#fb7185");
    return true;
  }

  function getGridMetrics() {
    const innerBoard = boardWrapperEl.querySelector('.board-b72b1') || boardWrapperEl;
    const wrapperRect = boardWrapperEl.getBoundingClientRect();
    const boardRect = innerBoard.getBoundingClientRect();
    const borderLeft = innerBoard.clientLeft || 0;
    const borderTop = innerBoard.clientTop || 0;

    return {
      left: (boardRect.left - wrapperRect.left) + borderLeft,
      top: (boardRect.top - wrapperRect.top) + borderTop,
      width: innerBoard.clientWidth || 456,
      height: innerBoard.clientHeight || 456,
      absLeft: boardRect.left + borderLeft,
      absTop: boardRect.top + borderTop
    };
  }

  function coordsToSquare(clientX, clientY) {
    const m = getGridMetrics();
    const x = clientX - m.absLeft;
    const y = clientY - m.absTop;
    if (x < 0 || y < 0 || x >= m.width || y >= m.height) return null;

    const sqSize = m.width / 8;
    const col = Math.floor(x / sqSize);
    const row = Math.floor(y / sqSize);
    const files = 'abcdefgh';

    const fileIdx = playerColor === 'w' ? col : (7 - col);
    const rankNum = playerColor === 'w' ? (8 - row) : (row + 1);
    return files[fileIdx] + rankNum;
  }

  function squareToCenter(square) {
    const m = getGridMetrics();
    const files = 'abcdefgh';
    const rawFile = files.indexOf(square[0]);
    const rawRank = parseInt(square[1], 10);

    const col = playerColor === 'w' ? rawFile : (7 - rawFile);
    const row = playerColor === 'w' ? (8 - rawRank) : (rawRank - 1);
    const sqSize = m.width / 8;

    return {
      x: m.left + col * sqSize + sqSize / 2,
      y: m.top + row * sqSize + sqSize / 2
    };
  }

  function clearUserAnnotations() {
    if (userArrows.length === 0 && highlights.length === 0) return;
    userArrows = [];
    highlights = [];
    renderAnnotations();
  }

  function buildArrowPolygon(from, to, color) {
    const start = squareToCenter(from);
    const end = squareToCenter(to);
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) return '';

    const angle = Math.atan2(dy, dx);
    const headLen = 22;
    const headWidth = 22;
    const shaftWidth = 10;
    const startOffset = 12;

    const ux = Math.cos(angle);
    const uy = Math.sin(angle);
    const px = -uy;
    const py = ux;

    const sx = start.x + ux * startOffset;
    const sy = start.y + uy * startOffset;
    const neckX = end.x - ux * headLen;
    const neckY = end.y - uy * headLen;

    const points = [
      `${sx + px * (shaftWidth / 2)},${sy + py * (shaftWidth / 2)}`,
      `${neckX + px * (shaftWidth / 2)},${neckY + py * (shaftWidth / 2)}`,
      `${neckX + px * (headWidth / 2)},${neckY + py * (headWidth / 2)}`,
      `${end.x},${end.y}`,
      `${neckX - px * (headWidth / 2)},${neckY - py * (headWidth / 2)}`,
      `${neckX - px * (shaftWidth / 2)},${neckY - py * (shaftWidth / 2)}`,
      `${sx - px * (shaftWidth / 2)},${sy - py * (shaftWidth / 2)}`
    ].join(' ');

    return `<polygon points="${points}" fill="${color}" />`;
  }

  function renderAnnotations() {
    if (boardWrapperEl) {
      boardWrapperEl.querySelectorAll('.square-55d63').forEach(el => {
        const sq = el.getAttribute('data-square');
        el.classList.toggle('square-highlight', highlights.includes(sq));
      });
    }

    if (!arrowOverlayEl) return;
    let svgContent = '';

    systemArrows.forEach(({ from, to, color }) => {
      svgContent += buildArrowPolygon(from, to, color);
    });

    userArrows.forEach(({ from, to }) => {
      svgContent += buildArrowPolygon(from, to, 'rgba(255, 170, 0, 0.85)');
    });

    arrowOverlayEl.innerHTML = svgContent;
  }

  function highlightLastMoveSquares(moveArrow, classification) {
    if (!boardWrapperEl) return;
    boardWrapperEl.querySelectorAll('.square-55d63').forEach(el => {
      el.classList.remove('last-move-sq');
    });

    if (!moveArrow) {
      if (boardBadgeEl) boardBadgeEl.classList.add('hidden');
      return;
    }

    const fromEl = boardWrapperEl.querySelector(`[data-square="${moveArrow.from}"]`);
    const toEl = boardWrapperEl.querySelector(`[data-square="${moveArrow.to}"]`);
    if (fromEl) fromEl.classList.add('last-move-sq');
    if (toEl) toEl.classList.add('last-move-sq');

    if (boardBadgeEl && classification) {
      const m = getGridMetrics();
      const files = 'abcdefgh';
      const rawFile = files.indexOf(moveArrow.to[0]);
      const rawRank = parseInt(moveArrow.to[1], 10);

      const col = playerColor === 'w' ? rawFile : (7 - rawFile);
      const row = playerColor === 'w' ? (8 - rawRank) : (rawRank - 1);
      const sqSize = m.width / 8;

      boardBadgeEl.style.left = `${m.left + col * sqSize}px`;
      boardBadgeEl.style.top = `${m.top + row * sqSize}px`;
      boardBadgeEl.textContent = classification.symbol;
      boardBadgeEl.style.backgroundColor = classification.color;
      boardBadgeEl.classList.toggle('illegal-brilliant-badge', classification.key === 'illegal-brilliant');
      boardBadgeEl.classList.remove('hidden');
    } else if (boardBadgeEl) {
      boardBadgeEl.classList.add('hidden');
    }
  }

  if (boardWrapperEl) {
    boardWrapperEl.addEventListener('contextmenu', e => {
      e.preventDefault();
      e.stopPropagation();
      return false;
    }, true);

    boardWrapperEl.addEventListener('mousedown', e => {
      if (e.button === 2) {
        e.stopPropagation();
        e.preventDefault();
        if (premoveQueue.length > 0 || selectedSquare) {
          clearPremoves(true);
        }
        rightDragStartSquare = coordsToSquare(e.clientX, e.clientY);
      } else if (e.button === 0) {
        clearUserAnnotations();
        leftMouseDownSquare = coordsToSquare(e.clientX, e.clientY);
      }
    }, true);

    window.addEventListener('mouseup', e => {
      if (e.button === 2 && rightDragStartSquare) {
        e.preventDefault();
        const endSquare = coordsToSquare(e.clientX, e.clientY);
        if (endSquare) {
          if (endSquare === rightDragStartSquare) {
            const idx = highlights.indexOf(endSquare);
            if (idx > -1) highlights.splice(idx, 1);
            else highlights.push(endSquare);
          } else {
            const existingIdx = userArrows.findIndex(
              a => a.from === rightDragStartSquare && a.to === endSquare
            );
            if (existingIdx > -1) userArrows.splice(existingIdx, 1);
            else userArrows.push({ from: rightDragStartSquare, to: endSquare });
          }
          renderAnnotations();
        }
        rightDragStartSquare = null;
      } else if (e.button === 0 && leftMouseDownSquare) {
        const upSquare = coordsToSquare(e.clientX, e.clientY);
        if (upSquare && upSquare === leftMouseDownSquare && !isPromoting && !isAnalysisMode && !isGameOver) {
          const previewPos = getPreviewPositionObject();
          const clickedPiece = previewPos[upSquare];

          if (selectedSquare && selectedSquare !== upSquare) {
            if (clickedPiece && clickedPiece[0] === playerColor) {
              selectedSquare = upSquare;
              syncBoardAndPremoveUI();
            } else {
              const fromSq = selectedSquare;
              selectedSquare = null;
              if (isThinking || game.turn() !== playerColor) {
                queuePremove(fromSq, upSquare);
              } else {
                const ok = executePlayerMove(fromSq, upSquare);
                if (!ok) syncBoardAndPremoveUI();
              }
            }
          } else if (clickedPiece && clickedPiece[0] === playerColor) {
            selectedSquare = (selectedSquare === upSquare) ? null : upSquare;
            syncBoardAndPremoveUI();
          } else {
            selectedSquare = null;
            syncBoardAndPremoveUI();
          }
        }
        leftMouseDownSquare = null;
      }
    }, true);
  }

  function setStatus(text, color) {
    if (!statusEl) return;
    statusEl.textContent = text;
    if (color) statusEl.style.color = color;
  }

  function formatEvalLabel(whiteCp, mateIn = null) {
    if (mateIn !== null) {
      return (mateIn > 0 ? "M" : "-M") + Math.abs(mateIn);
    }
    const pawns = Math.abs(whiteCp) / 100;
    let label = pawns >= 10 ? pawns.toFixed(0) : pawns.toFixed(1);
    if (whiteCp > 0) label = "+" + label;
    if (whiteCp < 0) label = "-" + label;
    return label;
  }

  function updateEvalBar(whiteCp, mateIn = null) {
    latestWhiteCp = mateIn !== null ? (mateIn > 0 ? 10000 : -10000) : whiteCp;
    if (!evalFillEl || !evalTextEl) return;

    let whitePercent = 50;
    let whiteAhead = true;

    if (mateIn !== null) {
      whiteAhead = mateIn > 0;
      whitePercent = whiteAhead ? 100 : 0;
    } else {
      whiteAhead = whiteCp >= 0;
      whitePercent = 50 + 50 * (2 / (1 + Math.exp(-0.0038 * whiteCp)) - 1);
      whitePercent = Math.max(4, Math.min(96, whitePercent));
    }

    const label = formatEvalLabel(whiteCp, mateIn);
    evalFillEl.style.height = whitePercent + "%";
    evalTextEl.textContent = label;
    evalTextEl.classList.toggle('black-adv', !whiteAhead);

    if (engineScorePillEl) {
      engineScorePillEl.textContent = label;
      engineScorePillEl.classList.toggle('black-pill', !whiteAhead);
    }
  }

  function cpToWinPercent(cp) {
    const clamped = Math.max(-1000, Math.min(1000, cp));
    return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
  }

  // --- Chess.com Sacrifice Detection for Brilliant Moves ---
  // Checks if a valuable piece (N, B, R, Q) is sacrificed to launch a winning attack / mate net / fork
  function isChessComSacrifice(prevFen, currFen, moveArrow, side) {
    if (!moveArrow || !prevFen || !currFen) return false;

    const pieceValues = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
    const beforeBoard = new Chess(prevFen);
    const afterBoard = new Chess(currFen);
    const enemySide = side === 'w' ? 'b' : 'w';

    let prevOwnMat = 0, prevEnemyMat = 0;
    let currOwnMat = 0, currEnemyMat = 0;
    const files = 'abcdefgh';

    for (let r = 1; r <= 8; r++) {
      for (let f = 0; f < 8; f++) {
        const sq = files[f] + r;
        const pBefore = beforeBoard.get(sq);
        if (pBefore) {
          if (pBefore.color === side) prevOwnMat += pieceValues[pBefore.type];
          else prevEnemyMat += pieceValues[pBefore.type];
        }
        const pAfter = afterBoard.get(sq);
        if (pAfter) {
          if (pAfter.color === side) currOwnMat += pieceValues[pAfter.type];
          else currEnemyMat += pieceValues[pAfter.type];
        }
      }
    }

    const ownMatLost = prevOwnMat - currOwnMat;
    const enemyMatLost = prevEnemyMat - currEnemyMat;

    if (ownMatLost - enemyMatLost >= 2) {
      return true;
    }

    const movedPiece = afterBoard.get(moveArrow.to);
    if (!movedPiece || movedPiece.color !== side || movedPiece.type === 'p' || movedPiece.type === 'k') {
      return false;
    }

    const movedVal = pieceValues[movedPiece.type];

    const enemyTurnFen = afterBoard.fen().split(' ');
    enemyTurnFen[1] = enemySide;
    enemyTurnFen[3] = '-';
    const enemyAttackBoard = new Chess();
    if (!enemyAttackBoard.load(enemyTurnFen.join(' '))) {
      return false;
    }

    const enemyMoves = enemyAttackBoard.moves({ verbose: true });
    const attackers = enemyMoves.filter(m => m.to === moveArrow.to);

    if (attackers.length === 0) {
      return false;
    }

    let lowestAttackerVal = 99;
    attackers.forEach(att => {
      const val = pieceValues[att.piece] || 99;
      if (val < lowestAttackerVal) {
        lowestAttackerVal = val;
      }
    });

    if (lowestAttackerVal < movedVal) {
      return true;
    }

    const captureMove = enemyAttackBoard.move({
      from: attackers[0].from,
      to: moveArrow.to,
      promotion: 'q'
    });

    if (captureMove) {
      const recaptureMoves = enemyAttackBoard.moves({ verbose: true }).filter(m => m.to === moveArrow.to);
      if (recaptureMoves.length === 0) {
        return true;
      }
    }

    return false;
  }

  // --- Engine-Verified Sacrifice Check ---
  // Queries Stockfish on candidate sacrifice moves to confirm engine approval before awarding Brilliant
  function verifySacrificesWithEngine(onComplete) {
    const candidates = [];
    for (let i = 1; i < moveHistory.length; i++) {
      const prev = moveHistory[i - 1];
      const curr = moveHistory[i];
      if (isChessComSacrifice(prev.fen, curr.fen, curr.moveArrow, curr.side)) {
        candidates.push({ index: i, entry: curr });
      }
    }

    if (!stockfish || candidates.length === 0) {
      onComplete();
      return;
    }

    isVerifyingSacrifices = true;
    sacrificeVerifyQueue = candidates.slice();
    if (coachSpeechEl) {
      coachSpeechEl.textContent = "Verifying piece sacrifices with Stockfish...";
    }

    const runNextCandidate = () => {
      if (sacrificeVerifyQueue.length === 0) {
        isVerifyingSacrifices = false;
        onComplete();
        return;
      }
      const item = sacrificeVerifyQueue.shift();
      stockfish.postMessage('stop');
      stockfish.postMessage('position fen ' + item.entry.fen);
      stockfish.postMessage('go depth 10');
    };

    verifySacrificesWithEngine._currentItem = null;
    verifySacrificesWithEngine._step = () => {
      if (sacrificeVerifyQueue.length === 0) {
        isVerifyingSacrifices = false;
        onComplete();
        return;
      }
      const currentItem = sacrificeVerifyQueue[0];
      verifySacrificesWithEngine._currentItem = currentItem;
      stockfish.postMessage('stop');
      stockfish.postMessage('position fen ' + currentItem.entry.fen);
      stockfish.postMessage('go depth 10');
    };

    verifySacrificesWithEngine._finishCurrent = (verifiedCp, verifiedMate) => {
      const currentItem = verifySacrificesWithEngine._currentItem;
      if (currentItem) {
        if (verifiedMate !== null) {
          currentItem.entry.mateIn = verifiedMate;
          currentItem.entry.evalCp = verifiedMate > 0 ? 10000 : -10000;
        } else if (verifiedCp !== null) {
          currentItem.entry.evalCp = verifiedCp;
          currentItem.entry.mateIn = null;
        }
        const prevEntry = moveHistory[currentItem.index - 1];
        const side = currentItem.entry.side;
        const prevWin = side === 'w' ? cpToWinPercent(prevEntry.evalCp) : (100 - cpToWinPercent(prevEntry.evalCp));
        const newWin = side === 'w' ? cpToWinPercent(currentItem.entry.evalCp) : (100 - cpToWinPercent(currentItem.entry.evalCp));
        const winLoss = Math.max(0, prevWin - newWin);
        const leadsToForcedMate = currentItem.entry.mateIn !== null &&
          ((side === 'w' && currentItem.entry.mateIn > 0) || (side === 'b' && currentItem.entry.mateIn < 0));

        currentItem.entry.engineVerifiedSacrifice = Boolean(leadsToForcedMate || (winLoss <= 2.5 && newWin >= 52));
      }
      sacrificeVerifyQueue.shift();
      verifySacrificesWithEngine._step();
    };

    runNextCandidate();
    verifySacrificesWithEngine._step();
  }

  function classifyMove(prevEntry, currEntry) {
    const prevCp = prevEntry.evalCp;
    const newCp = currEntry.evalCp;
    const side = currEntry.side;
    const isTeleport = currEntry.isTeleport;

    const prevWin = side === 'w' ? cpToWinPercent(prevCp) : (100 - cpToWinPercent(prevCp));
    const newWin = side === 'w' ? cpToWinPercent(newCp) : (100 - cpToWinPercent(newCp));
    const gain = newWin - prevWin;
    const winLoss = Math.max(0, prevWin - newWin);

    // 1. Brilliant (!!) = Engine-verified sacrifice of a valuable piece (N, B, R, Q) for an attack/mate/fork
    const isSacrifice = isChessComSacrifice(prevEntry.fen, currEntry.fen, currEntry.moveArrow, side);
    const leadsToForcedMate = currEntry.mateIn !== null && ((side === 'w' && currEntry.mateIn > 0) || (side === 'b' && currEntry.mateIn < 0));
    const engineApproved = currEntry.engineVerifiedSacrifice !== null
      ? currEntry.engineVerifiedSacrifice
      : (leadsToForcedMate || (winLoss <= 2.5 && newWin >= 52));
    const qualifiesAsBrilliant = isSacrifice && engineApproved;

    if (isTeleport) {
      if (qualifiesAsBrilliant) {
        return {
          key: 'illegal-brilliant',
          symbol: '⚡!!',
          name: 'Illegal Brilliant',
          css: 'cls-illegal-brilliant',
          txtCss: 'txt-illegal-brilliant',
          color: '#ec4899',
          desc: leadsToForcedMate
            ? 'Engine-verified illegal sacrifice! You offered a piece to force checkmate!'
            : 'Engine-verified illegal sacrifice! You offered material to set up a winning tactic!'
        };
      }
      return {
        key: 'warp',
        symbol: '⚡',
        name: 'Teleport',
        css: 'cls-warp',
        txtCss: 'txt-warp',
        color: '#a855f7',
        desc: 'Illegal spatial warp (Chess.com rules ignored).'
      };
    }

    if (qualifiesAsBrilliant) {
      return {
        key: 'brilliant',
        symbol: '!!',
        name: 'Brilliant',
        css: 'cls-brilliant',
        txtCss: 'txt-brilliant',
        color: '#1baca6',
        desc: leadsToForcedMate
          ? 'Engine-verified sacrifice! You offered a piece to force a checkmate attack!'
          : 'Engine-verified sacrifice! You offered a piece to win back more value!'
      };
    }

    // 2. Great (!) = Non-sacrifice critical move when the game wasn't already won (prevWin < 90%) that swings the eval
    if (gain >= 10 && winLoss <= 1.5 && prevWin < 90) {
      return {
        key: 'great',
        symbol: '!',
        name: 'Great',
        css: 'cls-great',
        txtCss: 'txt-great',
        color: '#5c8bb0',
        desc: 'Great find! Crucial move that swings the game in your favor.'
      };
    }

    if (winLoss <= 1.5) {
      return { key: 'best', symbol: '★', name: 'Best', css: 'cls-best', txtCss: 'txt-best', color: '#81b64c', desc: 'Top engine choice.' };
    }
    if (winLoss <= 4.5) {
      return { key: 'excellent', symbol: '👍', name: 'Excellent', css: 'cls-excellent', txtCss: 'txt-excellent', color: '#96bc4b', desc: 'Nearly optimal legal move.' };
    }
    if (winLoss <= 9) {
      return { key: 'good', symbol: '✓', name: 'Good', css: 'cls-good', txtCss: 'txt-good', color: '#96af8b', desc: 'Solid legal move.' };
    }
    if (winLoss <= 16) {
      return { key: 'inaccuracy', symbol: '?!', name: 'Inaccuracy', css: 'cls-inaccuracy', txtCss: 'txt-inaccuracy', color: '#f7c631', desc: 'Slightly weakens the position.' };
    }
    if (winLoss <= 26) {
      return { key: 'mistake', symbol: '?', name: 'Mistake', css: 'cls-mistake', txtCss: 'txt-mistake', color: '#e58f2a', desc: 'Significant loss of advantage.' };
    }
    return { key: 'blunder', symbol: '??', name: 'Blunder', css: 'cls-blunder', txtCss: 'txt-blunder', color: '#ca3431', desc: 'Critical error that drops the game.' };
  }

  function computeGameReviewStats() {
    let wAccSum = 0, wCount = 0;
    let bAccSum = 0, bCount = 0;

    const categories = [
      { key: 'illegal-brilliant', label: 'Illegal Brilliant', symbol: '⚡!!', css: 'cls-illegal-brilliant', txtCss: 'txt-illegal-brilliant' },
      { key: 'warp',              label: 'Teleport',          symbol: '⚡',   css: 'cls-warp',              txtCss: 'txt-warp' },
      { key: 'brilliant',         label: 'Brilliant',         symbol: '!!',  css: 'cls-brilliant',         txtCss: 'txt-brilliant' },
      { key: 'great',             label: 'Great',             symbol: '!',   css: 'cls-great',             txtCss: 'txt-great' },
      { key: 'best',              label: 'Best',              symbol: '★',   css: 'cls-best',              txtCss: 'txt-best' },
      { key: 'excellent',         label: 'Excellent',         symbol: '👍',  css: 'cls-excellent',         txtCss: 'txt-excellent' },
      { key: 'good',              label: 'Good',              symbol: '✓',   css: 'cls-good',              txtCss: 'txt-good' },
      { key: 'inaccuracy',        label: 'Inaccuracy',        symbol: '?!',  css: 'cls-inaccuracy',        txtCss: 'txt-inaccuracy' },
      { key: 'mistake',           label: 'Mistake',           symbol: '?',   css: 'cls-mistake',           txtCss: 'txt-mistake' },
      { key: 'blunder',           label: 'Blunder',           symbol: '??',  css: 'cls-blunder',           txtCss: 'txt-blunder' }
    ];

    const counts = {};
    categories.forEach(c => { counts[c.key] = { w: 0, b: 0 }; });

    for (let i = 1; i < moveHistory.length; i++) {
      const prev = moveHistory[i - 1];
      const curr = moveHistory[i];

      curr.classification = classifyMove(prev, curr);

      if (counts[curr.classification.key]) {
        counts[curr.classification.key][curr.side]++;
      }

      const prevWin = curr.side === 'w' ? cpToWinPercent(prev.evalCp) : (100 - cpToWinPercent(prev.evalCp));
      const newWin = curr.side === 'w' ? cpToWinPercent(curr.evalCp) : (100 - cpToWinPercent(curr.evalCp));
      const loss = Math.max(0, prevWin - newWin);
      const moveAcc = curr.isTeleport
        ? Math.min(100, Math.max(85, 95 + (newWin - prevWin) * 0.2))
        : Math.max(10, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));

      if (curr.side === 'w') {
        wAccSum += moveAcc;
        wCount++;
      } else {
        bAccSum += moveAcc;
        bCount++;
      }
    }

    const wAccFinal = wCount > 0 ? (wAccSum / wCount).toFixed(1) : "100.0";
    const bAccFinal = bCount > 0 ? (bAccSum / bCount).toFixed(1) : "100.0";

    if (whitePlayerNameEl) whitePlayerNameEl.textContent = playerColor === 'w' ? 'You' : 'Stockfish';
    if (blackPlayerNameEl) blackPlayerNameEl.textContent = playerColor === 'b' ? 'You' : 'Stockfish';
    if (whiteAccuracyEl) whiteAccuracyEl.textContent = wAccFinal;
    if (blackAccuracyEl) blackAccuracyEl.textContent = bAccFinal;

    const lastMove = moveHistory[moveHistory.length - 1];
    const userWon = lastMove && lastMove.mateIn !== null &&
      ((playerColor === 'w' && lastMove.mateIn > 0) || (playerColor === 'b' && lastMove.mateIn < 0));
    const userLost = lastMove && lastMove.mateIn !== null && !userWon;
    const userBrilliants = counts['brilliant'][playerColor] + counts['illegal-brilliant'][playerColor];

    if (userWon) {
      summarySpeechText = userBrilliants > 0
        ? `You played ${userBrilliants} Brilliant move${userBrilliants > 1 ? 's' : ''} and crushed Stockfish!`
        : "Clean execution! You outmaneuvered Stockfish and sealed the win.";
    } else if (userLost) {
      summarySpeechText = "You had teleportation powers, but Stockfish still found checkmate! Time to see what went wrong.";
    } else {
      summarySpeechText = "That game ended in a draw! Let's review the key moments together.";
    }

    if (coachSpeechEl) coachSpeechEl.textContent = summarySpeechText;

    if (breakdownTableEl) {
      breakdownTableEl.innerHTML = '';
      categories.forEach(cat => {
        const row = document.createElement('div');
        row.className = 'bd-row';
        row.innerHTML = `
          <span class="bd-name">${cat.label}</span>
          <span class="${cat.txtCss}">${counts[cat.key].w}</span>
          <span class="bd-icon ${cat.css}">${cat.symbol}</span>
          <span class="${cat.txtCss}">${counts[cat.key].b}</span>
        `;
        breakdownTableEl.appendChild(row);
      });
    }
  }

  function drawEvalGraph() {
    if (!evalGraphCanvas) return;
    const ctx = evalGraphCanvas.getContext('2d');
    const w = evalGraphCanvas.width;
    const h = evalGraphCanvas.height;

    ctx.fillStyle = '#33312d';
    ctx.fillRect(0, 0, w, h);

    if (moveHistory.length < 2) return;

    ctx.fillStyle = '#f1f5f9';
    ctx.beginPath();
    ctx.moveTo(0, h);

    const coords = moveHistory.map((entry, i) => {
      const x = (i / (moveHistory.length - 1)) * w;
      const winPct = cpToWinPercent(entry.evalCp);
      const y = h - (winPct / 100) * h;
      ctx.lineTo(x, y);
      return { x, y, entry };
    });

    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    coords.forEach(({ x, y, entry }, i) => {
      if (i === 0 || !entry.classification) return;
      ctx.fillStyle = entry.classification.color;
      ctx.beginPath();
      ctx.arc(x, Math.max(4, Math.min(h - 4, y)), 2.8, 0, Math.PI * 2);
      ctx.fill();
    });

    const active = coords[analysisIndex];
    if (active) {
      ctx.strokeStyle = '#3b82f6';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(active.x, 0);
      ctx.lineTo(active.x, h);
      ctx.stroke();

      const activeLabel = formatEvalLabel(active.entry.evalCp, active.entry.mateIn);
      ctx.font = 'bold 10px -apple-system, BlinkMacSystemFont, sans-serif';
      const textW = ctx.measureText(activeLabel).width;
      const boxW = textW + 8;
      const boxH = 14;
      const labelX = active.x + boxW + 6 > w ? active.x - boxW - 4 : active.x + 4;
      const labelY = Math.max(2, Math.min(h - boxH - 2, active.y - boxH / 2));

      ctx.fillStyle = active.entry.evalCp >= 0 ? '#181715' : '#f1f5f9';
      ctx.fillRect(labelX, labelY, boxW, boxH);
      ctx.fillStyle = active.entry.evalCp >= 0 ? '#f8fafc' : '#1e293b';
      ctx.fillText(activeLabel, labelX + 4, labelY + 10.5);
    }

    if (hoverIndex !== null && hoverIndex !== analysisIndex && coords[hoverIndex]) {
      const hv = coords[hoverIndex];
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(hv.x, 0);
      ctx.lineTo(hv.x, h);
      ctx.stroke();
    }
  }

  if (evalGraphCanvas) {
    evalGraphCanvas.addEventListener('mousemove', e => {
      if (!isAnalysisMode || moveHistory.length < 2) return;
      const rect = evalGraphCanvas.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      hoverIndex = Math.round(ratio * (moveHistory.length - 1));
      drawEvalGraph();

      if (graphTooltipEl) {
        const entry = moveHistory[hoverIndex];
        const moveNum = hoverIndex === 0 ? 'Start' : `${Math.ceil(hoverIndex / 2)}${entry.side === 'w' ? '.' : '...'} ${entry.label}`;
        const scoreText = formatEvalLabel(entry.evalCp, entry.mateIn);
        graphTooltipEl.textContent = `${moveNum}: ${scoreText}`;
        graphTooltipEl.classList.toggle('white-tip', entry.evalCp >= 0);

        const px = Math.max(44, Math.min(rect.width - 44, e.clientX - rect.left + 8));
        graphTooltipEl.style.left = `${px}px`;
        graphTooltipEl.classList.remove('hidden');
      }
    });

    evalGraphCanvas.addEventListener('mouseleave', () => {
      hoverIndex = null;
      if (graphTooltipEl) graphTooltipEl.classList.add('hidden');
      drawEvalGraph();
    });

    evalGraphCanvas.addEventListener('click', e => {
      if (!isAnalysisMode || moveHistory.length < 2) return;
      const rect = evalGraphCanvas.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const idx = Math.round(ratio * (moveHistory.length - 1));
      startMoveByMoveReview(idx);
    });
  }

  function showGameOverScreen(icon, title, message, titleColor) {
    isGameOver = true;
    isThinking = false;
    clearPremoves(false);
    if (openAnalysisBtn) openAnalysisBtn.classList.remove('hidden');
    if (!overlayEl) return;
    modalIconEl.textContent = icon;
    modalTitleEl.textContent = title;
    modalTitleEl.style.color = titleColor;
    modalMsgEl.textContent = message;
    overlayEl.classList.remove('hidden');
  }

  function hideGameOverScreen() {
    if (overlayEl) overlayEl.classList.add('hidden');
  }

  function enterAnalysisMode() {
    isAnalysisMode = true;
    clearPremoves(false);
    hideGameOverScreen();
    if (analysisPanelEl) analysisPanelEl.classList.remove('hidden');
    if (liveMoveListEl) liveMoveListEl.classList.add('hidden');
    if (undoBtn) undoBtn.classList.add('hidden');

    verifySacrificesWithEngine(() => {
      computeGameReviewStats();
      showSummaryScreen();
    });
  }

  function showSummaryScreen() {
    if (reviewSummaryViewEl) reviewSummaryViewEl.classList.remove('hidden');
    if (reviewMovesViewEl) reviewMovesViewEl.classList.add('hidden');
    if (backToSummaryBtn) backToSummaryBtn.classList.add('hidden');
    if (analysisCounterEl) analysisCounterEl.textContent = "Summary";
    if (coachSpeechEl) coachSpeechEl.textContent = summarySpeechText;

    analysisIndex = moveHistory.length - 1;
    const finalEntry = moveHistory[analysisIndex];
    game.load(finalEntry.fen);
    board.position(finalEntry.fen, false);
    highlightLastMoveSquares(finalEntry.moveArrow, finalEntry.classification);
    updateEvalBar(finalEntry.evalCp, finalEntry.mateIn);
    drawEvalGraph();
    setStatus("Game Review Summary — Click 'Start Review' to step through moves", "#81b64c");
  }

  function startMoveByMoveReview(targetIndex = 1) {
    if (reviewSummaryViewEl) reviewSummaryViewEl.classList.add('hidden');
    if (reviewMovesViewEl) reviewMovesViewEl.classList.remove('hidden');
    if (backToSummaryBtn) backToSummaryBtn.classList.remove('hidden');

    renderMoveList();
    const safeIdx = Math.max(0, Math.min(moveHistory.length - 1, targetIndex));
    goToAnalysisMove(safeIdx);
    setStatus("Game Review — Use ◀ ▶ arrow keys or click moves", "#81b64c");
  }

  function exitAnalysisMode() {
    isAnalysisMode = false;
    isVerifyingSacrifices = false;
    sacrificeVerifyQueue = [];
    latestBestMoveArrow = null;
    systemArrows = [];
    renderAnnotations();
    highlightLastMoveSquares(null, null);
    if (analysisPanelEl) analysisPanelEl.classList.add('hidden');
    if (liveMoveListEl) liveMoveListEl.classList.remove('hidden');
    if (openAnalysisBtn) openAnalysisBtn.classList.add('hidden');
    if (undoBtn) undoBtn.classList.remove('hidden');
  }

  function renderMoveList() {
    if (!moveListEl) return;
    moveListEl.innerHTML = '';

    for (let i = 1; i < moveHistory.length; i += 2) {
      const moveNum = Math.ceil(i / 2);
      const wEntry = moveHistory[i];
      const bEntry = moveHistory[i + 1];

      const row = document.createElement('div');
      row.className = 'move-row';

      const numSpan = document.createElement('span');
      numSpan.className = 'move-num';
      numSpan.textContent = `${moveNum}.`;
      row.appendChild(numSpan);

      row.appendChild(createMoveCell(wEntry, i));

      if (bEntry) {
        row.appendChild(createMoveCell(bEntry, i + 1));
      } else {
        row.appendChild(document.createElement('div'));
      }

      moveListEl.appendChild(row);
    }
  }

  function createMoveCell(entry, idx) {
    const cell = document.createElement('div');
    cell.className = 'move-cell';
    cell.dataset.index = idx;

    const labelSpan = document.createElement('span');
    labelSpan.textContent = entry.label;
    cell.appendChild(labelSpan);

    if (entry.classification) {
      const badge = document.createElement('span');
      badge.className = `class-badge ${entry.classification.css}`;
      badge.textContent = entry.classification.symbol;
      cell.appendChild(badge);
    }

    cell.onclick = () => goToAnalysisMove(idx);
    return cell;
  }

  function goToAnalysisMove(index) {
    if (index < 0 || index >= moveHistory.length) return;
    analysisIndex = index;
    const entry = moveHistory[analysisIndex];

    game.load(entry.fen);
    board.position(entry.fen, false);

    if (index > 0) {
      if (entry.mateIn !== null && Math.abs(entry.mateIn) === 1) {
        playChessSound('checkmate-win');
      } else if (game.in_check()) {
        playChessSound('check');
      } else if (entry.label.includes('x')) {
        playChessSound('capture');
      } else {
        playChessSound(entry.isTeleport ? 'teleport' : 'move');
      }
    }

    if (moveListEl) {
      moveListEl.querySelectorAll('.move-cell').forEach(cell => {
        const isCurrent = parseInt(cell.dataset.index, 10) === analysisIndex;
        cell.classList.toggle('active', isCurrent);
        if (isCurrent) cell.scrollIntoView({ block: 'nearest' });
      });
    }

    if (analysisCounterEl) {
      analysisCounterEl.textContent = `${analysisIndex} / ${moveHistory.length - 1}`;
    }

    if (coachSpeechEl) {
      if (analysisIndex === 0) {
        coachSpeechEl.textContent = "Starting position! Ready to bend the laws of chess.";
      } else if (entry.classification) {
        coachSpeechEl.textContent = `${entry.label} (${entry.classification.name}): ${entry.classification.desc}`;
      }
    }

    highlightLastMoveSquares(entry.moveArrow, entry.classification);
    updateEvalBar(entry.evalCp, entry.mateIn);
    drawEvalGraph();

    latestBestMoveArrow = null;
    refreshSystemArrows();

    if (game.in_checkmate()) {
      if (engineBestMoveEl) engineBestMoveEl.textContent = "Checkmate!";
      return;
    }
    if (game.in_stalemate() || game.in_draw()) {
      if (engineBestMoveEl) engineBestMoveEl.textContent = "Game drawn";
      return;
    }

    if (stockfish) {
      if (engineBestMoveEl) engineBestMoveEl.textContent = "Finding best continuation...";
      stockfish.postMessage('stop');
      stockfish.postMessage('position fen ' + entry.fen);
      stockfish.postMessage('go depth 11');
    }
  }

  function triggerEngineCalculation() {
    isThinking = true;
    if (premoveQueue.length > 0) {
      const chainText = premoveQueue.map(m => `${m.from}→${m.to}`).join(', ');
      setStatus(`Premove queued (${chainText}) — Right-click to cancel`, "#fb7185");
    } else {
      setStatus("Stockfish is thinking...", "#60a5fa");
    }
    if (stockfish) {
      stockfish.postMessage('position fen ' + game.fen());
      stockfish.postMessage('go depth 12');
    }
  }

  function resetGame() {
    if (stockfish) stockfish.postMessage('stop');
    isThinking = false;
    isGameOver = false;
    isPromoting = false;
    pendingPromotion = null;
    clearPremoves(false);
    if (promoOverlayEl) promoOverlayEl.classList.add('hidden');
    latestWhiteCp = 20;
    exitAnalysisMode();
    clearUserAnnotations();
    hideGameOverScreen();
    game.reset();
    moveHistory = [
      {
        fen: game.fen(),
        side: null,
        label: "Start",
        isTeleport: false,
        moveArrow: null,
        evalCp: 20,
        mateIn: null,
        classification: null,
        engineVerifiedSacrifice: null
      }
    ];
    renderLiveMoveList();

    board.orientation(playerColor === 'w' ? 'white' : 'black');
    board.start(false);
    if (evalBarContainerEl) {
      evalBarContainerEl.classList.toggle('flipped', playerColor === 'b');
    }

    const prefix = playerColor;
    if (promoImgQ) promoImgQ.src = `https://chessboardjs.com/img/chesspieces/wikipedia/${prefix}Q.png`;
    if (promoImgN) promoImgN.src = `https://chessboardjs.com/img/chesspieces/wikipedia/${prefix}N.png`;
    if (promoImgB) promoImgB.src = `https://chessboardjs.com/img/chesspieces/wikipedia/${prefix}B.png`;
    if (promoImgR) promoImgR.src = `https://chessboardjs.com/img/chesspieces/wikipedia/${prefix}R.png`;

    updateEvalBar(20);

    if (playerColor === 'b') {
      triggerEngineCalculation();
    } else {
      updateStatus();
    }
  }

  function setPlayerSide(color) {
    unlockAudio();
    if (playerColor === color && moveHistory.length === 1 && !isThinking) return;
    playerColor = color;
    if (playWhiteBtn) playWhiteBtn.classList.toggle('active', color === 'w');
    if (playBlackBtn) playBlackBtn.classList.toggle('active', color === 'b');
    resetGame();
  }

  function executePlayerMove(source, target) {
    selectedSquare = null;
    const enemyColor = playerColor === 'w' ? 'b' : 'w';
    const wasInCheck = game.in_check();
    const sourcePiece = game.get(source);
    if (!sourcePiece || sourcePiece.color !== playerColor) return false;

    const targetPiece = game.get(target);
    const wasCapture = Boolean(targetPiece);
    if (targetPiece && targetPiece.type === 'k' && targetPiece.color === enemyColor) {
      setStatus(`Can't teleport directly onto ${enemyColor === 'b' ? "Black's" : "White's"} King!`, "#f87171");
      return false;
    }

    const pieceLetters = { p: '', n: 'N', b: 'B', r: 'R', q: 'Q', k: 'K' };
    const promoRank = playerColor === 'w' ? '8' : '1';

    if (sourcePiece.type === 'p' && target[1] === promoRank) {
      const previousFen = game.fen();
      const previewGame = new Chess(previousFen);
      const p = previewGame.remove(source);
      previewGame.put(p, target);

      if (wasInCheck && isKingStillInCheck(previewGame, playerColor)) {
        setStatus("You are in check! That promotion doesn't save your King.", "#f87171");
        return false;
      }

      board.position(previewGame.fen(), false);
      isPromoting = true;
      pendingPromotion = {
        source,
        target,
        previousFen,
        hadTargetPiece: wasCapture
      };
      if (promoOverlayEl) promoOverlayEl.classList.remove('hidden');
      setStatus("Choose a piece to promote to!", "#facc15");
      return true;
    }

    const legalTestGame = new Chess(game.fen());
    const legalMove = legalTestGame.move({ from: source, to: target });
    if (legalMove) {
      game.load(legalTestGame.fen());
      syncBoardAndPremoveUI();
      triggerStockfishTurn(legalMove.san, false, source, target, wasCapture || Boolean(legalMove.captured));
      return true;
    }

    const isWhiteCastle = playerColor === 'w' && sourcePiece.type === 'k' && source === 'e1' && (target === 'g1' || target === 'c1');
    const isBlackCastle = playerColor === 'b' && sourcePiece.type === 'k' && source === 'e8' && (target === 'g8' || target === 'c8');

    if (isWhiteCastle || isBlackCastle) {
      if (wasInCheck) {
        setStatus("You can't castle while in check!", "#f87171");
        return false;
      }

      const rookFrom = target === 'g1' ? 'h1' : target === 'c1' ? 'a1' : target === 'g8' ? 'h8' : 'a8';
      const rookTo   = target === 'g1' ? 'f1' : target === 'c1' ? 'd1' : target === 'g8' ? 'f8' : 'd8';
      const rookPiece = game.get(rookFrom);

      if (rookPiece && rookPiece.type === 'r' && rookPiece.color === playerColor) {
        const previousFen = game.fen();
        const kingObj = game.remove(source);
        const rookObj = game.remove(rookFrom);
        game.put(kingObj, target);
        game.put(rookObj, rookTo);

        if (isKingStillInCheck(game, playerColor)) {
          game.load(previousFen);
          setStatus("You can't castle into check!", "#f87171");
          return false;
        }

        let fenParts = game.fen().split(' ');
        fenParts[1] = enemyColor;
        fenParts[3] = '-';
        fenParts[2] = sanitizeCastlingRights(game, fenParts[2]);

        if (game.load(fenParts.join(' '))) {
          syncBoardAndPremoveUI();
          const castleSan = (target === 'g1' || target === 'g8') ? 'O-O' : 'O-O-O';
          triggerStockfishTurn(castleSan, true, source, target, wasCapture);
          return true;
        }
        game.load(previousFen);
      }
    }

    const previousFen = game.fen();
    const movingPiece = game.remove(source);
    const pLetter = pieceLetters[movingPiece.type] || '';
    game.put(movingPiece, target);

    if (isKingStillInCheck(game, playerColor)) {
      game.load(previousFen);
      setStatus(
        wasInCheck
          ? "You are in Check! Move/teleport out of check, block, or capture the attacker!"
          : "You can't leave your King in check!",
        "#f87171"
      );
      return false;
    }

    let fenParts = game.fen().split(' ');
    fenParts[1] = enemyColor;
    fenParts[3] = '-';
    fenParts[2] = sanitizeCastlingRights(game, fenParts[2]);

    const loaded = game.load(fenParts.join(' '));
    if (!loaded) {
      game.load(previousFen);
      setStatus("Invalid board state for engine!", "#f87171");
      return false;
    }

    syncBoardAndPremoveUI();
    const moveNotation = wasCapture ? `${pLetter}x${target}` : `${pLetter}${target}`;
    triggerStockfishTurn(moveNotation, true, source, target, wasCapture);
    return true;
  }

  async function initStockfish() {
    try {
      const response = await fetch('https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/stockfish.js');
      const scriptText = await response.text();
      const blob = new Blob([scriptText], { type: 'application/javascript' });
      stockfish = new Worker(URL.createObjectURL(blob));

      let verifyTempCp = null;
      let verifyTempMate = null;

      stockfish.onmessage = function(event) {
        const line = event.data;

        if (isVerifyingSacrifices && line.startsWith('info') && line.includes('score')) {
          const currentItem = verifySacrificesWithEngine._currentItem;
          const turnMultiplier = currentItem && currentItem.entry.fen.split(' ')[1] === 'w' ? 1 : -1;
          const mateMatch = line.match(/score mate (-?\d+)/);
          const cpMatch = line.match(/score cp (-?\d+)/);
          if (mateMatch) {
            verifyTempMate = parseInt(mateMatch[1], 10) * turnMultiplier;
            verifyTempCp = null;
          } else if (cpMatch) {
            verifyTempCp = parseInt(cpMatch[1], 10) * turnMultiplier;
            verifyTempMate = null;
          }
          return;
        }

        if ((isThinking || isAnalysisMode) && line.startsWith('info') && line.includes('score')) {
          const turnMultiplier = game.turn() === 'w' ? 1 : -1;
          const mateMatch = line.match(/score mate (-?\d+)/);
          const cpMatch = line.match(/score cp (-?\d+)/);

          if (mateMatch) {
            const mateVal = parseInt(mateMatch[1], 10) * turnMultiplier;
            updateEvalBar(0, mateVal);

            if (isThinking && moveHistory.length > 1) {
              const lastEntry = moveHistory[moveHistory.length - 1];
              lastEntry.evalCp = mateVal > 0 ? 10000 : -10000;
              lastEntry.mateIn = mateVal;
            }
          } else if (cpMatch) {
            const cpVal = parseInt(cpMatch[1], 10) * turnMultiplier;
            updateEvalBar(cpVal, null);

            if (isThinking && moveHistory.length > 1) {
              const lastEntry = moveHistory[moveHistory.length - 1];
              lastEntry.evalCp = cpVal;
              lastEntry.mateIn = null;
            }
          }
        }

        if (line.startsWith('bestmove')) {
          const moveStr = line.split(' ')[1];

          if (isVerifyingSacrifices) {
            const doneCp = verifyTempCp;
            const doneMate = verifyTempMate;
            verifyTempCp = null;
            verifyTempMate = null;
            if (typeof verifySacrificesWithEngine._finishCurrent === 'function') {
              verifySacrificesWithEngine._finishCurrent(doneCp, doneMate);
            }
            return;
          }

          if (isAnalysisMode) {
            if (moveStr && moveStr !== '(none)') {
              const from = moveStr.substring(0, 2);
              const to = moveStr.substring(2, 4);
              const side = game.turn() === 'w' ? 'White' : 'Black';
              if (engineBestMoveEl) {
                engineBestMoveEl.textContent = `Best (${side}): ${from} → ${to}`;
              }
              latestBestMoveArrow = { from, to };
              refreshSystemArrows();
            }
            return;
          }

          if (!isThinking) return;

          if (!moveStr || moveStr === '(none)') {
            isThinking = false;
            clearPremoves(false);
            if (game.in_check()) {
              updateEvalBar(0, playerColor === 'w' ? 1 : -1);
              playChessSound('checkmate-win');
              setStatus("Checkmate! You win!", "#facc15");
              showGameOverScreen("👑", "Checkmate!", "You outsmarted Stockfish with pure teleportation.", "#facc15");
            } else {
              updateEvalBar(0, null);
              setStatus("Stalemate! Draw!", "#94a3b8");
              showGameOverScreen("🤝", "Stalemate!", "Stockfish has no legal moves, but isn't in check.", "#cbd5e1");
            }
            return;
          }

          const engineSide = game.turn();
          const from = moveStr.substring(0, 2);
          const to = moveStr.substring(2, 4);
          const promotion = moveStr.length > 4 ? moveStr[4] : 'q';
          const wasCapture = Boolean(game.get(to));

          const moveObj = game.move({ from, to, promotion });
          const isMate = game.in_checkmate();

          moveHistory.push({
            fen: game.fen(),
            side: engineSide,
            label: moveObj ? moveObj.san : `${from}-${to}`,
            isTeleport: false,
            moveArrow: { from, to },
            evalCp: isMate ? (engineSide === 'w' ? 10000 : -10000) : latestWhiteCp,
            mateIn: isMate ? (engineSide === 'w' ? 1 : -1) : null,
            classification: null,
            engineVerifiedSacrifice: null
          });
          renderLiveMoveList();

          isThinking = false;

          if (isMate) {
            playChessSound('checkmate-loss');
          } else if (game.in_check()) {
            playChessSound('check');
          } else if (wasCapture) {
            playChessSound('capture');
          } else {
            playChessSound('move');
          }

          if (!isGameOver && premoveQueue.length > 0) {
            const nextPm = premoveQueue.shift();
            const pieceAtFrom = game.get(nextPm.from);
            if (pieceAtFrom && pieceAtFrom.color === playerColor) {
              const ok = executePlayerMove(nextPm.from, nextPm.to);
              if (!ok) {
                clearPremoves(true);
              }
              return;
            } else {
              clearPremoves(true);
              setStatus("Premove canceled (piece was captured)!", "#fb923c");
              return;
            }
          }

          syncBoardAndPremoveUI();
          updateStatus();
        }
      };

      stockfish.postMessage('uci');
      updateEvalBar(20);
      if (playerColor === 'b') {
        triggerEngineCalculation();
      }
    } catch (err) {
      setStatus("Failed to load Stockfish engine.", "#f87171");
    }
  }

  function onDragStart(source, piece) {
    unlockAudio();
    if (isPromoting || isAnalysisMode || isGameOver) return false;
    if (piece[0] !== playerColor) return false;
    selectedSquare = source;
    return true;
  }

  function triggerStockfishTurn(moveLabel, isTeleport, from, to, wasCapture = false) {
    clearUserAnnotations();
    const isMate = game.in_checkmate();

    moveHistory.push({
      fen: game.fen(),
      side: playerColor,
      label: moveLabel,
      isTeleport: isTeleport,
      moveArrow: { from, to },
      evalCp: isMate ? (playerColor === 'w' ? 10000 : -10000) : latestWhiteCp,
      mateIn: isMate ? (playerColor === 'w' ? 1 : -1) : null,
      classification: null,
      engineVerifiedSacrifice: null
    });
    renderLiveMoveList();

    if (isMate) {
      updateEvalBar(0, playerColor === 'w' ? 1 : -1);
      board.position(game.fen());
      playChessSound('checkmate-win');
      setStatus("Checkmate! You win!", "#facc15");
      showGameOverScreen("👑", "Checkmate!", "You checkmated Stockfish!", "#facc15");
      return;
    }

    if (game.in_check()) {
      playChessSound('check');
    } else if (wasCapture) {
      playChessSound('capture');
    } else {
      playChessSound(isTeleport ? 'teleport' : 'move');
    }

    if (game.in_stalemate()) {
      updateEvalBar(0, null);
      board.position(game.fen());
      setStatus("Stalemate! Draw!", "#94a3b8");
      showGameOverScreen("🤝", "Stalemate!", "Stockfish has no legal moves left.", "#cbd5e1");
      return;
    }

    triggerEngineCalculation();
  }

  function completePromotion(promoType) {
    if (!pendingPromotion) return;
    const { source, target, previousFen, hadTargetPiece } = pendingPromotion;
    pendingPromotion = null;
    isPromoting = false;
    if (promoOverlayEl) promoOverlayEl.classList.add('hidden');

    const tempGame = new Chess(previousFen);
    const legalMove = tempGame.move({ from: source, to: target, promotion: promoType });

    if (legalMove) {
      game.load(tempGame.fen());
      syncBoardAndPremoveUI();
      triggerStockfishTurn(legalMove.san, false, source, target, hadTargetPiece);
      return;
    }

    game.load(previousFen);
    const movingPiece = game.remove(source);
    movingPiece.type = promoType;
    game.put(movingPiece, target);

    if (isKingStillInCheck(game, playerColor)) {
      game.load(previousFen);
      syncBoardAndPremoveUI();
      setStatus("You are in check! That promotion doesn't save your King.", "#f87171");
      return;
    }

    let fenParts = game.fen().split(' ');
    fenParts[1] = playerColor === 'w' ? 'b' : 'w';
    fenParts[3] = '-';
    fenParts[2] = sanitizeCastlingRights(game, fenParts[2]);

    const loaded = game.load(fenParts.join(' '));
    if (!loaded) {
      game.load(previousFen);
      board.position(previousFen);
      setStatus("Invalid board state for engine!", "#f87171");
      return;
    }

    syncBoardAndPremoveUI();
    const promoLetters = { q: 'Q', n: 'N', b: 'B', r: 'R' };
    const prefix = hadTargetPiece ? `${source[0]}x${target}` : target;
    triggerStockfishTurn(`${prefix}=${promoLetters[promoType]}`, true, source, target, hadTargetPiece);
  }

  promoButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const chosenType = btn.getAttribute('data-piece');
      completePromotion(chosenType);
    });
  });

  function onDrop(source, target) {
    if (source === target) return 'snapback';

    if (isThinking || game.turn() !== playerColor) {
      queuePremove(source, target);
      setTimeout(syncBoardAndPremoveUI, 0);
      return;
    }

    const success = executePlayerMove(source, target);
    if (!success) return 'snapback';
  }

  function onSnapEnd() {
    if (!isPromoting) {
      syncBoardAndPremoveUI();
    }
  }

  function updateStatus() {
    const colorName = playerColor === 'w' ? 'White' : 'Black';
    if (game.in_checkmate()) {
      const userWon = game.turn() !== playerColor;
      updateEvalBar(0, game.turn() === 'b' ? 1 : -1);
      if (userWon) {
        setStatus("Checkmate! You win!", "#facc15");
        showGameOverScreen("👑", "Checkmate!", "You outsmarted Stockfish with pure teleportation.", "#facc15");
      } else {
        setStatus("Checkmate! Stockfish wins!", "#f87171");
        showGameOverScreen("💀", "Checkmate!", "Stockfish somehow checkmated you despite your teleports!", "#f87171");
      }
    } else if (game.in_draw()) {
      updateEvalBar(0, null);
      setStatus("Draw!", "#facc15");
      showGameOverScreen("🤝", "Draw!", "The game ended in a draw.", "#facc15");
    } else {
      setStatus(
        game.in_check() ? "You are in Check! Teleport out of it!" : `Your turn (${colorName}) - Drag or click anywhere!`,
        game.in_check() ? "#fb923c" : "#4ade80"
      );
    }
  }

  board = Chessboard('board', {
    draggable: true,
    position: 'start',
    orientation: 'white',
    pieceTheme: 'https://chessboardjs.com/img/chesspieces/wikipedia/{piece}.png',
    onDragStart: onDragStart,
    onDrop: onDrop,
    onSnapEnd: onSnapEnd
  });

  if (playWhiteBtn) playWhiteBtn.onclick = () => setPlayerSide('w');
  if (playBlackBtn) playBlackBtn.onclick = () => setPlayerSide('b');

  if (undoBtn) {
    undoBtn.onclick = () => {
      const minLen = playerColor === 'w' ? 1 : 2;
      if (isPromoting || isAnalysisMode || moveHistory.length <= minLen) return;
      clearPremoves(false);

      if (isThinking && stockfish) {
        stockfish.postMessage('stop');
        isThinking = false;
      }

      isGameOver = false;
      if (openAnalysisBtn) openAnalysisBtn.classList.add('hidden');
      clearUserAnnotations();
      hideGameOverScreen();

      moveHistory.pop();
      while (moveHistory.length > minLen && moveHistory[moveHistory.length - 1].fen.split(' ')[1] !== playerColor) {
        moveHistory.pop();
      }

      const targetEntry = moveHistory[moveHistory.length - 1];
      game.load(targetEntry.fen);
      renderLiveMoveList();
      syncBoardAndPremoveUI();
      updateEvalBar(targetEntry.evalCp, targetEntry.mateIn);
      playChessSound('move');
      updateStatus();
    };
  }

  if (fullscreenBtn) {
    fullscreenBtn.onclick = () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen();
        fullscreenBtn.textContent = "Exit Fullscreen";
      } else {
        document.exitFullscreen();
        fullscreenBtn.textContent = "Fullscreen";
      }
    };
  }

  if (toggleBestArrowBtn) {
    toggleBestArrowBtn.onclick = () => {
      showBestArrow = !showBestArrow;
      toggleBestArrowBtn.classList.toggle('active', showBestArrow);
      refreshSystemArrows();
    };
  }

  if (analyzeBtn) analyzeBtn.onclick = enterAnalysisMode;
  if (openAnalysisBtn) openAnalysisBtn.onclick = enterAnalysisMode;
  if (startReviewBtn) startReviewBtn.onclick = () => startMoveByMoveReview(1);
  if (backToSummaryBtn) backToSummaryBtn.onclick = showSummaryScreen;

  if (firstMoveBtn) firstMoveBtn.onclick = () => goToAnalysisMove(0);
  if (prevMoveBtn) prevMoveBtn.onclick = () => goToAnalysisMove(analysisIndex - 1);
  if (nextMoveBtn) nextMoveBtn.onclick = () => goToAnalysisMove(analysisIndex + 1);
  if (lastMoveBtn) lastMoveBtn.onclick = () => goToAnalysisMove(moveHistory.length - 1);

  window.addEventListener('keydown', e => {
    if (!isAnalysisMode) return;
    if (e.key === 'ArrowLeft') {
      if (reviewMovesViewEl && reviewMovesViewEl.classList.contains('hidden')) {
        startMoveByMoveReview(moveHistory.length - 1);
      } else {
        goToAnalysisMove(analysisIndex - 1);
      }
    } else if (e.key === 'ArrowRight') {
      if (reviewMovesViewEl && reviewMovesViewEl.classList.contains('hidden')) {
        startMoveByMoveReview(1);
      } else {
        goToAnalysisMove(analysisIndex + 1);
      }
    } else if (e.key === 'Home') {
      startMoveByMoveReview(0);
    } else if (e.key === 'End') {
      startMoveByMoveReview(moveHistory.length - 1);
    }
  });

  if (resetBtn) resetBtn.onclick = resetGame;
  if (playAgainBtn) playAgainBtn.onclick = resetGame;
  if (closeModalBtn) closeModalBtn.onclick = hideGameOverScreen;

  initStockfish();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', startApp);
} else {
  startApp();
}

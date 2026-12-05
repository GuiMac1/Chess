function startApp() {
  const game = new Chess();
  let board = null;
  let stockfish = null;
  let isThinking = false;
  let isGameOver = false;
  let fenHistory = [game.fen()];

  const statusEl = document.getElementById('status');
  const undoBtn = document.getElementById('undoBtn');
  const resetBtn = document.getElementById('resetBtn');

  // Eval bar elements
  const evalFillEl = document.getElementById('evalFill');
  const evalTextEl = document.getElementById('evalText');

  // Modal elements
  const overlayEl = document.getElementById('gameOverOverlay');
  const modalIconEl = document.getElementById('modalIcon');
  const modalTitleEl = document.getElementById('modalTitle');
  const modalMsgEl = document.getElementById('modalMessage');
  const playAgainBtn = document.getElementById('playAgainBtn');
  const closeModalBtn = document.getElementById('closeModalBtn');

  function setStatus(text, color) {
    if (!statusEl) return;
    statusEl.textContent = text;
    if (color) statusEl.style.color = color;
  }

  // Updates the evaluation bar (whiteCp is centipawns from White's perspective)
  function updateEvalBar(whiteCp, mateIn = null) {
    if (!evalFillEl || !evalTextEl) return;

    let whitePercent = 50;
    let label = "0.0";
    let whiteAhead = true;

    if (mateIn !== null) {
      whiteAhead = mateIn > 0;
      whitePercent = whiteAhead ? 100 : 0;
      label = (whiteAhead ? "M" : "-M") + Math.abs(mateIn);
    } else {
      whiteAhead = whiteCp >= 0;
      // Smooth sigmoid curve so +/- 4.0 pawns fills ~82% of the bar
      whitePercent = 50 + 50 * (2 / (1 + Math.exp(-0.0038 * whiteCp)) - 1);
      whitePercent = Math.max(4, Math.min(96, whitePercent));

      const pawns = Math.abs(whiteCp) / 100;
      label = pawns >= 10 ? pawns.toFixed(0) : pawns.toFixed(1);
      if (whiteCp > 0) label = "+" + label;
      if (whiteCp < 0) label = "-" + label;
    }

    evalFillEl.style.height = whitePercent + "%";
    evalTextEl.textContent = label;
    evalTextEl.classList.toggle('black-adv', !whiteAhead);
  }

  function showGameOverScreen(icon, title, message, titleColor) {
    isGameOver = true;
    isThinking = false;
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

  function resetGame() {
    if (isThinking && stockfish) {
      stockfish.postMessage('stop');
    }
    isThinking = false;
    isGameOver = false;
    hideGameOverScreen();
    game.reset();
    fenHistory = [game.fen()];
    board.start();
    updateEvalBar(20); // Standard slight White starting edge (+0.2)
    updateStatus();
  }

  async function initStockfish() {
    try {
      const response = await fetch('https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/stockfish.js');
      const scriptText = await response.text();
      const blob = new Blob([scriptText], { type: 'application/javascript' });
      stockfish = new Worker(URL.createObjectURL(blob));

      stockfish.onmessage = function(event) {
        const line = event.data;

        // Parse live evaluation from Stockfish's thinking output
        if (isThinking && line.startsWith('info') && line.includes('score')) {
          // Stockfish always reports score relative to the side to move (which is Black here)
          const turnMultiplier = game.turn() === 'w' ? 1 : -1;

          const mateMatch = line.match(/score mate (-?\d+)/);
          const cpMatch = line.match(/score cp (-?\d+)/);

          if (mateMatch) {
            const mateVal = parseInt(mateMatch[1], 10) * turnMultiplier;
            updateEvalBar(0, mateVal);
          } else if (cpMatch) {
            const cpVal = parseInt(cpMatch[1], 10) * turnMultiplier;
            updateEvalBar(cpVal, null);
          }
        }

        if (line.startsWith('bestmove')) {
          if (!isThinking) return;

          const moveStr = line.split(' ')[1];
          if (!moveStr || moveStr === '(none)') {
            isThinking = false;
            if (game.in_check()) {
              updateEvalBar(0, 1);
              setStatus("Checkmate! You win!", "#facc15");
              showGameOverScreen("👑", "Checkmate!", "You outsmarted Stockfish with pure teleportation.", "#facc15");
            } else {
              updateEvalBar(0, null);
              setStatus("Stalemate! Draw!", "#94a3b8");
              showGameOverScreen("🤝", "Stalemate!", "Stockfish has no legal moves, but isn't in check.", "#cbd5e1");
            }
            return;
          }

          const from = moveStr.substring(0, 2);
          const to = moveStr.substring(2, 4);
          const promotion = moveStr.length > 4 ? moveStr[4] : 'q';

          game.move({ from, to, promotion });
          fenHistory.push(game.fen());
          board.position(game.fen());
          isThinking = false;
          updateStatus();
        }
      };

      stockfish.postMessage('uci');
      updateEvalBar(20);
    } catch (err) {
      setStatus("Failed to load Stockfish engine.", "#f87171");
    }
  }

  function onDragStart(source, piece) {
    if (isGameOver || isThinking || game.turn() !== 'w') return false;
    if (piece.search(/^b/) !== -1) return false;
  }

  function triggerStockfishTurn() {
    fenHistory.push(game.fen());

    if (game.in_checkmate()) {
      updateEvalBar(0, 1);
      board.position(game.fen());
      setStatus("Checkmate! You win!", "#facc15");
      showGameOverScreen("👑", "Checkmate!", "You checkmated Stockfish!", "#facc15");
      return;
    }

    if (game.in_stalemate()) {
      updateEvalBar(0, null);
      board.position(game.fen());
      setStatus("Stalemate! Draw!", "#94a3b8");
      showGameOverScreen("🤝", "Stalemate!", "Black has no legal moves left.", "#cbd5e1");
      return;
    }

    isThinking = true;
    setStatus("Stockfish is thinking...", "#60a5fa");

    if (stockfish) {
      stockfish.postMessage('position fen ' + game.fen());
      stockfish.postMessage('go depth 12');
    }
  }

  function onDrop(source, target) {
    if (source === target) return 'snapback';

    const targetPiece = game.get(target);
    if (targetPiece && targetPiece.type === 'k' && targetPiece.color === 'b') {
      setStatus("Can't teleport directly onto Black's King!", "#f87171");
      return 'snapback';
    }

    // Check if the player is attempting a legal Castle
    const sourcePiece = game.get(source);
    if (sourcePiece && sourcePiece.type === 'k' && source === 'e1' && (target === 'g1' || target === 'c1')) {
      const castleMove = game.move({ from: source, to: target });
      if (castleMove) {
        triggerStockfishTurn();
        return;
      }
    }

    // Perform Teleport
    const previousFen = game.fen();
    const movingPiece = game.remove(source);

    if (movingPiece.type === 'p' && target[1] === '8') {
      movingPiece.type = 'q';
    }

    game.put(movingPiece, target);

    let fenParts = game.fen().split(' ');
    fenParts[1] = 'b';
    fenParts[3] = '-';

    if (movingPiece.type === 'k') {
      fenParts[2] = fenParts[2].replace(/[KQ]/g, '') || '-';
    } else if (source === 'h1') {
      fenParts[2] = fenParts[2].replace('K', '') || '-';
    } else if (source === 'a1') {
      fenParts[2] = fenParts[2].replace('Q', '') || '-';
    }

    const loaded = game.load(fenParts.join(' '));
    if (!loaded) {
      game.load(previousFen);
      setStatus("Invalid board state for engine!", "#f87171");
      return 'snapback';
    }

    triggerStockfishTurn();
  }

  function onSnapEnd() {
    board.position(game.fen());
  }

  function updateStatus() {
    if (game.in_checkmate()) {
      updateEvalBar(0, -1);
      setStatus("Checkmate! Stockfish wins!", "#f87171");
      showGameOverScreen("💀", "Checkmate!", "Stockfish somehow checkmated you despite your teleports!", "#f87171");
    } else if (game.in_draw()) {
      updateEvalBar(0, null);
      setStatus("Draw!", "#facc15");
      showGameOverScreen("🤝", "Draw!", "The game ended in a draw.", "#facc15");
    } else {
      setStatus(
        game.in_check() ? "You are in Check! Teleport out of it!" : "Your turn (White) - Drag anywhere!",
        game.in_check() ? "#fb923c" : "#4ade80"
      );
    }
  }

  board = Chessboard('board', {
    draggable: true,
    position: 'start',
    pieceTheme: 'https://chessboardjs.com/img/chesspieces/wikipedia/{piece}.png',
    onDragStart: onDragStart,
    onDrop: onDrop,
    onSnapEnd: onSnapEnd
  });

  if (undoBtn) {
    undoBtn.onclick = () => {
      if (fenHistory.length <= 1) return;

      if (isThinking && stockfish) {
        stockfish.postMessage('stop');
        isThinking = false;
      }

      isGameOver = false;
      hideGameOverScreen();

      fenHistory.pop();
      while (fenHistory.length > 1 && fenHistory[fenHistory.length - 1].split(' ')[1] !== 'w') {
        fenHistory.pop();
      }

      const targetFen = fenHistory[fenHistory.length - 1];
      game.load(targetFen);
      board.position(targetFen);
      updateStatus();

      // Re-evaluate the undone position briefly so the eval bar matches the rewound board
      if (stockfish) {
        stockfish.postMessage('position fen ' + targetFen);
        stockfish.postMessage('go depth 8');
      }
    };
  }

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
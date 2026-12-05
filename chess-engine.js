// Lightweight, 100% FIDE-legal Chess Engine + Endgame Alpha-Beta AI
// Designed specifically for Pandolfini's Endgame Course Trainer

(function (global) {
  const FILES = "abcdefgh";
  const RANKS = "87654321"; // row 0 = rank 8, row 7 = rank 1

  const PIECE_VALUES = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };

  // Endgame king table: reward centralization
  const KING_EG_TABLE = [
    -30, -20, -15, -10, -10, -15, -20, -30,
    -20,  -5,   5,  10,  10,   5,  -5, -20,
    -15,   5,  20,  25,  25,  20,   5, -15,
    -10,  10,  25,  35,  35,  25,  10, -10,
    -10,  10,  25,  35,  35,  25,  10, -10,
    -15,   5,  20,  25,  25,  20,   5, -15,
    -20,  -5,   5,  10,  10,   5,  -5, -20,
    -30, -20, -15, -10, -10, -15, -20, -30,
  ];

  // Passed pawn bonus by advancement (rank index from pawn's perspective: 0..7)
  const PASSED_PAWN_BONUS = [0, 10, 20, 40, 75, 130, 230, 0];
  const PAWN_ADV_BONUS = [0, 0, 5, 10, 20, 35, 60, 0];

  function sqToRC(sq) {
    return [8 - parseInt(sq[1], 10), FILES.indexOf(sq[0])];
  }

  function rcToSq(r, c) {
    return FILES[c] + (8 - r);
  }

  function pieceColor(p) {
    if (!p) return null;
    return p === p.toUpperCase() ? "w" : "b";
  }

  function pieceType(p) {
    return p ? p.toLowerCase() : null;
  }

  class Chess {
    constructor(fen) {
      this.load(fen || "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
    }

    load(fen) {
      const parts = fen.trim().split(/\s+/);
      const rows = parts[0].split("/");
      this.board = Array.from({ length: 8 }, () => Array(8).fill(null));
      for (let r = 0; r < 8; r++) {
        let c = 0;
        for (const ch of rows[r]) {
          if (ch >= "1" && ch <= "8") {
            c += parseInt(ch, 10);
          } else {
            this.board[r][c++] = ch;
          }
        }
      }
      this.turn = parts[1] || "w";
      this.castling = parts[2] && parts[2] !== "-" ? parts[2] : "";
      this.ep = parts[3] && parts[3] !== "-" ? parts[3] : null;
      this.halfmove = parseInt(parts[4] || "0", 10);
      this.fullmove = parseInt(parts[5] || "1", 10);
      this.history = [];
      this.positionCounts = {};
      this._recordPosition();
    }

    clone() {
      const copy = new Chess(this.fen());
      copy.positionCounts = { ...this.positionCounts };
      return copy;
    }

    positionKey() {
      let s = "";
      for (let r = 0; r < 8; r++) {
        let empty = 0;
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (!p) empty++;
          else {
            if (empty) { s += empty; empty = 0; }
            s += p;
          }
        }
        if (empty) s += empty;
        if (r < 7) s += "/";
      }
      return `${s} ${this.turn} ${this.castling || "-"} ${this.ep || "-"}`;
    }

    fen() {
      return `${this.positionKey()} ${this.halfmove} ${this.fullmove}`;
    }

    _recordPosition() {
      const k = this.positionKey();
      this.positionCounts[k] = (this.positionCounts[k] || 0) + 1;
    }

    findKing(color) {
      const target = color === "w" ? "K" : "k";
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          if (this.board[r][c] === target) return [r, c];
        }
      }
      return null;
    }

    isSquareAttacked(r, c, byColor) {
      // Pawns
      const pawnDir = byColor === "w" ? 1 : -1;
      const pawnChar = byColor === "w" ? "P" : "p";
      const pr = r + pawnDir;
      if (pr >= 0 && pr < 8) {
        if (c > 0 && this.board[pr][c - 1] === pawnChar) return true;
        if (c < 7 && this.board[pr][c + 1] === pawnChar) return true;
      }

      // Knights
      const knightChar = byColor === "w" ? "N" : "n";
      const kMoves = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
      for (const [dr, dc] of kMoves) {
        const nr = r + dr, nc = c + dc;
        if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && this.board[nr][nc] === knightChar) return true;
      }

      // King
      const kingChar = byColor === "w" ? "K" : "k";
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (!dr && !dc) continue;
          const nr = r + dr, nc = c + dc;
          if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && this.board[nr][nc] === kingChar) return true;
        }
      }

      // Rook / Queen (orthogonal)
      const rookChar = byColor === "w" ? "R" : "r";
      const queenChar = byColor === "w" ? "Q" : "q";
      const ortho = [[-1,0],[1,0],[0,-1],[0,1]];
      for (const [dr, dc] of ortho) {
        let nr = r + dr, nc = c + dc;
        while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
          const p = this.board[nr][nc];
          if (p) {
            if (p === rookChar || p === queenChar) return true;
            break;
          }
          nr += dr; nc += dc;
        }
      }

      // Bishop / Queen (diagonal)
      const bishopChar = byColor === "w" ? "B" : "b";
      const diag = [[-1,-1],[-1,1],[1,-1],[1,1]];
      for (const [dr, dc] of diag) {
        let nr = r + dr, nc = c + dc;
        while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
          const p = this.board[nr][nc];
          if (p) {
            if (p === bishopChar || p === queenChar) return true;
            break;
          }
          nr += dr; nc += dc;
        }
      }

      return false;
    }

    inCheck(color = this.turn) {
      const k = this.findKing(color);
      if (!k) return false;
      return this.isSquareAttacked(k[0], k[1], color === "w" ? "b" : "w");
    }

    generatePseudoMoves(color = this.turn) {
      const moves = [];
      const opp = color === "w" ? "b" : "w";

      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (!p || pieceColor(p) !== color) continue;
          const pt = pieceType(p);
          const from = rcToSq(r, c);

          if (pt === "p") {
            const dir = color === "w" ? -1 : 1;
            const startRow = color === "w" ? 6 : 1;
            const promoRow = color === "w" ? 0 : 7;
            const nr = r + dir;

            // Single push
            if (nr >= 0 && nr < 8 && !this.board[nr][c]) {
              const to = rcToSq(nr, c);
              if (nr === promoRow) {
                for (const promo of ["q", "r", "b", "n"]) {
                  moves.push({ from, to, piece: pt, color, promotion: promo });
                }
              } else {
                moves.push({ from, to, piece: pt, color });
                // Double push
                const nr2 = r + 2 * dir;
                if (r === startRow && !this.board[nr2][c]) {
                  moves.push({ from, to: rcToSq(nr2, c), piece: pt, color, doublePush: true });
                }
              }
            }

            // Captures & en passant
            for (const dc of [-1, 1]) {
              const nc = c + dc;
              if (nr < 0 || nr > 7 || nc < 0 || nc > 7) continue;
              const to = rcToSq(nr, nc);
              const target = this.board[nr][nc];
              if (target && pieceColor(target) === opp) {
                if (nr === promoRow) {
                  for (const promo of ["q", "r", "b", "n"]) {
                    moves.push({ from, to, piece: pt, color, captured: pieceType(target), promotion: promo });
                  }
                } else {
                  moves.push({ from, to, piece: pt, color, captured: pieceType(target) });
                }
              } else if (this.ep && to === this.ep) {
                moves.push({ from, to, piece: pt, color, captured: "p", ep: true });
              }
            }
          } else if (pt === "n") {
            const deltas = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
            for (const [dr, dc] of deltas) {
              const nr = r + dr, nc = c + dc;
              if (nr < 0 || nr > 7 || nc < 0 || nc > 7) continue;
              const target = this.board[nr][nc];
              if (!target || pieceColor(target) === opp) {
                moves.push({ from, to: rcToSq(nr, nc), piece: pt, color, captured: target ? pieceType(target) : undefined });
              }
            }
          } else if (pt === "k") {
            for (let dr = -1; dr <= 1; dr++) {
              for (let dc = -1; dc <= 1; dc++) {
                if (!dr && !dc) continue;
                const nr = r + dr, nc = c + dc;
                if (nr < 0 || nr > 7 || nc < 0 || nc > 7) continue;
                const target = this.board[nr][nc];
                if (!target || pieceColor(target) === opp) {
                  moves.push({ from, to: rcToSq(nr, nc), piece: pt, color, captured: target ? pieceType(target) : undefined });
                }
              }
            }
            // Castling
            const homeRow = color === "w" ? 7 : 0;
            if (r === homeRow && c === 4 && !this.isSquareAttacked(homeRow, 4, opp)) {
              const ksFlag = color === "w" ? "K" : "k";
              const qsFlag = color === "w" ? "Q" : "q";
              if (
                this.castling.includes(ksFlag) &&
                !this.board[homeRow][5] &&
                !this.board[homeRow][6] &&
                this.board[homeRow][7] === (color === "w" ? "R" : "r") &&
                !this.isSquareAttacked(homeRow, 5, opp) &&
                !this.isSquareAttacked(homeRow, 6, opp)
              ) {
                moves.push({ from, to: rcToSq(homeRow, 6), piece: "k", color, castle: "K" });
              }
              if (
                this.castling.includes(qsFlag) &&
                !this.board[homeRow][3] &&
                !this.board[homeRow][2] &&
                !this.board[homeRow][1] &&
                this.board[homeRow][0] === (color === "w" ? "R" : "r") &&
                !this.isSquareAttacked(homeRow, 3, opp) &&
                !this.isSquareAttacked(homeRow, 2, opp)
              ) {
                moves.push({ from, to: rcToSq(homeRow, 2), piece: "k", color, castle: "Q" });
              }
            }
          } else {
            const dirs =
              pt === "r" ? [[-1,0],[1,0],[0,-1],[0,1]] :
              pt === "b" ? [[-1,-1],[-1,1],[1,-1],[1,1]] :
              [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]];
            for (const [dr, dc] of dirs) {
              let nr = r + dr, nc = c + dc;
              while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
                const target = this.board[nr][nc];
                if (!target) {
                  moves.push({ from, to: rcToSq(nr, nc), piece: pt, color });
                } else {
                  if (pieceColor(target) === opp) {
                    moves.push({ from, to: rcToSq(nr, nc), piece: pt, color, captured: pieceType(target) });
                  }
                  break;
                }
                nr += dr; nc += dc;
              }
            }
          }
        }
      }
      return moves;
    }

    _applyRaw(m) {
      const [fr, fc] = sqToRC(m.from);
      const [tr, tc] = sqToRC(m.to);
      const saved = {
        move: m,
        movedPiece: this.board[fr][fc],
        capturedPiece: this.board[tr][tc],
        castling: this.castling,
        ep: this.ep,
        halfmove: this.halfmove,
        fullmove: this.fullmove,
        turn: this.turn,
      };

      const piece = this.board[fr][fc];
      this.board[fr][fc] = null;

      if (m.ep) {
        const capRow = m.color === "w" ? tr + 1 : tr - 1;
        saved.epCapturedSq = [capRow, tc];
        saved.epCapturedPiece = this.board[capRow][tc];
        this.board[capRow][tc] = null;
      }

      if (m.promotion) {
        this.board[tr][tc] = m.color === "w" ? m.promotion.toUpperCase() : m.promotion.toLowerCase();
      } else {
        this.board[tr][tc] = piece;
      }

      if (m.castle === "K") {
        const hr = m.color === "w" ? 7 : 0;
        this.board[hr][5] = this.board[hr][7];
        this.board[hr][7] = null;
      } else if (m.castle === "Q") {
        const hr = m.color === "w" ? 7 : 0;
        this.board[hr][3] = this.board[hr][0];
        this.board[hr][0] = null;
      }

      // Update castling rights
      let c = this.castling;
      if (m.from === "e1" || m.to === "e1") c = c.replace("K", "").replace("Q", "");
      if (m.from === "e8" || m.to === "e8") c = c.replace("k", "").replace("q", "");
      if (m.from === "h1" || m.to === "h1") c = c.replace("K", "");
      if (m.from === "a1" || m.to === "a1") c = c.replace("Q", "");
      if (m.from === "h8" || m.to === "h8") c = c.replace("k", "");
      if (m.from === "a8" || m.to === "a8") c = c.replace("q", "");
      this.castling = c;

      // Update ep
      if (m.doublePush) {
        this.ep = rcToSq((fr + tr) / 2, fc);
      } else {
        this.ep = null;
      }

      // Halfmove & fullmove
      if (m.piece === "p" || m.captured) this.halfmove = 0;
      else this.halfmove++;
      if (this.turn === "b") this.fullmove++;
      this.turn = this.turn === "w" ? "b" : "w";

      return saved;
    }

    _undoRaw(saved) {
      const m = saved.move;
      const [fr, fc] = sqToRC(m.from);
      const [tr, tc] = sqToRC(m.to);
      this.board[fr][fc] = saved.movedPiece;
      this.board[tr][tc] = saved.capturedPiece;
      if (saved.epCapturedSq) {
        this.board[saved.epCapturedSq[0]][saved.epCapturedSq[1]] = saved.epCapturedPiece;
      }
      if (m.castle === "K") {
        const hr = m.color === "w" ? 7 : 0;
        this.board[hr][7] = this.board[hr][5];
        this.board[hr][5] = null;
      } else if (m.castle === "Q") {
        const hr = m.color === "w" ? 7 : 0;
        this.board[hr][0] = this.board[hr][3];
        this.board[hr][3] = null;
      }
      this.castling = saved.castling;
      this.ep = saved.ep;
      this.halfmove = saved.halfmove;
      this.fullmove = saved.fullmove;
      this.turn = saved.turn;
    }

    moves(fromSq = null) {
      const pseudo = this.generatePseudoMoves(this.turn);
      const legal = [];
      for (const m of pseudo) {
        if (fromSq && m.from !== fromSq) continue;
        const saved = this._applyRaw(m);
        if (!this.inCheck(m.color)) {
          legal.push(m);
        }
        this._undoRaw(saved);
      }
      return legal;
    }

    moveToSan(m, legalMoves = null) {
      if (m.castle === "K") return this._appendCheckSuffix(m, "O-O");
      if (m.castle === "Q") return this._appendCheckSuffix(m, "O-O-O");

      let san = "";
      if (m.piece === "p") {
        if (m.captured) san += m.from[0] + "x";
        san += m.to;
        if (m.promotion) san += "=" + m.promotion.toUpperCase();
      } else {
        san += m.piece.toUpperCase();
        const all = legalMoves || this.moves();
        const ambig = all.filter(o => o.piece === m.piece && o.to === m.to && o.from !== m.from);
        if (ambig.length > 0) {
          const sameFile = ambig.some(o => o.from[0] === m.from[0]);
          const sameRank = ambig.some(o => o.from[1] === m.from[1]);
          if (!sameFile) san += m.from[0];
          else if (!sameRank) san += m.from[1];
          else san += m.from;
        }
        if (m.captured) san += "x";
        san += m.to;
      }
      return this._appendCheckSuffix(m, san);
    }

    _appendCheckSuffix(m, san) {
      const saved = this._applyRaw(m);
      let suffix = "";
      if (this.inCheck(this.turn)) {
        const oppMoves = this.moves();
        suffix = oppMoves.length === 0 ? "#" : "+";
      }
      this._undoRaw(saved);
      return san + suffix;
    }

    move(input) {
      const legal = this.moves();
      let chosen = null;
      if (typeof input === "string") {
        const clean = input.replace(/[+#!?]+$/g, "").trim();
        // Check UCI first (e.g. e2e4 or e7e8q)
        if (/^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(clean)) {
          const f = clean.slice(0, 2).toLowerCase();
          const t = clean.slice(2, 4).toLowerCase();
          const pr = clean[4] ? clean[4].toLowerCase() : undefined;
          chosen = legal.find(m => m.from === f && m.to === t && (m.promotion || undefined) === pr);
        } else {
          // SAN match
          for (const m of legal) {
            const s = this.moveToSan(m, legal).replace(/[+#]+$/g, "");
            if (s === clean) { chosen = m; break; }
          }
        }
      } else if (input && input.from && input.to) {
        chosen = legal.find(
          m => m.from === input.from && m.to === input.to && (!m.promotion || m.promotion === (input.promotion || "q"))
        );
      }
      if (!chosen) return null;

      const san = this.moveToSan(chosen, legal);
      const saved = this._applyRaw(chosen);
      saved.san = san;
      saved.uci = chosen.from + chosen.to + (chosen.promotion || "");
      this.history.push(saved);
      this._recordPosition();
      return { ...chosen, san, uci: saved.uci };
    }

    undo() {
      if (!this.history.length) return null;
      const k = this.positionKey();
      if (this.positionCounts[k]) this.positionCounts[k]--;
      const saved = this.history.pop();
      this._undoRaw(saved);
      return saved.move;
    }

    isCheckmate() {
      return this.inCheck(this.turn) && this.moves().length === 0;
    }

    isStalemate() {
      return !this.inCheck(this.turn) && this.moves().length === 0;
    }

    isThreefoldRepetition() {
      return (this.positionCounts[this.positionKey()] || 0) >= 3;
    }

    isFiftyMoveRule() {
      return this.halfmove >= 100;
    }

    isInsufficientMaterial() {
      const pieces = [];
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (p && pieceType(p) !== "k") pieces.push({ type: pieceType(p), color: pieceColor(p), sqColor: (r + c) % 2 });
        }
      }
      if (pieces.length === 0) return true;
      if (pieces.length === 1 && (pieces[0].type === "b" || pieces[0].type === "n")) return true;
      if (
        pieces.length === 2 &&
        pieces[0].type === "b" &&
        pieces[1].type === "b" &&
        pieces[0].color !== pieces[1].color &&
        pieces[0].sqColor === pieces[1].sqColor
      ) return true;
      return false;
    }

    gameStatus() {
      if (this.isCheckmate()) return { over: true, type: "checkmate", winner: this.turn === "w" ? "b" : "w" };
      if (this.isStalemate()) return { over: true, type: "stalemate", winner: null };
      if (this.isInsufficientMaterial()) return { over: true, type: "insufficient", winner: null };
      if (this.isThreefoldRepetition()) return { over: true, type: "repetition", winner: null };
      if (this.isFiftyMoveRule()) return { over: true, type: "fifty", winner: null };
      return { over: false };
    }

    // ---- ENDGAME-SPECIALIZED ALPHA-BETA AI ----
    evaluate() {
      let score = 0;
      let wMat = 0, bMat = 0;
      let wPawns = [], bPawns = [];
      let wKing = null, bKing = null;

      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (!p) continue;
          const col = pieceColor(p);
          const pt = pieceType(p);
          if (pt === "k") {
            if (col === "w") wKing = [r, c];
            else bKing = [r, c];
            continue;
          }
          const val = PIECE_VALUES[pt];
          if (col === "w") {
            wMat += val;
            if (pt === "p") wPawns.push([r, c]);
          } else {
            bMat += val;
            if (pt === "p") bPawns.push([r, c]);
          }
        }
      }

      score += wMat - bMat;

      // Pawn advancement & passed pawns
      for (const [r, c] of wPawns) {
        const adv = 7 - r;
        score += PAWN_ADV_BONUS[adv];
        const passed = !bPawns.some(([br, bc]) => br < r && Math.abs(bc - c) <= 1);
        if (passed) {
          score += PASSED_PAWN_BONUS[adv];
          // Reward own king close to passed pawn, penalize enemy king close
          if (wKing) score += Math.max(0, 14 - (Math.abs(wKing[0] - r) + Math.abs(wKing[1] - c)) * 2);
          if (bKing) score += (Math.abs(bKing[0] - r) + Math.abs(bKing[1] - c)) * 3;
        }
      }
      for (const [r, c] of bPawns) {
        const adv = r;
        score -= PAWN_ADV_BONUS[adv];
        const passed = !wPawns.some(([wr, wc]) => wr > r && Math.abs(wc - c) <= 1);
        if (passed) {
          score -= PASSED_PAWN_BONUS[adv];
          if (bKing) score -= Math.max(0, 14 - (Math.abs(bKing[0] - r) + Math.abs(bKing[1] - c)) * 2);
          if (wKing) score -= (Math.abs(wKing[0] - r) + Math.abs(wKing[1] - c)) * 3;
        }
      }

      // King centralization & mop-up evaluation
      if (wKing && bKing) {
        score += KING_EG_TABLE[wKing[0] * 8 + wKing[1]];
        score -= KING_EG_TABLE[bKing[0] * 8 + bKing[1]];

        const kingDist = Math.abs(wKing[0] - bKing[0]) + Math.abs(wKing[1] - bKing[1]);

        // Mop-up when up big material: drive losing king to corner & bring own king closer
        if (wMat >= bMat + 300) {
          const bEdge = Math.max(3 - bKing[0], bKing[0] - 4) + Math.max(3 - bKing[1], bKing[1] - 4);
          score += bEdge * 18 + (14 - kingDist) * 8;
        } else if (bMat >= wMat + 300) {
          const wEdge = Math.max(3 - wKing[0], wKing[0] - 4) + Math.max(3 - wKing[1], wKing[1] - 4);
          score -= wEdge * 18 + (14 - kingDist) * 8;
        }
      }

      return this.turn === "w" ? score : -score;
    }

    findBestMove(maxDepth = 4, timeLimitMs = 450) {
      const legal = this.moves();
      if (legal.length === 0) return null;
      if (legal.length === 1) return legal[0];

      const startTime = Date.now();
      let bestMove = legal[0];

      // Order moves for alpha-beta efficiency
      const scoreMove = (m) => {
        let s = 0;
        if (m.promotion) s += 800 + (PIECE_VALUES[m.promotion] || 0);
        if (m.captured) s += 500 + (PIECE_VALUES[m.captured] || 0) - (PIECE_VALUES[m.piece] || 0) / 10;
        return s;
      };

      const negamax = (depth, alpha, beta, ply) => {
        if (Date.now() - startTime > timeLimitMs) return null;
        const mvs = this.moves();
        if (mvs.length === 0) {
          if (this.inCheck(this.turn)) return -50000 + ply;
          return 0; // Stalemate
        }
        if (this.isInsufficientMaterial() || this.halfmove >= 100) return 0;
        if (depth === 0) return this.evaluate();

        mvs.sort((a, b) => scoreMove(b) - scoreMove(a));
        let best = -Infinity;
        for (const m of mvs) {
          const saved = this._applyRaw(m);
          const val = negamax(depth - 1, -beta, -alpha, ply + 1);
          this._undoRaw(saved);
          if (val === null) return null;
          const sc = -val;
          if (sc > best) best = sc;
          if (sc > alpha) alpha = sc;
          if (alpha >= beta) break;
        }
        return best;
      };

      // Iterative deepening
      for (let d = 1; d <= maxDepth; d++) {
        let iterBest = null;
        let iterScore = -Infinity;
        let alpha = -Infinity;
        const beta = Infinity;

        legal.sort((a, b) => {
          if (a === bestMove) return -1;
          if (b === bestMove) return 1;
          return scoreMove(b) - scoreMove(a);
        });

        let aborted = false;
        for (const m of legal) {
          const saved = this._applyRaw(m);
          const val = negamax(d - 1, -beta, -alpha, 1);
          this._undoRaw(saved);
          if (val === null) { aborted = true; break; }
          const sc = -val;
          if (sc > iterScore) {
            iterScore = sc;
            iterBest = m;
          }
          if (sc > alpha) alpha = sc;
        }
        if (!aborted && iterBest) {
          bestMove = iterBest;
          if (iterScore > 40000) break; // Found forced mate
        } else {
          break;
        }
      }

      return bestMove;
    }
  }

  global.Chess = Chess;
})(typeof window !== "undefined" ? window : globalThis);

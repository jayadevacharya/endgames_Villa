// 100 Essential Endgames — Interactive Trainer + Concept Guide + Personal Study Notes
(function () {
  const STORAGE_KEY = "essential_100_endgames_trainer_v1";
  const FILES = "abcdefgh";
  const endgames = window.ESSENTIAL_ENDGAMES || [];

  function loadProgress() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return { items: {}, theme: "green", sound: true, startFlipped: false, lastSeq: 1 };
  }

  function saveProgress() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(progress)); } catch (_) {}
  }

  const progress = loadProgress();

  function getItemState(seq) {
    if (!progress.items[seq]) {
      progress.items[seq] = { status: "unseen", bookmarked: false, notes: "", attempts: 0, cleanSolves: 0, mistakes: 0, lastSeen: 0 };
    }
    return progress.items[seq];
  }

  let audioCtx = null;
  function playTone(type) {
    if (!progress.sound) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain); gain.connect(audioCtx.destination);
      if (type === "move") {
        osc.type = "triangle"; osc.frequency.setValueAtTime(190, now); osc.frequency.exponentialRampToValueAtTime(95, now + 0.06);
        gain.gain.setValueAtTime(0.14, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
        osc.start(now); osc.stop(now + 0.07);
      } else if (type === "capture") {
        osc.type = "sawtooth"; osc.frequency.setValueAtTime(240, now); osc.frequency.exponentialRampToValueAtTime(70, now + 0.09);
        gain.gain.setValueAtTime(0.16, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.start(now); osc.stop(now + 0.09);
      } else if (type === "error") {
        osc.type = "sine"; osc.frequency.setValueAtTime(160, now); osc.frequency.linearRampToValueAtTime(115, now + 0.14);
        gain.gain.setValueAtTime(0.14, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.start(now); osc.stop(now + 0.16);
      } else if (type === "success") {
        osc.type = "sine"; osc.frequency.setValueAtTime(523.25, now); osc.frequency.setValueAtTime(659.25, now + 0.09); osc.frequency.setValueAtTime(783.99, now + 0.18);
        gain.gain.setValueAtTime(0.12, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
        osc.start(now); osc.stop(now + 0.38);
      }
    } catch (_) {}
  }

  const state = {
    currentEg: null,
    mode: "drill",
    chess: new Chess(),
    flipped: false,
    selectedSq: null,
    legalTargets: [],
    lastMove: null,
    hintLevel: 0,
    hintData: null,
    wrongSq: null,
    activeLine: [],
    lineStack: [],
    plyIndex: 0,
    drillMistakes: 0,
    drillHints: 0,
    drillSolved: false,
    userColor: "w",
    botThinking: false,
    botMoves: [],
    search: "",
    category: "ALL",
    statusFilter: "all",
    pendingPromo: null,
  };

  const el = {
    list: document.getElementById("endgameList"),
    search: document.getElementById("searchInput"),
    catSelect: document.getElementById("categorySelect"),
    statusPills: document.querySelectorAll(".pill[data-status]"),
    priorityChips: document.querySelectorAll(".priority-chip"),
    progressText: document.getElementById("progressText"),
    progressFill: document.getElementById("progressFill"),
    board: document.getElementById("board"),
    arrowLayer: document.getElementById("arrowLayer"),
    modeTabs: document.querySelectorAll(".mode-tab"),
    turnDot: document.getElementById("turnDot"),
    turnText: document.getElementById("turnText"),
    egKicker: document.getElementById("egKicker"),
    egTitle: document.getElementById("egTitle"),
    egGoal: document.getElementById("egGoal"),
    egLichessLink: document.getElementById("egLichessLink"),
    feedbackCard: document.getElementById("feedbackCard"),
    feedbackTitle: document.getElementById("feedbackTitle"),
    feedbackBody: document.getElementById("feedbackBody"),
    conceptTag: document.getElementById("conceptTag"),
    conceptSummary: document.getElementById("conceptSummary"),
    conceptPoints: document.getElementById("conceptPoints"),
    notesInput: document.getElementById("notesInput"),
    notesSaved: document.getElementById("notesSaved"),
    movesList: document.getElementById("movesList"),
    movesHeadLabel: document.getElementById("movesHeadLabel"),
    variationsBox: document.getElementById("variationsBox"),
    btnFlip: document.getElementById("btnFlip"),
    btnHint: document.getElementById("btnHint"),
    btnUndo: document.getElementById("btnUndo"),
    btnReset: document.getElementById("btnReset"),
    btnPrev: document.getElementById("btnPrev"),
    btnNext: document.getElementById("btnNext"),
    btnRandom: document.getElementById("btnRandom"),
    btnBookmark: document.getElementById("btnBookmark"),
    btnMarkMastered: document.getElementById("btnMarkMastered"),
    btnSwapSide: document.getElementById("btnSwapSide"),
    btnSolution: document.getElementById("btnSolution"),
    chkStartFlipped: document.getElementById("chkStartFlipped"),
    themeSelect: document.getElementById("themeSelect"),
    btnSound: document.getElementById("btnSound"),
    btnExport: document.getElementById("btnExport"),
    btnImport: document.getElementById("btnImport"),
    fileImport: document.getElementById("fileImport"),
    promoBackdrop: document.getElementById("promoBackdrop"),
    promoChoices: document.getElementById("promoChoices"),
    studyStepControls: document.getElementById("studyStepControls"),
    btnStepStart: document.getElementById("btnStepStart"),
    btnStepBack: document.getElementById("btnStepBack"),
    btnStepFwd: document.getElementById("btnStepFwd"),
    btnStepEnd: document.getElementById("btnStepEnd"),
    sidebarDrawer: document.getElementById("sidebarDrawer"),
    drawerBackdrop: document.getElementById("drawerBackdrop"),
    btnOpenDrawer: document.getElementById("btnOpenDrawer"),
    btnCloseDrawer: document.getElementById("btnCloseDrawer"),
    btnMobileNext: document.getElementById("btnMobileNext"),
    mobileTitle: document.getElementById("mobileTitle"),
  };

  function init() {
    const cats = [];
    for (const eg of endgames) if (!cats.includes(eg.cat)) cats.push(eg.cat);
    for (const c of cats) {
      const count = endgames.filter(e => e.cat === c).length;
      const opt = document.createElement("option");
      opt.value = c;
      opt.textContent = `${c} (${count})`;
      el.catSelect.appendChild(opt);
    }

    applyTheme(progress.theme || "green");
    el.themeSelect.value = progress.theme || "green";
    el.chkStartFlipped.checked = !!progress.startFlipped;
    updateSoundBtn();

    bindEvents();
    renderProgressBar();
    renderList();

    const startEg = endgames.find(e => e.seq === progress.lastSeq) || endgames[0];
    if (startEg) loadEndgame(startEg, startEg.line && startEg.line.length ? "drill" : "bot");
  }

  function applyTheme(theme) {
    document.body.classList.remove("theme-brown", "theme-slate", "theme-walnut");
    if (theme !== "green") document.body.classList.add("theme-" + theme);
    progress.theme = theme;
    saveProgress();
  }

  function updateSoundBtn() {
    el.btnSound.textContent = progress.sound ? "🔊 Sound On" : "🔇 Muted";
  }

  function getFilteredEndgames() {
    const q = state.search.trim().toLowerCase();
    return endgames.filter(eg => {
      if (state.category !== "ALL" && eg.cat !== state.category) return false;
      const st = getItemState(eg.seq);
      if (state.statusFilter === "unseen" && st.status !== "unseen") return false;
      if (state.statusFilter === "review" && st.status !== "review") return false;
      if (state.statusFilter === "mastered" && st.status !== "mastered") return false;
      if (state.statusFilter === "bookmarked" && !st.bookmarked) return false;
      if (state.statusFilter === "notes" && !(st.notes && st.notes.trim())) return false;
      if (q) {
        const hay = `${eg.seq} #${eg.seq} ${eg.title} ${eg.cat} ${eg.goal} ${eg.guide || ""} ${st.notes || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderProgressBar() {
    let mastered = 0, review = 0;
    for (const eg of endgames) {
      const st = getItemState(eg.seq);
      if (st.status === "mastered") mastered++;
      else if (st.status === "review") review++;
    }
    const pct = endgames.length ? Math.round((mastered / endgames.length) * 100) : 0;
    el.progressText.textContent = `${mastered}/${endgames.length} mastered · ${review} review (${pct}%)`;
    el.progressFill.style.width = `${pct}%`;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  }

  function renderList() {
    const list = getFilteredEndgames();
    el.list.innerHTML = "";
    if (!list.length) {
      el.list.innerHTML = `<div style="padding:18px;color:var(--muted);font-size:13px;text-align:center;">No endgames match your filters.</div>`;
      return;
    }
    const frag = document.createDocumentFragment();
    for (const eg of list) {
      const st = getItemState(eg.seq);
      const div = document.createElement("div");
      div.className = "eg-item" + (state.currentEg && state.currentEg.seq === eg.seq ? " active" : "");
      let badge = "";
      if (st.notes && st.notes.trim()) badge += "📝";
      if (st.bookmarked) badge += "★";
      if (st.status === "mastered") badge += "✅";
      else if (st.status === "review") badge += "🟠";
      else badge += "⚪";

      div.innerHTML = `
        <span class="eg-num">#${String(eg.seq).padStart(3, "0")}</span>
        <div class="eg-info">
          <div class="eg-title">${escapeHtml(eg.title)}</div>
          <div class="eg-meta">${escapeHtml(eg.cat)} · ${eg.line.length ? eg.line.length + " plies" : "Play vs Bot"}</div>
        </div>
        <span class="eg-badge">${badge}</span>
      `;
      div.addEventListener("click", () => {
        loadEndgame(eg, state.mode);
        closeDrawer();
      });
      frag.appendChild(div);
    }
    el.list.appendChild(frag);
  }

  function loadEndgame(eg, mode = state.mode) {
    state.currentEg = eg;
    state.mode = mode;
    progress.lastSeq = eg.seq;
    saveProgress();

    state.chess = new Chess(eg.fen);
    state.activeLine = eg.line || [];
    state.lineStack = [];
    state.plyIndex = 0;
    state.selectedSq = null;
    state.legalTargets = [];
    state.lastMove = null;
    state.hintLevel = 0;
    state.hintData = null;
    state.wrongSq = null;
    state.drillMistakes = 0;
    state.drillHints = 0;
    state.drillSolved = false;
    state.botThinking = false;
    state.botMoves = [];
    state.userColor = eg.side;

    const baseFlip = eg.orient === "b";
    state.flipped = progress.startFlipped ? !baseFlip : baseFlip;

    updateModeUI();
    renderHeader();
    renderConceptAndNotes();
    renderList();

    if (mode === "drill") {
      if (!state.activeLine.length) {
        setFeedback("info", "Free-Play Practice Position", "This chapter is a pure starting position without a fixed move line — switch to '🤖 Play vs. Bot' to practice it interactively!");
      } else {
        setFeedback("info", `Your Turn (${eg.side === "w" ? "White" : "Black"})`, `Find the theoretical continuation. Press F to check from your opponent's perspective before moving!`);
      }
    } else if (mode === "bot") {
      setFeedback("info", "Play It Out vs. Endgame AI", `Play freely as ${state.userColor === "w" ? "White" : "Black"} to convert or hold the draw. Tap "Swap Sides" to defend!`);
    } else {
      setFeedback("info", "Study & Variation Explorer", "Use ← / → keys or the step buttons to walk through the theoretical line and side variations.");
    }

    renderBoard();
    renderMovesPanel();
    const activeEl = el.list.querySelector(".eg-item.active");
    if (activeEl) activeEl.scrollIntoView({ block: "nearest" });
  }

  function updateModeUI() {
    el.modeTabs.forEach(t => t.classList.toggle("active", t.dataset.mode === state.mode));
    el.btnHint.style.display = state.mode === "drill" ? "" : "none";
    el.btnSolution.style.display = state.mode === "drill" ? "" : "none";
    el.btnSwapSide.style.display = state.mode === "bot" ? "" : "none";
    el.btnUndo.style.display = state.mode === "bot" ? "" : "none";
    el.studyStepControls.style.display = state.mode === "study" ? "flex" : "none";
  }

  function renderHeader() {
    const eg = state.currentEg;
    if (!eg) return;
    const st = getItemState(eg.seq);
    el.egKicker.textContent = `Position #${String(eg.seq).padStart(3, "0")} · ${eg.cat}`;
    el.egTitle.textContent = eg.title;
    if (el.mobileTitle) el.mobileTitle.textContent = `#${String(eg.seq).padStart(3, "0")} ${eg.title}`;

    const isDraw = eg.res === "1/2-1/2";
    el.egGoal.className = "goal-pill " + (isDraw ? "draw" : "win");
    el.egGoal.textContent = (isDraw ? "⚖️ " : "🏆 ") + eg.goal;
    el.egLichessLink.href = eg.url || "https://lichess.org/study";
    el.egLichessLink.style.display = eg.url ? "" : "none";

    el.btnBookmark.classList.toggle("active-toggle", !!st.bookmarked);
    el.btnBookmark.textContent = st.bookmarked ? "★ Bookmarked" : "☆ Bookmark";
    el.btnMarkMastered.classList.toggle("success", st.status === "mastered");
    el.btnMarkMastered.textContent = st.status === "mastered" ? "✅ Mastered" : "Mark Mastered";
  }

  function renderConceptAndNotes() {
    const eg = state.currentEg;
    if (!eg) return;
    el.conceptTag.textContent = eg.cat;
    el.conceptSummary.textContent = eg.guide || "Focus on king activity, opposition, and calculating your opponent's best defensive resource.";
    el.conceptPoints.innerHTML = "";
    for (const pt of (eg.tips || [])) {
      const li = document.createElement("li");
      li.textContent = pt;
      el.conceptPoints.appendChild(li);
    }
    const st = getItemState(eg.seq);
    el.notesInput.value = st.notes || "";
    el.notesSaved.textContent = st.notes ? "Saved" : "";
  }

  function setFeedback(kind, title, body) {
    el.feedbackCard.className = "feedback-card " + (kind || "info");
    el.feedbackTitle.textContent = title;
    el.feedbackBody.textContent = body;
  }

  // ---- BOARD RENDERING ----
  function renderBoard() {
    el.board.innerHTML = "";
    const inCheckColor = state.chess.inCheck(state.chess.turn) ? state.chess.turn : null;
    const kingCheckSq = inCheckColor ? state.chess.findKing(inCheckColor) : null;

    el.turnDot.className = "turn-dot " + state.chess.turn;
    const sideName = state.chess.turn === "w" ? "White to move" : "Black to move";
    el.turnText.textContent = state.botThinking ? "AI thinking..." : sideName;

    for (let vr = 0; vr < 8; vr++) {
      for (let vc = 0; vc < 8; vc++) {
        const r = state.flipped ? 7 - vr : vr;
        const c = state.flipped ? 7 - vc : vc;
        const sq = FILES[c] + (8 - r);
        const sqDiv = document.createElement("div");
        sqDiv.className = "sq " + ((r + c) % 2 === 0 ? "light" : "dark");
        sqDiv.dataset.sq = sq;

        if (state.selectedSq === sq) sqDiv.classList.add("selected");
        if (state.lastMove && state.lastMove.from === sq) sqDiv.classList.add("last-from");
        if (state.lastMove && state.lastMove.to === sq) sqDiv.classList.add("last-to");
        if (state.hintLevel >= 1 && state.hintData && state.hintData.from === sq) sqDiv.classList.add("hint-sq");
        if (state.wrongSq === sq) sqDiv.classList.add("wrong-flash");
        if (kingCheckSq && kingCheckSq[0] === r && kingCheckSq[1] === c) sqDiv.classList.add("in-check");

        const targetMove = state.legalTargets.find(m => m.to === sq);
        if (targetMove) sqDiv.classList.add(targetMove.captured || targetMove.ep ? "legal-capture" : "legal-dot");

        if (vc === 0) { const rk = document.createElement("span"); rk.className = "coord-rank"; rk.textContent = 8 - r; sqDiv.appendChild(rk); }
        if (vr === 7) { const fl = document.createElement("span"); fl.className = "coord-file"; fl.textContent = FILES[c]; sqDiv.appendChild(fl); }

        const p = state.chess.board[r][c];
        if (p) {
          const key = (p === p.toUpperCase() ? "w" : "b") + p.toUpperCase();
          const holder = document.createElement("div");
          holder.className = "piece";
          holder.innerHTML = window.CHESS_PIECES[key] || "";
          sqDiv.appendChild(holder);
        }

        sqDiv.addEventListener("pointerdown", (ev) => onSquarePointerDown(ev, sq));
        el.board.appendChild(sqDiv);
      }
    }
    renderArrows();
  }

  function sqCenterPct(sq) {
    const c = FILES.indexOf(sq[0]);
    const r = 8 - parseInt(sq[1], 10);
    const vc = state.flipped ? 7 - c : c;
    const vr = state.flipped ? 7 - r : r;
    return [(vc + 0.5) * 12.5, (vr + 0.5) * 12.5];
  }

  function renderArrows() {
    el.arrowLayer.innerHTML = "";
    if (state.hintLevel >= 2 && state.hintData) {
      const [x1, y1] = sqCenterPct(state.hintData.from);
      const [x2, y2] = sqCenterPct(state.hintData.to);
      const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
      const ex = x2 - (dx / len) * 2.6, ey = y2 - (dy / len) * 2.6;
      el.arrowLayer.innerHTML = `
        <defs><marker id="ah" markerWidth="4" markerHeight="4" refX="2.2" refY="2" orient="auto"><polygon points="0 0, 4 2, 0 4" fill="rgba(46, 204, 113, 0.94)" /></marker></defs>
        <line x1="${x1}" y1="${y1}" x2="${ex}" y2="${ey}" stroke="rgba(46, 204, 113, 0.9)" stroke-width="2.1" stroke-linecap="round" marker-end="url(#ah)" />
      `;
    }
  }

  let dragState = null;
  function canUserMove() {
    if (state.botThinking || state.mode === "study") return false;
    if (state.mode === "drill" && (state.drillSolved || !state.activeLine.length)) return false;
    if (state.chess.gameStatus().over) return false;
    return state.chess.turn === state.userColor;
  }

  function onSquarePointerDown(ev, sq) {
    if (ev.button !== 0 || !canUserMove()) return;
    if (state.selectedSq && state.legalTargets.some(m => m.to === sq)) { attemptMove(state.selectedSq, sq); return; }
    const r = 8 - parseInt(sq[1], 10), c = FILES.indexOf(sq[0]);
    const p = state.chess.board[r][c];
    const pCol = p ? (p === p.toUpperCase() ? "w" : "b") : null;
    if (p && pCol === state.chess.turn) {
      state.selectedSq = sq;
      state.legalTargets = state.chess.moves(sq);
      renderBoard();
      const ghost = document.createElement("div");
      ghost.className = "drag-ghost";
      ghost.innerHTML = window.CHESS_PIECES[pCol + p.toUpperCase()] || "";
      ghost.style.left = ev.clientX + "px"; ghost.style.top = ev.clientY + "px";
      document.body.appendChild(ghost);
      dragState = { from: sq, ghost, startX: ev.clientX, startY: ev.clientY, moved: false };
      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerup", onPointerUp);
    } else {
      state.selectedSq = null; state.legalTargets = []; renderBoard();
    }
  }

  function onPointerMove(ev) {
    if (!dragState) return;
    if (Math.hypot(ev.clientX - dragState.startX, ev.clientY - dragState.startY) > 5) dragState.moved = true;
    dragState.ghost.style.left = ev.clientX + "px"; dragState.ghost.style.top = ev.clientY + "px";
  }

  function onPointerUp(ev) {
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    if (!dragState) return;
    const { from, ghost, moved } = dragState;
    ghost.remove(); dragState = null;
    if (!moved) return;
    const rect = el.board.getBoundingClientRect();
    const x = ev.clientX - rect.left, y = ev.clientY - rect.top;
    if (x >= 0 && x < rect.width && y >= 0 && y < rect.height) {
      const vc = Math.floor((x / rect.width) * 8), vr = Math.floor((y / rect.height) * 8);
      const r = state.flipped ? 7 - vr : vr, c = state.flipped ? 7 - vc : vc;
      const to = FILES[c] + (8 - r);
      if (to !== from && state.legalTargets.some(m => m.to === to)) attemptMove(from, to);
    }
  }

  function attemptMove(from, to, promoChoice = null) {
    const matching = state.chess.moves(from).filter(m => m.to === to);
    if (!matching.length) return;
    if (matching.length > 1 && matching[0].promotion && !promoChoice) {
      state.pendingPromo = { from, to }; openPromoModal(state.chess.turn); return;
    }
    const moveObj = promoChoice ? matching.find(m => m.promotion === promoChoice) : matching[0];
    if (state.mode === "drill") handleDrillMove(moveObj);
    else if (state.mode === "bot") handleBotUserMove(moveObj);
  }

  function openPromoModal(color) {
    el.promoChoices.innerHTML = "";
    for (const p of ["q", "r", "b", "n"]) {
      const btn = document.createElement("button");
      btn.className = "promo-choice";
      btn.innerHTML = window.CHESS_PIECES[color + p.toUpperCase()];
      btn.addEventListener("click", () => {
        el.promoBackdrop.classList.remove("open");
        const pend = state.pendingPromo; state.pendingPromo = null;
        if (pend) attemptMove(pend.from, pend.to, p);
      });
      el.promoChoices.appendChild(btn);
    }
    el.promoBackdrop.classList.add("open");
  }

  function handleDrillMove(moveObj) {
    const expectedNode = state.activeLine[state.plyIndex];
    if (!expectedNode) return;
    const playedSan = state.chess.moveToSan(moveObj).replace(/[+#]+$/g, "");
    const expectedSan = expectedNode.s.replace(/[+#]+$/g, "");

    let matchedVar = null;
    if (playedSan !== expectedSan && expectedNode.v) {
      for (const vLine of expectedNode.v) {
        if (!vLine.length) continue;
        const vSan = vLine[0].s.replace(/[+#]+$/g, "");
        const badNag = vLine[0].n && (vLine[0].n.includes("?") || vLine[0].n.includes("??"));
        if (vSan === playedSan && !badNag) { matchedVar = vLine; break; }
      }
    }

    if (playedSan === expectedSan || matchedVar) {
      if (matchedVar) state.activeLine = state.activeLine.slice(0, state.plyIndex).concat(matchedVar);
      const res = state.chess.move(moveObj);
      state.lastMove = { from: res.from, to: res.to };
      state.selectedSq = null; state.legalTargets = []; state.hintLevel = 0; state.hintData = null; state.wrongSq = null;
      playTone(res.captured ? "capture" : "move");
      state.plyIndex++;
      renderBoard(); renderMovesPanel();

      if (state.plyIndex >= state.activeLine.length) { finishDrill(); return; }
      setFeedback("ok", `Correct: ${res.san}!`, "Opponent is replying...");

      setTimeout(() => {
        if (state.mode !== "drill" || state.plyIndex >= state.activeLine.length) return;
        const oppNode = state.activeLine[state.plyIndex];
        const oppRes = state.chess.move(oppNode.s);
        if (oppRes) {
          state.lastMove = { from: oppRes.from, to: oppRes.to };
          state.plyIndex++;
          playTone(oppRes.captured ? "capture" : "move");
          renderBoard(); renderMovesPanel();
          if (state.plyIndex >= state.activeLine.length) finishDrill();
          else setFeedback("info", `Opponent played ${oppRes.san}`, "Find your next move!");
        }
      }, 350);
    } else {
      state.drillMistakes++;
      state.wrongSq = moveObj.to;
      state.selectedSq = null; state.legalTargets = [];
      playTone("error"); renderBoard();
      setFeedback("err", `Not the theoretical move (${playedSan})`, `Try again—or press H for a hint. Want to test ${playedSan} freely? Switch to "Play vs. Bot"!`);
      setTimeout(() => { state.wrongSq = null; }, 500);
    }
  }

  function finishDrill() {
    state.drillSolved = true;
    playTone("success");
    const eg = state.currentEg, st = getItemState(eg.seq);
    st.attempts++; st.lastSeen = Date.now();
    const clean = state.drillMistakes === 0 && state.drillHints === 0;
    if (clean) { st.cleanSolves++; st.status = "mastered"; }
    else { st.mistakes += state.drillMistakes; if (st.status !== "mastered") st.status = "review"; }
    saveProgress(); renderProgressBar(); renderHeader(); renderList();
    setFeedback("ok", `🎉 Position #${eg.seq} Complete!`, clean
      ? "Flawless! Marked as Mastered. Press N for the next endgame or jot a quick takeaway in My Study Notes."
      : `Completed (${state.drillMistakes} mistake${state.drillMistakes === 1 ? "" : "s"}, ${state.drillHints} hint${state.drillHints === 1 ? "" : "s"}). Flagged for Review!`);
  }

  function handleBotUserMove(moveObj) {
    const res = state.chess.move(moveObj);
    if (!res) return;
    state.lastMove = { from: res.from, to: res.to };
    state.selectedSq = null; state.legalTargets = [];
    state.botMoves.push(res.san);
    playTone(res.captured ? "capture" : "move");
    renderBoard(); renderMovesPanel();
    const gs = state.chess.gameStatus();
    if (gs.over) { announceGameOver(gs); return; }
    triggerBotReply();
  }

  function triggerBotReply() {
    state.botThinking = true; renderBoard();
    setTimeout(() => {
      if (state.mode !== "bot") { state.botThinking = false; return; }
      const bm = state.chess.findBestMove(6, 480);
      state.botThinking = false;
      if (!bm) { renderBoard(); return; }
      const res = state.chess.move(bm);
      state.lastMove = { from: res.from, to: res.to };
      state.botMoves.push(res.san);
      playTone(res.captured ? "capture" : "move");
      renderBoard(); renderMovesPanel();
      const gs = state.chess.gameStatus();
      if (gs.over) announceGameOver(gs);
      else setFeedback("info", `Bot played ${res.san}`, "Your turn — check opponent's best counter-idea before moving.");
    }, 220);
  }

  function announceGameOver(gs) {
    if (gs.type === "checkmate") {
      const userWon = gs.winner === state.userColor;
      playTone(userWon ? "success" : "error");
      setFeedback(userWon ? "ok" : "err", userWon ? "🏆 Checkmate! You Won!" : "Checkmate — Bot Won",
        userWon ? "Clean conversion! Mark Mastered or move on to the next position." : "Reset to try again or inspect Study Mode.");
    } else {
      const goalIsDraw = state.currentEg.res === "1/2-1/2";
      playTone(goalIsDraw ? "success" : "info");
      setFeedback(goalIsDraw ? "ok" : "info", `Draw by ${gs.type}`,
        goalIsDraw ? "Theoretical draw held!" : `Game ended in a draw (${gs.type}). Reset to try converting again!`);
    }
  }

  function jumpToPly(targetPly) {
    const eg = state.currentEg;
    if (!eg) return;
    targetPly = Math.max(0, Math.min(targetPly, state.activeLine.length));
    state.chess = new Chess(eg.fen);
    state.lastMove = null;
    for (let i = 0; i < targetPly; i++) {
      const m = state.chess.move(state.activeLine[i].s);
      if (m) state.lastMove = { from: m.from, to: m.to };
    }
    state.plyIndex = targetPly;
    state.selectedSq = null; state.legalTargets = [];
    renderBoard(); renderMovesPanel();
    if (targetPly === 0) setFeedback("info", "Starting Position", eg.goal);
    else {
      const node = state.activeLine[targetPly - 1];
      setFeedback("info", `Move: ${node.s}${node.n || ""}`, "Use ← / → to step through the solution and variations.");
    }
  }

  function enterVariation(plyBeforeVar, varLine) {
    state.lineStack.push({ line: state.activeLine, ply: state.plyIndex });
    state.activeLine = state.activeLine.slice(0, plyBeforeVar).concat(varLine);
    jumpToPly(plyBeforeVar + 1);
  }

  function exitVariation() {
    if (!state.lineStack.length) return;
    const prev = state.lineStack.pop();
    state.activeLine = prev.line;
    jumpToPly(prev.ply);
  }

  function renderMovesPanel() {
    el.movesList.innerHTML = "";
    el.variationsBox.innerHTML = "";
    el.variationsBox.style.display = "none";
    const eg = state.currentEg;
    if (!eg) return;

    if (state.mode === "bot") {
      el.movesHeadLabel.textContent = `Played Moves (${state.botMoves.length})`;
      if (!state.botMoves.length) { el.movesList.innerHTML = `<span style="color:var(--muted);font-family:inherit;font-size:12px;">Make a move to play vs. Bot.</span>`; return; }
      renderMoveChips(state.botMoves.map(s => ({ s })), state.botMoves.length, false);
      return;
    }

    if (state.mode === "drill") {
      el.movesHeadLabel.textContent = `Solution Progress (${state.plyIndex}/${state.activeLine.length})`;
      if (!state.plyIndex) { el.movesList.innerHTML = `<span style="color:var(--muted);font-family:inherit;font-size:12px;">Moves appear here as you solve...</span>`; return; }
      renderMoveChips(state.activeLine.slice(0, state.plyIndex), state.plyIndex, false);
      return;
    }

    el.movesHeadLabel.textContent = state.lineStack.length ? `Variation (${state.plyIndex}/${state.activeLine.length})` : `Theoretical Line (${state.plyIndex}/${state.activeLine.length})`;
    if (!state.activeLine.length) { el.movesList.innerHTML = `<span style="color:var(--muted);font-family:inherit;font-size:12px;">No fixed move line — use Play vs. Bot to practice!</span>`; return; }
    renderMoveChips(state.activeLine, state.plyIndex, true);

    const varsHere = [];
    if (state.plyIndex > 0 && state.activeLine[state.plyIndex - 1].v) varsHere.push({ ply: state.plyIndex - 1, vars: state.activeLine[state.plyIndex - 1].v });
    if (state.plyIndex < state.activeLine.length && state.activeLine[state.plyIndex].v) varsHere.push({ ply: state.plyIndex, vars: state.activeLine[state.plyIndex].v });

    if (varsHere.length || state.lineStack.length) {
      el.variationsBox.style.display = "block";
      if (state.lineStack.length) {
        const backBtn = document.createElement("button");
        backBtn.className = "var-btn"; backBtn.textContent = "↩ Back to Mainline";
        backBtn.addEventListener("click", exitVariation);
        el.variationsBox.appendChild(backBtn);
      }
      for (const group of varsHere) {
        const lbl = document.createElement("div"); lbl.style.marginTop = "4px"; lbl.textContent = "Side variations:";
        el.variationsBox.appendChild(lbl);
        for (const vLine of group.vars) {
          const preview = vLine.slice(0, 4).map(x => x.s + (x.n || "")).join(" ") + (vLine.length > 4 ? "…" : "");
          const b = document.createElement("button"); b.className = "var-btn"; b.textContent = preview;
          b.addEventListener("click", () => enterVariation(group.ply, vLine));
          el.variationsBox.appendChild(b);
        }
      }
    }
  }

  function renderMoveChips(nodes, currentPly, clickable) {
    const startBlack = state.currentEg.side === "b";
    let moveNum = parseInt(state.currentEg.fen.split(/\s+/)[5] || "1", 10);
    for (let i = 0; i < nodes.length; i++) {
      const isWhiteMove = startBlack ? i % 2 === 1 : i % 2 === 0;
      if (isWhiteMove) { const sp = document.createElement("span"); sp.className = "move-num"; sp.textContent = `${moveNum}.`; el.movesList.appendChild(sp); }
      else if (i === 0) { const sp = document.createElement("span"); sp.className = "move-num"; sp.textContent = `${moveNum}...`; el.movesList.appendChild(sp); }
      const chip = document.createElement("span");
      chip.className = "move-chip" + (i + 1 === currentPly ? " current" : "");
      chip.textContent = nodes[i].s + (nodes[i].n || "");
      if (clickable) chip.addEventListener("click", () => jumpToPly(i + 1));
      el.movesList.appendChild(chip);
      if (!isWhiteMove) moveNum++;
    }
  }

  function openDrawer() { el.sidebarDrawer.classList.add("open"); el.drawerBackdrop.classList.add("open"); }
  function closeDrawer() { el.sidebarDrawer.classList.remove("open"); el.drawerBackdrop.classList.remove("open"); }

  function bindEvents() {
    el.btnOpenDrawer.addEventListener("click", openDrawer);
    el.btnCloseDrawer.addEventListener("click", closeDrawer);
    el.drawerBackdrop.addEventListener("click", closeDrawer);
    el.btnMobileNext.addEventListener("click", () => el.btnNext.click());

    el.search.addEventListener("input", () => { state.search = el.search.value; renderList(); });
    el.catSelect.addEventListener("change", () => {
      state.category = el.catSelect.value;
      el.priorityChips.forEach(c => c.classList.toggle("active", c.dataset.cat === state.category));
      renderList();
    });
    el.statusPills.forEach(p => p.addEventListener("click", () => {
      state.statusFilter = p.dataset.status;
      el.statusPills.forEach(x => x.classList.toggle("active", x === p));
      renderList();
    }));
    el.priorityChips.forEach(ch => ch.addEventListener("click", () => {
      const target = ch.dataset.cat;
      state.category = state.category === target ? "ALL" : target;
      el.catSelect.value = state.category;
      el.priorityChips.forEach(c => c.classList.toggle("active", c.dataset.cat === state.category));
      renderList();
      const first = getFilteredEndgames()[0];
      if (first) loadEndgame(first, state.mode);
    }));
    el.modeTabs.forEach(tab => tab.addEventListener("click", () => { if (state.currentEg) loadEndgame(state.currentEg, tab.dataset.mode); }));
    el.btnFlip.addEventListener("click", () => { state.flipped = !state.flipped; renderBoard(); });
    el.chkStartFlipped.addEventListener("change", () => {
      progress.startFlipped = el.chkStartFlipped.checked; saveProgress();
      if (state.currentEg) loadEndgame(state.currentEg, state.mode);
    });

    // Auto-save personal study notes
    let noteTimer = null;
    el.notesInput.addEventListener("input", () => {
      if (!state.currentEg) return;
      const st = getItemState(state.currentEg.seq);
      st.notes = el.notesInput.value;
      el.notesSaved.textContent = "Saving...";
      clearTimeout(noteTimer);
      noteTimer = setTimeout(() => {
        saveProgress();
        el.notesSaved.textContent = st.notes.trim() ? "Saved ✓" : "";
        renderList();
      }, 250);
    });

    el.btnHint.addEventListener("click", () => {
      if (state.mode !== "drill" || state.drillSolved || state.plyIndex >= state.activeLine.length) return;
      const expected = state.activeLine[state.plyIndex];
      const mv = state.chess.clone().move(expected.s);
      if (!mv) return;
      state.hintData = { from: mv.from, to: mv.to };
      state.hintLevel = Math.min(2, state.hintLevel + 1);
      if (state.hintLevel === 1) state.drillHints++;
      renderBoard();
      setFeedback("info", state.hintLevel === 1 ? "Hint 1: Piece Highlighted" : `Hint 2: Play ${expected.s}`,
        state.hintLevel === 1 ? `Examine the highlighted piece on ${mv.from}. Tap Hint again for the exact arrow.` : `Follow the green arrow (${mv.from} → ${mv.to}).`);
    });

    el.btnSolution.addEventListener("click", () => {
      if (!state.currentEg) return;
      loadEndgame(state.currentEg, "study");
      if (state.activeLine.length > 0) jumpToPly(1);
    });

    el.btnReset.addEventListener("click", () => { if (state.currentEg) loadEndgame(state.currentEg, state.mode); });
    el.btnStepStart.addEventListener("click", () => jumpToPly(0));
    el.btnStepBack.addEventListener("click", () => jumpToPly(state.plyIndex - 1));
    el.btnStepFwd.addEventListener("click", () => jumpToPly(state.plyIndex + 1));
    el.btnStepEnd.addEventListener("click", () => jumpToPly(state.activeLine.length));

    el.btnUndo.addEventListener("click", () => {
      if (state.mode !== "bot" || state.botThinking) return;
      if (state.chess.history.length >= 2 && state.chess.turn === state.userColor) {
        state.chess.undo(); state.botMoves.pop(); state.chess.undo(); state.botMoves.pop();
      } else if (state.chess.history.length >= 1) { state.chess.undo(); state.botMoves.pop(); }
      const prev = state.chess.history[state.chess.history.length - 1];
      state.lastMove = prev ? { from: prev.move.from, to: prev.move.to } : null;
      state.selectedSq = null; state.legalTargets = []; renderBoard(); renderMovesPanel();
    });

    el.btnSwapSide.addEventListener("click", () => {
      if (state.mode !== "bot" || state.botThinking) return;
      state.userColor = state.userColor === "w" ? "b" : "w";
      state.flipped = state.userColor === "b";
      renderBoard();
      setFeedback("info", `Swapped to ${state.userColor === "w" ? "White" : "Black"}`, "Now playing the other side!");
      if (state.chess.turn !== state.userColor && !state.chess.gameStatus().over) triggerBotReply();
    });

    el.btnPrev.addEventListener("click", () => {
      const list = getFilteredEndgames();
      const idx = list.findIndex(e => e.seq === state.currentEg.seq);
      if (idx > 0) loadEndgame(list[idx - 1], state.mode);
    });

    el.btnNext.addEventListener("click", () => {
      const list = getFilteredEndgames();
      const idx = list.findIndex(e => e.seq === state.currentEg.seq);
      if (idx >= 0 && idx < list.length - 1) loadEndgame(list[idx + 1], state.mode);
      else if (list.length) loadEndgame(list[0], state.mode);
    });

    el.btnRandom.addEventListener("click", () => {
      const list = getFilteredEndgames();
      if (!list.length) return;
      const priority = list.filter(e => getItemState(e.seq).status !== "mastered" && (!state.currentEg || e.seq !== state.currentEg.seq));
      const pool = priority.length ? priority : list;
      loadEndgame(pool[Math.floor(Math.random() * pool.length)], state.mode);
    });

    el.btnBookmark.addEventListener("click", () => {
      if (!state.currentEg) return;
      const st = getItemState(state.currentEg.seq); st.bookmarked = !st.bookmarked;
      saveProgress(); renderHeader(); renderList();
    });

    el.btnMarkMastered.addEventListener("click", () => {
      if (!state.currentEg) return;
      const st = getItemState(state.currentEg.seq);
      st.status = st.status === "mastered" ? "review" : "mastered";
      saveProgress(); renderProgressBar(); renderHeader(); renderList();
    });

    el.themeSelect.addEventListener("change", () => applyTheme(el.themeSelect.value));
    el.btnSound.addEventListener("click", () => { progress.sound = !progress.sound; saveProgress(); updateSoundBtn(); });

    el.btnExport.addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(progress, null, 2)], { type: "application/json" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
      a.download = "100-endgames-progress-and-notes.json"; a.click();
    });
    el.btnImport.addEventListener("click", () => el.fileImport.click());
    el.fileImport.addEventListener("change", (ev) => {
      const file = ev.target.files[0]; if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = JSON.parse(reader.result);
          if (data && data.items) {
            progress.items = data.items; saveProgress();
            renderProgressBar(); renderHeader(); renderConceptAndNotes(); renderList();
            setFeedback("ok", "Progress & Notes Restored!", "Your mastery, bookmarks, and personal study notes are loaded.");
          }
        } catch (_) { setFeedback("err", "Import Failed", "Could not read that JSON file."); }
      };
      reader.readAsText(file);
    });

    window.addEventListener("keydown", (ev) => {
      const tag = document.activeElement ? document.activeElement.tagName : "";
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      const k = ev.key.toLowerCase();
      if (k === "f") { state.flipped = !state.flipped; renderBoard(); }
      else if (k === "h" && state.mode === "drill") el.btnHint.click();
      else if (k === "r") el.btnReset.click();
      else if (k === "n") el.btnNext.click();
      else if (ev.key === "ArrowRight" && state.mode === "study") { ev.preventDefault(); jumpToPly(state.plyIndex + 1); }
      else if (ev.key === "ArrowLeft" && state.mode === "study") { ev.preventDefault(); jumpToPly(state.plyIndex - 1); }
    });
  }

  init();

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
})();

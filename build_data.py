import json
import os
import re
from collections import Counter

pgn_path = "/Users/jayadevacharya/.gemini/antigravity/scratch/100-endgames-trainer/data/shuvashish76_all.pgn"
out_dir = "/Users/jayadevacharya/.gemini/antigravity/scratch/100-endgames-trainer"

def split_pgn_games(text):
    games = []
    hdrs = {}
    mvs = []
    in_m = False
    for line in text.splitlines():
        s = line.strip()
        if s.startswith("[") and s.endswith("]"):
            if in_m and hdrs:
                games.append((hdrs, " ".join(mvs).strip()))
                hdrs, mvs, in_m = {}, [], False
            m = re.match(r'^\[(\w+)\s+"(.*)"\]$', s)
            if m:
                hdrs[m.group(1)] = m.group(2)
        elif s == "":
            if hdrs and not in_m:
                in_m = True
        else:
            in_m = True
            mvs.append(s)
    if hdrs:
        games.append((hdrs, " ".join(mvs).strip()))
    return games

def tokenize_moves_no_comments(text):
    """Strip ALL {...} comments completely and tokenize moves + variations + NAGs only."""
    tokens = []
    i, n = 0, len(text)
    while i < n:
        ch = text[i]
        if ch.isspace():
            i += 1
        elif ch == "{":
            # Strictly discard all comments
            j = text.find("}", i + 1)
            i = n if j == -1 else j + 1
        elif ch == "(":
            tokens.append(("LPAREN", "("))
            i += 1
        elif ch == ")":
            tokens.append(("RPAREN", ")"))
            i += 1
        elif ch == "$":
            j = i + 1
            while j < n and text[j].isdigit():
                j += 1
            tokens.append(("NAG", text[i:j]))
            i = j
        else:
            j = i
            while j < n and not text[j].isspace() and text[j] not in "{}()":
                j += 1
            tokens.append(("WORD", text[i:j]))
            i = j
    return tokens

NAG_MAP = {"$1": "!", "$2": "?", "$3": "!!", "$4": "??", "$5": "!?", "$6": "?!"}

def parse_tree(tokens, idx=0):
    nodes = []
    while idx < len(tokens):
        ttype, val = tokens[idx]
        if ttype == "RPAREN":
            idx += 1
            break
        elif ttype == "LPAREN":
            var_nodes, idx = parse_tree(tokens, idx + 1)
            if var_nodes and nodes:
                nodes[-1].setdefault("v", []).append(var_nodes)
        elif ttype == "NAG":
            if nodes and val in NAG_MAP:
                nodes[-1]["n"] = NAG_MAP[val]
            idx += 1
        elif ttype == "WORD":
            if val in ("1-0", "0-1", "1/2-1/2", "*") or re.match(r'^\d+\.+$', val):
                idx += 1
                continue
            m = re.match(r'^\d+\.+(.+)$', val)
            san = m.group(1) if m else val
            nag = ""
            mn = re.search(r'([!?]+)$', san)
            if mn:
                nag = mn.group(1)
                san = san[:-len(nag)]
            if san:
                nd = {"s": san}
                if nag:
                    nd["n"] = nag
                nodes.append(nd)
            idx += 1
    return nodes, idx

def analyze_fen(fen):
    board_str = fen.split()[0]
    rows = board_str.split("/")
    w_pcs, b_pcs = [], []
    w_pawns, b_pawns = [], []
    w_b_colors, b_b_colors = [], []
    for r, row in enumerate(rows):
        c = 0
        for ch in row:
            if ch.isdigit():
                c += int(ch)
            else:
                pt = ch.lower()
                if ch.isupper():
                    if pt != "k": w_pcs.append(pt)
                    if pt == "p": w_pawns.append((r, c))
                    if pt == "b": w_b_colors.append((r + c) % 2)
                else:
                    if pt != "k": b_pcs.append(pt)
                    if pt == "p": b_pawns.append((r, c))
                    if pt == "b": b_b_colors.append((r + c) % 2)
                c += 1
    return w_pcs, b_pcs, w_pawns, b_pawns, w_b_colors, b_b_colors

def piece_sig(pcs):
    order = {"q": 0, "r": 1, "b": 2, "n": 3, "p": 4}
    cnt = Counter(pcs)
    parts = []
    for k in sorted(cnt.keys(), key=lambda x: order[x]):
        lbl = {"q": "Q", "r": "R", "b": "B", "n": "N", "p": "P"}[k]
        parts.append(f"{cnt[k]}{lbl}" if cnt[k] > 1 else lbl)
    return "+".join(parts) if parts else "K"

def build_original_guide(fen, side):
    w_pcs, b_pcs, w_pawns, b_pawns, w_bc, b_bc = analyze_fen(fen)
    all_non_p = set(p for p in (w_pcs + b_pcs) if p != "p")
    all_pawns = w_pawns + b_pawns
    has_rook_pawn = any(c in (0, 7) for (_, c) in all_pawns)
    has_7th_pawn = any(r == 1 for (r, _) in w_pawns) or any(r == 6 for (r, _) in b_pawns)
    has_6th_pawn = any(r == 2 for (r, _) in w_pawns) or any(r == 5 for (r, _) in b_pawns)

    w_lbl = piece_sig(w_pcs)
    b_lbl = piece_sig(b_pcs)
    mat_title = f"{w_lbl} vs. {b_lbl}" if b_pcs else f"{w_lbl} vs. Lone King"

    # 1. Pure King & Pawn Endgames
    if not all_non_p:
        cat = "King & Pawn Endgames"
        if len(all_pawns) == 1:
            if has_rook_pawn:
                title = f"Pawn Ending: Rook Pawn ({mat_title})"
                guide = "Rook-pawn endings are the most forgiving for the defender: if the defending king reaches the queening square (or traps the attacking king on the edge), stalemate saves the game."
                tips = [
                    "Attacker: shoulder the enemy king away from the corner before pushing the pawn.",
                    "Defender: race directly to the corner square—opposition does not matter once you occupy it.",
                    "Always watch for stalemate traps when the pawn reaches the 7th rank."
                ]
            else:
                title = f"Pawn Ending: Key Squares & Opposition ({mat_title})"
                guide = "In K+P vs. K endings, the outcome depends entirely on whether the attacking king can reach a key square ahead of its pawn using direct or distant opposition."
                tips = [
                    "Keep your king IN FRONT of your pawn rather than pushing the pawn prematurely.",
                    "On the 6th rank, the attacking king wins even without the opposition (except for rook pawns).",
                    "Defender: step straight back in front of the pawn and seize direct opposition when the enemy king advances."
                ]
        else:
            title = f"King & Pawn: {mat_title}"
            guide = "Multi-pawn endings revolve around passed-pawn races (Rule of the Square), outside passed pawns, breakthrough tactics, and triangulation to transfer the move (zugzwang)."
            tips = [
                "Use the Rule of the Square to verify instantly whether a lone king can catch a passed pawn.",
                "An outside passed pawn acts as a decoy to pull the enemy king away from the main pawn cluster.",
                "Never trade into a pawn ending without calculating the exact race and opposition."
            ]
        return cat, title, guide, tips

    # 2. Rook & Pawn vs. Rook / Rook Endgames
    if all_non_p == {"r"}:
        if "r" in w_pcs and "r" in b_pcs:
            cat = "Rook & Pawn Endgames"
            if len(all_pawns) == 1:
                if has_7th_pawn:
                    title = f"Rook Ending: 7th-Rank Pawn ({mat_title})"
                    guide = "When the pawn reaches the 7th rank with the attacking king in front (Lucena family), victory hinges on 'building the bridge'—bringing the rook to the 4th rank to shield checks. Otherwise, long-side or back-rank checks may hold."
                    tips = [
                        "Lucena winning method: cut the enemy king off by 1 file, lift your rook to the 4th rank, then step the king out and interpose the rook.",
                        "Defender: keep your rook on the LONG side of the pawn (at least 3 files of checking distance).",
                        "Never leave your rook passively tied down on the 1st rank if active side/rear checks are available."
                    ]
                elif has_6th_pawn:
                    title = f"Rook Ending: 6th-Rank / Vancura & Philidor ({mat_title})"
                    guide = "Around the 5th–6th rank, the defender's golden shield is the Philidor position (keeping the rook on the 3rd rank until the pawn advances, then dropping to the 1st rank for rear checks)—or side attacks (Vancura) against rook pawns."
                    tips = [
                        "Philidor defense: hold the 3rd rank to keep the enemy king out; only drop behind the pawn AFTER it steps to the 6th.",
                        "Against a rook pawn on the 6th, use side checks (Vancura) to keep the attacking king unable to shelter.",
                        "Attacker: use king-cutoff and rook checks from the side to drive the defender off the key rank."
                    ]
                else:
                    title = f"Rook & Pawn vs. Rook ({mat_title})"
                    guide = "Rook activity and king cutoff decide almost every R+P vs. R ending. Remember the rule of thumb: keep your rook behind passed pawns and cut the defending king off along a file or rank."
                    tips = [
                        "Place your rook BEHIND the passed pawn—whether attacking or defending.",
                        "Count checking distance: a rook needs at least 3 files between itself and the enemy king to give unstoppable side checks.",
                        "Short side for the defending king, long side for the defending rook!"
                    ]
            else:
                title = f"Multi-Pawn Rook Ending ({mat_title})"
                guide = "In multi-pawn rook endings, activity trumps material: an active rook cutting off the opponent's king or harassing pawns from behind is frequently worth a full pawn."
                tips = [
                    "Activate your rook immediately—even at the cost of a passive pawn.",
                    "Connected passed pawns are strongest when pushed side-by-side with king support.",
                    "Look for rook trades only after verifying the resulting King & Pawn ending is winning."
                ]
            return cat, title, guide, tips
        else:
            cat = "Rook vs. Pawn(s)"
            title = f"Rook vs. Pawn(s) ({mat_title})"
            guide = "A rook usually stops one or two pawns easily if the king helps, *unless* the pawns are far advanced and connected on the 6th rank where the rook must sacrifice or use precise check/skewer geometry."
            tips = [
                "Use your rook to cut the enemy king off from supporting its pawns—or attack pawns from behind.",
                "Watch out for underpromotion traps (knight forks) when defending against advanced pawns.",
                "Bring your king into the fight early; a rook alone struggles against connected pawns on the 6th rank."
            ]
            return cat, title, guide, tips

    # 3. Opposite-Colored Bishops vs. Same-Colored Bishops
    if all_non_p == {"b"}:
        if "b" in w_pcs and "b" in b_pcs:
            if w_bc and b_bc and w_bc[0] != b_bc[0]:
                cat = "Opposite-Colored Bishops"
                title = f"Opposite-Colored Bishops ({mat_title})"
                guide = "Opposite-colored bishop endings are famous for drawing fortresses: even two pawns down, the defender often draws by blockading on squares of their own bishop's color—unless the passed pawns are separated by 2–3 files."
                tips = [
                    "Defender: place your king on one pawn's path and cover the other with your bishop on a single diagonal.",
                    "Attacker: push pawns to force a 2+ file separation so the enemy bishop cannot guard both diagonals simultaneously.",
                    "Avoid letting your pawns get permanently fixed on the color of the defender's bishop."
                ]
            else:
                cat = "Same-Colored Bishops"
                title = f"Same-Colored Bishops ({mat_title})"
                guide = "In same-colored bishop endings, the stronger side aims to drive the enemy bishop off the key diagonal using deflection sacrifices, zugzwang, or fixing enemy pawns on the bishop's color."
                tips = [
                    "Attacking side: look for bishop-interposition / deflection ideas to clear the promotion diagonal.",
                    "Defending side: keep your bishop on the longest possible diagonal controlling the queening square.",
                    "Fix opponent's pawns on the same color as your bishop so they become permanent targets."
                ]
            return cat, title, guide, tips
        else:
            cat = "Minor Piece vs. Pawn(s)"
            if has_rook_pawn:
                title = f"Bishop & Rook Pawn ({mat_title})"
                guide = "A bishop + rook pawn wins ONLY if the bishop matches the color of the promotion square. With the 'wrong-colored bishop', the defender draws effortlessly by reaching the corner."
                tips = [
                    "Check immediately: does the bishop control the queening square (a8/h8/a1/h1)?",
                    "Wrong-colored bishop: defender simply steps into the corner and toggles back and forth for stalemate.",
                    "Attacking side: try to shoulder the defending king out BEFORE it reaches the corner safe zone."
                ]
            else:
                title = f"Bishop vs. Pawn(s) ({mat_title})"
                guide = "A lone bishop easily sacrifices for a single pawn, and can hold multiple pawns by controlling the key diagonals—watch for triangulation and deflection tricks."
                tips = [
                    "Keep the bishop on a long diagonal where it cannot be driven off with tempo.",
                    "Coordinate king and bishop to blockade pawns on opposite-color squares.",
                    "Watch for sacrifices that liquidate into a drawn wrong-colored rook-pawn ending."
                ]
            return cat, title, guide, tips

    # 4. Knight Endgames / Knight vs Pawn
    if all_non_p == {"n"}:
        if "n" in w_pcs and "n" in b_pcs:
            cat = "Knight Endgames"
            title = f"Knight Ending ({mat_title})"
            guide = "Knight endings behave very much like King & Pawn endings because knights are short-range and cannot lose a tempo (triangulate). Outside passed pawns are especially deadly against knights."
            tips = [
                "Use an outside passed pawn—knights are painfully slow at racing across the board.",
                "Remember a knight changes square color every move and cannot pass the turn in zugzwang.",
                "Centralize both your king and knight before pushing pawns."
            ]
        else:
            cat = "Minor Piece vs. Pawn(s)"
            title = f"Knight vs. Pawn(s) ({mat_title})"
            guide = "Knights struggle most against rook pawns on the 7th rank because the edge of the board halves a knight's mobility. Elsewhere, a knight can usually set up a barrier or fork the king and queening square."
            tips = [
                "Against a rook pawn, bring the knight in front of the pawn early—once it hits the 7th rank, the knight gets trapped.",
                "Use king + knight checks to gain crucial tempos and escort your king into the defensive zone.",
                "Watch out for stalemates when trapping the defending king in the corner."
            ]
        return cat, title, guide, tips

    # 5. Bishop vs. Knight
    if all_non_p == {"b", "n"}:
        cat = "Bishop vs. Knight"
        title = f"Bishop vs. Knight ({mat_title})"
        guide = "Bishops shine with pawns on both wings (long-range mobility), while knights thrive in closed or single-wing structures with strong outposts. Watch for fortress setups where the knight guards every entry square."
        tips = [
            "With the bishop: stretch the position across both wings and restrict the enemy knight on the edge.",
            "With the knight: place your pawns on the opposite color of the enemy bishop and seek a dark/light-square blockade.",
            "Calculate piece-for-pawn liquidations carefully—know which pawn endings are won or drawn."
        ]
        return cat, title, guide, tips

    # 6. Queen Endgames / Queen vs Pawn or Rook
    if "q" in all_non_p:
        cat = "Queen Endgames"
        if all_non_p == {"q"} and len(all_pawns) == 1 and has_7th_pawn:
            title = f"Queen vs. 7th-Rank Pawn ({mat_title})"
            guide = "A queen beats a central or knight pawn on the 7th rank using the 'staircase' method (forcing the enemy king in front of its own pawn to gain a tempo for your king). Against a BISHOP or ROOK pawn on the 7th, stalemate tricks draw unless the attacking king is close!"
            tips = [
                "Central/Knight pawn: give checks to force the enemy king onto the queening square, then bring your own king one step closer.",
                "Bishop or Rook pawn on the 7th: the defender tucks the king into the corner—taking the pawn is stalemate!",
                "Check the attacking king's distance first before committing to the standard staircase."
            ]
        elif "r" in all_non_p:
            title = f"Queen vs. Rook / Fortress ({mat_title})"
            guide = "Queen vs. Rook (+ pawn) endgames test fortress recognition and zugzwang: the rook side tries to build a 3rd-rank or 2nd-rank fortress where the king and rook protect each other, while the queen uses triangulation to break the coordination."
            tips = [
                "Defender: keep your rook close to your king and pawn so the queen cannot fork them.",
                "Attacker: drive the rook away from its king using geometric queen checks and zugzwang.",
                "Watch for perpetual-check or stalemate traps around the rook's fortress."
            ]
        else:
            title = f"Queen Ending ({mat_title})"
            guide = "Queen endings are sharp and tactical: king safety, centralized queen placement, and avoiding perpetual check matter far more than an extra passive pawn."
            tips = [
                "Centralize your queen so it both supports your passed pawn and shields your king from checks.",
                "Look for queen trades that liquidate into a trivially won King & Pawn race.",
                "Always check your opponent's perpetual-check squares before advancing your king."
            ]
        return cat, title, guide, tips

    # 7. Rook vs. Minor Piece / Mixed
    cat = "Rook vs. Minor Pieces & Mixed"
    title = f"Technical Ending ({mat_title})"
    guide = "In imbalanced piece endgames (Rook vs. Bishop, Rook vs. Knight, or mixed minor pieces), fortress geometry and king placement decide the outcome."
    tips = [
        "Rook vs. Bishop: defending king heads to the 'safe corner' (opposite color of the bishop) to hold the draw.",
        "Rook vs. Knight: keep the defending knight right next to its king—separated knights get trapped by the rook!",
        "Before liquidating, double-check whether the simpler endgame is a known theoretical draw."
    ]
    return cat, title, guide, tips

text = open(pgn_path, encoding="utf-8", errors="ignore").read()
raw_games = split_pgn_games(text)

target_studies = {
    "Jesus de la Villa-100 Endgames You Must Know - PART1": 1,
    "Jesus de la Villa-100 Endgames You Must Know - PART2": 2,
    "Jesus de la Villa-100 Endgames You Must Know - PART3": 3,
}

items = []
for hdrs, mvtext in raw_games:
    sname = hdrs.get("StudyName", "")
    if sname not in target_studies:
        continue
    fen = hdrs.get("FEN", "").strip()
    if not fen or len(fen.split()) < 2:
        continue
    # Skip standard starting position (intro/blank chapters)
    if fen.startswith("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR"):
        continue

    tokens = tokenize_moves_no_comments(mvtext)
    line, _ = parse_tree(tokens, 0)

    side = fen.split()[1]
    orient = hdrs.get("Orientation", "white" if side == "w" else "black")
    res = hdrs.get("Result", "*")
    if res == "1-0":
        goal = "White to move and win" if side == "w" else "Black to move (White winning)"
    elif res == "0-1":
        goal = "Black to move and win" if side == "b" else "White to move (Black winning)"
    elif res == "1/2-1/2":
        goal = ("White" if side == "w" else "Black") + " to move and draw"
    else:
        goal = ("White" if side == "w" else "Black") + " to move"

    cat, title, guide, tips = build_original_guide(fen, side)

    items.append({
        "part": target_studies[sname],
        "title": title,
        "cat": cat,
        "fen": fen,
        "side": side,
        "orient": "b" if orient.lower().startswith("b") else "w",
        "res": res,
        "goal": goal,
        "url": hdrs.get("ChapterURL", ""),
        "guide": guide,
        "tips": tips,
        "line": line,
    })

# Keep in exact Part 1 -> Part 2 -> Part 3 sequence and assign seq 1..N
items.sort(key=lambda x: x["part"])
for idx, it in enumerate(items, 1):
    it["seq"] = idx

out_js = os.path.join(out_dir, "endgames-data.js")
with open(out_js, "w", encoding="utf-8") as f:
    f.write("window.ESSENTIAL_ENDGAMES = ")
    json.dump(items, f, ensure_ascii=False, separators=(",", ":"))
    f.write(";\n")

# Also build single-file mobile bundle!
html = open(os.path.join(out_dir, "index.html"), encoding="utf-8").read()
css = open(os.path.join(out_dir, "styles.css"), encoding="utf-8").read()
pieces = open(os.path.join(out_dir, "pieces.js"), encoding="utf-8").read()
engine = open(os.path.join(out_dir, "chess-engine.js"), encoding="utf-8").read()
data_js = open(out_js, encoding="utf-8").read()
app_js = open(os.path.join(out_dir, "app.js"), encoding="utf-8").read()

bundled = html
bundled = bundled.replace('  <link rel="manifest" href="manifest.json" />\n', "")
bundled = bundled.replace('  <link rel="icon" type="image/png" sizes="192x192" href="icon-192.png" />\n', "")
bundled = bundled.replace('  <link rel="apple-touch-icon" href="icon-192.png" />\n', "")
bundled = bundled.replace('  <link rel="stylesheet" href="styles.css" />', f"  <style>\n{css}\n  </style>")
bundled = bundled.replace(
    '  <script src="pieces.js"></script>\n'
    '  <script src="chess-engine.js"></script>\n'
    '  <script src="endgames-data.js"></script>\n'
    '  <script src="app.js"></script>',
    f"  <script>\n{pieces}\n  </script>\n"
    f"  <script>\n{engine}\n  </script>\n"
    f"  <script>\n{data_js}\n  </script>\n"
    f"  <script>\n{app_js}\n  </script>"
)
mob_path = os.path.join(out_dir, "100-endgames-mobile.html")
with open(mob_path, "w", encoding="utf-8") as f:
    f.write(bundled)

cats = Counter(x["cat"] for x in items)
with_moves = sum(1 for x in items if x["line"])
print(f"Built {len(items)} endgame positions ({with_moves} with move trees) -> {out_js}")
print(f"Built single-file mobile bundle: {mob_path} ({os.path.getsize(mob_path)/1024:.1f} KB)")
for k, v in cats.most_common():
    print(f"  {k}: {v}")

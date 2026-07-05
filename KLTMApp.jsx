import React, { useState, useEffect, useMemo, useCallback } from "react";

/* ---------- constants derived from the KLTM plan ---------- */

const CHECKLIST_ITEMS = [
  { id: "bias", label: "Market bias identified (H4/H1)" },
  { id: "swings", label: "Swing highs and swing lows marked" },
  { id: "fib", label: "Fibonacci Premium/Discount zone identified" },
  { id: "sd", label: "Supply and Demand zone marked" },
  { id: "poi", label: "Price has reached the POI" },
  { id: "sweep", label: "Liquidity sweep confirmed" },
  { id: "mss", label: "MSS or CHoCH confirmed" },
  { id: "risk", label: "Risk calculated (1%)" },
  { id: "rr", label: "Risk-to-Reward is at least 1:2" },
];

const RULES = [
  "Never chase price.",
  "Never overtrade.",
  "Never increase lot size after a loss.",
  "Be patient. Trade only your setup.",
  "Quality over quantity — one perfect trade beats five random trades.",
];

const MOTTO = "Protect capital. Wait for confirmation. Execute with discipline. Review, improve, repeat.";

const XAUUSD_PIP_VALUE_PER_LOT = 10; // $ per pip (0.01 move) per 1.00 lot, standard for XAUUSD on most brokers

const DEFAULT_STRATEGY = {
  id: "kltm-default",
  name: "KLTM (Kirui Lewis Trading Model)",
  instrument: "XAUUSD",
  checklist: CHECKLIST_ITEMS,
  notes: "Original strategy from the trading plan document.",
};

const todayStr = () => {
  const d = new Date();
  const off = d.getTimezoneOffset();
  const local = new Date(d.getTime() - off * 60000);
  return local.toISOString().slice(0, 10);
};

// FIX: parse "YYYY-MM-DD" as a LOCAL date (not UTC) so the week/month a
// trade is assigned to matches the user's own calendar, regardless of
// timezone offset. Previously `new Date("2026-07-05")` parsed as UTC
// midnight, which could roll back to the previous local day and file a
// trade into the wrong week for weekly P&L / loss-cap checks.
const parseLocalDate = (dateStr) => {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d);
};

const weekKey = (dateStr) => {
  const dt = parseLocalDate(dateStr);
  const day = dt.getDay();
  const diff = dt.getDate() - day + (day === 0 ? -6 : 1);
  dt.setDate(diff);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};
const monthKey = (d) => d.slice(0, 7);

const uid = () => Math.random().toString(36).slice(2, 10);

function exportJournalCsv(journal) {
  const headers = ["date", "direction", "entry", "stop", "takeProfit", "pnlPct", "rr", "rationale", "emotions", "mistakes", "lessons"];
  const escape = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = journal.map((t) => headers.map((h) => escape(t[h])).join(","));
  const csv = [headers.join(","), ...rows].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `kltm-journal-${todayStr()}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/* ---------- storage helpers ---------- */

async function loadKey(key, fallback) {
  try {
    const res = await window.storage.get(key);
    return res ? JSON.parse(res.value) : fallback;
  } catch {
    return fallback;
  }
}
async function saveKey(key, value) {
  try {
    await window.storage.set(key, JSON.stringify(value));
  } catch (e) {
    console.error("storage save failed", e);
  }
}

/* ---------- small UI atoms ---------- */

function Section({ eyebrow, title, children, right }) {
  return (
    <div style={{ marginBottom: 28 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 12 }}>
        <div>
          {eyebrow && (
            <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, letterSpacing: "0.14em", color: "#9a8258", textTransform: "uppercase", marginBottom: 4 }}>
              {eyebrow}
            </div>
          )}
          <h2 style={{ margin: 0, fontFamily: "'Fraunces', serif", fontWeight: 600, fontSize: 22, color: "#f0e6d2" }}>{title}</h2>
        </div>
        {right}
      </div>
      {children}
    </div>
  );
}

function Card({ children, style }) {
  return (
    <div
      style={{
        background: "linear-gradient(180deg, #16140f 0%, #120f0b 100%)",
        border: "1px solid #2a2418",
        borderRadius: 6,
        padding: 20,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

function ScreenshotField({ value, onFile, onClear, onAnnotate }) {
  const [dragging, setDragging] = useState(false);
  const inputRef = React.useRef(null);

  return (
    <div>
      <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Chart screenshot</div>
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const file = e.dataTransfer.files?.[0];
          if (file) onFile(file);
        }}
        onPaste={(e) => {
          const item = Array.from(e.clipboardData.items || []).find((i) => i.type.startsWith("image/"));
          if (item) onFile(item.getAsFile());
        }}
        tabIndex={0}
        onClick={() => !value && inputRef.current?.click()}
        style={{
          border: "1.5px dashed " + (dragging ? "#c9a24b" : "#33291a"),
          borderRadius: 6,
          padding: value ? 8 : 20,
          textAlign: "center",
          cursor: value ? "default" : "pointer",
          background: dragging ? "#1c170e" : "#0f0d0a",
        }}
      >
        {value ? (
          <div style={{ position: "relative" }}>
            <img src={value} alt="Trade screenshot" style={{ maxWidth: "100%", maxHeight: 260, borderRadius: 4, display: "block", margin: "0 auto" }} />
            <div style={{ position: "absolute", top: 6, right: 6, display: "flex", gap: 6 }}>
              {onAnnotate && (
                <button
                  onClick={(e) => { e.stopPropagation(); onAnnotate(); }}
                  style={{ background: "#1c170e", border: "1px solid #c9a24b", color: "#c9a24b", fontSize: 11, padding: "3px 8px", borderRadius: 4 }}
                >
                  Annotate
                </button>
              )}
              <button
                onClick={(e) => { e.stopPropagation(); onClear(); }}
                style={{
                  background: "#241611", border: "1px solid #5a2f22", color: "#e8a98a",
                  fontSize: 11, padding: "3px 8px", borderRadius: 4,
                }}
              >
                Remove
              </button>
            </div>
          </div>
        ) : (
          <div style={{ fontSize: 13, color: "#7a6f56" }}>
            Click to browse, drag a file here, or paste (Ctrl+V) a chart screenshot
          </div>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          style={{ display: "none" }}
          onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); }}
        />
      </div>
    </div>
  );
}

function EquityChart({ data }) {
  if (!data.length) return null;
  const w = 640, h = 160, pad = 8;
  const ys = data.map((d) => d.y);
  const minY = Math.min(0, ...ys);
  const maxY = Math.max(0, ...ys);
  const range = maxY - minY || 1;
  const xStep = data.length > 1 ? (w - pad * 2) / (data.length - 1) : 0;
  const toX = (i) => pad + i * xStep;
  const toY = (y) => h - pad - ((y - minY) / range) * (h - pad * 2);
  const zeroY = toY(0);
  const points = data.map((d, i) => `${toX(i)},${toY(d.y)}`).join(" ");
  const last = data[data.length - 1];
  const lastPositive = last.y >= 0;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: "100%", height: "auto", display: "block" }} preserveAspectRatio="none">
      <line x1={pad} y1={zeroY} x2={w - pad} y2={zeroY} stroke="#2a2418" strokeWidth="1" strokeDasharray="4 3" />
      <polyline
        points={points}
        fill="none"
        stroke={lastPositive ? "#8fd47a" : "#e88a8a"}
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {data.map((d, i) => (
        <circle key={i} cx={toX(i)} cy={toY(d.y)} r="2.5" fill={lastPositive ? "#8fd47a" : "#e88a8a"} />
      ))}
    </svg>
  );
}

function WinLossBars({ data }) {
  if (!data.length) return null;
  const barW = 10, gap = 4, h = 90;
  const w = data.length * (barW + gap);
  const mid = h / 2;
  return (
    <svg viewBox={`0 0 ${Math.max(w, 40)} ${h}`} style={{ width: "100%", height: 90, display: "block" }} preserveAspectRatio="xMinYMid meet">
      <line x1={0} y1={mid} x2={w} y2={mid} stroke="#2a2418" strokeWidth="1" />
      {data.map((v, i) => {
        const barH = mid - 6;
        const x = i * (barW + gap);
        const y = v >= 0 ? mid - barH : mid;
        return <rect key={i} x={x} y={y} width={barW} height={barH} fill={v >= 0 ? "#8fd47a" : "#e88a8a"} rx="1.5" />;
      })}
    </svg>
  );
}

function AnnotatableImage({ src, onSave, onCancel }) {
  const canvasRef = React.useRef(null);
  const imgRef = React.useRef(null);
  const [color, setColor] = useState("#e8534a");
  const [drawing, setDrawing] = useState(false);
  const [tool, setTool] = useState("pen"); // pen | arrow | text
  const startPos = React.useRef(null);
  const snapshotRef = React.useRef(null);

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      const canvas = canvasRef.current;
      const maxW = 700;
      const scale = Math.min(1, maxW / img.width);
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      imgRef.current = img;
    };
    img.src = src;
    // eslint-disable-next-line
  }, [src]);

  const getPos = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * canvasRef.current.width,
      y: ((clientY - rect.top) / rect.height) * canvasRef.current.height,
    };
  };

  const handleDown = (e) => {
    const pos = getPos(e);
    if (tool === "text") {
      const text = window.prompt("Annotation text:");
      if (text) {
        const ctx = canvasRef.current.getContext("2d");
        ctx.fillStyle = color;
        ctx.font = "bold 16px sans-serif";
        ctx.fillText(text, pos.x, pos.y);
      }
      return;
    }
    setDrawing(true);
    startPos.current = pos;
    const ctx = canvasRef.current.getContext("2d");
    snapshotRef.current = ctx.getImageData(0, 0, canvasRef.current.width, canvasRef.current.height);
    if (tool === "pen") {
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y);
    }
  };

  const handleMove = (e) => {
    if (!drawing) return;
    const pos = getPos(e);
    const ctx = canvasRef.current.getContext("2d");
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (tool === "pen") {
      ctx.lineTo(pos.x, pos.y);
      ctx.stroke();
    } else if (tool === "arrow") {
      ctx.putImageData(snapshotRef.current, 0, 0);
      drawArrow(ctx, startPos.current, pos, color);
    }
  };

  const handleUp = () => {
    setDrawing(false);
  };

  const drawArrow = (ctx, from, to, strokeColor) => {
    const headLen = 14;
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(to.x, to.y);
    ctx.lineTo(to.x - headLen * Math.cos(angle - Math.PI / 6), to.y - headLen * Math.sin(angle - Math.PI / 6));
    ctx.moveTo(to.x, to.y);
    ctx.lineTo(to.x - headLen * Math.cos(angle + Math.PI / 6), to.y - headLen * Math.sin(angle + Math.PI / 6));
    ctx.stroke();
  };

  const clearAnnotations = () => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    if (imgRef.current) ctx.drawImage(imgRef.current, 0, 0, canvas.width, canvas.height);
  };

  const colors = ["#e8534a", "#c9a24b", "#5fb85f", "#5b9bd5", "#f0e6d2"];

  return (
    <div>
      <div style={{ display: "flex", gap: 8, marginBottom: 10, flexWrap: "wrap", alignItems: "center" }}>
        {["pen", "arrow", "text"].map((tl) => (
          <button
            key={tl}
            onClick={() => setTool(tl)}
            style={{
              background: tool === tl ? "#c9a24b" : "none",
              color: tool === tl ? "#12100b" : "#9a8f74",
              border: "1px solid " + (tool === tl ? "#c9a24b" : "#33291a"),
              fontSize: 12, padding: "6px 12px", borderRadius: 4, textTransform: "capitalize",
            }}
          >
            {tl}
          </button>
        ))}
        <div style={{ width: 1, height: 20, background: "#33291a", margin: "0 4px" }} />
        {colors.map((c) => (
          <button
            key={c}
            onClick={() => setColor(c)}
            style={{
              width: 22, height: 22, borderRadius: "50%", background: c,
              border: color === c ? "2px solid #f0e6d2" : "1px solid #33291a", padding: 0,
            }}
            aria-label={`Color ${c}`}
          />
        ))}
        <button onClick={clearAnnotations} style={{ marginLeft: "auto", background: "none", border: "1px solid #33291a", color: "#9a8f74", fontSize: 12, padding: "6px 12px", borderRadius: 4 }}>
          Clear marks
        </button>
      </div>
      <canvas
        ref={canvasRef}
        onMouseDown={handleDown}
        onMouseMove={handleMove}
        onMouseUp={handleUp}
        onMouseLeave={handleUp}
        onTouchStart={handleDown}
        onTouchMove={handleMove}
        onTouchEnd={handleUp}
        style={{ width: "100%", borderRadius: 4, border: "1px solid #2a2418", touchAction: "none", cursor: tool === "text" ? "text" : "crosshair" }}
      />
      <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
        <button
          onClick={() => onSave(canvasRef.current.toDataURL("image/jpeg", 0.8))}
          style={{ background: "#c9a24b", border: "none", color: "#12100b", fontWeight: 600, fontSize: 13, padding: "8px 16px", borderRadius: 4 }}
        >
          Save annotated screenshot
        </button>
        <button onClick={onCancel} style={{ background: "none", border: "1px solid #33291a", color: "#9a8f74", fontSize: 13, padding: "8px 16px", borderRadius: 4 }}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function PoiForm({ onAdd }) {
  const [form, setForm] = useState({ label: "", type: "demand", price: "", tolerance: "0.5" });
  const submit = () => {
    if (!form.price) return;
    onAdd(form);
    setForm({ label: "", type: "demand", price: "", tolerance: "0.5" });
  };
  return (
    <Card style={{ marginBottom: 16 }}>
      <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr 1fr 0.8fr auto", gap: 8, alignItems: "end" }}>
        <div>
          <div style={{ fontSize: 11, color: "#7a6f56", marginBottom: 4 }}>Label</div>
          <input value={form.label} onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))} placeholder="e.g. H4 demand zone" />
        </div>
        <div>
          <div style={{ fontSize: 11, color: "#7a6f56", marginBottom: 4 }}>Type</div>
          <select value={form.type} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}>
            <option value="demand">Demand</option>
            <option value="supply">Supply</option>
            <option value="poi">POI</option>
            <option value="liquidity">Liquidity</option>
          </select>
        </div>
        <div>
          <div style={{ fontSize: 11, color: "#7a6f56", marginBottom: 4 }}>Price level</div>
          <input type="number" step="0.01" value={form.price} onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))} placeholder="2382.50" />
        </div>
        <div>
          <div style={{ fontSize: 11, color: "#7a6f56", marginBottom: 4 }}>Tolerance ($)</div>
          <input type="number" step="0.1" value={form.tolerance} onChange={(e) => setForm((f) => ({ ...f, tolerance: e.target.value }))} />
        </div>
        <button onClick={submit} style={{ background: "#c9a24b", border: "none", color: "#12100b", fontWeight: 600, fontSize: 12, padding: "8px 12px", borderRadius: 4, height: 36 }}>
          Add
        </button>
      </div>
    </Card>
  );
}

function StatBlock({ label, value, accent }) {
  return (
    <div style={{ flex: 1, minWidth: 110 }}>
      <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, letterSpacing: "0.1em", color: "#7a6f56", textTransform: "uppercase" }}>{label}</div>
      <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 26, fontWeight: 600, color: accent || "#f0e6d2", marginTop: 2 }}>{value}</div>
    </div>
  );
}

/* ---------- main app ---------- */

const TABS = ["Checklist", "Calculator", "Journal", "Backtest", "POI Watch", "Stats", "Strategies", "Rules"];

export default function KLTMApp() {
  const [tab, setTab] = useState("Checklist");
  const [loaded, setLoaded] = useState(false);

  // strategies
  const [strategies, setStrategies] = useState([DEFAULT_STRATEGY]);
  const [activeStrategyId, setActiveStrategyId] = useState(DEFAULT_STRATEGY.id);
  const [strategyDraft, setStrategyDraft] = useState(null);

  // checklist state, scoped per-strategy per-day: { [strategyId]: { [itemId]: bool } }
  // FIX: previously this was a flat { [itemId]: bool } map shared across ALL
  // strategies. Since new strategies cloned the default checklist's item ids
  // ("bias", "swings", etc.) verbatim, checking a box under one strategy
  // silently checked the same-labelled box under every other strategy too.
  const [checkedByStrategy, setCheckedByStrategy] = useState({});

  // account / risk settings
  const [settings, setSettings] = useState({
    balance: 10000,
    riskPct: 1,
    dailyLossCapPct: 2,
    weeklyLossCapPct: 5,
    monthlyLossCapPct: 10,
  });

  // calculator inputs
  const [calc, setCalc] = useState({ entry: "", stop: "", direction: "buy", rewardMultiple: 2 });

  // journal
  const [journal, setJournal] = useState([]);
  const [draft, setDraft] = useState(null); // entry being added/edited
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [filters, setFilters] = useState({ from: "", to: "", direction: "all", strategy: "all" });

  // backtest log
  const [backtests, setBacktests] = useState([]);
  const [backtestDraft, setBacktestDraft] = useState(null);
  const [confirmDeleteBacktestId, setConfirmDeleteBacktestId] = useState(null);

  // POI watchlist
  const [pois, setPois] = useState([]);
  const [currentPrice, setCurrentPrice] = useState("");

  /* ---- load persisted data ---- */
  useEffect(() => {
    (async () => {
      const [c, s, j, strat, activeId, bt, poiList] = await Promise.all([
        loadKey("kltm:checklist:" + todayStr(), {}),
        loadKey("kltm:settings", settings),
        loadKey("kltm:journal", []),
        loadKey("kltm:strategies", [DEFAULT_STRATEGY]),
        loadKey("kltm:activeStrategyId", DEFAULT_STRATEGY.id),
        loadKey("kltm:backtests", []),
        loadKey("kltm:pois", []),
      ]);
      // migrate legacy flat checklist shape { itemId: bool } into the new
      // per-strategy shape if we detect the old format
      const looksLegacyFlat = c && Object.keys(c).length > 0 && typeof Object.values(c)[0] === "boolean";
      setCheckedByStrategy(looksLegacyFlat ? { [activeId || DEFAULT_STRATEGY.id]: c } : (c || {}));
      setSettings(s);
      setJournal(j);
      setStrategies(strat && strat.length ? strat : [DEFAULT_STRATEGY]);
      setActiveStrategyId(activeId);
      setBacktests(bt);
      setPois(poiList);
      setLoaded(true);
    })();
    // eslint-disable-next-line
  }, []);

  useEffect(() => { if (loaded) saveKey("kltm:checklist:" + todayStr(), checkedByStrategy); }, [checkedByStrategy, loaded]);
  useEffect(() => { if (loaded) saveKey("kltm:settings", settings); }, [settings, loaded]);
  useEffect(() => { if (loaded) saveKey("kltm:journal", journal); }, [journal, loaded]);
  useEffect(() => { if (loaded) saveKey("kltm:strategies", strategies); }, [strategies, loaded]);
  useEffect(() => { if (loaded) saveKey("kltm:activeStrategyId", activeStrategyId); }, [activeStrategyId, loaded]);
  useEffect(() => { if (loaded) saveKey("kltm:backtests", backtests); }, [backtests, loaded]);
  useEffect(() => { if (loaded) saveKey("kltm:pois", pois); }, [pois, loaded]);

  const activeStrategy = strategies.find((s) => s.id === activeStrategyId) || strategies[0] || DEFAULT_STRATEGY;
  const activeChecklist = (activeStrategy.checklist && activeStrategy.checklist.length ? activeStrategy.checklist : CHECKLIST_ITEMS);
  const checked = checkedByStrategy[activeStrategyId] || {};
  const setChecked = (updater) => {
    setCheckedByStrategy((prev) => {
      const current = prev[activeStrategyId] || {};
      const next = typeof updater === "function" ? updater(current) : updater;
      return { ...prev, [activeStrategyId]: next };
    });
  };

  /* ---- derived stats ---- */
  const stats = useMemo(() => {
    const today = todayStr();
    const wk = weekKey(today);
    const mo = monthKey(today);

    const todays = journal.filter((t) => t.date === today);
    const weeks = journal.filter((t) => weekKey(t.date) === wk);
    const months = journal.filter((t) => monthKey(t.date) === mo);

    const sum = (arr) => arr.reduce((a, t) => a + (t.pnlPct || 0), 0);
    const wins = journal.filter((t) => (t.pnlPct || 0) > 0).length;
    const losses = journal.filter((t) => (t.pnlPct || 0) < 0).length;
    const closed = wins + losses;
    const winRate = closed ? (100 * wins) / closed : 0;

    // consecutive losses (most recent first)
    let streak = 0;
    for (let i = journal.length - 1; i >= 0; i--) {
      if ((journal[i].pnlPct || 0) < 0) streak++;
      else break;
    }

    const avgRR = (() => {
      const withRR = journal.filter((t) => t.rr);
      if (!withRR.length) return 0;
      return withRR.reduce((a, t) => a + t.rr, 0) / withRR.length;
    })();

    return {
      todayPnlPct: sum(todays),
      weekPnlPct: sum(weeks),
      monthPnlPct: sum(months),
      todayCount: todays.length,
      winRate,
      avgRR,
      lossStreak: streak,
      totalTrades: journal.length,
    };
  }, [journal]);

  const limits = {
    dailyBreached: stats.todayPnlPct <= -settings.dailyLossCapPct,
    weeklyBreached: stats.weekPnlPct <= -settings.weeklyLossCapPct,
    monthlyBreached: stats.monthPnlPct <= -settings.monthlyLossCapPct,
    tradeCapReached: stats.todayCount >= 2,
    lossStreakHit: stats.lossStreak >= 2,
  };

  const blockingReasons = [];
  if (limits.dailyBreached) blockingReasons.push(`Daily loss cap of ${settings.dailyLossCapPct}% reached.`);
  if (limits.weeklyBreached) blockingReasons.push(`Weekly loss cap of ${settings.weeklyLossCapPct}% reached.`);
  if (limits.monthlyBreached) blockingReasons.push(`Monthly loss cap of ${settings.monthlyLossCapPct}% reached.`);
  if (limits.tradeCapReached) blockingReasons.push("Maximum 2 trades for today already taken.");
  if (limits.lossStreakHit) blockingReasons.push("2 consecutive losses — stop trading per plan.");

  // FIX: a strategy with zero checklist items used to satisfy `.every(...)`
  // vacuously and show "setup qualifies" with nothing checked. Now it
  // requires at least one item to exist before it can ever read as qualified.
  const allChecked = activeChecklist.length > 0 && activeChecklist.every((it) => checked[it.id]);

  /* ---- journal filtering ---- */
  const filteredJournal = useMemo(() => {
    return journal.filter((t) => {
      if (filters.direction !== "all" && t.direction !== filters.direction) return false;
      if (filters.strategy !== "all" && t.strategyId !== filters.strategy) return false;
      if (filters.from && t.date < filters.from) return false;
      if (filters.to && t.date > filters.to) return false;
      return true;
    });
  }, [journal, filters]);

  /* ---- equity curve (cumulative % over trade sequence) ---- */
  const equityCurve = useMemo(() => {
    let running = 0;
    return journal.map((t, i) => {
      running += t.pnlPct || 0;
      return { x: i + 1, y: running };
    });
  }, [journal]);

  const winLossSeries = useMemo(() => {
    return journal.map((t) => (t.pnlPct || 0) >= 0 ? 1 : -1);
  }, [journal]);

  /* ---- calculator math ---- */
  const calcResult = useMemo(() => {
    const entry = parseFloat(calc.entry);
    const stop = parseFloat(calc.stop);
    if (!entry || !stop || entry === stop) return null;
    const stopDistance = Math.abs(entry - stop); // in price ($ per oz)
    const pips = stopDistance / 0.1; // 1 pip = $0.10 move on XAUUSD (0.01 lot convention varies; using 0.1 as pip)
    const riskDollar = (settings.balance * settings.riskPct) / 100;
    // $ per pip per 1.00 lot = 10 -> lot size:
    const lots = pips > 0 ? riskDollar / (pips * XAUUSD_PIP_VALUE_PER_LOT) : 0;
    const rewardDistance = stopDistance * calc.rewardMultiple;
    const takeProfit =
      calc.direction === "buy" ? entry + rewardDistance : entry - rewardDistance;
    return {
      stopDistance: stopDistance.toFixed(2),
      pips: pips.toFixed(1),
      riskDollar: riskDollar.toFixed(2),
      lots: lots.toFixed(2),
      takeProfit: takeProfit.toFixed(2),
      rewardDollar: (riskDollar * calc.rewardMultiple).toFixed(2),
    };
  }, [calc, settings]);

  /* ---- journal handlers ---- */
  const startNewEntry = () => {
    setDraft({
      id: uid(),
      date: todayStr(),
      strategyId: activeStrategyId,
      direction: "buy",
      entry: "",
      stop: "",
      takeProfit: "",
      pnlPct: "",
      rr: "",
      rationale: "",
      emotions: "",
      mistakes: "",
      lessons: "",
      screenshot: null,
    });
  };

  const startEntryFromCalculator = () => {
    setDraft({
      id: uid(),
      date: todayStr(),
      strategyId: activeStrategyId,
      direction: calc.direction,
      entry: calc.entry,
      stop: calc.stop,
      takeProfit: calcResult ? calcResult.takeProfit : "",
      pnlPct: "",
      rr: calc.rewardMultiple,
      rationale: "",
      emotions: "",
      mistakes: "",
      lessons: "",
      screenshot: null,
    });
    setTab("Journal");
  };

  const handleImageFile = useCallback((file, setter) => {
    if (!file || !file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => {
      // downscale large images so storage stays well under the 5MB/key limit
      const img = new Image();
      img.onload = () => {
        const maxW = 1000;
        const scale = Math.min(1, maxW / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
        setter(dataUrl);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }, []);

  const saveEntry = () => {
    if (!draft) return;
    const cleaned = {
      ...draft,
      pnlPct: parseFloat(draft.pnlPct) || 0,
      rr: parseFloat(draft.rr) || 0,
    };
    setJournal((prev) => {
      const exists = prev.find((t) => t.id === cleaned.id);
      if (exists) return prev.map((t) => (t.id === cleaned.id ? cleaned : t));
      return [...prev, cleaned];
    });
    setDraft(null);
  };

  const deleteEntry = (id) => {
    setJournal((prev) => prev.filter((t) => t.id !== id));
    setConfirmDeleteId(null);
  };

  /* ---- backtest handlers ---- */
  const startNewBacktest = () => {
    setBacktestDraft({
      id: uid(),
      chartDate: "",
      strategyId: activeStrategyId,
      direction: "buy",
      entry: "",
      stop: "",
      takeProfit: "",
      outcome: "win",
      pnlR: "",
      notes: "",
      screenshot: null,
    });
  };
  const saveBacktest = () => {
    if (!backtestDraft) return;
    const cleaned = { ...backtestDraft, pnlR: parseFloat(backtestDraft.pnlR) || 0 };
    setBacktests((prev) => {
      const exists = prev.find((b) => b.id === cleaned.id);
      if (exists) return prev.map((b) => (b.id === cleaned.id ? cleaned : b));
      return [...prev, cleaned];
    });
    setBacktestDraft(null);
  };
  const deleteBacktest = (id) => {
    setBacktests((prev) => prev.filter((b) => b.id !== id));
    setConfirmDeleteBacktestId(null);
  };

  const backtestStats = useMemo(() => {
    const forStrategy = backtests.filter((b) => b.strategyId === activeStrategyId);
    const wins = forStrategy.filter((b) => b.outcome === "win").length;
    const losses = forStrategy.filter((b) => b.outcome === "loss").length;
    const closed = wins + losses;
    const winRate = closed ? (100 * wins) / closed : 0;
    const totalR = forStrategy.reduce((a, b) => a + (b.pnlR || 0), 0);
    const avgR = forStrategy.length ? totalR / forStrategy.length : 0;
    return { count: forStrategy.length, wins, losses, winRate, totalR, avgR };
  }, [backtests, activeStrategyId]);

  /* ---- POI handlers ---- */
  const addPoi = (poi) => setPois((prev) => [...prev, { ...poi, id: uid(), strategyId: activeStrategyId }]);
  const deletePoi = (id) => setPois((prev) => prev.filter((p) => p.id !== id));

  const poiAlerts = useMemo(() => {
    const price = parseFloat(currentPrice);
    if (!price) return {};
    const result = {};
    pois.forEach((p) => {
      const level = parseFloat(p.price);
      const tolerance = parseFloat(p.tolerance) || 0.5;
      result[p.id] = Math.abs(price - level) <= tolerance;
    });
    return result;
  }, [pois, currentPrice]);

  /* ---- strategy handlers ---- */
  const startNewStrategy = () => {
    setStrategyDraft({
      id: uid(),
      name: "",
      instrument: "",
      notes: "",
      // FIX: give each cloned checklist item a fresh unique id instead of
      // reusing the default's fixed ids ("bias", "swings", ...). Combined
      // with the per-strategy `checkedByStrategy` state above, this fully
      // closes the cross-strategy checkbox bleed.
      checklist: CHECKLIST_ITEMS.map((it) => ({ ...it, id: uid() })),
    });
  };
  const editStrategy = (s) => setStrategyDraft({ ...s, checklist: s.checklist.map((it) => ({ ...it })) });
  const saveStrategy = () => {
    if (!strategyDraft || !strategyDraft.name.trim()) return;
    setStrategies((prev) => {
      const exists = prev.find((s) => s.id === strategyDraft.id);
      if (exists) return prev.map((s) => (s.id === strategyDraft.id ? strategyDraft : s));
      return [...prev, strategyDraft];
    });
    setStrategyDraft(null);
  };
  const deleteStrategy = (id) => {
    if (id === DEFAULT_STRATEGY.id) return;
    setStrategies((prev) => prev.filter((s) => s.id !== id));
    if (activeStrategyId === id) setActiveStrategyId(DEFAULT_STRATEGY.id);
  };
  const addChecklistItem = () => {
    setStrategyDraft((d) => ({ ...d, checklist: [...d.checklist, { id: uid(), label: "" }] }));
  };
  const updateChecklistItem = (idx, label) => {
    setStrategyDraft((d) => {
      const checklist = [...d.checklist];
      checklist[idx] = { ...checklist[idx], label };
      return { ...d, checklist };
    });
  };
  const removeChecklistItem = (idx) => {
    setStrategyDraft((d) => ({ ...d, checklist: d.checklist.filter((_, i) => i !== idx) }));
  };

  const [zoomSrc, setZoomSrc] = useState(null);
  const [annotateTarget, setAnnotateTarget] = useState(null); // { getValue, setValue }

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#0b0a08",
        color: "#e8ddc4",
        fontFamily: "'Inter', -apple-system, sans-serif",
      }}
    >
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Fraunces:wght@400;600;700&family=JetBrains+Mono:wght@400;500;600;700&family=Inter:wght@400;500;600&display=swap');
        * { box-sizing: border-box; }
        input, select, textarea {
          background: #0f0d0a;
          border: 1px solid #33291a;
          color: #f0e6d2;
          border-radius: 4px;
          padding: 8px 10px;
          font-family: 'Inter', sans-serif;
          font-size: 14px;
          width: 100%;
        }
        input:focus, select:focus, textarea:focus {
          outline: 2px solid #c9a24b;
          outline-offset: 1px;
          border-color: #c9a24b;
        }
        button { cursor: pointer; font-family: 'Inter', sans-serif; }
        button:focus-visible, [tabindex]:focus-visible { outline: 2px solid #c9a24b; outline-offset: 2px; }
        ::selection { background: #c9a24b55; }
        @media (prefers-reduced-motion: reduce) { * { transition: none !important; } }
      `}</style>

      {/* header */}
      <div style={{ borderBottom: "1px solid #241f14", padding: "22px 24px 18px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 4,
              background: "linear-gradient(135deg, #d8b45f, #8a6a2c)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: "'Fraunces', serif",
              fontWeight: 700,
              color: "#12100b",
              fontSize: 15,
            }}
          >
            KL
          </div>
          <div>
            <div style={{ fontFamily: "'Fraunces', serif", fontSize: 20, fontWeight: 700, letterSpacing: "0.01em", color: "#f4ecd8" }}>
              KLTM <span style={{ color: "#c9a24b" }}>/</span> {activeStrategy.instrument || "XAUUSD"}
            </div>
            <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, color: "#7a6f56", letterSpacing: "0.12em", textTransform: "uppercase" }}>
              Precision · Discipline · Kirui Lewis Trading Model
            </div>
          </div>
          <select
            value={activeStrategyId}
            onChange={(e) => setActiveStrategyId(e.target.value)}
            style={{ marginLeft: "auto", width: "auto", maxWidth: 220, fontSize: 12, padding: "6px 8px" }}
          >
            {strategies.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          {typeof window !== "undefined" && window.__kltmLogout && (
            <button
              onClick={() => window.confirm("Log out?") && window.__kltmLogout()}
              title={window.__kltmUserEmail || "Log out"}
              style={{
                background: "none", border: "1px solid #33291a", color: "#9a8f74",
                fontSize: 11, padding: "6px 10px", borderRadius: 4, marginLeft: 8,
              }}
            >
              Log out
            </button>
          )}
        </div>

        <div style={{ display: "flex", gap: 4, marginTop: 18, flexWrap: "wrap" }}>
          {TABS.map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              style={{
                background: tab === t ? "#1c170e" : "transparent",
                border: "1px solid " + (tab === t ? "#c9a24b" : "#2a2418"),
                color: tab === t ? "#e8c877" : "#9a8f74",
                padding: "7px 14px",
                borderRadius: 4,
                fontSize: 13,
                fontWeight: 500,
                letterSpacing: "0.02em",
              }}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      <div style={{ maxWidth: 780, margin: "0 auto", padding: "26px 20px 60px" }}>
        {/* risk-limit banner, shown everywhere */}
        {blockingReasons.length > 0 && (
          <div
            style={{
              border: "1px solid #6b3a2a",
              background: "#241611",
              borderRadius: 6,
              padding: "12px 16px",
              marginBottom: 22,
              fontSize: 13,
              color: "#e8a98a",
            }}
          >
            <strong style={{ color: "#f0c4ab" }}>Stop trading today.</strong>
            <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
              {blockingReasons.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          </div>
        )}

        {tab === "Checklist" && (
          <>
            <Section eyebrow={`Before entering any trade · ${activeStrategy.name}`} title="Pre-trade checklist">
              <Card>
                {activeChecklist.length === 0 && (
                  <div style={{ fontSize: 13, color: "#e8a98a", marginBottom: 12 }}>
                    This strategy has no checklist items yet. Add some in the Strategies tab.
                  </div>
                )}
                {activeChecklist.map((it) => (
                  <label
                    key={it.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      padding: "9px 0",
                      borderBottom: "1px solid #201b12",
                      cursor: "pointer",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={!!checked[it.id]}
                      onChange={(e) => setChecked((prev) => ({ ...prev, [it.id]: e.target.checked }))}
                      style={{ width: 16, height: 16, accentColor: "#c9a24b" }}
                    />
                    <span style={{ fontSize: 14, color: checked[it.id] ? "#c9a24b" : "#e8ddc4" }}>{it.label}</span>
                  </label>
                ))}
                <div
                  style={{
                    marginTop: 16,
                    padding: "10px 14px",
                    borderRadius: 4,
                    fontSize: 13,
                    fontWeight: 600,
                    textAlign: "center",
                    background: allChecked ? "#16250f" : "#241611",
                    color: allChecked ? "#8fd47a" : "#e8a98a",
                    border: "1px solid " + (allChecked ? "#2e4a1f" : "#5a2f22"),
                  }}
                >
                  {allChecked ? "All boxes checked — setup qualifies. No confirmation, no trade." : "Not every box is checked. Do not trade."}
                </div>
                <button
                  onClick={() => setChecked({})}
                  style={{ marginTop: 12, background: "none", border: "1px solid #33291a", color: "#9a8f74", fontSize: 12, padding: "6px 12px", borderRadius: 4 }}
                >
                  Reset checklist
                </button>
              </Card>
            </Section>
          </>
        )}

        {tab === "Calculator" && (
          <>
            <Section eyebrow="Risk Management" title="Position size calculator">
              <Card>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 14 }}>
                  <div>
                    <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Account balance ($)</div>
                    <input
                      type="number"
                      value={settings.balance}
                      onChange={(e) => setSettings((s) => ({ ...s, balance: parseFloat(e.target.value) || 0 }))}
                    />
                  </div>
                  <div>
                    <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Risk per trade (%)</div>
                    <input
                      type="number"
                      step="0.1"
                      value={settings.riskPct}
                      onChange={(e) => setSettings((s) => ({ ...s, riskPct: parseFloat(e.target.value) || 0 }))}
                    />
                  </div>
                  <div>
                    <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Direction</div>
                    <select value={calc.direction} onChange={(e) => setCalc((c) => ({ ...c, direction: e.target.value }))}>
                      <option value="buy">Buy</option>
                      <option value="sell">Sell</option>
                    </select>
                  </div>
                  <div>
                    <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Reward multiple (R:R)</div>
                    <input
                      type="number"
                      step="0.5"
                      min="2"
                      value={calc.rewardMultiple}
                      onChange={(e) => setCalc((c) => ({ ...c, rewardMultiple: parseFloat(e.target.value) || 2 }))}
                    />
                  </div>
                  <div>
                    <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Entry price</div>
                    <input
                      type="number"
                      step="0.01"
                      placeholder="e.g. 2385.40"
                      value={calc.entry}
                      onChange={(e) => setCalc((c) => ({ ...c, entry: e.target.value }))}
                    />
                  </div>
                  <div>
                    <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Stop loss price</div>
                    <input
                      type="number"
                      step="0.01"
                      placeholder="e.g. 2382.90"
                      value={calc.stop}
                      onChange={(e) => setCalc((c) => ({ ...c, stop: e.target.value }))}
                    />
                  </div>
                </div>

                {calc.rewardMultiple < 2 && (
                  <div style={{ fontSize: 12, color: "#e8a98a", marginBottom: 10 }}>
                    Plan minimum is 1:2. Never take trades below that.
                  </div>
                )}

                {calcResult ? (
                  <>
                    <div style={{ borderTop: "1px solid #241f14", paddingTop: 14, display: "flex", flexWrap: "wrap", gap: 20 }}>
                      <StatBlock label="Stop distance" value={`$${calcResult.stopDistance}`} />
                      <StatBlock label="Pips" value={calcResult.pips} />
                      <StatBlock label="Risk ($)" value={`$${calcResult.riskDollar}`} accent="#e8a98a" />
                      <StatBlock label="Lot size" value={calcResult.lots} accent="#c9a24b" />
                      <StatBlock label="Take profit" value={calcResult.takeProfit} accent="#8fd47a" />
                      <StatBlock label="Reward ($)" value={`$${calcResult.rewardDollar}`} accent="#8fd47a" />
                    </div>
                    <button
                      onClick={startEntryFromCalculator}
                      style={{ marginTop: 16, background: "#c9a24b", border: "none", color: "#12100b", fontWeight: 600, fontSize: 13, padding: "8px 14px", borderRadius: 4 }}
                    >
                      Log this trade to journal →
                    </button>
                  </>
                ) : (
                  <div style={{ fontSize: 13, color: "#7a6f56" }}>Enter an entry and stop-loss price to calculate lot size.</div>
                )}
                <div style={{ fontSize: 11, color: "#5c5340", marginTop: 14 }}>
                  Assumes standard XAUUSD contract: $10 per pip (0.10 move) per 1.00 lot. Confirm your broker's actual pip value and contract size before sizing real positions.
                </div>
              </Card>
            </Section>

            <Section eyebrow="Plan settings" title="Loss limits">
              <Card>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
                  <div>
                    <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Daily loss cap (%)</div>
                    <input
                      type="number"
                      value={settings.dailyLossCapPct}
                      onChange={(e) => setSettings((s) => ({ ...s, dailyLossCapPct: parseFloat(e.target.value) || 0 }))}
                    />
                  </div>
                  <div>
                    <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Weekly loss cap (%)</div>
                    <input
                      type="number"
                      value={settings.weeklyLossCapPct}
                      onChange={(e) => setSettings((s) => ({ ...s, weeklyLossCapPct: parseFloat(e.target.value) || 0 }))}
                    />
                  </div>
                  <div>
                    <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Monthly loss cap (%)</div>
                    <input
                      type="number"
                      value={settings.monthlyLossCapPct}
                      onChange={(e) => setSettings((s) => ({ ...s, monthlyLossCapPct: parseFloat(e.target.value) || 0 }))}
                    />
                  </div>
                </div>
                <div style={{ fontSize: 11, color: "#5c5340", marginTop: 10 }}>
                  Your plan defined a 2% daily cap. Weekly/monthly caps aren't in the original document — added here as guardrails; adjust freely.
                </div>
              </Card>
            </Section>
          </>
        )}

        {tab === "Journal" && (
          <>
            <Section
              eyebrow="After Trading"
              title="Trade journal"
              right={
                !draft && (
                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      onClick={() => exportJournalCsv(journal)}
                      disabled={journal.length === 0}
                      style={{
                        background: "none", border: "1px solid #33291a",
                        color: journal.length ? "#c9a24b" : "#5c5340",
                        fontSize: 13, padding: "8px 14px", borderRadius: 4,
                        cursor: journal.length ? "pointer" : "not-allowed",
                      }}
                    >
                      Export CSV
                    </button>
                    <button
                      onClick={startNewEntry}
                      style={{ background: "#c9a24b", border: "none", color: "#12100b", fontWeight: 600, fontSize: 13, padding: "8px 14px", borderRadius: 4 }}
                    >
                      + New entry
                    </button>
                  </div>
                )
              }
            >
              {draft && (
                <Card style={{ marginBottom: 18 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 10 }}>
                    <div>
                      <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Date</div>
                      <input type="date" value={draft.date} onChange={(e) => setDraft((d) => ({ ...d, date: e.target.value }))} />
                    </div>
                    <div>
                      <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Direction</div>
                      <select value={draft.direction} onChange={(e) => setDraft((d) => ({ ...d, direction: e.target.value }))}>
                        <option value="buy">Buy</option>
                        <option value="sell">Sell</option>
                      </select>
                    </div>
                    <div>
                      <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Entry</div>
                      <input value={draft.entry} onChange={(e) => setDraft((d) => ({ ...d, entry: e.target.value }))} placeholder="2385.40" />
                    </div>
                    <div>
                      <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Stop loss</div>
                      <input value={draft.stop} onChange={(e) => setDraft((d) => ({ ...d, stop: e.target.value }))} placeholder="2382.90" />
                    </div>
                    <div>
                      <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Take profit</div>
                      <input value={draft.takeProfit} onChange={(e) => setDraft((d) => ({ ...d, takeProfit: e.target.value }))} placeholder="2391.00" />
                    </div>
                    <div>
                      <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Result (% of account, +/-)</div>
                      <input value={draft.pnlPct} onChange={(e) => setDraft((d) => ({ ...d, pnlPct: e.target.value }))} placeholder="e.g. 2 or -1" />
                    </div>
                    <div>
                      <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Risk:Reward achieved</div>
                      <input value={draft.rr} onChange={(e) => setDraft((d) => ({ ...d, rr: e.target.value }))} placeholder="e.g. 2.5" />
                    </div>
                  </div>
                  <div style={{ marginBottom: 10 }}>
                    <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Trade rationale</div>
                    <textarea rows={2} value={draft.rationale} onChange={(e) => setDraft((d) => ({ ...d, rationale: e.target.value }))} />
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 14 }}>
                    <div>
                      <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Emotions</div>
                      <textarea rows={2} value={draft.emotions} onChange={(e) => setDraft((d) => ({ ...d, emotions: e.target.value }))} />
                    </div>
                    <div>
                      <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Mistakes</div>
                      <textarea rows={2} value={draft.mistakes} onChange={(e) => setDraft((d) => ({ ...d, mistakes: e.target.value }))} />
                    </div>
                  </div>
                  <div style={{ marginBottom: 14 }}>
                    <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Lessons learned</div>
                    <textarea rows={2} value={draft.lessons} onChange={(e) => setDraft((d) => ({ ...d, lessons: e.target.value }))} />
                  </div>
                  <div style={{ marginBottom: 14 }}>
                    <ScreenshotField
                      value={draft.screenshot}
                      onFile={(file) => handleImageFile(file, (dataUrl) => setDraft((d) => ({ ...d, screenshot: dataUrl })))}
                      onClear={() => setDraft((d) => ({ ...d, screenshot: null }))}
                      onAnnotate={() => setAnnotateTarget({
                        src: draft.screenshot,
                        onSave: (dataUrl) => { setDraft((d) => ({ ...d, screenshot: dataUrl })); setAnnotateTarget(null); },
                      })}
                    />
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button onClick={saveEntry} style={{ background: "#c9a24b", border: "none", color: "#12100b", fontWeight: 600, fontSize: 13, padding: "8px 16px", borderRadius: 4 }}>
                      Save entry
                    </button>
                    <button onClick={() => setDraft(null)} style={{ background: "none", border: "1px solid #33291a", color: "#9a8f74", fontSize: 13, padding: "8px 16px", borderRadius: 4 }}>
                      Cancel
                    </button>
                  </div>
                </Card>
              )}

              {!draft && journal.length > 0 && (
                <Card style={{ marginBottom: 16, padding: 14 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr auto", gap: 10, alignItems: "end" }}>
                    <div>
                      <div style={{ fontSize: 11, color: "#7a6f56", marginBottom: 4 }}>From</div>
                      <input type="date" value={filters.from} onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value }))} />
                    </div>
                    <div>
                      <div style={{ fontSize: 11, color: "#7a6f56", marginBottom: 4 }}>To</div>
                      <input type="date" value={filters.to} onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value }))} />
                    </div>
                    <div>
                      <div style={{ fontSize: 11, color: "#7a6f56", marginBottom: 4 }}>Direction</div>
                      <select value={filters.direction} onChange={(e) => setFilters((f) => ({ ...f, direction: e.target.value }))}>
                        <option value="all">All</option>
                        <option value="buy">Buy</option>
                        <option value="sell">Sell</option>
                      </select>
                    </div>
                    <div>
                      <div style={{ fontSize: 11, color: "#7a6f56", marginBottom: 4 }}>Strategy</div>
                      <select value={filters.strategy} onChange={(e) => setFilters((f) => ({ ...f, strategy: e.target.value }))}>
                        <option value="all">All</option>
                        {strategies.map((s) => (
                          <option key={s.id} value={s.id}>{s.name}</option>
                        ))}
                      </select>
                    </div>
                    <button
                      onClick={() => setFilters({ from: "", to: "", direction: "all", strategy: "all" })}
                      style={{ background: "none", border: "1px solid #33291a", color: "#9a8f74", fontSize: 12, padding: "8px 12px", borderRadius: 4, height: 36 }}
                    >
                      Clear
                    </button>
                  </div>
                  <div style={{ fontSize: 11, color: "#5c5340", marginTop: 8 }}>
                    Showing {filteredJournal.length} of {journal.length} trades
                  </div>
                </Card>
              )}

              {journal.length === 0 && !draft && (
                <Card>
                  <div style={{ color: "#7a6f56", fontSize: 13 }}>No trades logged yet. Every trade gets a journal entry: entry, stop, take profit, screenshot, rationale, emotions, mistakes, lessons.</div>
                </Card>
              )}

              {journal.length > 0 && filteredJournal.length === 0 && !draft && (
                <Card>
                  <div style={{ color: "#7a6f56", fontSize: 13 }}>No trades match these filters.</div>
                </Card>
              )}

              {[...filteredJournal].reverse().map((t) => (
                <Card key={t.id} style={{ marginBottom: 12 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                    <div>
                      <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 12, color: "#9a8f74" }}>{t.date}</div>
                      <div style={{ fontSize: 15, fontWeight: 600, color: t.direction === "buy" ? "#8fd47a" : "#e88a8a", textTransform: "uppercase" }}>
                        {t.direction} · {t.entry} → SL {t.stop} / TP {t.takeProfit}
                      </div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 18, fontWeight: 700, color: t.pnlPct >= 0 ? "#8fd47a" : "#e88a8a" }}>
                        {t.pnlPct >= 0 ? "+" : ""}
                        {t.pnlPct}%
                      </div>
                      <div style={{ fontSize: 11, color: "#7a6f56" }}>R:R {t.rr || "—"}</div>
                    </div>
                  </div>
                  {t.rationale && <div style={{ fontSize: 13, marginTop: 8, color: "#c9bfa4" }}><strong style={{ color: "#9a8f74" }}>Rationale: </strong>{t.rationale}</div>}
                  {t.mistakes && <div style={{ fontSize: 13, marginTop: 4, color: "#c9bfa4" }}><strong style={{ color: "#9a8f74" }}>Mistakes: </strong>{t.mistakes}</div>}
                  {t.lessons && <div style={{ fontSize: 13, marginTop: 4, color: "#c9bfa4" }}><strong style={{ color: "#9a8f74" }}>Lessons: </strong>{t.lessons}</div>}
                  {t.screenshot && (
                    <img
                      src={t.screenshot}
                      alt="Trade screenshot"
                      onClick={() => setZoomSrc(t.screenshot)}
                      style={{ marginTop: 10, maxHeight: 140, borderRadius: 4, cursor: "zoom-in", border: "1px solid #2a2418", display: "block" }}
                    />
                  )}
                  <div style={{ marginTop: 10, display: "flex", gap: 8, alignItems: "center" }}>
                    <button onClick={() => setDraft(t)} style={{ background: "none", border: "1px solid #33291a", color: "#9a8f74", fontSize: 11, padding: "5px 10px", borderRadius: 4 }}>Edit</button>
                    {confirmDeleteId === t.id ? (
                      <>
                        <span style={{ fontSize: 11, color: "#e8a98a" }}>Delete this entry permanently?</span>
                        <button onClick={() => deleteEntry(t.id)} style={{ background: "#5a2f22", border: "1px solid #5a2f22", color: "#f0c4ab", fontSize: 11, padding: "5px 10px", borderRadius: 4 }}>Yes, delete</button>
                        <button onClick={() => setConfirmDeleteId(null)} style={{ background: "none", border: "1px solid #33291a", color: "#9a8f74", fontSize: 11, padding: "5px 10px", borderRadius: 4 }}>Cancel</button>
                      </>
                    ) : (
                      <button onClick={() => setConfirmDeleteId(t.id)} style={{ background: "none", border: "1px solid #5a2f22", color: "#e8a98a", fontSize: 11, padding: "5px 10px", borderRadius: 4 }}>Delete</button>
                    )}
                  </div>
                </Card>
              ))}
            </Section>
          </>
        )}

        {tab === "Backtest" && (
          <Section
            eyebrow={`Manual replay · ${activeStrategy.name}`}
            title="Backtest log"
            right={
              !backtestDraft && (
                <button onClick={startNewBacktest} style={{ background: "#c9a24b", border: "none", color: "#12100b", fontWeight: 600, fontSize: 13, padding: "8px 14px", borderRadius: 4 }}>
                  + New backtest
                </button>
              )
            }
          >
            <Card style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 12, color: "#9a8f74", lineHeight: 1.7 }}>
                No historical price feed is available here — this app can't fetch or simulate real past XAUUSD data. Use this log to record hypothetical trades <em>while you manually replay old charts yourself</em> (e.g. scrolling back on TradingView/MT5), to test whether the KLTM rules would have caught good setups. Results reflect your own chart reading, not verified market data.
              </div>
            </Card>

            {backtestDraft && (
              <Card style={{ marginBottom: 16 }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 10 }}>
                  <div>
                    <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Chart date being replayed</div>
                    <input type="date" value={backtestDraft.chartDate} onChange={(e) => setBacktestDraft((d) => ({ ...d, chartDate: e.target.value }))} />
                  </div>
                  <div>
                    <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Direction</div>
                    <select value={backtestDraft.direction} onChange={(e) => setBacktestDraft((d) => ({ ...d, direction: e.target.value }))}>
                      <option value="buy">Buy</option>
                      <option value="sell">Sell</option>
                    </select>
                  </div>
                  <div>
                    <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Entry</div>
                    <input value={backtestDraft.entry} onChange={(e) => setBacktestDraft((d) => ({ ...d, entry: e.target.value }))} placeholder="2385.40" />
                  </div>
                  <div>
                    <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Stop loss</div>
                    <input value={backtestDraft.stop} onChange={(e) => setBacktestDraft((d) => ({ ...d, stop: e.target.value }))} placeholder="2382.90" />
                  </div>
                  <div>
                    <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Take profit</div>
                    <input value={backtestDraft.takeProfit} onChange={(e) => setBacktestDraft((d) => ({ ...d, takeProfit: e.target.value }))} placeholder="2391.00" />
                  </div>
                  <div>
                    <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Outcome</div>
                    <select value={backtestDraft.outcome} onChange={(e) => setBacktestDraft((d) => ({ ...d, outcome: e.target.value }))}>
                      <option value="win">Win</option>
                      <option value="loss">Loss</option>
                      <option value="breakeven">Breakeven</option>
                    </select>
                  </div>
                  <div>
                    <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Result (R multiple, +/-)</div>
                    <input value={backtestDraft.pnlR} onChange={(e) => setBacktestDraft((d) => ({ ...d, pnlR: e.target.value }))} placeholder="e.g. 2 or -1" />
                  </div>
                </div>
                <div style={{ marginBottom: 14 }}>
                  <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Notes — did it pass the checklist?</div>
                  <textarea rows={2} value={backtestDraft.notes} onChange={(e) => setBacktestDraft((d) => ({ ...d, notes: e.target.value }))} />
                </div>
                <div style={{ marginBottom: 14 }}>
                  <ScreenshotField
                    value={backtestDraft.screenshot}
                    onFile={(file) => handleImageFile(file, (dataUrl) => setBacktestDraft((d) => ({ ...d, screenshot: dataUrl })))}
                    onClear={() => setBacktestDraft((d) => ({ ...d, screenshot: null }))}
                    onAnnotate={() => setAnnotateTarget({
                      src: backtestDraft.screenshot,
                      onSave: (dataUrl) => { setBacktestDraft((d) => ({ ...d, screenshot: dataUrl })); setAnnotateTarget(null); },
                    })}
                  />
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button onClick={saveBacktest} style={{ background: "#c9a24b", border: "none", color: "#12100b", fontWeight: 600, fontSize: 13, padding: "8px 16px", borderRadius: 4 }}>Save backtest</button>
                  <button onClick={() => setBacktestDraft(null)} style={{ background: "none", border: "1px solid #33291a", color: "#9a8f74", fontSize: 13, padding: "8px 16px", borderRadius: 4 }}>Cancel</button>
                </div>
              </Card>
            )}

            {backtestStats.count > 0 && (
              <Card style={{ marginBottom: 16 }}>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 24 }}>
                  <StatBlock label="Replayed setups" value={backtestStats.count} />
                  <StatBlock label="Win rate" value={`${backtestStats.winRate.toFixed(0)}%`} accent={backtestStats.winRate >= 50 ? "#8fd47a" : "#e8a98a"} />
                  <StatBlock label="Total R" value={backtestStats.totalR.toFixed(1)} accent={backtestStats.totalR >= 0 ? "#8fd47a" : "#e88a8a"} />
                  <StatBlock label="Avg R" value={backtestStats.avgR.toFixed(2)} />
                </div>
              </Card>
            )}

            {backtests.filter((b) => b.strategyId === activeStrategyId).length === 0 && !backtestDraft && (
              <Card><div style={{ color: "#7a6f56", fontSize: 13 }}>No backtests logged for this strategy yet. Replay an old chart and record what the rules would have told you to do.</div></Card>
            )}

            {[...backtests].filter((b) => b.strategyId === activeStrategyId).reverse().map((b) => (
              <Card key={b.id} style={{ marginBottom: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <div>
                    <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 12, color: "#9a8f74" }}>{b.chartDate || "undated"}</div>
                    <div style={{ fontSize: 15, fontWeight: 600, color: b.direction === "buy" ? "#8fd47a" : "#e88a8a", textTransform: "uppercase" }}>
                      {b.direction} · {b.entry} → SL {b.stop} / TP {b.takeProfit}
                    </div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 16, fontWeight: 700, color: b.outcome === "win" ? "#8fd47a" : b.outcome === "loss" ? "#e88a8a" : "#c9a24b", textTransform: "capitalize" }}>
                      {b.outcome}
                    </div>
                    <div style={{ fontSize: 11, color: "#7a6f56" }}>{b.pnlR >= 0 ? "+" : ""}{b.pnlR}R</div>
                  </div>
                </div>
                {b.notes && <div style={{ fontSize: 13, marginTop: 8, color: "#c9bfa4" }}>{b.notes}</div>}
                {b.screenshot && (
                  <img src={b.screenshot} alt="Backtest chart" onClick={() => setZoomSrc(b.screenshot)} style={{ marginTop: 10, maxHeight: 140, borderRadius: 4, cursor: "zoom-in", border: "1px solid #2a2418", display: "block" }} />
                )}
                <div style={{ marginTop: 10, display: "flex", gap: 8, alignItems: "center" }}>
                  <button onClick={() => setBacktestDraft(b)} style={{ background: "none", border: "1px solid #33291a", color: "#9a8f74", fontSize: 11, padding: "5px 10px", borderRadius: 4 }}>Edit</button>
                  {confirmDeleteBacktestId === b.id ? (
                    <>
                      <span style={{ fontSize: 11, color: "#e8a98a" }}>Delete permanently?</span>
                      <button onClick={() => deleteBacktest(b.id)} style={{ background: "#5a2f22", border: "1px solid #5a2f22", color: "#f0c4ab", fontSize: 11, padding: "5px 10px", borderRadius: 4 }}>Yes, delete</button>
                      <button onClick={() => setConfirmDeleteBacktestId(null)} style={{ background: "none", border: "1px solid #33291a", color: "#9a8f74", fontSize: 11, padding: "5px 10px", borderRadius: 4 }}>Cancel</button>
                    </>
                  ) : (
                    <button onClick={() => setConfirmDeleteBacktestId(b.id)} style={{ background: "none", border: "1px solid #5a2f22", color: "#e8a98a", fontSize: 11, padding: "5px 10px", borderRadius: 4 }}>Delete</button>
                  )}
                </div>
              </Card>
            ))}
          </Section>
        )}

        {tab === "POI Watch" && (
          <Section eyebrow={activeStrategy.name} title="POI watchlist">
            <Card style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 12, color: "#9a8f74", lineHeight: 1.7, marginBottom: 12 }}>
                No live price feed is connected — enter the current XAUUSD price yourself (from MT5/TradingView) to check it against your saved levels.
              </div>
              <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Current price</div>
              <input
                type="number"
                step="0.01"
                placeholder="e.g. 2387.10"
                value={currentPrice}
                onChange={(e) => setCurrentPrice(e.target.value)}
                style={{ maxWidth: 200 }}
              />
            </Card>

            <PoiForm onAdd={addPoi} />

            {pois.filter((p) => p.strategyId === activeStrategyId).length === 0 && (
              <Card><div style={{ color: "#7a6f56", fontSize: 13 }}>No POIs saved yet. Add a level above to watch it.</div></Card>
            )}

            {pois.filter((p) => p.strategyId === activeStrategyId).map((p) => {
              const hit = poiAlerts[p.id];
              return (
                <Card key={p.id} style={{ marginBottom: 10, borderColor: hit ? "#c9a24b" : "#2a2418", background: hit ? "linear-gradient(180deg, #221c0f, #16140f)" : undefined }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <div style={{ fontSize: 15, fontWeight: 600, color: "#f0e6d2" }}>
                        {p.label || "Untitled POI"} <span style={{ color: "#7a6f56", fontWeight: 400 }}>({p.type})</span>
                      </div>
                      <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 13, color: "#c9a24b" }}>{p.price} ± {p.tolerance || 0.5}</div>
                    </div>
                    <button onClick={() => deletePoi(p.id)} style={{ background: "none", border: "1px solid #5a2f22", color: "#e8a98a", fontSize: 11, padding: "5px 10px", borderRadius: 4 }}>Remove</button>
                  </div>
                  {hit && (
                    <div style={{ marginTop: 10, fontSize: 12, fontWeight: 600, color: "#e8c877" }}>
                      Price is within range — check the setup against your checklist before entering.
                    </div>
                  )}
                </Card>
              );
            })}
          </Section>
        )}

        {tab === "Stats" && (
          <Section eyebrow="Weekly review every weekend" title="Performance">
            <Card style={{ marginBottom: 16 }}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 24, marginBottom: 20 }}>
                <StatBlock label="Today" value={`${stats.todayPnlPct >= 0 ? "+" : ""}${stats.todayPnlPct.toFixed(1)}%`} accent={stats.todayPnlPct >= 0 ? "#8fd47a" : "#e88a8a"} />
                <StatBlock label="This week" value={`${stats.weekPnlPct >= 0 ? "+" : ""}${stats.weekPnlPct.toFixed(1)}%`} accent={stats.weekPnlPct >= 0 ? "#8fd47a" : "#e88a8a"} />
                <StatBlock label="This month" value={`${stats.monthPnlPct >= 0 ? "+" : ""}${stats.monthPnlPct.toFixed(1)}%`} accent={stats.monthPnlPct >= 0 ? "#8fd47a" : "#e88a8a"} />
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 24 }}>
                <StatBlock label="Win rate" value={`${stats.winRate.toFixed(0)}%`} accent={stats.winRate >= 50 ? "#8fd47a" : "#e8a98a"} />
                <StatBlock label="Avg R:R" value={stats.avgRR.toFixed(2)} accent={stats.avgRR >= 2 ? "#8fd47a" : "#e8a98a"} />
                <StatBlock label="Total trades" value={stats.totalTrades} />
                <StatBlock label="Loss streak" value={stats.lossStreak} accent={stats.lossStreak >= 2 ? "#e88a8a" : "#f0e6d2"} />
              </div>
            </Card>

            {journal.length > 0 && (
              <Card style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 12, color: "#7a6f56", marginBottom: 12, textTransform: "uppercase", letterSpacing: "0.08em" }}>Equity curve (cumulative %)</div>
                <EquityChart data={equityCurve} />
              </Card>
            )}

            {journal.length > 0 && (
              <Card style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 12, color: "#7a6f56", marginBottom: 12, textTransform: "uppercase", letterSpacing: "0.08em" }}>Win / loss by trade</div>
                <WinLossBars data={winLossSeries} />
              </Card>
            )}

            <Card>
              <div style={{ fontSize: 12, color: "#7a6f56", marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.08em" }}>Targets from the plan</div>
              <div style={{ fontSize: 13, lineHeight: 1.9, color: "#c9bfa4" }}>
                Win rate target 50–60% or higher · Average R:R target 1:2 or better · Max 2 trades/day · Improve based on journal data, not emotions.
              </div>
            </Card>
          </Section>
        )}

        {tab === "Strategies" && (
          <Section
            eyebrow="Multi-strategy"
            title="Strategies"
            right={
              !strategyDraft && (
                <button onClick={startNewStrategy} style={{ background: "#c9a24b", border: "none", color: "#12100b", fontWeight: 600, fontSize: 13, padding: "8px 14px", borderRadius: 4 }}>
                  + New strategy
                </button>
              )
            }
          >
            {strategyDraft && (
              <Card style={{ marginBottom: 16 }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 10 }}>
                  <div>
                    <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Strategy name</div>
                    <input value={strategyDraft.name} onChange={(e) => setStrategyDraft((d) => ({ ...d, name: e.target.value }))} placeholder="e.g. London Breakout" />
                  </div>
                  <div>
                    <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Instrument</div>
                    <input value={strategyDraft.instrument} onChange={(e) => setStrategyDraft((d) => ({ ...d, instrument: e.target.value }))} placeholder="e.g. XAUUSD, EURUSD" />
                  </div>
                </div>
                <div style={{ marginBottom: 14 }}>
                  <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 4 }}>Notes</div>
                  <textarea rows={2} value={strategyDraft.notes} onChange={(e) => setStrategyDraft((d) => ({ ...d, notes: e.target.value }))} />
                </div>
                <div style={{ fontSize: 12, color: "#9a8f74", marginBottom: 6 }}>Pre-trade checklist items</div>
                {strategyDraft.checklist.map((it, idx) => (
                  <div key={it.id} style={{ display: "flex", gap: 8, marginBottom: 6 }}>
                    <input value={it.label} onChange={(e) => updateChecklistItem(idx, e.target.value)} placeholder="Checklist item" />
                    <button onClick={() => removeChecklistItem(idx)} style={{ background: "none", border: "1px solid #5a2f22", color: "#e8a98a", fontSize: 12, padding: "0 12px", borderRadius: 4 }}>×</button>
                  </div>
                ))}
                <button onClick={addChecklistItem} style={{ background: "none", border: "1px solid #33291a", color: "#9a8f74", fontSize: 12, padding: "6px 12px", borderRadius: 4, marginBottom: 16 }}>
                  + Add checklist item
                </button>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    onClick={saveStrategy}
                    disabled={!strategyDraft.name.trim()}
                    style={{ background: strategyDraft.name.trim() ? "#c9a24b" : "#3a331f", border: "none", color: strategyDraft.name.trim() ? "#12100b" : "#7a6f56", fontWeight: 600, fontSize: 13, padding: "8px 16px", borderRadius: 4, cursor: strategyDraft.name.trim() ? "pointer" : "not-allowed" }}
                  >
                    Save strategy
                  </button>
                  <button onClick={() => setStrategyDraft(null)} style={{ background: "none", border: "1px solid #33291a", color: "#9a8f74", fontSize: 13, padding: "8px 16px", borderRadius: 4 }}>Cancel</button>
                </div>
              </Card>
            )}

            {strategies.map((s) => (
              <Card key={s.id} style={{ marginBottom: 12, borderColor: s.id === activeStrategyId ? "#c9a24b55" : "#2a2418" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div>
                    <div style={{ fontSize: 16, fontWeight: 600, color: "#f0e6d2" }}>
                      {s.name} {s.id === activeStrategyId && <span style={{ fontSize: 11, color: "#c9a24b", fontWeight: 500 }}>· active</span>}
                    </div>
                    <div style={{ fontSize: 12, color: "#9a8f74", marginTop: 2 }}>{s.instrument || "No instrument set"} · {s.checklist.length} checklist items</div>
                    {s.notes && <div style={{ fontSize: 13, color: "#c9bfa4", marginTop: 6 }}>{s.notes}</div>}
                  </div>
                </div>
                <div style={{ marginTop: 12, display: "flex", gap: 8 }}>
                  {s.id !== activeStrategyId && (
                    <button onClick={() => setActiveStrategyId(s.id)} style={{ background: "none", border: "1px solid #c9a24b", color: "#c9a24b", fontSize: 11, padding: "5px 10px", borderRadius: 4 }}>Set active</button>
                  )}
                  <button onClick={() => editStrategy(s)} style={{ background: "none", border: "1px solid #33291a", color: "#9a8f74", fontSize: 11, padding: "5px 10px", borderRadius: 4 }}>Edit</button>
                  {s.id !== DEFAULT_STRATEGY.id && (
                    <button onClick={() => deleteStrategy(s.id)} style={{ background: "none", border: "1px solid #5a2f22", color: "#e8a98a", fontSize: 11, padding: "5px 10px", borderRadius: 4 }}>Delete</button>
                  )}
                </div>
              </Card>
            ))}
          </Section>
        )}

        {tab === "Rules" && (
          <>
            <Section eyebrow="Section 9" title="Trading rules">
              <Card>
                {RULES.map((r, i) => (
                  <div key={i} style={{ display: "flex", gap: 10, padding: "6px 0", fontSize: 14, color: "#e8ddc4" }}>
                    <span style={{ color: "#c9a24b" }}>—</span> {r}
                  </div>
                ))}
              </Card>
            </Section>
            <Section eyebrow="Section 10" title="Trading psychology">
              <Card>
                <div style={{ fontSize: 14, lineHeight: 2, color: "#e8ddc4" }}>
                  Think like a risk manager. Stay disciplined. Ignore fear and greed. Trust your trading plan. Focus on execution, not profits. Consistency beats excitement.
                </div>
              </Card>
            </Section>
            <Section eyebrow="Motto" title="">
              <Card style={{ borderColor: "#c9a24b55" }}>
                <div style={{ fontFamily: "'Fraunces', serif", fontStyle: "italic", fontSize: 18, color: "#e8c877", lineHeight: 1.5 }}>
                  "{MOTTO}"
                </div>
              </Card>
            </Section>
          </>
        )}
      </div>

      {zoomSrc && (
        <div
          onClick={() => setZoomSrc(null)}
          style={{
            position: "fixed", inset: 0, background: "#000000d9",
            display: "flex", alignItems: "center", justifyContent: "center",
            padding: 24, cursor: "zoom-out", zIndex: 50,
          }}
        >
          <img src={zoomSrc} alt="Trade screenshot enlarged" style={{ maxWidth: "100%", maxHeight: "100%", borderRadius: 6, border: "1px solid #33291a" }} />
        </div>
      )}

      {annotateTarget && (
        <div
          style={{
            position: "fixed", inset: 0, background: "#000000ea",
            display: "flex", alignItems: "center", justifyContent: "center",
            padding: 20, zIndex: 60, overflow: "auto",
          }}
        >
          <div style={{ background: "#12100b", border: "1px solid #33291a", borderRadius: 8, padding: 20, maxWidth: 760, width: "100%" }}>
            <div style={{ fontFamily: "'Fraunces', serif", fontSize: 16, color: "#f0e6d2", marginBottom: 12 }}>Annotate screenshot</div>
            <AnnotatableImage
              src={annotateTarget.src}
              onSave={annotateTarget.onSave}
              onCancel={() => setAnnotateTarget(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
}

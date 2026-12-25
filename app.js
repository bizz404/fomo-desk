/* Kalshi BTC Desk PWA — preserves existing Upstash localStorage / hash auth (#b, #d, #t). */
(function () {
  "use strict";

  const POLL_MS = 8000;

  // ---------- Preserve exact Upstash hash -> localStorage auth ----------
  function isStandalone() {
    return window.navigator.standalone === true
      || (window.matchMedia && (window.matchMedia("(display-mode: standalone)").matches
        || window.matchMedia("(display-mode: fullscreen)").matches));
  }
  function parseDeskLink(raw) {
    const s = String(raw || "").trim();
    if (!s) return null;
    const i = s.indexOf("#");
    const hash = (i >= 0 ? s.slice(i + 1) : s).replace(/^#/, "");
    if (!hash || hash.indexOf("=") < 0) return null;
    const p = new URLSearchParams(hash);
    const d = p.get("d"), b = p.get("b"), t = p.get("t");
    if (!d && !b && !t) return null;
    return { d: d || "", b: (b || "").replace(/\/+$/, ""), t: t || "" };
  }
  function saveDeskLink(got) {
    if (!got) return false;
    if (got.d) localStorage.setItem("desk_data_path", got.d);
    if (got.b) localStorage.setItem("desk_data_base", got.b);
    if (got.t) localStorage.setItem("desk_read_token", got.t);
    return !!(localStorage.getItem("desk_data_base") && localStorage.getItem("desk_read_token"));
  }

  const hp = new URLSearchParams(location.hash.replace(/^#/, ""));
  saveDeskLink(parseDeskLink(location.hash));
  const DEMO = hp.get("demo");
  if (isStandalone() && (hp.get("d") || hp.get("b") || hp.get("t"))) {
    hp.delete("d"); hp.delete("b"); hp.delete("t");
    history.replaceState(null, "", location.pathname + location.search + (hp.toString() ? "#" + hp : ""));
  }

  function getCreds() {
    return {
      dataPath: localStorage.getItem("desk_data_path") || "",
      base: (localStorage.getItem("desk_data_base") || "").replace(/\/+$/, ""),
      token: localStorage.getItem("desk_read_token") || "",
    };
  }

  const S = { data: null, err: null, lastOk: 0, loading: true };
  // v19: asset switcher (BTC default). BTC keeps reading the exact existing BTC keys.
  const ASSETS = [["btc", "BTC"], ["sol", "SOL"], ["gold", "Gold"], ["silver", "Silver"]];
  let ASSET = "btc";
  try { const a = localStorage.getItem("kalshi_asset_tab"); if (ASSETS.some((x) => x[0] === a)) ASSET = a; } catch (e) {}
  S.multi = {};
  S.multiErr = {};

  // ---------- Helpers ----------
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const usd = (v, d = 2) => (v == null || isNaN(v) ? "—" : (v < 0 ? "-$" : "$") + Math.abs(+v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }));
  const signedUsd = (v, d = 2) => (v == null || isNaN(v) ? "—" : (v >= 0 ? "+$" : "-$") + Math.abs(+v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }));
  const fmtC = (v) => (v == null || isNaN(v) ? "—" : Number(v).toFixed(0) + "¢");
  const fmtAge = (min) => {
    if (min == null || isNaN(min)) return "";
    if (min < 60) return Math.round(min) + "m ago";
    const h = Math.round(min / 60);
    return h < 48 ? h + "h ago" : Math.round(h / 24) + "d ago";
  };
  const fmtCountdown = (closeTs) => {
    if (!closeTs) return "—";
    const rem = Math.max(0, Math.floor(closeTs - Date.now() / 1000));
    const m = Math.floor(rem / 60);
    const s = rem % 60;
    return m + ":" + String(s).padStart(2, "0");
  };

  // ---------- Demo Payload (only behind #demo=1) ----------
  function demoData() {
    const now = Math.floor(Date.now() / 1000);
    return {
      version: 2,
      ts: now,
      spot: { price: 47210.5, vwap_60m: 47150.2 },
      kalshi: {
        ok: true, ticker: "KXBTC15M-DEMO-00", strike: 47150.0,
        close_ts: now + 485, yes_bid_c: 64, yes_ask_c: 66, yes_mid_c: 65,
        no_bid_c: 34, no_ask_c: 36, no_mid_c: 35, kalshi_url: "https://kalshi.com/markets/kxbtc15m"
      },
      signal: {
        direction: "UP", confidence_pct: 78, grade: "A",
        model_up_prob: 74.2, model_down_prob: 25.8, market_up_prob: 65.0,
        maker_edge_c: 9.2, taker_edge_c: 6.6, strike_diff_usd: 60.5, z_strike: 0.72,
        mtf_summary: "3/4 UP",
        factors: [
          { name: "Strike", val: "+$61 (+0.7σ)", bias: "UP" },
          { name: "MTF", val: "3/4 UP", bias: "UP" },
          { name: "Flow", val: "63% Buy", bias: "UP" },
          { name: "Mom 5m", val: "+$44", bias: "UP" },
          { name: "VWAP", val: "+$60", bias: "UP" },
          { name: "News", val: "BULLISH", bias: "UP" },
        ]
      },
      mtf: [
        { tf: "5m", dir: "UP", chg_pct: 0.14 },
        { tf: "15m", dir: "UP", chg_pct: 0.28 },
        { tf: "1h", dir: "UP", chg_pct: 0.62 },
        { tf: "4h", dir: "FLAT", chg_pct: 0.05 },
      ],
      news: {
        bias: "BULLISH", fresh_catalyst: false,
        headlines: [
          { source: "Cointelegraph", title: "Demo headline: Bitcoin holds above key support as ETF inflows climb", age_min: 18, tag: "BULLISH", link: "#" }
        ]
      },
      accuracy: { wins: 7, losses: 3, total_graded: 10, win_rate_pct: 70.0, recent: [] },
      perps: { available: true, starting_balance: 20, equity: 21.85, total_pnl: 1.85, today_pnl: 1.85, leverage: 5, position: null, recent_trades: [] }
    };
  }

  // ---------- Fetch from Upstash ----------
  async function upstashGet(base, token, key) {
    const u = base + "/get/" + encodeURIComponent(key);
    const r = await fetch(u, {
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      headers: { Authorization: "Bearer " + token }
    });
    if (!r.ok) throw new Error("Upstash HTTP " + r.status);
    const body = await r.json();
    if (body.result == null) return null;
    return typeof body.result === "string" ? JSON.parse(body.result) : body.result;
  }

  async function poll() {
    if (DEMO) {
      $("#demo-banner").hidden = false;
      S.data = demoData();
      S.err = null;
      S.lastOk = Date.now();
      S.loading = false;
      render();
      return;
    }
    const { dataPath, base, token } = getCreds();
    if (!base || !token) {
      S.err = "Not connected to Upstash yet. Tap ⚙ to paste your setup link.";
      S.loading = false;
      render();
      return;
    }
    try {
      let d = null;
      if (dataPath) {
        d = await upstashGet(base, token, "desk:" + dataPath + ":kalshi_btc");
      }
      if (!d) {
        d = await upstashGet(base, token, "kalshi:btc:state");
      }
      if (!d) throw new Error("Waiting for first engine snapshot...");
      S.data = d;
      if (ASSET !== "btc") await fetchAsset(ASSET, dataPath, base, token);
      S.err = null;
      S.lastOk = Date.now();
    } catch (e) {
      S.err = String(e.message || e);
    }
    S.loading = false;
    render();
  }

  async function fetchAsset(asset, dataPath, base, token) {
    try {
      let d = null;
      if (dataPath) d = await upstashGet(base, token, "desk:" + dataPath + ":kalshi_" + asset);
      if (!d) d = await upstashGet(base, token, "kalshi:" + asset + ":state");
      if (d) { S.multi[asset] = d; S.multiErr[asset] = null; }
      else S.multiErr[asset] = "Waiting for the " + asset.toUpperCase() + " runner's first snapshot...";
    } catch (e) {
      S.multiErr[asset] = String(e.message || e);
    }
  }

  function switcherHtml() {
    return '<div class="asset-switch" role="tablist" aria-label="Asset">' + ASSETS.map(([id, label]) =>
      `<button type="button" role="tab" class="asset-pill${ASSET === id ? " active" : ""}" data-asset="${id}" aria-selected="${ASSET === id}">${label}</button>`
    ).join("") + "</div>";
  }

  document.addEventListener("click", (e) => {
    const b = e.target && e.target.closest ? e.target.closest(".asset-pill") : null;
    if (!b) return;
    const a = b.getAttribute("data-asset");
    if (!ASSETS.some((x) => x[0] === a) || a === ASSET) return;
    ASSET = a;
    try { localStorage.setItem("kalshi_asset_tab", a); } catch (err) {}
    render();
    if (a !== "btc" && !DEMO) {
      const { dataPath, base, token } = getCreds();
      if (base && token) fetchAsset(a, dataPath, base, token).then(render);
    }
  });

  // ---------- Normalize Perps state defensively ----------
  function normPerps(p) {
    if (!p || p.available === false) return { available: false, status: (p && p.status) || "waiting for perp runner" };
    const startBal = Number(p.starting_balance ?? p.start_balance ?? p.initial_balance ?? 20);
    const equity = Number(p.equity ?? p.current_equity ?? p.balance ?? startBal);
    const totalPnl = Number(p.total_pnl ?? p.pnl ?? (equity - startBal));
    const todayPnl = Number(p.today_pnl ?? p.daily_pnl ?? totalPnl);
    const lev = Number(p.max_leverage ?? p.leverage ?? 5);
    const pos = p.position || p.open_position || null;
    const trades = p.recent_trades || p.closed_trades || p.trades || [];
    return { available: true, startBal, equity, totalPnl, todayPnl, lev, pos, trades };
  }

  // ---------- Render ----------
  function updateFreshness() {
    const dot = $("#live-dot");
    const fr = $("#freshness");
    if (!S.data || !S.data.ts) {
      dot.className = "dot" + (S.err ? " err" : "");
      fr.textContent = S.err ? "Offline" : "Loading…";
      return;
    }
    const age = Math.max(0, Math.floor(Date.now() / 1000 - S.data.ts));
    fr.textContent = "Updated " + age + "s ago";
    dot.className = "dot " + (age < 45 ? "live" : age < 120 ? "stale" : "err");

    const cd = $("#countdown");
    let src = S.data;
    if (ASSET !== "btc") src = S.multi[ASSET] || null;
    if (cd && src && src.kalshi && src.kalshi.close_ts) {
      cd.textContent = fmtCountdown(src.kalshi.close_ts);
    }
  }

  function render() {
    updateFreshness();
    const root = $("#app");
    if (!S.data) {
      if (ASSET !== "btc") { root.innerHTML = switcherHtml() + renderAsset(ASSET); return; }
      root.innerHTML = S.err
        ? '<div class="err-box">' + esc(S.err) + '</div>'
        : '<div class="card"><div class="card-title">Connecting…</div><p style="color:var(--muted);font-size:13px;margin:8px 0 0">Pulling live Kalshi 15-min BTC &amp; Perps feed.</p></div>';
      return;
    }

    const d = S.data;
    const k = d.kalshi || {};
    const sig = d.signal || {};
    const mtf = d.mtf || [];
    const news = d.news || {};
    const acc = d.accuracy || {};
    const perps = normPerps(d.perps);

    const dir = sig.direction || "WAIT";
    const dirCls = dir === "UP" ? "up" : dir === "DOWN" ? "dn" : "wait";
    const conf = Number(sig.confidence_pct || 0);
    const grade = sig.grade || "WAIT";
    const diffUsd = sig.strike_diff_usd;
    const edgeMaker = Number(sig.maker_edge_c || 0);
    const edgeTaker = Number(sig.taker_edge_c || 0);
    const netEdge = sig.net_edge_cents;
    const leanAsk = sig.lean_ask_c;
    const isWait = grade === "WAIT" || dir === "WAIT";
    const waitReason = sig.wait_reason || (sig.feed_mismatch ? "BRTI feed stale" : "No qualifying edge");
    const waitPillHtml = isWait ? `
        <div class="wait-note">
          <span class="wait-pill">⏸ WAIT</span>
          <span class="wait-reason">${esc(waitReason)}</span>
          ${leanAsk != null ? `<span class="wait-meta">${esc(sig.lean || "")} ask ${fmtC(leanAsk)} · net edge ${netEdge != null ? (netEdge >= 0 ? "+" : "") + Number(netEdge).toFixed(1) + "¢" : "—"} after fee</span>` : ""}
        </div>` : (grade === "C" ? `
        <div class="wait-note watch">
          <span class="wait-pill watch">👁 WATCH</span>
          <span class="wait-reason">Grade C: small edge only, not paper-traded</span>
          ${netEdge != null ? `<span class="wait-meta">net edge +${Number(netEdge).toFixed(1)}¢ after fee</span>` : ""}
        </div>` : (netEdge != null ? `
        <div class="wait-note go">
          <span class="wait-pill go">✓ Grade ${esc(grade)} edge</span>
          <span class="wait-reason">${esc(sig.lean || dir)} @ ${fmtC(leanAsk)} ask · net edge +${Number(netEdge).toFixed(1)}¢ after fee</span>
        </div>` : ""));

    // 1. Hero Card
    const heroHtml = `
      <section class="card">
        <div class="card-head">
          <span class="card-title">15-Min BTC Confidence</span>
          <span class="sub-pill">${esc(k.ticker || "KXBTC15M")}</span>
        </div>

        <div class="hero-top">
          <div class="dir-wrap">
            <div class="dir-badge ${dirCls}">${dir === "UP" ? "▲ UP" : dir === "DOWN" ? "▼ DOWN" : "● WAIT"}</div>
          </div>
          <div class="conf-right">
            <div class="conf-num">${conf}%</div>
            <div class="grade-tag ${esc(grade)}">Grade ${esc(grade)}</div>
          </div>
        </div>

        <div class="gauge-track">
          <div class="gauge-fill ${dirCls}" style="width:${Math.min(100, Math.max(4, conf))}%"></div>
        </div>

        ${waitPillHtml}

        <div class="timer-row">
          <span>Window closes in</span>
          <span class="countdown" id="countdown">${fmtCountdown(k.close_ts)}</span>
        </div>

        <div class="metrics-grid">
          <div class="metric">
            <div class="lbl">BTC Spot vs Strike</div>
            <div class="val">${usd(d.spot && d.spot.price, 2)}</div>
            <div class="sub">Strike ${usd(k.strike, 2)} (<span class="${diffUsd >= 0 ? "up-txt" : "dn-txt"}">${signedUsd(diffUsd, 0)}</span>)</div>
          </div>
          <div class="metric">
            <div class="lbl">Kalshi Odds (UP / DN)</div>
            <div class="val">${fmtC(k.yes_mid_c)} / ${fmtC(k.no_mid_c)}</div>
            <div class="sub">Bid/Ask ${fmtC(k.yes_bid_c)}–${fmtC(k.yes_ask_c)}</div>
          </div>
          <div class="metric">
            <div class="lbl">Model vs Market (UP)</div>
            <div class="val">${sig.model_up_prob != null ? sig.model_up_prob + "%" : "—"} <span style="color:var(--muted);font-weight:500">vs</span> ${sig.market_up_prob != null ? sig.market_up_prob + "%" : "—"}</div>
            <div class="sub">Base strike prob: ${sig.base_up_prob != null ? sig.base_up_prob + "%" : "—"}</div>
          </div>
          <div class="metric">
            <div class="lbl">Est. Edge (Maker / Taker)</div>
            <div class="val"><span class="${edgeMaker >= 0 ? "up-txt" : "dn-txt"}">${edgeMaker >= 0 ? "+" : ""}${edgeMaker.toFixed(1)}¢</span> / <span class="${edgeTaker >= 0 ? "up-txt" : "dn-txt"}">${edgeTaker >= 0 ? "+" : ""}${edgeTaker.toFixed(1)}¢</span></div>
            <div class="sub">Maker beats Kalshi taker fee</div>
          </div>
        </div>

        <div class="mtf-label">
          <span>Multi-Timeframe Trend</span>
          <span>${esc(sig.mtf_summary || "")}</span>
        </div>
        <div class="mtf-row">
          ${mtf.map((t) => {
            const c = t.dir === "UP" ? "up" : t.dir === "DOWN" ? "dn" : "flat";
            const arrow = t.dir === "UP" ? "▲ UP" : t.dir === "DOWN" ? "▼ DN" : "— FLAT";
            return `<div class="mtf-pill ${c}"><div class="tf">${esc(t.tf)}</div><div class="d">${arrow}</div></div>`;
          }).join("")}
        </div>

        <div class="factors-wrap">
          ${(sig.factors || []).map((f) => {
            const c = f.bias === "UP" ? "up" : f.bias === "DOWN" ? "dn" : "";
            return `<span class="factor-pill ${c}"><span class="fn">${esc(f.name)}</span><span class="fv">${esc(f.val)}</span></span>`;
          }).join("")}
        </div>
      </section>
    `;

    // 2. BTC News & Narrative Catalyst Card
    const newsBias = news.bias || "NEUTRAL";
    const headlines = news.headlines || [];
    const newsHtml = `
      <section class="card">
        <div class="card-head">
          <span class="card-title">BTC News &amp; Narrative</span>
          <span class="tag ${esc(newsBias)}">${esc(newsBias)}${news.fresh_catalyst ? " ⚡ CATALYST" : ""}</span>
        </div>
        ${headlines.length ? `
          <div class="news-list">
            ${headlines.slice(0, 3).map((h) => `
              <a class="news-item" href="${esc(h.link || "#")}" target="_blank" rel="noopener noreferrer">
                <div class="news-title">${esc(h.title)}</div>
                <div class="news-meta">
                  <span class="tag ${esc(h.tag || "NEUTRAL")}">${esc(h.tag || "NEUTRAL")}</span>
                  <span>${esc(h.source || "")}</span>
                  <span>${fmtAge(h.age_min)}</span>
                </div>
              </a>
            `).join("")}
          </div>
        ` : '<div style="font-size:13px;color:var(--muted)">No recent BTC headlines loaded yet.</div>'}
      </section>
    `;

    // 3. BTC Perps ($20 Paper) Section
    let perpsInner = "";
    if (!perps.available) {
      perpsInner = `
        <div class="perp-stats">
          <div class="metric"><div class="lbl">Start</div><div class="val">$20.00</div></div>
          <div class="metric"><div class="lbl">Equity</div><div class="val">$20.00</div></div>
          <div class="metric"><div class="lbl">Max Lev</div><div class="val">5x</div></div>
        </div>
        <div class="pos-box" style="color:var(--muted);font-size:13px">Flat — waiting for paper BTC perp runner to publish first snapshot.</div>
      `;
    } else {
      const p = perps.pos;
      const posBox = p ? `
        <div class="pos-box">
          <div class="pos-head">
            <span class="tag ${esc(String(p.side || "LONG").toUpperCase())}">${esc(String(p.side || "OPEN").toUpperCase())} ${p.leverage ? p.leverage + "x" : ""}</span>
            <span class="${(p.unrealized_pnl || 0) >= 0 ? "up-txt" : "dn-txt"}" style="font-weight:700;font-variant-numeric:tabular-nums">${signedUsd(p.unrealized_pnl ?? p.pnl ?? 0, 2)}</span>
          </div>
          <div class="pos-grid">
            <div><div class="k">Size</div><div class="v">${p.notional_usd != null ? usd(p.notional_usd, 0) : (p.size_btc != null ? p.size_btc + " BTC" : "—")}</div></div>
            <div><div class="k">Entry</div><div class="v">${usd(p.entry_price ?? p.entry, 0)}</div></div>
            <div><div class="k">Mark</div><div class="v">${usd(p.mark_price ?? (d.spot && d.spot.price), 0)}</div></div>
            <div><div class="k">Stop</div><div class="v dn-txt">${usd(p.stop_loss ?? p.stop_price ?? p.stop, 0)}</div></div>
            <div><div class="k">Target</div><div class="v up-txt">${usd(p.take_profit ?? p.target_price ?? p.target, 0)}</div></div>
            <div><div class="k">Liq</div><div class="v wait-txt">${usd(p.liq_price ?? p.liquidation_price, 0)}</div></div>
          </div>
        </div>
      ` : '<div class="pos-box" style="color:var(--muted);font-size:13px">Flat — watching for setup</div>';

      const tradesHtml = perps.trades.length ? `
        <div class="mini-list">
          ${perps.trades.slice(-5).reverse().map((tr) => {
            const pnl = Number(tr.pnl ?? tr.realized_pnl ?? 0);
            return `<div class="mini-row">
              <div class="mini-left"><span class="tag ${esc(String(tr.side || "LONG").toUpperCase())}">${esc(String(tr.side || "").toUpperCase())}</span><span class="mono">${esc(tr.reason || tr.exit_reason || "closed")}</span></div>
              <span class="${pnl >= 0 ? "up-txt" : "dn-txt"}" style="font-weight:700">${signedUsd(pnl, 2)}</span>
            </div>`;
          }).join("")}
        </div>
      ` : "";

      perpsInner = `
        <div class="perp-stats">
          <div class="metric"><div class="lbl">Equity</div><div class="val">${usd(perps.equity, 2)}</div><div class="sub">Start ${usd(perps.startBal, 0)}</div></div>
          <div class="metric"><div class="lbl">Total P&amp;L</div><div class="val ${perps.totalPnl >= 0 ? "up-txt" : "dn-txt"}">${signedUsd(perps.totalPnl, 2)}</div><div class="sub">Today ${signedUsd(perps.todayPnl, 2)}</div></div>
          <div class="metric"><div class="lbl">Leverage</div><div class="val">${perps.lev}x</div><div class="sub">Isolated</div></div>
        </div>
        ${posBox}
        ${tradesHtml}
      `;
    }

    const perpsHtml = `
      <section class="card">
        <div class="card-head">
          <span class="card-title">BTC Perps · $20 Paper</span>
          <span class="sub-pill">SIMULATED</span>
        </div>
        ${perpsInner}
      </section>
    `;

    // 4. Rolling 15m Accuracy Tracker
    const totalGraded = acc.total_graded || 0;
    const accPill = totalGraded > 0
      ? `${acc.wins}W–${acc.losses}L (${acc.win_rate_pct}%)`
      : "Tracking live windows";
    const recentWins = (acc.recent || []).slice(0, 6);
    const accHtml = `
      <section class="card">
        <div class="card-head">
          <span class="card-title">15m Signal Accuracy</span>
          <span class="sub-pill">${esc(accPill)}</span>
        </div>
        ${recentWins.length ? `
          <div class="mini-list" style="margin-top:0">
            ${recentWins.map((w) => {
              const badge = w.hit === true ? '<span class="tag WIN">WIN</span>'
                : w.hit === false ? '<span class="tag LOSS">LOSS</span>'
                : w.outcome ? '<span class="tag NEUTRAL">' + esc(w.outcome) + '</span>'
                : '<span class="tag NEUTRAL">OPEN</span>';
              const shortTick = String(w.ticker || "").replace("KXBTC15M-", "");
              return `<div class="mini-row">
                <div class="mini-left">
                  <span class="tag ${esc(w.call_dir || "WAIT")}">${esc(w.call_dir || "WAIT")} ${w.call_conf || 0}%</span>
                  <span class="mono">${esc(shortTick)}</span>
                </div>
                ${badge}
              </div>`;
            }).join("")}
          </div>
        ` : '<div style="font-size:13px;color:var(--muted)">Logging current 15-minute window — settles automatically after close.</div>'}
      </section>
    `;

    // 5. 15m Paper Trade Log & Proof
    const pt = d.paper_trades || null;
    let paperHtml = "";
    if (pt && pt.summary) {
      const sm = pt.summary;
      const bg = pt.by_grade || {};
      const target = Number(sm.proof_target || 20);
      const settledN = Number(sm.settled_trades ?? ((sm.wins || 0) + (sm.losses || 0)));
      const pnl = Number(sm.realized_pnl || 0);
      const pct = Math.min(100, Math.round(100 * settledN / target));
      const proofTxt = sm.proof_ready ? "PROOF PASSED" : `${settledN} / ${target} settled paper trades`;
      const gRow = (g) => {
        const x = bg[g] || {};
        const gp = Number(x.realized_pnl || 0);
        return `<div class="metric"><div class="lbl">Grade ${g}</div><div class="val">${x.wins || 0}W–${x.losses || 0}L</div><div class="sub">${x.trades || 0} trades · ${x.win_rate_pct != null ? x.win_rate_pct + "%" : "—"} · <span class="${gp >= 0 ? "up-txt" : "dn-txt"}">${signedUsd(gp, 2)}</span></div></div>`;
      };
      const rows = (pt.recent || []).map((t) => {
        const st = t.status || "OPEN";
        const stCls = st === "WIN" ? "WIN" : st === "LOSS" ? "LOSS" : "NEUTRAL";
        const tp = t.net_pnl;
        const when = t.window_close_et ? String(t.window_close_et).replace(/^\w+ \d+ /, "").replace(" ET", "") : esc(t.ticker || "");
        const dcls = t.direction === "UP" ? "UP" : "DOWN";
        return `<div class="pt-row">
          <span class="mono">${esc(when)}</span>
          <span class="tag ${dcls}">${t.direction === "UP" ? "▲ UP" : "▼ DN"}</span>
          <span class="grade-tag ${esc(t.grade || "")}">${esc(t.grade || "")}</span>
          <span>${t.entry_ask_c != null ? Number(t.entry_ask_c).toFixed(0) + "¢" : "—"}</span>
          <span class="${(t.net_edge_cents || 0) >= 0 ? "up-txt" : "dn-txt"}">${t.net_edge_cents != null ? (t.net_edge_cents >= 0 ? "+" : "") + Number(t.net_edge_cents).toFixed(1) : "—"}</span>
          <span class="tag ${stCls}">${esc(st)}</span>
          <span class="${tp == null ? "" : tp >= 0 ? "up-txt" : "dn-txt"}" style="font-weight:700;text-align:right">${tp == null ? "—" : signedUsd(tp, 2)}</span>
        </div>`;
      }).join("");
      paperHtml = `
      <section class="card paper-card">
        <div class="card-head">
          <span class="card-title">15m Paper Trade Log &amp; Proof</span>
          <span class="sub-pill">SIMULATED · $${Number(sm.stake_usd || 3).toFixed(0)}/trade</span>
        </div>
        <div class="proof-row">
          <div>
            <div class="proof-big ${sm.proof_ready ? "up-txt" : ""}">${esc(proofTxt)}</div>
            <div class="sub" style="color:var(--muted);font-size:12px">Real cash stays off until 20 settled paper trades are net profitable.</div>
          </div>
          <div class="proof-pnl ${pnl >= 0 ? "up-txt" : "dn-txt"}">${signedUsd(pnl, 2)}<div class="sub" style="color:var(--muted);font-size:11px;font-weight:500">realized net P&amp;L</div></div>
        </div>
        <div class="gauge-track"><div class="gauge-fill ${sm.proof_ready ? "up" : "wait"}" style="width:${Math.max(2, pct)}%"></div></div>
        <div class="perp-stats" style="margin-top:10px">
          <div class="metric"><div class="lbl">Record</div><div class="val">${sm.wins || 0}W–${sm.losses || 0}L</div><div class="sub">Win rate ${sm.win_rate_pct != null ? sm.win_rate_pct + "%" : "—"} · ${sm.open_trades || 0} open</div></div>
          <div class="metric"><div class="lbl">ROI</div><div class="val ${pnl >= 0 ? "up-txt" : "dn-txt"}">${sm.roi_pct != null ? sm.roi_pct + "%" : "—"}</div><div class="sub">Risked ${usd(sm.total_risked || 0, 2)}</div></div>
          <div class="metric"><div class="lbl">Filtered out</div><div class="val">${sm.skipped_windows || 0}</div><div class="sub">settled windows skipped</div></div>
        </div>
        <div class="grade-split">${gRow("A")}${gRow("B")}</div>
        ${rows ? `
        <div class="pt-scroll">
          <div class="pt-row pt-head"><span>Close</span><span>Side</span><span>Grd</span><span>Entry</span><span>Edge¢</span><span>Result</span><span style="text-align:right">Net P&amp;L</span></div>
          ${rows}
        </div>` : '<div style="font-size:13px;color:var(--muted);margin-top:10px">No paper trades yet. A simulated $3 trade opens only when a window grades A or B on real edge after fees.</div>'}
      </section>`;
    } else {
      paperHtml = `
      <section class="card paper-card">
        <div class="card-head"><span class="card-title">15m Paper Trade Log &amp; Proof</span><span class="sub-pill">SIMULATED</span></div>
        <div style="font-size:13px;color:var(--muted)">Waiting for the engine to publish the paper trade log.</div>
      </section>`;
    }

    const errBanner = S.err ? `<div class="err-box">${esc(S.err)}</div>` : "";
    if (ASSET !== "btc") {
      root.innerHTML = switcherHtml() + renderAsset(ASSET);
      return;
    }
    root.innerHTML = switcherHtml() + errBanner + heroHtml + paperHtml + newsHtml + perpsHtml + accHtml;
  }

  function px(v, dec) {
    if (v == null || isNaN(v)) return "—";
    return "$" + Number(v).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
  }
  function spx(v, dec) {
    if (v == null || isNaN(v)) return "—";
    return (v >= 0 ? "+$" : "-$") + Math.abs(Number(v)).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
  }

  function renderAsset(asset) {
    const label = (ASSETS.find((x) => x[0] === asset) || [asset, asset])[1];
    const d = S.multi[asset];
    const err = S.multiErr[asset];
    const errBanner = err ? `<div class="err-box">${esc(err)}</div>` : "";
    if (!d) {
      return errBanner + `<section class="card"><div class="card-head"><span class="card-title">15-Min ${esc(label)} Confidence</span></div><p style="color:var(--muted);font-size:13px;margin:8px 0 0">Loading ${esc(label)} paper feed…</p></section>`;
    }
    const dec = asset === "sol" ? 4 : asset === "silver" ? 3 : 2;
    const pt = d.paper_trades || null;
    let paperHtml = "";
    if (pt && pt.summary) {
      const sm = pt.summary;
      const bg = pt.by_grade || {};
      const pnl = Number(sm.realized_pnl || 0);
      const gRow = (g) => {
        const x = bg[g] || {};
        const gp = Number(x.realized_pnl || 0);
        return `<div class="metric"><div class="lbl">Grade ${g}</div><div class="val">${x.wins || 0}W–${x.losses || 0}L</div><div class="sub">${x.trades || 0} trades · ${x.win_rate_pct != null ? x.win_rate_pct + "%" : "—"} · <span class="${gp >= 0 ? "up-txt" : "dn-txt"}">${signedUsd(gp, 2)}</span></div></div>`;
      };
      const rows = (pt.recent || []).map((t) => {
        const st = t.status || "OPEN";
        const stCls = st === "WIN" ? "WIN" : st === "LOSS" ? "LOSS" : "NEUTRAL";
        const close = String(t.window_close_et || "").replace(/^\w+ \d+ /, "");
        return `<div class="pt-row"><span>${esc(close)}</span><span class="tag ${esc(t.direction || "")}">${esc(t.direction || "")}</span><span>${esc(t.grade || "")}</span><span>${fmtC(t.entry_ask_c)}</span><span>${t.net_edge_cents != null ? Number(t.net_edge_cents).toFixed(1) : "—"}</span><span class="tag ${stCls}">${esc(st)}</span><span style="text-align:right" class="${(t.net_pnl || 0) >= 0 ? "up-txt" : "dn-txt"}">${t.net_pnl != null ? signedUsd(t.net_pnl, 2) : "—"}</span></div>`;
      }).join("");
      paperHtml = `
      <section class="card paper-card">
        <div class="card-head"><span class="card-title">15m ${esc(label)} Paper Trade Log</span><span class="sub-pill">SIMULATED $3</span></div>
        <div class="proof-row">
          <div><div class="proof-big">${sm.wins || 0}W–${sm.losses || 0}L</div><div class="sub" style="color:var(--muted);font-size:12px">${sm.settled_trades || 0} settled · ${sm.open_trades || 0} open · win rate ${sm.win_rate_pct != null ? sm.win_rate_pct + "%" : "—"}</div></div>
          <div class="proof-pnl ${pnl >= 0 ? "up-txt" : "dn-txt"}">${signedUsd(pnl, 2)}<div class="sub" style="color:var(--muted);font-size:12px;font-weight:500">realized paper P&amp;L</div></div>
        </div>
        <div class="grade-split">${gRow("A")}${gRow("B")}</div>
        ${rows ? `<div class="pt-scroll"><div class="pt-row pt-head"><span>Close</span><span>Side</span><span>Grd</span><span>Entry</span><span>Edge¢</span><span>Result</span><span style="text-align:right">Net P&amp;L</span></div>${rows}</div>`
          : '<div style="font-size:13px;color:var(--muted);margin-top:10px">No paper trades yet. A simulated $3 trade opens only when a window grades A or B on real edge after fees, inside 2–10 minutes left.</div>'}
      </section>`;
    }
    const cp = d.checkpoint_progress || {};
    const progHtml = `<section class="card"><div class="card-head"><span class="card-title">${esc(label)} Checkpoint Test</span><span class="sub-pill">${cp.primary_windows || 0} / ${cp.target || 300} primary</span></div>
        <div style="font-size:13px;color:var(--muted)">Paper research only. ${cp.checkpoints_logged || 0} checkpoints logged · ${cp.windows_settled || 0} windows settled. Separate from the BTC test.</div></section>`;
    const age = d.ts ? Math.max(0, Math.floor(Date.now() / 1000 - d.ts)) : null;
    const foot = `<div style="text-align:center;color:var(--muted);font-size:11px;margin:4px 0 12px">${esc(label)} feed updated ${age != null ? age + "s ago" : "—"} · ${esc(d.updated_et || "")} · PAPER ONLY</div>`;

    if (d.standby || d.status === "standby") {
      const ls = d.last_settled_market || {};
      const idx = d.index || {};
      return errBanner + `
      <section class="card standby-card">
        <div class="card-head"><span class="card-title">15-Min ${esc(label)} Confidence</span><span class="sub-pill">${esc(d.series || "")}</span></div>
        <div class="standby-banner"><span class="standby-ico">⏸</span><div><div class="standby-title">Markets closed — standby</div>
          <div class="standby-sub">No open ${esc(d.series || label)} 15-minute window right now. Logging resumes automatically when one opens.</div></div></div>
        <div class="metrics-grid">
          <div class="metric"><div class="lbl">Last settled window</div><div class="val">${ls.expiration_value != null ? px(ls.expiration_value, dec) : "—"}</div><div class="sub">${esc(ls.close_et || "")}${ls.result ? " · " + (ls.result === "yes" ? "UP" : "DOWN") : ""}</div></div>
          <div class="metric"><div class="lbl">Index feed</div><div class="val">${idx.price != null ? px(idx.price, dec) : "—"}</div><div class="sub">${idx.ok ? "live" : "paused while market closed"}</div></div>
        </div>
      </section>` + paperHtml + progHtml + foot;
    }

    const k = d.kalshi || {};
    const sig = d.signal || {};
    const mtf = d.mtf || [];
    const dir = sig.direction || "WAIT";
    const dirCls = dir === "UP" ? "up" : dir === "DOWN" ? "dn" : "wait";
    const conf = Number(sig.confidence_pct || 0);
    const grade = sig.grade || "WAIT";
    const diff = sig.strike_diff_usd;
    const edgeMaker = Number(sig.maker_edge_c || 0);
    const edgeTaker = Number(sig.taker_edge_c || 0);
    const netEdge = sig.net_edge_cents;
    const leanAsk = sig.lean_ask_c;
    const isWait = grade === "WAIT" || dir === "WAIT";
    const waitReason = sig.wait_reason || "No qualifying edge";
    const waitPillHtml = isWait ? `
        <div class="wait-note"><span class="wait-pill">⏸ WAIT</span><span class="wait-reason">${esc(waitReason)}</span>
          ${leanAsk != null ? `<span class="wait-meta">${esc(sig.lean || "")} ask ${fmtC(leanAsk)} · net edge ${netEdge != null ? (netEdge >= 0 ? "+" : "") + Number(netEdge).toFixed(1) + "¢" : "—"} after fee</span>` : ""}
        </div>` : (grade === "C" ? `
        <div class="wait-note watch"><span class="wait-pill watch">👁 WATCH</span><span class="wait-reason">Grade C: small edge only, not paper-traded</span>
          ${netEdge != null ? `<span class="wait-meta">net edge +${Number(netEdge).toFixed(1)}¢ after fee</span>` : ""}
        </div>` : (netEdge != null ? `
        <div class="wait-note go"><span class="wait-pill go">✓ Grade ${esc(grade)} edge</span><span class="wait-reason">${esc(sig.lean || dir)} @ ${fmtC(leanAsk)} ask · net edge +${Number(netEdge).toFixed(1)}¢ after fee</span></div>` : ""));
    const feedNote = sig.feed_mismatch ? `<div class="wait-note"><span class="wait-pill">⚠ FEED</span><span class="wait-reason">Index feed stale — using a proxy price, no paper trades</span></div>` : "";
    const heroHtml = `
      <section class="card">
        <div class="card-head"><span class="card-title">15-Min ${esc(label)} Confidence</span><span class="sub-pill">${esc(k.ticker || d.series || "")}</span></div>
        <div class="hero-top">
          <div class="dir-wrap"><div class="dir-badge ${dirCls}">${dir === "UP" ? "▲ UP" : dir === "DOWN" ? "▼ DOWN" : "● WAIT"}</div></div>
          <div class="conf-right"><div class="conf-num">${conf}%</div><div class="grade-tag ${esc(grade)}">Grade ${esc(grade)}</div></div>
        </div>
        <div class="gauge-track"><div class="gauge-fill ${dirCls}" style="width:${Math.min(100, Math.max(4, conf))}%"></div></div>
        ${waitPillHtml}${feedNote}
        <div class="timer-row"><span>Window closes in</span><span class="countdown" id="countdown">${fmtCountdown(k.close_ts)}</span></div>
        <div class="metrics-grid">
          <div class="metric"><div class="lbl">${esc(label)} Spot vs Strike</div><div class="val">${px(d.spot && d.spot.price, dec)}</div>
            <div class="sub">Strike ${px(k.strike, dec)} (<span class="${diff >= 0 ? "up-txt" : "dn-txt"}">${spx(diff, dec)}</span>)</div></div>
          <div class="metric"><div class="lbl">Kalshi Odds (UP / DN)</div><div class="val">${fmtC(k.yes_mid_c)} / ${fmtC(k.no_mid_c)}</div>
            <div class="sub">Bid/Ask ${fmtC(k.yes_bid_c)}–${fmtC(k.yes_ask_c)}</div></div>
          <div class="metric"><div class="lbl">Model vs Market (UP)</div><div class="val">${sig.model_up_prob != null ? sig.model_up_prob + "%" : "—"} <span style="color:var(--muted);font-weight:500">vs</span> ${sig.market_up_prob != null ? sig.market_up_prob + "%" : "—"}</div>
            <div class="sub">Base strike prob: ${sig.base_up_prob != null ? sig.base_up_prob + "%" : "—"}</div></div>
          <div class="metric"><div class="lbl">Est. Edge (Maker / Taker)</div><div class="val"><span class="${edgeMaker >= 0 ? "up-txt" : "dn-txt"}">${edgeMaker >= 0 ? "+" : ""}${edgeMaker.toFixed(1)}¢</span> / <span class="${edgeTaker >= 0 ? "up-txt" : "dn-txt"}">${edgeTaker >= 0 ? "+" : ""}${edgeTaker.toFixed(1)}¢</span></div>
            <div class="sub">Maker beats Kalshi taker fee</div></div>
        </div>
        <div class="mtf-label"><span>Multi-Timeframe Trend</span><span>${esc(sig.mtf_summary || "")}</span></div>
        <div class="mtf-row">${mtf.map((t) => {
          const c = t.dir === "UP" ? "up" : t.dir === "DOWN" ? "dn" : "flat";
          const arrow = t.dir === "UP" ? "▲ UP" : t.dir === "DOWN" ? "▼ DN" : "— FLAT";
          return `<div class="mtf-pill ${c}"><div class="tf">${esc(t.tf)}</div><div class="d">${arrow}</div></div>`;
        }).join("")}</div>
        <div class="factors-wrap">${(sig.factors || []).map((f) => {
          const c = f.bias === "UP" ? "up" : f.bias === "DOWN" ? "dn" : "";
          return `<span class="factor-pill ${c}"><span class="fn">${esc(f.name)}</span><span class="fv">${esc(f.val)}</span></span>`;
        }).join("")}</div>
      </section>`;
    return errBanner + heroHtml + paperHtml + progHtml + foot;
  }

  // ---------- Settings / Upstash Auth Drawer ----------
  function openSettings() {
    const creds = getCreds();
    const connected = !!(creds.base && creds.token);
    const sr = $("#sheet-root");
    sr.innerHTML = `
      <div class="sheet-bg" id="sheet-bg">
        <div class="sheet">
          <h2>Connection Settings</h2>
          <p>Status: <strong>${connected ? "Connected (saved on device)" : "Not connected"}</strong>. Your existing home-screen credentials carry over automatically. Only paste a new setup link if you need to reconnect.</p>
          <textarea id="desk-link" class="setup-input" rows="3" placeholder="Paste setup link (#b=...&d=...&t=...)" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea>
          <div id="sheet-msg" style="font-size:12px;color:var(--wait);margin-top:6px"></div>
          <div class="btn-row">
            <button class="btn btn-primary" id="btn-save-link">Save &amp; Connect</button>
            <button class="btn btn-secondary" id="btn-close-sheet">Close</button>
          </div>
        </div>
      </div>
    `;
    $("#sheet-bg").addEventListener("click", (e) => { if (e.target.id === "sheet-bg") sr.innerHTML = ""; });
    $("#btn-close-sheet").addEventListener("click", () => { sr.innerHTML = ""; });
    $("#btn-save-link").addEventListener("click", () => {
      const raw = $("#desk-link").value;
      if (!saveDeskLink(parseDeskLink(raw))) {
        $("#sheet-msg").textContent = "That did not look like a valid setup link.";
        return;
      }
      sr.innerHTML = "";
      poll();
    });
  }

  $("#btn-refresh").addEventListener("click", poll);
  $("#btn-settings").addEventListener("click", openSettings);

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  poll();
  setInterval(poll, POLL_MS);
  setInterval(updateFreshness, 1000);
})();

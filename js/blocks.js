/* ============================================================
   MLP — blocks.js
   Renderers voor contentblokken:
   text · formula (KaTeX) · code (kopieerbaar voorbeeld) ·
   callout · table · plot (interactieve SVG-grafiek met curven,
   datapunten en één of meerdere sliders)
   ============================================================ */

window.MLP = window.MLP || {};

(function (MLP) {
  "use strict";

  const { escapeHtml, el, COLORS } = MLP.util;
  const t = (k) => MLP.i18n.t(k);

  /* Accentkleur van een hoofdstuk ophalen (voor context-elementen) */
  function accentColorOf(ctx) {
    const map = ctx && ctx.accentMap ? ctx.accentMap : {};
    return map[ctx && ctx.accent] || COLORS.cyan;
  }

  MLP.blocks = { accentColorOf };

  /* ============================================================
     Code-veld — voorbeeld met Copy- en Uitvoeren-knop.
     Uitvoeren draait de code in de browser via Pyodide (js/runner.js).
     Er zijn geen invul-oefeningen meer: velden `runnable` geeft een
     Run-knop, `editable` uit oudere content wordt genegeerd.
     ============================================================ */

  function renderCodeBlock(block, ctx) {
    const field = el("div", "code-field block");
    field.style.setProperty("--accent", accentColorOf(ctx));

    const source = block.source || "";
    const lang = block.language || "python";
    const runnable = block.runnable === true;

    /* --- kopbalk --- */
    const head = el("div", "code-head");
    head.appendChild(el("span", "code-lang", escapeHtml(lang)));
    if (block.caption) head.appendChild(el("span", "code-caption", escapeHtml(block.caption)));

    /* --- uitvoerpaneel (alleen bij uitvoerbare code) --- */
    const output = el("div", "code-output");
    if (runnable) {
      const label = el("div", "output-label", '<span class="spinner" aria-hidden="true"></span><span class="txt">' + escapeHtml(t("output_label")) + "</span>");
      const outPre = el("pre");
      outPre.setAttribute("aria-live", "polite");
      output.appendChild(label);
      output.appendChild(outPre);
      const hint = el("div", "output-hint", escapeHtml(t("output_hint")));
      output.appendChild(hint);
    }

    const actions = el("div", "code-actions");

    if (runnable) {
      const runBtn = el(
        "button",
        "code-btn btn-run",
        '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M4 2.5v11l9-5.5-9-5.5z"/></svg> ' + escapeHtml(t("btn_run"))
      );
      runBtn.type = "button";
      runBtn.title = t("btn_run_title");
      runBtn.setAttribute("aria-label", t("btn_run_aria"));
      actions.appendChild(runBtn);
      runBtn.addEventListener("click", () => {
        MLP.runner.runInField(runBtn, output, source);
      });
    }

    const copyBtn = el(
      "button",
      "code-btn btn-copy",
      '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.6"/><path d="M10.5 3.5h-7a1 1 0 0 0-1 1v7"/></svg> ' + escapeHtml(t("btn_copy"))
    );
    copyBtn.type = "button";
    copyBtn.title = t("btn_copy_title");
    copyBtn.setAttribute("aria-label", t("btn_copy_aria"));
    copyBtn.addEventListener("click", async () => {
      const okLabel =
        '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2.5 8.5l3.5 3.5 7-8"/></svg> ' + escapeHtml(t("btn_copied"));
      const oldLabel = copyBtn.innerHTML;
      let copied = false;
      try {
        await copyToClipboard(source);
        copied = true;
      } catch (e) {
        /* beide methoden faalden */
      }
      if (copied) {
        copyBtn.classList.add("copied");
        copyBtn.innerHTML = okLabel;
      } else {
        /* laatste redmiddel: code selecteren, zodat Ctrl+C zeker werkt */
        try {
          const range = document.createRange();
          range.selectNodeContents(code);
          const sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
          copyBtn.innerHTML = escapeHtml(t("btn_selected"));
        } catch (e) {
          copyBtn.innerHTML = escapeHtml(t("btn_failed"));
        }
      }
      setTimeout(() => {
        copyBtn.classList.remove("copied");
        copyBtn.innerHTML = oldLabel;
      }, 2200);
    });

    actions.appendChild(copyBtn);
    head.appendChild(actions);
    field.appendChild(head);

    /* --- code --- */
    const pre = el("pre");
    const code = el("code", null, escapeHtml(source));
    code.className = "language-" + escapeHtml(lang);
    pre.appendChild(code);
    field.appendChild(pre);

    if (window.hljs) {
      try {
        window.hljs.highlightElement(code);
      } catch (e) {
        /* highlighting is optioneel */
      }
    }

    if (runnable) field.appendChild(output);

    return field;
  }

  async function copyToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return;
      } catch (e) {
        /* clipboard API geweigerd/niet beschikbaar → val terug op execCommand */
      }
    }
    /* fallback voor http (bv. lokaal zonder https) of geweigerde permissies */
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      const ok = document.execCommand("copy");
      if (!ok) throw new Error("copy mislukt");
    } finally {
      document.body.removeChild(ta);
    }
  }

  MLP.copyToClipboard = copyToClipboard;

  /* ============================================================
     Plot-blok — interactieve SVG-grafiek
     Ondersteunt: curven (functies van x), datapunten,
     meerdere sliders (`sliders: [...]` of het oudere `slider`) en
     live metrics (`metrics: [...]`) die realtime meebewegen met
     de sliders.
     ============================================================ */

  function renderPlotBlock(block, ctx) {
    const card = el("div", "plot-card block");
    card.style.setProperty("--accent", accentColorOf(ctx));

    if (block.title) card.appendChild(el("h3", "plot-title", block.title));
    if (block.subtitle) card.appendChild(el("p", "plot-sub", escapeHtml(block.subtitle)));

    const canvas = el("div", "plot-canvas");
    card.appendChild(canvas);

    const tooltip = el("div", "plot-tooltip");
    card.appendChild(tooltip);

    const legend = el("div", "plot-legend");
    card.appendChild(legend);

    const spec = block;
    const curves = (spec.curves || []).map((c) => ({
      expr: c.expr,
      label: c.label || "f(x)",
      color: COLORS[c.color] || c.color || COLORS.cyan,
    }));

    /* datapunten: [{x, y, color?, label?}] */
    const points = (spec.points || []).map((p) => ({
      x: Number(p.x),
      y: Number(p.y),
      color: COLORS[p.color] || p.color || accentColorOf(ctx),
      label: p.label || null,
    }));

    /* tijdreeksen: series: [{values, label?, color?}] of een platte array.
       De x-as is dan de index 0 … n−1 (tijdstap). */
    const rawSeries =
      Array.isArray(spec.series) && spec.series.length && typeof spec.series[0] === "number"
        ? [{ values: spec.series }]
        : Array.isArray(spec.series)
          ? spec.series
          : spec.series
            ? [spec.series]
            : [];
    const seriesList = rawSeries.map((s, i) => {
      const raw = Array.isArray(s) ? { values: s } : s || {};
      return {
        values: (raw.values || []).map(Number).filter((v) => isFinite(v)),
        label: raw.label || t("series_fallback") + " " + (i + 1),
        color: COLORS[raw.color] || raw.color || accentColorOf(ctx),
      };
    });
    const primarySeries = seriesList.length ? seriesList[0].values : null;

    /* voortschrijdend gemiddelde: rolling: [{window, windowParam?, color?, label?}] */
    const rollingList = (Array.isArray(spec.rolling) ? spec.rolling : spec.rolling ? [spec.rolling] : []).map(
      (r) => {
        const raw = r || {};
        return {
          window: raw.window,
          windowParam: raw.windowParam || null,
          label: raw.label || t("rolling_fallback"),
          color: COLORS[raw.color] || raw.color || COLORS.yellow,
        };
      }
    );

    /* sliders: nieuw formaat is een array; oud formaat (object) wordt genormaliseerd */
    let sliders = null;
    if (Array.isArray(spec.sliders)) {
      sliders = spec.sliders.map((s) => Object.assign({}, s));
    } else if (spec.slider) {
      sliders = [Object.assign({}, spec.slider)];
    }

    /* huidige parameterwaarden (naam → waarde) */
    function paramValues() {
      const vals = {};
      (sliders || []).forEach((s) => (vals[s.param] = s.value));
      return vals;
    }

    function windowOf(r) {
      const params = paramValues();
      let w = r.windowParam && params[r.windowParam] != null ? Number(params[r.windowParam]) : Number(r.window);
      if (!isFinite(w)) w = 1;
      return Math.max(1, Math.round(w));
    }

    function movingAverage(values, w) {
      if (!values || !values.length) return [];
      const out = [];
      let sum = 0;
      for (let i = 0; i < values.length; i++) {
        sum += values[i];
        if (i >= w) sum -= values[i - w];
        if (i >= w - 1) out.push({ x: i, y: sum / w });
      }
      return out;
    }

    function rollingPoints() {
      if (!primarySeries) return [];
      return rollingList.map((r) => ({ spec: r, points: movingAverage(primarySeries, windowOf(r)), window: windowOf(r) }));
    }

    /* live metrics: [{label, expr, decimals?, unit?, target?, dir?, tol?}]
       De expressie wordt geëvalueerd met de actuele slider-waarden
       (als benoemde parameters) en `pts` = de ruwe datapunten uit de
       content. Optioneel `target` + `dir` ("min"/"max") laat de chip
       oplichten zodra de metric in het doelbereik zit. */
    const metricSpecs = Array.isArray(spec.metrics) ? spec.metrics : null;
    let metricCells = null;

    function updateMetrics() {
      if (!metricCells) return;
      const params = paramValues();
      const names = Object.keys(params);
      const vals = names.map((n) => params[n]);
      const rawPts = (spec.points || []).map((p) => ({ x: Number(p.x), y: Number(p.y), color: p.color, label: p.label, cls: p.cls }));
      metricCells.forEach((cell) => {
        const m = cell.spec;
        let v;
        try {
          const args = names.concat(["pts", "series"]);
          const f = new Function(...args, '"use strict"; return (' + m.expr + ");");
          v = f(...vals, rawPts, primarySeries || []);
        } catch (e) {
          v = NaN;
        }
        let txt;
        if (typeof v === "number" && isFinite(v)) {
          const d = m.decimals == null ? 3 : m.decimals;
          txt = String(+v.toFixed(d));
        } else if (typeof v === "string") {
          txt = v;
        } else {
          txt = "\u2014";
        }
        cell.val.textContent = txt;
        /* doelbereik: chip licht op zodra de metric goed genoeg is */
        let good = false;
        if (typeof v === "number" && isFinite(v) && m.target != null) {
          const tol = m.tol != null ? m.tol : Math.max(Math.abs(m.target) * 0.05, 0.001);
          good = m.dir === "min" ? v <= m.target + tol : v >= m.target - tol;
        }
        cell.wrap.classList.toggle("good", good);
      });
    }

    const W = 620, H = 380;
    const PAD = { l: 54, r: 18, t: 18, b: 44 };
    const NS = "http://www.w3.org/2000/svg";

    function svgNode(tag, attrs) {
      const node = document.createElementNS(NS, tag);
      for (const k in attrs) node.setAttribute(k, attrs[k]);
      return node;
    }

    function build() {
      canvas.innerHTML = "";
      const maxLen = seriesList.reduce((m, s) => Math.max(m, s.values.length), 0);
      const xr = spec.xrange || (maxLen > 1 ? [0, maxLen - 1] : [-4, 4]);
      let yr = spec.yrange || [-1.2, 3.2];

      /* y-bereik automatisch als niet opgegeven */
      if (!spec.yrange) {
        let ymin = Infinity, ymax = -Infinity;
        const probe = (f) => {
          for (let i = 0; i <= 120; i++) {
            const x = xr[0] + ((xr[1] - xr[0]) * i) / 120;
            const y = f(x);
            if (isFinite(y)) {
              ymin = Math.min(ymin, y);
              ymax = Math.max(ymax, y);
            }
          }
        };
        if (curves.length) {
          curves.forEach((c) => probe(compileExpr(c.expr)));
        }
        points.forEach((p) => {
          if (xr[0] <= p.x && p.x <= xr[1]) {
            ymin = Math.min(ymin, p.y);
            ymax = Math.max(ymax, p.y);
          }
        });
        seriesList.forEach((s) => {
          s.values.forEach((y) => {
            ymin = Math.min(ymin, y);
            ymax = Math.max(ymax, y);
          });
        });
        rollingPoints().forEach((r) => {
          r.points.forEach((p) => {
            ymin = Math.min(ymin, p.y);
            ymax = Math.max(ymax, p.y);
          });
        });
        if (ymin === Infinity) { ymin = -1; ymax = 1; }
        if (ymax - ymin < 0.5) { ymax += 0.5; ymin -= 0.5; }
        const m = (ymax - ymin) * 0.08;
        yr = [ymin - m, ymax + m];
      }

      const svg = svgNode("svg", { viewBox: "0 0 " + W + " " + H, role: "img" });
      const desc = spec.title || t("plot_fallback");
      svg.appendChild(svgNode("title", {})).textContent = desc;
      svg.setAttribute("aria-label", desc);

      const sx = (x) => PAD.l + ((x - xr[0]) / (xr[1] - xr[0])) * (W - PAD.l - PAD.r);
      const sy = (y) => H - PAD.b - ((y - yr[0]) / (yr[1] - yr[0])) * (H - PAD.t - PAD.b);

      /* raster — kleur via CSS-klasse, volgt het thema */
      const gridG = svgNode("g", { class: "plot-grid", "stroke-width": 1 });
      const niceStep = (range) => {
        const raw = range / 6;
        const pow = Math.pow(10, Math.floor(Math.log10(raw)));
        const n = raw / pow;
        return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * pow;
      };
      const xstep = niceStep(xr[1] - xr[0]);
      const ystep = niceStep(yr[1] - yr[0]);
      const fmt = (v) => {
        if (Math.abs(v) < 1e-9) return "0";
        return Math.abs(v) >= 1000 || Math.abs(v) < 0.01 ? v.toExponential(0) : String(+v.toFixed(2));
      };
      for (let gx = Math.ceil(xr[0] / xstep) * xstep; gx <= xr[1] + 1e-9; gx += xstep) {
        gridG.appendChild(svgNode("line", { x1: sx(gx), y1: PAD.t, x2: sx(gx), y2: H - PAD.b }));
      }
      for (let gy = Math.ceil(yr[0] / ystep) * ystep; gy <= yr[1] + 1e-9; gy += ystep) {
        gridG.appendChild(svgNode("line", { x1: PAD.l, y1: sy(gy), x2: W - PAD.r, y2: sy(gy) }));
      }
      svg.appendChild(gridG);

      /* assen */
      const axisAttrs = { class: "plot-axis" };
      if (yr[0] <= 0 && yr[1] >= 0) {
        svg.appendChild(svgNode("line", Object.assign({ x1: PAD.l, y1: sy(0), x2: W - PAD.r, y2: sy(0) }, axisAttrs)));
      }
      if (xr[0] <= 0 && xr[1] >= 0) {
        svg.appendChild(svgNode("line", Object.assign({ x1: sx(0), y1: PAD.t, x2: sx(0), y2: H - PAD.b }, axisAttrs)));
      }

      /* ticklabels — vulkleur via CSS-klasse (thema) */
      const tickAttrs = { class: "plot-tick", "font-size": 11, "font-family": "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" };
      for (let gx = Math.ceil(xr[0] / xstep) * xstep; gx <= xr[1] + 1e-9; gx += xstep) {
        const tk = svgNode("text", Object.assign({ x: sx(gx), y: H - PAD.b + 18, "text-anchor": "middle" }, tickAttrs));
        tk.textContent = fmt(gx);
        svg.appendChild(tk);
      }
      for (let gy = Math.ceil(yr[0] / ystep) * ystep; gy <= yr[1] + 1e-9; gy += ystep) {
        const tk = svgNode("text", Object.assign({ x: PAD.l - 8, y: sy(gy) + 4, "text-anchor": "end" }, tickAttrs));
        tk.textContent = fmt(gy);
        svg.appendChild(tk);
      }

      /* asnamen */
      const xa = svgNode("text", Object.assign({ x: W - PAD.r, y: H - PAD.b + 34, "text-anchor": "end", class: "plot-tick", "font-size": 11, "font-family": "Lexend, -apple-system, Segoe UI, sans-serif" }, {}));
      xa.textContent = spec.xlabel || t("xlabel_fallback");
      svg.appendChild(xa);
      if (spec.ylabel) {
        const ya = svgNode("text", { x: 14, y: PAD.t + (H - PAD.t - PAD.b) / 2, "text-anchor": "middle", class: "plot-tick", "font-size": 11, "font-family": "Lexend, -apple-system, Segoe UI, sans-serif", transform: "rotate(-90 14 " + (PAD.t + (H - PAD.t - PAD.b) / 2) + ")" });
        ya.textContent = spec.ylabel;
        svg.appendChild(ya);
      }

      /* curven */
      curves.forEach((c) => {
        const f = compileExpr(c.expr);
        const N = 240;
        let d = "";
        let pen = false;
        for (let i = 0; i <= N; i++) {
          const x = xr[0] + ((xr[1] - xr[0]) * i) / N;
          const y = f(x);
          if (!isFinite(y) || y < yr[0] - 1 || y > yr[1] + 1) {
            pen = false;
            continue;
          }
          const px = sx(x), py = sy(Math.min(Math.max(y, yr[0]), yr[1]));
          d += (pen ? "L" : "M") + px.toFixed(1) + " " + py.toFixed(1) + " ";
          pen = true;
        }
        if (d) {
          /* stroke via inline style: CSS-variabelen (thema) werken
             in styles, niet in SVG-attributen */
          const path = svgNode("path", { d: d, fill: "none", "stroke-width": 2.4, "stroke-linecap": "round", "stroke-linejoin": "round" });
          path.style.stroke = c.color;
          svg.appendChild(path);
        }
      });

      /* tijdreeksen als lijnen (x = index) */
      seriesList.forEach((s) => {
        if (s.values.length < 2) return;
        let d = "";
        s.values.forEach((y, i) => {
          if (y < yr[0] || y > yr[1]) return;
          d += (d ? "L" : "M") + sx(i).toFixed(1) + " " + sy(y).toFixed(1) + " ";
        });
        if (d) {
          const path = svgNode("path", { d: d, fill: "none", "stroke-width": 2.2, "stroke-linecap": "round", "stroke-linejoin": "round" });
          path.style.stroke = s.color;
          svg.appendChild(path);
        }
      });

      /* voortschrijdend gemiddelde — gestippeld over de reeks */
      rollingPoints().forEach((r) => {
        if (r.points.length < 2) return;
        let d = "";
        r.points.forEach((p) => {
          if (p.y < yr[0] || p.y > yr[1]) return;
          d += (d ? "L" : "M") + sx(p.x).toFixed(1) + " " + sy(p.y).toFixed(1) + " ";
        });
        if (d) {
          const path = svgNode("path", { d: d, fill: "none", "stroke-width": 2.4, "stroke-linecap": "round", "stroke-linejoin": "round", "stroke-dasharray": "7 5" });
          path.style.stroke = r.spec.color;
          svg.appendChild(path);
        }
      });


      /* markers: punten die met de sliders meebewegen
         ({x: expr, y: expr, color?, label?}) — exprs zien de slider-params */
      (spec.markers || []).forEach((mk) => {
        try {
          const params = paramValues();
          const names = Object.keys(params);
          const vals = names.map((n) => params[n]);
          const fx = new Function(...names, '"use strict"; return (' + (mk.x || "0") + ");");
          const fy = new Function(...names, '"use strict"; return (' + (mk.y || "0") + ");");
          const mx = fx(...vals), my = fy(...vals);
          if (!isFinite(mx) || !isFinite(my)) return;
          if (mx < xr[0] || mx > xr[1] || my < yr[0] || my > yr[1]) return;
          const dot = svgNode("circle", {
            class: "plot-point",
            cx: sx(mx).toFixed(1),
            cy: sy(my).toFixed(1),
            r: 5.5,
          });
          dot.style.fill = COLORS[mk.color] || mk.color || "var(--cyan)";
          dot.style.stroke = "var(--plot-point-ring)";
          dot.style.strokeWidth = "1.4";
          if (mk.label) {
            const tt = svgNode("title", {});
            tt.textContent = mk.label + " (" + +mx.toFixed(2) + ", " + +my.toFixed(2) + ")";
            dot.appendChild(tt);
          }
          svg.appendChild(dot);
        } catch (e) {
          /* marker-optioneel: fouten zijn niet fataal */
        }
      });

      /* datapunten */
      points.forEach((p) => {
        if (p.x < xr[0] || p.x > xr[1] || p.y < yr[0] || p.y > yr[1]) return;
        const c = svgNode("circle", {
          class: "plot-point",
          cx: sx(p.x).toFixed(1),
          cy: sy(p.y).toFixed(1),
          r: 4.2,
        });
        c.style.fill = p.color;
        c.style.stroke = "var(--plot-point-ring)";
        c.style.strokeWidth = "1.2";
        if (p.label) {
          const title = svgNode("title", {});
          title.textContent = p.label + " (" + +p.x.toFixed(2) + ", " + +p.y.toFixed(2) + ")";
          c.appendChild(title);
        }
        svg.appendChild(c);
      });

      /* crosshair + hover */
      const cross = svgNode("line", { class: "plot-cross", x1: 0, y1: PAD.t, x2: 0, y2: H - PAD.b, opacity: 0 });
      svg.appendChild(cross);

      const overlay = svgNode("rect", { x: PAD.l, y: PAD.t, width: W - PAD.l - PAD.r, height: H - PAD.t - PAD.b, fill: "transparent" });
      svg.appendChild(overlay);

      overlay.addEventListener("mousemove", (ev) => {
        const rect = svg.getBoundingClientRect();
        const scale = W / rect.width;
        const mx = (ev.clientX - rect.left) * scale;
        if (mx < PAD.l || mx > W - PAD.r) return;
        const x = xr[0] + ((mx - PAD.l) / (W - PAD.l - PAD.r)) * (xr[1] - xr[0]);
        cross.setAttribute("x1", mx);
        cross.setAttribute("x2", mx);
        cross.setAttribute("opacity", 1);
        let rows = '<span class="tt-x">x = ' + x.toFixed(2) + "</span>";
        curves.forEach((c) => {
          const f = compileExpr(c.expr);
          const y = f(x);
          rows +=
            '<br><span class="sw" style="background:' + c.color + '"></span>' +
            escapeHtml(c.label) + " = " + (isFinite(y) ? y.toFixed(2) : "—");
        });
        /* tijdreeksen: waarde op de dichtstbijzijnde index */
        if (seriesList.length) {
          const idx = Math.round(x);
          seriesList.forEach((s) => {
            if (idx >= 0 && idx < s.values.length) {
              rows +=
                '<br><span class="sw" style="background:' + s.color + '"></span>' +
                escapeHtml(s.label) + " = " + s.values[idx].toFixed(2);
            }
          });
          rollingPoints().forEach((r) => {
            const p = r.points.find((q) => q.x === idx);
            if (p) {
              rows +=
                '<br><span class="sw" style="background:' + r.spec.color + '"></span>' +
                escapeHtml(r.spec.label) + "(" + r.window + ") = " + p.y.toFixed(2);
            }
          });
        }
        /* dichtstbijzijnde datapunt op deze x */
        if (points.length) {
          let best = null, bestD = Infinity;
          points.forEach((p) => {
            const d = Math.abs(p.x - x);
            if (d < bestD) { bestD = d; best = p; }
          });
          if (best && bestD < (xr[1] - xr[0]) / 20) {
            rows +=
              '<br><span class="sw" style="background:' + best.color + '"></span>punt = (' +
              +best.x.toFixed(2) + ", " + +best.y.toFixed(2) + ")";
          }
        }
        tooltip.innerHTML = rows;
        /* mx staat in viewBox-eenheden → omrekenen naar CSS-pixels */
        tooltip.style.left = mx / scale + "px";
        tooltip.style.top = PAD.t / scale + 10 + "px";
        tooltip.classList.add("show");
      });
      overlay.addEventListener("mouseleave", () => {
        cross.setAttribute("opacity", 0);
        tooltip.classList.remove("show");
      });

      canvas.appendChild(svg);
    }

    /* compileer een expressie met de huidige slider-waarden */
    function compileExpr(expr) {
      const params = paramValues();
      const names = Object.keys(params);
      const vals = names.map((n) => params[n]);
      if (names.length) {
        const args = ["x"].concat(names);
        const body = '"use strict"; return (' + expr + ");";
        const f = new Function(...args, body);
        return (x) => f(x, ...vals);
      }
      const f = new Function("x", '"use strict"; return (' + expr + ");");
      return f;
    }

    build();

    /* legenda: curven, tijdreeksen, rolling gemiddelden + puntkleuren */
    function buildLegend() {
      legend.innerHTML = "";
      curves.forEach((c) => {
        legend.appendChild(
          el("span", "li", '<span class="sw" style="background:' + c.color + '"></span>' + escapeHtml(c.label))
        );
      });
      seriesList.forEach((s) => {
        legend.appendChild(
          el("span", "li", '<span class="sw" style="background:' + s.color + '"></span>' + escapeHtml(s.label))
        );
      });
      rollingPoints().forEach((r) => {
        legend.appendChild(
          el("span", "li", '<span class="sw" style="background:' + r.spec.color + '"></span>' + escapeHtml(r.spec.label) + " (" + r.window + ")")
        );
      });
      (spec.pointLegend || []).forEach((pl) => {
        legend.appendChild(
          el("span", "li", '<span class="sw" style="background:' + (COLORS[pl.color] || pl.color) + '"></span>' + escapeHtml(pl.label))
        );
      });
    }
    buildLegend();

    /* live metrics-balk — waarden worden bij elke sliderbeweging herberekend */
    if (metricSpecs && metricSpecs.length) {
      const bar = el("div", "plot-metrics");
      bar.setAttribute("role", "group");
      bar.setAttribute("aria-label", t("plot_metrics_aria"));
      metricCells = metricSpecs.map((m) => {
        const wrap = el("div", "plot-metric");
        const dot = el("span", "pm-dot");
        dot.setAttribute("aria-hidden", "true");
        wrap.appendChild(dot);
        wrap.appendChild(el("span", "pm-label", escapeHtml(m.label || "")));
        const val = el("span", "pm-value", "\u2014");
        wrap.appendChild(val);
        bar.appendChild(wrap);
        return { spec: m, wrap: wrap, val: val };
      });
      card.appendChild(bar);
      updateMetrics();
    }

    /* sliders (één of meer) */
    if (sliders && sliders.length) {
      sliders.forEach((sliderSpec) => {
        const row = el("div", "plot-slider");
        const lab = el("label", null, escapeHtml(sliderSpec.label || sliderSpec.param));
        const input = document.createElement("input");
        input.type = "range";
        input.min = sliderSpec.min;
        input.max = sliderSpec.max;
        input.step = sliderSpec.step || 0.1;
        input.value = sliderSpec.value;
        input.setAttribute("aria-label", sliderSpec.label || sliderSpec.param);
        const val = el("span", "slider-val", String(+Number(sliderSpec.value).toFixed(2)));
        row.appendChild(lab);
        row.appendChild(input);
        row.appendChild(val);
        card.appendChild(row);

        input.addEventListener("input", () => {
          sliderSpec.value = parseFloat(input.value);
          val.textContent = String(+sliderSpec.value.toFixed(2));
          build();
          buildLegend();
          updateMetrics();
        });
      });
    }

    return card;
  }

  /* ============================================================
     Spectrogram-block — STFT-heatmap
     Spec: signal (JS-expressie in t), duration, sampleRate,
     windowSize / windowParam, hopSize / hopParam, dbRange,
     xlabel, ylabel en sliders. De FFT, vensters en kleurschaal
     worden volledig in de browser berekend.
     ============================================================ */

  const SPECTRO_STOPS = [
    [0.0, [22, 24, 38]],
    [0.18, [17, 60, 90]],
    [0.38, [14, 140, 163]],
    [0.58, [127, 219, 218]],
    [0.78, [249, 231, 159]],
    [1.0, [246, 165, 192]],
  ];

  function spectroColor(v) {
    const t0 = Math.min(1, Math.max(0, v));
    for (let i = 1; i < SPECTRO_STOPS.length; i++) {
      if (t0 <= SPECTRO_STOPS[i][0]) {
        const a = SPECTRO_STOPS[i - 1];
        const b = SPECTRO_STOPS[i];
        const f = (t0 - a[0]) / (b[0] - a[0] || 1);
        return (
          "rgb(" +
          Math.round(a[1][0] + (b[1][0] - a[1][0]) * f) + "," +
          Math.round(a[1][1] + (b[1][1] - a[1][1]) * f) + "," +
          Math.round(a[1][2] + (b[1][2] - a[1][2]) * f) + ")"
        );
      }
    }
    return "rgb(246,165,192)";
  }

  /* in-place radix-2 FFT */
  function fftInPlace(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        let tmp = re[i]; re[i] = re[j]; re[j] = tmp;
        tmp = im[i]; im[i] = im[j]; im[j] = tmp;
      }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = (-2 * Math.PI) / len;
      const wlenRe = Math.cos(ang);
      const wlenIm = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let wRe = 1, wIm = 0;
        for (let j = 0; j < len / 2; j++) {
          const uRe = re[i + j], uIm = im[i + j];
          const vRe = re[i + j + len / 2] * wRe - im[i + j + len / 2] * wIm;
          const vIm = re[i + j + len / 2] * wIm + im[i + j + len / 2] * wRe;
          re[i + j] = uRe + vRe;
          im[i + j] = uIm + vIm;
          re[i + j + len / 2] = uRe - vRe;
          im[i + j + len / 2] = uIm - vIm;
          const nextRe = wRe * wlenRe - wIm * wlenIm;
          wIm = wRe * wlenIm + wIm * wlenRe;
          wRe = nextRe;
        }
      }
    }
  }

  function renderSpectrogramBlock(block, ctx) {
    const card = el("div", "plot-card spectrogram-card block");
    card.style.setProperty("--accent", accentColorOf(ctx));

    if (block.title) card.appendChild(el("h3", "plot-title", block.title));
    if (block.subtitle) card.appendChild(el("p", "plot-sub", escapeHtml(block.subtitle)));

    const canvas = el("div", "spectrogram-canvas");
    card.appendChild(canvas);
    const tooltip = el("div", "plot-tooltip");
    canvas.appendChild(tooltip);

    const scale = el("div", "spectrogram-scale");
    scale.appendChild(el("span", "ss-label", escapeHtml(t("spectrogram_power"))));
    scale.appendChild(el("span", "ss-min", "\u2212" + (block.dbRange || 60) + " dB"));
    scale.appendChild(el("span", "spectrogram-bar"));
    scale.appendChild(el("span", "ss-max", "0 dB"));
    card.appendChild(scale);

    const infoBar = el("div", "plot-metrics");
    infoBar.setAttribute("role", "group");
    infoBar.setAttribute("aria-label", t("plot_metrics_aria"));
    const infoFreq = el("div", "plot-metric");
    infoFreq.innerHTML = '<span class="pm-label">' + escapeHtml(t("spectrogram_freq_res")) + '</span><span class="pm-value">\u2014</span>';
    const infoTime = el("div", "plot-metric");
    infoTime.innerHTML = '<span class="pm-label">' + escapeHtml(t("spectrogram_time_res")) + '</span><span class="pm-value">\u2014</span>';
    const infoFrames = el("div", "plot-metric");
    infoFrames.innerHTML = '<span class="pm-label">' + escapeHtml(t("spectrogram_frames")) + '</span><span class="pm-value">\u2014</span>';
    infoBar.appendChild(infoFreq);
    infoBar.appendChild(infoTime);
    infoBar.appendChild(infoFrames);
    card.appendChild(infoBar);

    const freqVal = infoFreq.querySelector(".pm-value");
    const timeVal = infoTime.querySelector(".pm-value");
    const frameVal = infoFrames.querySelector(".pm-value");

    /* sliders: array of het oude object-formaat */
    let sliders = null;
    if (Array.isArray(block.sliders)) sliders = block.sliders.map((s) => Object.assign({}, s));
    else if (block.slider) sliders = [Object.assign({}, block.slider)];

    function paramValues() {
      const vals = {};
      (sliders || []).forEach((s) => (vals[s.param] = s.value));
      return vals;
    }

    const W = 620, H = 380;
    const PAD = { l: 56, r: 18, t: 18, b: 44 };
    const NS = "http://www.w3.org/2000/svg";

    function svgNode(tag, attrs) {
      const node = document.createElementNS(NS, tag);
      for (const k in attrs) node.setAttribute(k, attrs[k]);
      return node;
    }

    let lastFrameTimes = [];
    let lastDb = null;
    let lastFreqStep = 1;

    function build() {
      canvas.querySelectorAll("svg").forEach((n) => n.remove());
      tooltip.classList.remove("show");

      const fs = Number(block.sampleRate) || 128;
      const duration = Math.max(0.1, Number(block.duration) || 2);
      const n = Math.max(8, Math.round(fs * duration));
      const params = paramValues();
      const names = Object.keys(params);
      const vals = names.map((name) => params[name]);

      let winSize =
        block.windowParam && params[block.windowParam] != null
          ? Number(params[block.windowParam])
          : Number(block.windowSize) || 64;
      winSize = Math.max(8, Math.round(winSize));
      let hop =
        block.hopParam && params[block.hopParam] != null
          ? Number(params[block.hopParam])
          : Number(block.hopSize) || 16;
      hop = Math.max(1, Math.round(hop));

      const fftSize = 1 << Math.ceil(Math.log2(winSize));
      const nBins = fftSize / 2;
      const maxFreq = fs / 2;
      const dbRange = Number(block.dbRange) || 60;

      /* signaal genereren */
      let signalFn;
      try {
        signalFn = new Function(...names.concat(["t"]), '"use strict"; return (' + (block.signal || "Math.sin(2*Math.PI*3*t)") + ");");
      } catch (e) {
        signalFn = (tt) => Math.sin(2 * Math.PI * 3 * tt);
      }
      const sig = new Array(n);
      for (let i = 0; i < n; i++) {
        try {
          const v = signalFn(...vals, i / fs);
          sig[i] = isFinite(v) ? v : 0;
        } catch (e) {
          sig[i] = 0;
        }
      }

      /* Hann-venster */
      const hann = new Array(winSize);
      for (let i = 0; i < winSize; i++) {
        hann[i] = winSize > 1 ? 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (winSize - 1)) : 1;
      }

      /* STFT */
      const starts = [];
      for (let s = 0; s + winSize <= n; s += hop) starts.push(s);
      if (!starts.length) starts.push(0);

      const frames = starts.map((start) => {
        const re = new Array(fftSize).fill(0);
        const im = new Array(fftSize).fill(0);
        for (let i = 0; i < winSize; i++) {
          const idx = start + i;
          re[i] = (idx < n ? sig[idx] : 0) * hann[i];
        }
        fftInPlace(re, im);
        const mags = new Array(nBins);
        for (let k = 0; k < nBins; k++) mags[k] = Math.hypot(re[k], im[k]);
        return { start, mags };
      });

      let maxMag = 0;
      frames.forEach((f) => f.mags.forEach((m) => (maxMag = Math.max(maxMag, m))));
      if (!(maxMag > 0)) maxMag = 1;

      lastFrameTimes = frames.map((f) => (f.start + winSize / 2) / fs);
      lastFreqStep = fs / fftSize;
      lastDb = frames.map((f) => f.mags.map((m) => 20 * Math.log10((m + 1e-12) / (maxMag + 1e-12))));

      const svg = svgNode("svg", { viewBox: "0 0 " + W + " " + H, role: "img" });
      const desc = block.title || t("spectrogram_fallback");
      svg.appendChild(svgNode("title", {})).textContent = desc;
      svg.setAttribute("aria-label", t("spectrogram_aria"));

      const plotW = W - PAD.l - PAD.r;
      const plotH = H - PAD.t - PAD.b;
      const cellW = plotW / frames.length;
      const cellH = plotH / nBins;
      const sx = (tSec) => PAD.l + (tSec / duration) * plotW;
      const sy = (k) => H - PAD.b - (k / nBins) * plotH;

      /* heatmap */
      const heat = svgNode("g", { class: "spectrogram-heat" });
      frames.forEach((frame, fi) => {
        frame.mags.forEach((m, k) => {
          const db = 20 * Math.log10((m + 1e-12) / (maxMag + 1e-12));
          const v = 1 + Math.max(-dbRange, Math.min(0, db)) / dbRange;
          const rect = svgNode("rect", {
            x: PAD.l + fi * cellW,
            y: sy(k + 1),
            width: cellW + 0.4,
            height: cellH + 0.4,
            fill: spectroColor(v),
          });
          heat.appendChild(rect);
        });
      });
      svg.appendChild(heat);

      /* assen + labels */
      const tickAttrs = { class: "plot-tick", "font-size": 11, "font-family": "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" };
      const niceStep = (range) => {
        const raw = range / 6;
        const pow = Math.pow(10, Math.floor(Math.log10(raw)));
        const nn = raw / pow;
        return (nn < 1.5 ? 1 : nn < 3.5 ? 2 : nn < 7.5 ? 5 : 10) * pow;
      };
      const fmt = (v) => {
        if (Math.abs(v) < 1e-9) return "0";
        return Math.abs(v) >= 1000 || Math.abs(v) < 0.01 ? v.toExponential(0) : String(+v.toFixed(2));
      };

      const tstep = niceStep(duration);
      for (let tSec = 0; tSec <= duration + 1e-9; tSec += tstep) {
        const x = sx(tSec);
        svg.appendChild(svgNode("line", { x1: x, y1: PAD.t, x2: x, y2: H - PAD.b, class: "spectro-grid" }));
        const tk = svgNode("text", Object.assign({ x: x, y: H - PAD.b + 18, "text-anchor": "middle" }, tickAttrs));
        tk.textContent = fmt(tSec);
        svg.appendChild(tk);
      }
      const fstep = niceStep(maxFreq);
      for (let f = 0; f <= maxFreq + 1e-9; f += fstep) {
        const y = sy(f / lastFreqStep);
        svg.appendChild(svgNode("line", { x1: PAD.l, y1: y, x2: W - PAD.r, y2: y, class: "spectro-grid" }));
        const tk = svgNode("text", Object.assign({ x: PAD.l - 8, y: y + 4, "text-anchor": "end" }, tickAttrs));
        tk.textContent = fmt(f);
        svg.appendChild(tk);
      }

      const xa = svgNode("text", { x: W - PAD.r, y: H - PAD.b + 34, "text-anchor": "end", class: "plot-tick", "font-size": 11, "font-family": "Lexend, -apple-system, Segoe UI, sans-serif" });
      xa.textContent = block.xlabel || t("spectrogram_time");
      svg.appendChild(xa);
      const ymid = PAD.t + plotH / 2;
      const ya = svgNode("text", { x: 14, y: ymid, "text-anchor": "middle", class: "plot-tick", "font-size": 11, "font-family": "Lexend, -apple-system, Segoe UI, sans-serif", transform: "rotate(-90 14 " + ymid + ")" });
      ya.textContent = block.ylabel || t("spectrogram_freq");
      svg.appendChild(ya);

      /* hover: tijd, frequentie en sterkte */
      const overlay = svgNode("rect", { x: PAD.l, y: PAD.t, width: plotW, height: plotH, fill: "transparent" });
      svg.appendChild(overlay);
      overlay.addEventListener("mousemove", (ev) => {
        const rect = svg.getBoundingClientRect();
        const scale = W / rect.width;
        const mx = (ev.clientX - rect.left) * scale;
        const my = (ev.clientY - rect.top) * scale;
        if (mx < PAD.l || mx > W - PAD.r || my < PAD.t || my > H - PAD.b) return;
        const fi = Math.max(0, Math.min(frames.length - 1, Math.floor(((mx - PAD.l) / plotW) * frames.length)));
        const k = Math.max(0, Math.min(nBins - 1, Math.floor(((H - PAD.b - my) / plotH) * nBins)));
        const time = lastFrameTimes[fi];
        const freq = (k + 0.5) * lastFreqStep;
        const db = lastDb && lastDb[fi] ? lastDb[fi][k] : -dbRange;
        tooltip.innerHTML =
          '<span class="tt-x">t = ' + time.toFixed(2) + " s</span>" +
          "<br>f = " + freq.toFixed(1) + " Hz" +
          "<br>P = " + db.toFixed(1) + " dB";
        tooltip.style.left = mx / scale + "px";
        tooltip.style.top = my / scale + 10 + "px";
        tooltip.classList.add("show");
      });
      overlay.addEventListener("mouseleave", () => tooltip.classList.remove("show"));

      canvas.appendChild(svg);
      freqVal.textContent = (fs / fftSize).toFixed(2) + " Hz";
      timeVal.textContent = (winSize / fs).toFixed(3) + " s";
      frameVal.textContent = String(frames.length);
    }

    build();

    /* sliders */
    if (sliders && sliders.length) {
      sliders.forEach((sliderSpec) => {
        const row = el("div", "plot-slider");
        const lab = el("label", null, escapeHtml(sliderSpec.label || sliderSpec.param));
        const input = document.createElement("input");
        input.type = "range";
        input.min = sliderSpec.min;
        input.max = sliderSpec.max;
        input.step = sliderSpec.step || 1;
        input.value = sliderSpec.value;
        input.setAttribute("aria-label", sliderSpec.label || sliderSpec.param);
        const val = el("span", "slider-val", String(+Number(sliderSpec.value).toFixed(2)));
        row.appendChild(lab);
        row.appendChild(input);
        row.appendChild(val);
        card.appendChild(row);

        input.addEventListener("input", () => {
          sliderSpec.value = parseFloat(input.value);
          val.textContent = String(+sliderSpec.value.toFixed(2));
          build();
        });
      });
    }

    return card;
  }

  /* ============================================================
     Overige blokken
     ============================================================ */

  function renderFormulaBlock(block, ctx) {
    const wrap = el("div", "formula-block block");
    wrap.style.setProperty("--accent", accentColorOf(ctx));
    const label = el("div", "formula-label", escapeHtml(block.label || t("formula_fallback")));
    wrap.appendChild(label);
    const target = el("div");
    wrap.appendChild(target);
    if (window.katex) {
      try {
        window.katex.render(block.latex || "", target, {
          displayMode: true,
          throwOnError: false,
          strict: "ignore",
          trust: false,
        });
      } catch (e) {
        target.textContent = block.latex || "";
        target.style.fontFamily = "monospace";
      }
    } else {
      target.textContent = block.latex || "";
      target.style.fontFamily = "monospace";
    }
    if (block.caption) wrap.appendChild(el("div", "formula-caption", escapeHtml(block.caption)));
    return wrap;
  }

  /* Iconen per callout-type (inline SVG, past bij elke maat) */
  const CALLOUT_ICONS = {
    info: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="8" cy="8" r="6.6"/><path d="M8 7.4v4"/><circle cx="8" cy="5" r="0.6" fill="currentColor" stroke="none"/></svg>',
    tip: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M9 1.5 3.5 9H7l-1 5.5L11.5 7H8l1-5.5z"/></svg>',
    warning: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M8 2 1.8 13h12.4L8 2z"/><path d="M8 6.4v3"/><circle cx="8" cy="11.4" r="0.6" fill="currentColor" stroke="none"/></svg>',
    key: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="8" cy="8" r="6.6"/><path d="M8 4.7v6.6M5.8 6.4h3.3"/></svg>',
  };

  function renderCalloutBlock(block, ctx) {
    const kind = block.kind || "info";
    const wrap = el("div", "callout callout-kind block " + kind);
    wrap.style.setProperty("--accent", accentColorOf(ctx));
    const tagText = t("callout_" + kind);
    const icon = CALLOUT_ICONS[kind] || CALLOUT_ICONS.info;
    wrap.appendChild(el("span", "callout-tag", icon + escapeHtml(tagText)));
    wrap.appendChild(el("div", "callout-body", block.html || ""));
    return wrap;
  }

  function renderTableBlock(block, ctx) {
    const wrap = el("div", "table-wrap block");
    wrap.style.setProperty("--accent", accentColorOf(ctx));
    const table = el("table", "data-table");
    const thead = el("thead");
    const trh = el("tr");
    (block.headers || []).forEach((h) => {
      const th = el("th", null, String(h));
      th.setAttribute("scope", "col");
      trh.appendChild(th);
    });
    thead.appendChild(trh);
    table.appendChild(thead);
    const tbody = el("tbody");
    (block.rows || []).forEach((r) => {
      const tr = el("tr");
      (r || []).forEach((cell, ci) => {
        const td = el("td", null, String(cell));
        if (ci === 0) td.setAttribute("scope", "row");
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    return wrap;
  }

  /* ============================================================
     Dispatch
     ============================================================ */

  function renderBlock(block, ctx) {
    switch (block && block.type) {
      case "text":
        return el("div", "block-text block", block.html || "");
      case "formula":
        return renderFormulaBlock(block, ctx);
      case "code":
        return renderCodeBlock(block, ctx);
      case "callout":
        return renderCalloutBlock(block, ctx);
      case "table":
        return renderTableBlock(block, ctx);
      case "plot":
        return renderPlotBlock(block, ctx);
      case "spectrogram":
        return renderSpectrogramBlock(block, ctx);
      default:
        return null;
    }
  }

  function renderSection(section, index, ctx) {
    const sec = el("section", "topic-section");
    sec.id = "sec-" + (index + 1);
    const h2 = el("h2");
    h2.appendChild(el("span", "sec-num", String(index + 1).padStart(2, "0")));
    h2.appendChild(el("span", "sec-title", section.title || ""));
    sec.appendChild(h2);
    (section.blocks || []).forEach((block) => {
      const node = renderBlock(block, ctx);
      if (node) sec.appendChild(node);
    });
    return sec;
  }

  MLP.blocks.render = renderBlock;
  MLP.blocks.renderSection = renderSection;
})(window.MLP);

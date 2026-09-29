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

    if (block.title) card.appendChild(el("h3", "plot-title", escapeHtml(block.title)));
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

    /* sliders: nieuw formaat is een array; oud formaat (object) wordt genormaliseerd */
    let sliders = null;
    if (Array.isArray(spec.sliders)) {
      sliders = spec.sliders.map((s) => Object.assign({}, s));
    } else if (spec.slider) {
      sliders = [Object.assign({}, spec.slider)];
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
          const args = names.concat(["pts"]);
          const f = new Function(...args, '"use strict"; return (' + m.expr + ");");
          v = f(...vals, rawPts);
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

    /* huidige parameterwaarden (naam → waarde) */
    function paramValues() {
      const vals = {};
      (sliders || []).forEach((s) => (vals[s.param] = s.value));
      return vals;
    }

    function build() {
      canvas.innerHTML = "";
      const xr = spec.xrange || [-4, 4];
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
        if (curves.length) probe(compileExpr(curves[0].expr));
        points.forEach((p) => {
          if (xr[0] <= p.x && p.x <= xr[1]) {
            ymin = Math.min(ymin, p.y);
            ymax = Math.max(ymax, p.y);
          }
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

    /* legenda: curven + puntkleuren */
    const seen = {};
    curves.forEach((c) => {
      legend.appendChild(
        el("span", "li", '<span class="sw" style="background:' + c.color + '"></span>' + escapeHtml(c.label))
      );
    });
    (spec.pointLegend || []).forEach((pl) => {
      legend.appendChild(
        el("span", "li", '<span class="sw" style="background:' + (COLORS[pl.color] || pl.color) + '"></span>' + escapeHtml(pl.label))
      );
    });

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
          updateMetrics();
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
      default:
        return null;
    }
  }

  function renderSection(section, index, ctx) {
    const sec = el("section", "topic-section");
    sec.id = "sec-" + (index + 1);
    const h2 = el("h2");
    h2.appendChild(el("span", "sec-num", String(index + 1).padStart(2, "0")));
    h2.appendChild(el("span", "sec-title", escapeHtml(section.title || "")));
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

(() => {
  const root = document.getElementById("root");
  const contextEl = document.getElementById("context");

  const esc = (value) =>
    String(value).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  /** Renders a number, keeping null legible as "no data". */
  const fmt = (value, suffix = "") => (value === null || value === undefined ? "—" : `${value}${suffix}`);

  const setContext = (text) => {
    contextEl.textContent = text ?? "";
  };

  const isMissing = (value) => value === null || value === undefined;

  const signedPoints = (change) => `${change > 0 ? "+" : change < 0 ? "−" : ""}${Math.abs(change)} pp`;

  const oneDecimal = (value, suffix) => fmt(value?.toFixed(1), suffix);

  const count = (value) => fmt(value?.toLocaleString("en-US"));

  const MODEL_NAMES = {
    gpt: "ChatGPT",
    perplexity: "Perplexity",
    claude: "Claude",
    deepSeek: "DeepSeek",
    gemini: "Gemini",
    grok: "Grok",
    llama: "Llama",
    aiOverview: "Google AI Overview",
    copilot: "Copilot",
    googleAiMode: "Google AI Mode",
  };

  const percent = (value) => oneDecimal(value, "%");

  const leadersOf = (rows, metric) => {
    const top = Math.max(0, ...rows.map((row) => metric(row) ?? 0));
    return top > 0 ? rows.filter((row) => metric(row) === top) : [];
  };

  const rowClass = (isLeader, isOwn) => [isLeader ? "leader" : "", isOwn ? "own" : ""].join(" ").trim();

  const modelName = (id) => MODEL_NAMES[id] ?? id;

  const visibilityNote = (change) => {
    if (isMissing(change)) return "no comparison available";
    if (change === 0) return "no change";
    return `${signedPoints(change)} vs previous period`;
  };

  const positionNote = (change) => {
    if (isMissing(change)) return "no comparison available";
    if (change === 0) return "no change";
    return `${Math.abs(change)} ${change > 0 ? "better" : "worse"} than previous period`;
  };

  const measures = (entries) =>
    `<div class="measures">${entries
      .map(
        ([label, value, note]) => `<div class="measure">
          <div class="label">${label}</div>
          <div class="value">${value}</div>
          <div class="note">${note}</div>
        </div>`
      )
      .join("")}</div>`;

  const barCell = (value, label) =>
    `<div class="bar"><div class="track"><div class="fill" style="width:${Number(value ?? 0)}%"></div></div><b>${esc(label)}</b></div>`;

  const LEADER_DOT = '<span class="leader-dot"></span>';

  const VISIBLE_ROWS = 10;

  const expandable = (items, row) => ({
    bodies: `<tbody>${items.slice(0, VISIBLE_ROWS).map(row).join("")}</tbody>${
      items.length > VISIBLE_ROWS ? `<tbody id="rest" hidden>${items.slice(VISIBLE_ROWS).map(row).join("")}</tbody>` : ""
    }`,
    button:
      items.length > VISIBLE_ROWS
        ? `<button type="button" class="more" aria-expanded="false" aria-controls="rest">Show all (${items.length})</button>`
        : "",
  });

  const wireShowAll = () => {
    const button = root.querySelector(".more");
    const showAll = button?.textContent;
    button?.addEventListener("click", () => {
      const rest = root.querySelector("#rest");
      rest.hidden = !rest.hidden;
      button.textContent = rest.hidden ? showAll : "Show fewer";
      button.setAttribute("aria-expanded", String(!rest.hidden));
      reportSize();
    });
  };

  const shortDate = (day) =>
    new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

  const CHART_HEIGHT = 120;

  const niceTop = (max) => {
    const step = 10 ** Math.floor(Math.log10(max));
    return [1, 2, 4, 5, 10].map((factor) => factor * step).find((top) => top >= max);
  };

  const lineChart = ({ label, days, series, format }) => {
    const known = series.flatMap((line) => line.values).filter((value) => !isMissing(value));
    if (known.length === 0) return '<p class="empty">No data to chart.</p>';

    const top = niceTop(Math.max(...known) || 1);
    const x = (index) => (days.length === 1 ? 50 : (index / (days.length - 1)) * 100);
    const y = (value) => (1 - value / top) * CHART_HEIGHT;

    const grid = [0, top / 2, top]
      .map(
        (tick) => `<line class="${tick === 0 ? "base" : "grid"}" x1="0" x2="100%" y1="${y(tick)}" y2="${y(tick)}"/>
          <text x="0" dx="-8" y="${y(tick)}" dy="4" text-anchor="end">${esc(format(tick))}</text>`
      )
      .join("");

    const labels = [];
    let previousLabel;
    const lines = series.map((line, order) => {
      const segments = [[]];
      line.values.forEach((value, index) => {
        if (isMissing(value)) segments.push([]);
        else segments[segments.length - 1].push([x(index), value]);
      });
      const drawn = segments.filter((segment) => segment.length);
      if (drawn.length === 0) return "";

      const kind = order === 0 ? "s1" : "s2";
      const [endX, endValue] = drawn[drawn.length - 1].at(-1);
      let labelY = y(endValue);
      if (previousLabel !== undefined && Math.abs(labelY - previousLabel) < 16) {
        labelY = previousLabel + (labelY < previousLabel ? -16 : 16);
      }
      previousLabel = labelY;
      const endLabel = `${line.name ? `${line.name} ` : ""}${format(endValue)}`;
      labels.push(endLabel);

      const paths = drawn
        .filter((segment) => segment.length > 1)
        .map(
          (segment) =>
            `<polyline class="${kind}" vector-effect="non-scaling-stroke" points="${segment
              .map(([px, value]) => `${px},${(y(value) / CHART_HEIGHT) * 100}`)
              .join(" ")}"/>`
        )
        .join("");
      const points = drawn
        .filter((segment) => segment.length === 1)
        .map(([[px, value]]) => `<circle class="${kind}" cx="${px}%" cy="${y(value)}" r="3"/>`)
        .join("");

      return `<svg width="100%" height="${CHART_HEIGHT}" viewBox="0 0 100 100" preserveAspectRatio="none" overflow="visible">${paths}</svg>${points}
        <text class="end" x="${endX}%" dx="8" y="${labelY}" dy="4">${esc(endLabel)}</text>`;
    });

    const axis = (index, anchor) =>
      `<text x="${x(index)}%" y="${CHART_HEIGHT + 20}" text-anchor="${anchor}">${esc(shortDate(days[index]))}</text>`;

    const labelRoom = 16 + Math.max(...labels.map((text) => text.length)) * 8;

    return `<div class="chart" style="padding-right:${labelRoom}px"><svg role="img" aria-label="${esc(label)}" width="100%" height="${CHART_HEIGHT + 26}">${grid}${lines.join("")}${
      days.length === 1 ? axis(0, "middle") : axis(0, "start") + axis(days.length - 1, "end")
    }</svg></div>`;
  };

  const openLink = (url) => {
    if (!isHttps(url)) return;
    if (window.openai?.openExternal) window.openai.openExternal({ href: url });
    else send({ id: nextId++, method: "ui/open-link", params: { url } });
  };

  const isHttps = (url) => /^https:\/\//i.test(String(url));

  const empty = (message) => {
    root.innerHTML = `<p class="empty">${esc(message)}</p>`;
  };

  {{RENDER}}

  function show(data) {
    try {
      render(data);
    } catch (error) {
      empty("This result could not be rendered.");
    }
    reportSize();
    sizeObserver?.observe(document.documentElement);
  }

  function applyTheme(theme) {
    if (theme !== "dark" && theme !== "light") return;
    document.documentElement.setAttribute("data-theme", theme);
    document.documentElement.style.colorScheme = theme;
  }

  /*
   * The MCP Apps handshake, spoken directly over postMessage.
   *
   * The ext-apps `App` class does this for us, but it is an npm module and
   * this widget ships as one self-contained file with no build step — so the
   * four messages it needs are written out here:
   *   → ui/initialize (request)          ← host result
   *   → ui/notifications/initialized     ← ui/notifications/tool-result
   */
  const PROTOCOL_VERSION = "2026-01-26";
  let nextId = 1;
  const send = (message) => window.parent.postMessage({ jsonrpc: "2.0", ...message }, "*");

  let lastHeight = 0;
  const sizeObserver = window.ResizeObserver && new window.ResizeObserver(() => reportSize());
  function reportSize() {
    const height = Math.ceil(document.documentElement.getBoundingClientRect().height);
    if (height === lastHeight) return;
    lastHeight = height;
    send({ method: "ui/notifications/size-changed", params: { width: Math.ceil(window.innerWidth), height } });
  }

  const initializeId = nextId++;

  window.addEventListener("message", (event) => {
    const message = event.data;
    if (message?.jsonrpc !== "2.0") return;

    if (message.id === initializeId && message.result) {
      applyTheme(message.result.hostContext?.theme);
      send({ method: "ui/notifications/initialized" });
      reportSize();
      return;
    }

    if (message.method === "ui/notifications/tool-result") {
      show(message.params?.structuredContent);
      return;
    }

    if (message.method === "ui/notifications/host-context-changed") {
      applyTheme(message.params?.theme);
      return;
    }

    // The host pings to check the app is alive; an unanswered ping tears it down.
    if (message.method === "ping" && message.id !== undefined) {
      send({ id: message.id, result: {} });
    }
  });

  send({
    id: initializeId,
    method: "ui/initialize",
    params: {
      appInfo: { name: "{{APP}}", version: "1.0.0" },
      appCapabilities: {},
      protocolVersion: PROTOCOL_VERSION,
    },
  });

  /*
   * ChatGPT's Apps SDK hands the widget its data on `window.openai` and
   * refreshes it by dispatching `openai:set_globals`. Claude speaks the MCP
   * Apps handshake above instead; both paths end in the same `show`.
   *
   * This stays last: `show` reports the size, which needs the handshake's
   * `send` and `lastHeight`, and the host times out unless `ui/initialize` goes out.
   */
  if (window.openai) {
    applyTheme(window.openai.theme);
    if (window.openai.toolOutput) show(window.openai.toolOutput);

    window.addEventListener("openai:set_globals", (event) => {
      const globals = event.detail?.globals ?? window.openai ?? {};
      if (globals.theme) applyTheme(globals.theme);
      if (globals.toolOutput) show(globals.toolOutput);
    });
  }
})();

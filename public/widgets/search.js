function render(data) {
  const isAi = !("by" in data);
  const source = isAi ? "Google AI search" : "Google Search";
  setContext(source);

  const rate = (row) => (row.impressions ? percent(row.ctr * 100) : "—");

  if (data.by) {
    const rows = data.data ?? [];
    if (rows.length === 0) {
      empty(`${source} recorded nothing in this period.`);
      return;
    }

    const heading = data.by === "query" ? "Query" : "Page";
    const most = Math.max(1, ...rows.map((row) => row.clicks));
    const leaders = leadersOf(rows, (row) => row.clicks);
    let title = `No clicks from ${source} in this period`;
    if (leaders.length === 1) title = `“${leaders[0][data.by]}” brings the most clicks`;
    if (leaders.length > 1) title = `${leaders.length} ${data.by === "query" ? "queries" : "pages"} tie for the most clicks`;

    const table = expandable(rows, (row) => {
      const position = oneDecimal(row.position);
      const isLeader = leaders.includes(row);

      return `<tr class="${rowClass(isLeader)}">
        <td class="name">
          <b>${esc(row[data.by])}</b>${isLeader ? LEADER_DOT : ""}
          <small class="details">${count(row.impressions)} impressions · CTR ${rate(row)} · position ${position}</small>
        </td>
        <td>${barCell((row.clicks / most) * 100, count(row.clicks))}</td>
        <td class="wide">${count(row.impressions)}</td>
        <td class="wide">${rate(row)}</td>
        <td class="wide">${position}</td>
      </tr>`;
    });

    root.innerHTML = `
      <h1>${esc(title)}</h1>
      <p class="sub">The most clicked entries of the period. Position is the average place in Google results, lower is better.</p>
      <table>
        <thead>
          <tr>
            <th class="name">${heading}</th>
            <th class="main">Clicks</th>
            <th class="wide">Impressions</th>
            <th class="wide">CTR</th>
            <th class="wide">Position</th>
          </tr>
        </thead>
        ${table.bodies}
      </table>
      ${table.button}`;
    wireShowAll();
    return;
  }

  const summary = isAi ? data : data.summary;
  const timeline = summary.timeline ?? [];
  const chart = (name, key) => `<h2>${name} per day</h2>${lineChart({
    label: `${source} ${name.toLowerCase()} per day`,
    days: timeline.map((point) => point.date),
    series: [{ values: timeline.map((point) => point[key]) }],
    format: count,
  })}`;

  root.innerHTML = `
    <h1>${
      summary.impressions
        ? `${source} brought ${count(summary.clicks)} clicks from ${count(summary.impressions)} impressions`
        : `${source} in this period`
    }</h1>
    <p class="sub">CTR is the share of impressions that ended in a click.${
      summary.impressions > 0 && !isMissing(summary.position)
        ? ` Average position: ${oneDecimal(summary.position)}, lower is better.`
        : ""
    }</p>
    ${measures([
      ["Clicks", count(summary.clicks), "in the period"],
      ["Impressions", count(summary.impressions), "in the period"],
      ["CTR", rate(summary), "clicks per impression"],
    ])}
    ${chart("Clicks", "clicks")}
    ${chart("Impressions", "impressions")}`;
}

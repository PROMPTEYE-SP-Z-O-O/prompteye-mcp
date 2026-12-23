function render(data) {
  setContext(["Report", data.brand].filter(Boolean).join(" · "));

  if (data.status === "error") {
    empty("This report could not be prepared.");
    return;
  }
  if (data.status !== "ready") {
    empty("The report is being prepared. Ask for it again in a few minutes.");
    return;
  }

  const models = data.models ?? [];
  const competitors = data.competitors ?? [];

  const modelRow = (entry) => {
    const answers = count(entry.answers);

    return `<tr>
      <td class="name">
        <b>${esc(modelName(entry.model))}</b>
        <small class="details">Answers ${answers}</small>
      </td>
      <td>${barCell(entry.score, fmt(entry.score, "%"))}</td>
      <td class="wide">${answers}</td>
      <td>${oneDecimal(entry.averagePosition)}</td>
    </tr>`;
  };

  const own = isMissing(data.score) ? [] : [{ name: data.brand, score: data.score, isOwn: true }];
  const ranking = [...competitors, ...own].sort((a, b) => b.score - a.score);
  const leaders = leadersOf(ranking, (entry) => entry.score);

  const rankingRow = (entry) => {
    const isLeader = leaders.includes(entry);

    return `<tr class="${rowClass(isLeader, entry.isOwn)}">
      <td class="name">
        <b>${esc(entry.name)}</b>${isLeader ? LEADER_DOT : ""}
        ${entry.isOwn ? "<small>Your brand</small>" : ""}
      </td>
      <td>${barCell(entry.score, fmt(entry.score, "%"))}</td>
    </tr>`;
  };

  const table = expandable(ranking, rankingRow);

  root.innerHTML = `
    <h1>${esc(
      isMissing(data.score) ? `Visibility report for ${data.brand}` : `${data.brand} has ${data.score}% visibility in AI answers`
    )}</h1>
    <p class="sub">Visibility is the share of AI answers that name the brand.</p>
    ${measures([
      ["Visibility", fmt(data.score, "%"), "across the assistants asked"],
      ["Monthly searches", count(data.monthlySearches), "behind the prompts"],
      ["Prompts asked", count(data.prompts?.length), esc(data.industry ?? "")],
    ])}
    ${
      models.length
        ? `<h2>By model</h2>
          <table>
            <thead>
              <tr>
                <th class="name">Model</th>
                <th class="main">Visibility</th>
                <th class="wide">Answers</th>
                <th>Average<br />position</th>
              </tr>
            </thead>
            <tbody>${models.map(modelRow).join("")}</tbody>
          </table>`
        : ""
    }
    ${
      competitors.length
        ? `<h2>Compared with other brands</h2>
          <table>
            <thead><tr><th class="name">Brand</th><th class="main">Visibility</th></tr></thead>
            ${table.bodies}
          </table>
          ${table.button}`
        : ""
    }`;
  wireShowAll();
}

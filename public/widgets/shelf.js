function render(data) {
  const shop = data.clientShop?.name ?? "Your shop";
  setContext(["Product shelf", data.clientShop?.name, "ChatGPT"].filter(Boolean).join(" · "));

  if (!data.boxes) {
    empty("ChatGPT showed no product boxes for these prompts in this period.");
    return;
  }

  const weeks = data.weeks ?? [];
  const prompts = data.prompts ?? [];
  const ahead = data.shopsAheadOfClient ?? [];

  const table = expandable(prompts, (row) => {
    const position = oneDecimal(row.meanPosition);

    return `<tr>
      <td class="name">
        <b>${esc(data.promptTexts?.[row.promptId] ?? `Prompt ${row.promptId}`)}</b>
        <small class="details">Share ${percent(row.share)} · position ${position}</small>
      </td>
      <td>${barCell(row.presence, percent(row.presence))}</td>
      <td class="wide">${percent(row.share)}</td>
      <td class="wide">${position}</td>
    </tr>`;
  });

  root.innerHTML = `
    <h1>${esc(
      data.presence ? `${shop} is in ${percent(data.presence)} of ChatGPT's product boxes` : `${shop} is in none of ChatGPT's product boxes`
    )}</h1>
    <p class="sub">Presence is the share of boxes that carried the shop. Share is its part of all the places in the boxes.</p>
    ${measures([
      ["Presence", percent(data.presence), `of ${count(data.boxes)} boxes`],
      ["Share", percent(data.share), "of all places"],
      ["Prompts with boxes", count(data.promptsWithBoxes), `of ${count(data.promptsTotal)} measured`],
    ])}
    <h2>Week by week</h2>
    ${lineChart({
      label: "Presence and share per week",
      days: weeks.map((week) => week.from),
      series: [
        { name: "Presence", values: weeks.map((week) => week.presence) },
        { name: "Share", values: weeks.map((week) => week.share) },
      ],
      format: (value) => `${Math.round(value * 10) / 10}%`,
    })}
    ${
      ahead.length
        ? `<h2>Shops ahead of you</h2>
          <table>
            <thead><tr><th class="name">Shop</th><th class="name">Address</th></tr></thead>
            <tbody>${ahead
              .map((other) => `<tr><td class="name"><b>${esc(other.name)}</b></td><td class="name">${esc(other.host)}</td></tr>`)
              .join("")}</tbody>
          </table>`
        : ""
    }
    <h2>Prompts</h2>
    <table>
      <thead>
        <tr>
          <th class="name">Prompt</th>
          <th class="main">Presence</th>
          <th class="wide">Share</th>
          <th class="wide">Mean<br />position</th>
        </tr>
      </thead>
      ${table.bodies}
    </table>
    ${table.button}`;
  wireShowAll();
}

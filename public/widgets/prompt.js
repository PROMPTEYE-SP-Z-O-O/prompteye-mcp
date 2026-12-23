function render(data) {
  const models = [...(data?.byModel ?? [])].sort((a, b) => (b.metrics.visibility ?? -1) - (a.metrics.visibility ?? -1));
  setContext(["Prompt", data?.projectName].filter(Boolean).join(" · "));

  const brand = data?.brand ?? "your brand";
  const measured = models.filter((entry) => !isMissing(entry.metrics.visibility));
  const top = measured.length ? measured[0].metrics.visibility : 0;
  const leaders = leadersOf(measured, (entry) => entry.metrics.visibility);
  const never = measured.filter((entry) => entry.metrics.visibility === 0);
  const names = (entries) =>
    new Intl.ListFormat("en-GB").format(entries.map((entry) => modelName(entry.model)));

  const conclusion = () => {
    if (measured.length === 0) return "No assistant has been measured on this prompt yet";
    if (top === 0) return `No measured assistant names ${brand} on this prompt`;
    if (measured.length === 1) return `${names(measured)} names ${brand} in ${top}% of answers`;
    if (leaders.length === measured.length) return `Every measured assistant names ${brand} equally often`;

    const most = `${names(leaders)} ${leaders.length === 1 ? "names" : "name"} ${brand} most often`;
    return never.length ? `${most}, ${names(never)} never ${never.length === 1 ? "does" : "do"}` : most;
  };

  const row = (entry) => {
    const visibility = entry.metrics.visibility;
    const isLeader = leaders.includes(entry);
    const unanswered = fmt(entry.unansweredAnswers);

    return `<tr class="${rowClass(isLeader)}">
      <td class="name">
        <b>${esc(modelName(entry.model))}</b>${isLeader ? LEADER_DOT : ""}
        <small class="details">Unanswered ${esc(unanswered)}</small>
      </td>
      <td>${barCell(visibility, fmt(visibility, "%"))}</td>
      <td>${oneDecimal(entry.metrics.averagePosition)}</td>
      <td class="wide">${esc(unanswered)}</td>
    </tr>`;
  };

  root.innerHTML = `
    <h1>${esc(conclusion())}</h1>
    <p class="quote">“${esc(data.prompt)}”</p>
    <p class="sub">Visibility is the share of AI answers that name the brand. “—” means not measured.</p>
    ${measures([
      ["Visibility", fmt(data.metrics?.visibility, "%"), visibilityNote(data.change?.visibility)],
      ["Average position", oneDecimal(data.metrics?.averagePosition), positionNote(data.change?.averagePosition)],
      [
        "Models naming the brand",
        measured.length ? measured.length - never.length : "—",
        `of ${measured.length} measured`,
      ],
    ])}
    <table>
      <thead>
        <tr>
          <th class="name">Model</th>
          <th class="main">Visibility<small>per model</small></th>
          <th>Average<br />position</th>
          <th class="wide">Unanswered<br />answers</th>
        </tr>
      </thead>
      <tbody>${models.map(row).join("")}</tbody>
    </table>`;
}

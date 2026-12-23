/** The prompts a project is tracked on, with what each one earned in the period. */
function render(data) {
  const prompts = data?.data ?? [];
  setContext(["Prompts", data?.projectName].filter(Boolean).join(" · "));

  if (prompts.length === 0) {
    empty("No prompts match these filters. Add prompts or change the filters.");
    return;
  }

  const measured = prompts.filter((prompt) => !isMissing(prompt.metrics?.visibility));
  const named = measured.filter((prompt) => prompt.metrics.visibility > 0).length;
  const average = measured.length
    ? Math.round((measured.reduce((sum, prompt) => sum + prompt.metrics.visibility, 0) / measured.length) * 10) / 10
    : null;
  const scope = data.nextCursor ? "on this page" : "listed";
  const title = measured.length
    ? `AI names ${data.brand ?? "your brand"} on ${named} of ${measured.length} prompts${data.nextCursor ? " on this page" : ""}`
    : "Prompts tracked in AI answers";

  const points = (change) => (isMissing(change) ? "—" : signedPoints(change));

  const row = (prompt) => {
    const visibility = prompt.metrics?.visibility;
    const details = [
      prompt.status !== "active" ? prompt.status : "",
      prompt.businessPriority ? `${prompt.businessPriority.replace("_", " ")} priority` : "",
      ...(prompt.categories ?? []).slice(0, 2),
    ]
      .filter(Boolean)
      .join(" · ");

    return `<tr>
      <td class="name"><b>${esc(prompt.prompt)}</b>${details ? `<small>${esc(details)}</small>` : ""}<small class="details">Change ${points(prompt.change?.visibility)}</small></td>
      <td>${barCell(visibility, fmt(visibility, "%"))}</td>
      <td class="wide ${prompt.change?.visibility < 0 ? "down" : "up"}">${points(prompt.change?.visibility)}</td>
    </tr>`;
  };

  const table = expandable(prompts, row);

  root.innerHTML = `
    <h1>${esc(title)}</h1>
    <p class="sub">Visibility is the share of AI answers to a prompt that name the brand. Newest prompts come first.${
      data.nextCursor ? " The numbers cover this page only." : ""
    }</p>
    ${measures([
      ["Average visibility", fmt(average, "%"), `across ${measured.length} measured prompts`],
      ["Prompts", prompts.length, scope],
      ["Never named", measured.length ? measured.length - named : "—", "measured at 0%"],
    ])}
    <table>
      <thead>
        <tr>
          <th class="name">Prompt</th>
          <th class="main">Visibility<small>all models</small></th>
          <th class="wide">Change</th>
        </tr>
      </thead>
      ${table.bodies}
    </table>
    ${table.button}
    ${data.nextCursor ? '<p class="next">More prompts follow on the next page.</p>' : ""}`;

  wireShowAll();
}

/** Brands answering alongside the project's own, ranked by visibility, then position. */
function render(data) {
  const brands = data?.data ?? [];
  setContext(["Competitors", data?.projectName, modelName(data?.model)].filter(Boolean).join(" · "));

  if (brands.length === 0) {
    empty("AI named no brands on these prompts in this period.");
    return;
  }

  const own = brands.find((brand) => brand.ownBrand);
  const leader = brands[0];
  const ownTitle = isMissing(own?.rank)
    ? `${leader.brand} leads AI answers, ahead of ${own?.brand}`
    : `${own?.brand} ranks #${own?.rank} in AI answers, ${leader.brand} leads`;
  const title = own && own !== leader ? ownTitle : `${leader.brand} ranks first in AI answers`;

  const row = (brand) => {
    const visibility = brand.metrics?.visibility;
    const share = fmt(brand.shareOfVoice, "%");
    const cited = fmt(brand.citedAnswers);
    return `<tr class="${rowClass(brand === leader, brand.ownBrand)}">
      <td class="num"><b>${esc(fmt(brand.rank))}</b></td>
      <td class="name">
        <b>${esc(brand.brand)}</b>${brand === leader ? LEADER_DOT : ""}
        ${brand.ownBrand ? "<small>Your brand</small>" : ""}
        <small class="details">Share of voice ${share}</small>
        <small class="details">Cited in ${cited}</small>
      </td>
      <td>${barCell(visibility, fmt(visibility, "%"))}</td>
      <td>${oneDecimal(brand.metrics?.averagePosition)}</td>
      <td class="wide">${share}</td>
      <td class="wide">${cited}</td>
    </tr>`;
  };

  root.innerHTML = `
    <h1>${esc(title)}</h1>
    <p class="sub">Visibility is the share of AI answers that name the brand. The ranking follows visibility, then average position.</p>
    ${
      own
        ? measures([
            ["Your visibility", fmt(own.metrics?.visibility, "%"), visibilityNote(own.change?.visibility)],
            ["Average position", oneDecimal(own.metrics?.averagePosition), positionNote(own.change?.averagePosition)],
            ["Share of voice", fmt(own.shareOfVoice, "%"), "split across all brands"],
          ])
        : ""
    }
    <table>
      <thead>
        <tr>
          <th class="num">#</th>
          <th class="name">Brand</th>
          <th class="main">Visibility<small>${data.model ? esc(modelName(data.model)) : "all models"}</small></th>
          <th>Average<br />position</th>
          <th class="wide">Share<br />of voice</th>
          <th class="wide">Answers<br />citing it</th>
        </tr>
      </thead>
      <tbody>${brands.map(row).join("")}</tbody>
    </table>`;
}

/** The domains the assistants leaned on, ranked by how often they were cited. */
function render(data) {
  const domains = data?.data ?? [];
  setContext(["Sources", data?.projectName ?? data?.brand, modelName(data?.model)].filter(Boolean).join(" · "));

  if (domains.length === 0) {
    empty("No domains were cited on these prompts in this period.");
    return;
  }

  const sumShare = (entries) => entries.reduce((sum, domain) => sum + (domain.share ?? 0), 0);
  const own = domains.filter((domain) => domain.ownDomain);
  const isWholeList = sumShare(domains) > 99.99;

  let title = isWholeList ? "No counted citation went to your own pages" : `Your pages are not in the top ${domains.length} cited domains`;
  if (own.length) {
    title = `Own pages${isWholeList ? "" : ` in the top ${domains.length}`} carry ${percent(sumShare(own))} of the citations`;
  }

  const leaders = leadersOf(domains, (domain) => domain.sourceOccurrences);
  const row = (domain, index) => {
    const isLeader = leaders.includes(domain);

    return `<tr class="${rowClass(isLeader, domain.ownDomain)}">
      <td class="num"><b>${index + 1}</b></td>
      <td class="name">
        <b>${esc(domain.domain)}</b>${isLeader ? LEADER_DOT : ""}
        ${domain.ownDomain ? "<small>Your domain</small>" : ""}
        <small class="details">Occurrences ${esc(fmt(domain.sourceOccurrences))}</small>
      </td>
      <td>${barCell(domain.share, percent(domain.share))}</td>
      <td class="wide">${esc(fmt(domain.sourceOccurrences))}</td>
    </tr>`;
  };

  root.innerHTML = `
    <h1>${esc(title)}</h1>
    <p class="sub">Share is a domain's part of all the source citations counted on these prompts in this period. Domains are ordered by how often they were cited.</p>
    <table>
      <thead>
        <tr>
          <th class="num">#</th>
          <th class="name">Domain</th>
          <th class="main">Share<small>${data.model ? esc(modelName(data.model)) : "all models"}</small></th>
          <th class="wide">Occurrences</th>
        </tr>
      </thead>
      <tbody>${domains.map(row).join("")}</tbody>
    </table>`;
}

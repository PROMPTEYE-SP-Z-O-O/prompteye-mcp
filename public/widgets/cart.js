function render(data) {
  const cart = data?.data ?? {};
  const items = cart.items ?? [];
  setContext("Backlink cart");

  if (items.length === 0) {
    empty("The cart is empty. Placements you pick will appear here.");
    return;
  }

  const money = (amount, currency) => `${count(amount)} ${esc(currency)}`;
  const typeName = (type) => {
    const words = String(type).replace(/([A-Z])/g, " $1").toLowerCase();
    return words.charAt(0).toUpperCase() + words.slice(1);
  };

  const row = (item) => {
    const content = item.content ? "Attached" : "Missing";
    const type = esc(typeName(item.type));

    return `<tr>
      <td class="name">
        <b>${esc(item.domain ?? item.url)}</b>
        <small class="details">${type} · content ${content.toLowerCase()}</small>
      </td>
      <td class="wide">${type}</td>
      <td class="wide">${content}</td>
      <td><b>${money(item.price, item.currency)}</b></td>
    </tr>`;
  };

  root.innerHTML = `
    <h1>${items.length} ${items.length === 1 ? "placement" : "placements"} in the cart</h1>
    <p class="sub">Prices are the ones seen when each line was added; PromptEye checks the live price before payment. Nothing is bought here.</p>
    ${measures((cart.totals ?? []).map((total) => [`Total ${esc(total.currency)}`, count(total.amount), "prices when added"]))}
    <table>
      <thead>
        <tr>
          <th class="name">Domain</th>
          <th class="wide">Type</th>
          <th class="wide">Content</th>
          <th>Price</th>
        </tr>
      </thead>
      <tbody>${items.map(row).join("")}</tbody>
    </table>
    ${isHttps(cart.cartUrl) ? '<button type="button" class="action">Open the cart in PromptEye</button>' : ""}`;

  root.querySelector(".action")?.addEventListener("click", () => openLink(cart.cartUrl));
}

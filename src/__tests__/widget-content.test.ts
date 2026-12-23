import vm from "vm";
import { widgetScript } from "../widgets.js";

function run(name: string, toolOutput: unknown) {
  const clicks = new Map<string, () => void>();
  const opened: unknown[] = [];
  const sent: { method?: string; params?: unknown }[] = [];
  const root = {
    innerHTML: "",
    querySelector: (selector: string) => ({
      addEventListener: (_type: string, listener: () => void) => clicks.set(selector, listener),
    }),
  };
  const document = {
    getElementById: (id: string) => (id === "root" ? root : { textContent: "" }),
    documentElement: { setAttribute: () => undefined, style: {}, getBoundingClientRect: () => ({ height: 400 }) },
  };
  const window = {
    openai: { theme: "light", toolOutput, openExternal: undefined as undefined | ((link: unknown) => void) },
    innerWidth: 700,
    addEventListener: () => undefined,
    parent: { postMessage: (message: { method?: string }) => sent.push(message) },
  };

  vm.runInNewContext(String(widgetScript(name)), { window, document });
  return { html: root.innerHTML, clicks, opened, sent, window };
}

const render = (name: string, toolOutput: unknown): string => run(name, toolOutput).html;

const prompt = (visibility: number | null) => ({
  prompt: "best crm",
  status: "active",
  categories: [],
  businessPriority: null,
  metrics: { visibility },
  change: null,
});

const brand = (rank: number, name: string, ownBrand: boolean) => ({
  rank,
  brand: name,
  ownBrand,
  metrics: { visibility: 40, averagePosition: 2 },
  change: null,
  shareOfVoice: 10,
  citedAnswers: 1,
});

const domain = (name: string, share: number, ownDomain: boolean) => ({
  domain: name,
  share,
  ownDomain,
  sourceOccurrences: 3,
});

describe("widget content", () => {
  it("counts only measured prompts as named or never named", () => {
    const html = render("prompts", { data: [prompt(50), prompt(0), prompt(null)], brand: "Acme", nextCursor: null });

    expect(html).toContain("AI names Acme on 1 of 2 prompts");
    expect(html).toMatch(/Never named<\/div>\s*<div class="value">1</);
  });

  it("shows the true rank of the own brand added past the limit", () => {
    const html = render("competitors", { data: [brand(1, "Rival", false), brand(37, "Acme", true)] });

    expect(html).toContain("Acme ranks #37 in AI answers, Rival leads");
    expect(html).toContain('<td class="num"><b>37</b></td>');
  });

  it("claims no own citations only for the domains it was given", () => {
    const partial = render("sources", { data: [domain("a.example", 30, false)] });
    const own = render("sources", { data: [domain("a.example", 87.6, false), domain("acme.example", 12.4, true)] });

    expect(partial).toContain("Your pages are not in the top 1 cited domains");
    expect(own).toContain("Own pages carry 12.4% of the citations");
  });

  it("keeps an unmeasured model apart from one that never names the brand", () => {
    const entry = (model: string, visibility: number | null) => ({ model, metrics: { visibility, averagePosition: null } });
    const html = render("prompt", {
      prompt: "<img> crm",
      brand: "Acme",
      byModel: [entry("perplexity", 0), entry("gemini", 60), entry("claude", null)],
      metrics: { visibility: 30, averagePosition: null },
      change: null,
    });

    expect(html).toContain("Gemini names Acme most often, Perplexity never does");
    expect(html).toContain("of 2 measured");
    expect(html).toContain("&lt;img&gt; crm");
  });

  const cart = (cartUrl: string) => ({
    data: {
      items: [{ domain: "a.example", url: "https://a.example", type: "linkInsert", price: 100, currency: "PLN" }],
      totals: [
        { currency: "PLN", amount: 100 },
        { currency: "EUR", amount: 40 },
      ],
      cartUrl,
    },
  });

  it("shows one total per currency and asks the host to open an https cart only", () => {
    const widget = run("cart", cart("https://app.example/cart"));
    widget.clicks.get(".action")?.();

    expect(widget.html).toContain("Total PLN");
    expect(widget.html).toContain("Total EUR");
    expect(widget.sent.find((message) => message.method === "ui/open-link")?.params).toEqual({ url: "https://app.example/cart" });
    expect(render("cart", cart("javascript:alert(1)"))).not.toContain("Open the cart");
  });

  it("opens the cart through ChatGPT when it offers that", () => {
    const widget = run("cart", cart("https://app.example/cart"));
    const links: unknown[] = [];
    widget.window.openai.openExternal = (link) => links.push(link);
    widget.clicks.get(".action")?.();

    expect(links).toEqual([{ href: "https://app.example/cart" }]);
  });

  it("reads both shapes of search results", () => {
    const totals = { clicks: 5, impressions: 200, ctr: 0.025, timeline: [{ date: "2026-12-01", clicks: 5, impressions: 200 }] };

    expect(render("search", totals)).toContain("Google AI search brought 5 clicks from 200 impressions");
    expect(render("search", { by: null, summary: { ...totals, position: 4 }, data: null })).toContain("2.5%");
    expect(
      render("search", { by: "query", summary: null, data: [{ query: "<b>crm", clicks: 5, impressions: 200, ctr: 0.025, position: 4 }] })
    ).toContain("&lt;b&gt;crm");
  });

  it("leaves a gap in the shelf chart for a week without boxes", () => {
    const week = (from: string, value: number | null) => ({ from, share: value, presence: value });
    const html = render("shelf", {
      boxes: 4,
      presence: 50,
      share: 10,
      promptsWithBoxes: 1,
      promptsTotal: 2,
      clientShop: null,
      weeks: [week("2026-11-02", 10), week("2026-11-09", null), week("2026-11-16", 20)],
      prompts: [],
    });

    expect(html).not.toContain("<polyline");
    expect(html.match(/<circle/g)).toHaveLength(4);
  });

  const report = (score: number, rival: number) => ({
    status: "ready",
    brand: "Acme",
    score,
    email: "owner@lead.example",
    contacts: [{ email: "person@lead.example", phone: "+48 600 000 000", inviteeEmail: "guest@lead.example" }],
    models: [{ model: "gpt", score: null, answers: null, averagePosition: null }],
    competitors: [{ name: "Rival", score: rival }],
    prompts: ["q"],
  });
  const leaderRow = (name: string) => new RegExp(`<tr class="leader[^"]*">\\s*<td class="name">\\s*<b>${name}</b>`);

  it("ranks the own brand among the others when it leads", () => {
    const html = render("report", report(60, 40));

    expect(html).toMatch(leaderRow("Acme"));
    expect(html).not.toMatch(leaderRow("Rival"));
    expect(html).toContain("Your brand");
  });

  it("gives the leader dot to the rival that leads", () => {
    const html = render("report", report(40, 60));

    expect(html).toMatch(leaderRow("Rival"));
    expect(html).not.toMatch(leaderRow("Acme"));
    expect(html.indexOf("<b>Rival</b>")).toBeLessThan(html.indexOf("<b>Acme</b>"));
  });

  it("never renders who asked to be contacted", () => {
    const html = render("report", report(40, 40));

    expect(html).toContain("ChatGPT");
    expect(html).not.toMatch(/lead\.example|600 000/);
  });

  it("names no single winner when queries tie for the most clicks", () => {
    const row = (query: string) => ({ query, clicks: 5, impressions: 200, ctr: 0.025, position: 4 });
    const html = render("search", { by: "query", summary: null, data: [row("a"), row("b")] });

    expect(html).toContain("2 queries tie for the most clicks");
    expect(html.match(/class="leader-dot"/g)).toHaveLength(2);
  });

  it("shows no position and claims nothing when there were no impressions", () => {
    const html = render("search", { by: null, summary: { clicks: 0, impressions: 0, ctr: 0, position: 0, timeline: [] } });

    expect(html).toContain("Google Search in this period");
    expect(html).not.toContain("Average position");
  });

  it("copes with a competitor ranking that carries no rank", () => {
    const unranked = (name: string, ownBrand: boolean) => ({ ...brand(1, name, ownBrand), rank: undefined });
    const html = render("competitors", { data: [unranked("Rival", false), unranked("Acme", true)] });

    expect(html).toContain("Rival leads AI answers, ahead of Acme");
    expect(html).not.toContain("undefined");
  });
});

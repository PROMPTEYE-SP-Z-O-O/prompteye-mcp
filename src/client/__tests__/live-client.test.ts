import { PromptEyeApi, type FetchLike } from "../../api/index.js";
import { createLiveClient } from "../live-client.js";

const LIVE_PROJECT = {
  id: "k9live0project",
  name: "Acme — Germany",
  brand: "Acme",
  domain: "acme.example",
  country: "DE",
  label: null,
  alternativeBrandNames: [],
  alternativeDomains: [],
  excludedCompetitors: [],
  accessRole: "READ_ONLY",
  createdAt: "2026-09-01T10:00:00.000Z",
};

const LIVE_PROMPT = {
  id: "p1",
  prompt: "best crm for agencies",
  keyword: "",
  status: "active",
  categories: ["Comparison"],
  subcategories: [],
  groupId: null,
  createdAt: "2026-08-14T11:02:47.000Z",
  aiTraffic: 1900,
  businessPriority: "high",
  businessPriorityReason: null,
  metrics: { visibility: 66.7, reachIndex: 61, averagePosition: 2.1 },
  change: { visibility: 8.3, reachIndex: 6, averagePosition: -0.4 },
};

const LIVE_GROUP = {
  id: "g1",
  name: "Comparison queries",
  order: 1,
  promptCount: 12,
  aiTrafficTotal: 8400,
  metrics: { visibility: 58.3, reachIndex: 55, averagePosition: 2.6 },
};

const LIVE_GROUP_SETTINGS = { id: "g1", name: "Overall", description: null, order: 2, promptCount: 0 };

const LIVE_DOMAIN = { domain: "acme.example", sourceOccurrences: 18, share: 5, ownDomain: true };

const LIVE_COMPETITOR = {
  brand: "Rival",
  ownBrand: false,
  metrics: { visibility: 48.1, reachIndex: 45, averagePosition: 3.1 },
  change: null,
  shareOfVoice: 18,
  citedAnswers: 31,
  citationShare: 10,
};

const LIVE_GOOGLE_STATUS = {
  searchConsole: {
    connected: true,
    siteUrl: "sc-domain:acme.example",
    permissionLevel: "siteOwner",
    sync: { lastSyncedAt: "2026-09-20T04:12:31.000Z", failedSince: null, error: null },
  },
  analytics: { connected: false, propertyId: null, propertyName: null, accountName: null, sync: null },
};

const LIVE_SEARCH = {
  clicks: 320,
  impressions: 8400,
  ctr: 0.0381,
  position: 8.4,
  timeline: [{ date: "2026-09-19", clicks: 11, impressions: 290 }],
};

const LIVE_AI_SEARCH = {
  clicks: 12,
  impressions: 640,
  ctr: 0.0188,
  timeline: [{ date: "2026-09-19", clicks: 1, impressions: 30 }],
};

const LIVE_SEARCH_QUERY = {
  query: "best crm for agencies",
  clicks: 42,
  impressions: 910,
  ctr: 0.0462,
  position: 6.1,
};

const LIVE_SEARCH_PAGE = {
  page: "https://acme.example/pricing",
  clicks: 31,
  impressions: 960,
  ctr: 0.0323,
  position: 5.4,
};

const LIVE_ANALYTICS = {
  sessions: 120,
  engagedSessions: 84,
  engagementRate: 0.7,
  averageSessionDuration: 96.4,
  keyEvents: 9,
};

const LIVE_INTEGRATIONS_STATUS = {
  searchConsole: { connected: true, reason: null },
  analytics: { connected: false, reason: "not_connected" },
  botLogs: { connected: true, reason: null },
  sitemap: { connected: true, reason: "sync_failing" },
};

const LIVE_ANALYTICS_SOURCE = { source: "chatgpt.com", sessions: 78, keyEvents: 6 };
const LIVE_ANALYTICS_PAGE = { page: "/pricing", sessions: 22, keyEvents: 3 };

/**
 * The Google endpoints, matched on the segment after `/google/` and tried
 * before the rest: `/traffic/google/analytics/sources` ends exactly like `/sources`.
 */
function googleBody(pathname: string): unknown {
  const endpoint = pathname.split("/google/")[1];
  if (endpoint === undefined) return undefined;

  return {
    status: LIVE_GOOGLE_STATUS,
    search: LIVE_SEARCH,
    "search/ai": LIVE_AI_SEARCH,
    "search/queries": { data: [LIVE_SEARCH_QUERY], nextCursor: null },
    "search/pages": { data: [LIVE_SEARCH_PAGE], nextCursor: null },
    analytics: LIVE_ANALYTICS,
    "analytics/sources": { data: [LIVE_ANALYTICS_SOURCE], nextCursor: null },
    "analytics/pages": { data: [LIVE_ANALYTICS_PAGE], nextCursor: null },
  }[endpoint];
}

const RANGE = { startDate: "2026-08-16", endDate: "2026-09-15" };

type Call = { path: string; method: string; body: unknown };

const LIVE_COMPETITOR_GROUP = { id: "g1", name: "PKO BP", aliases: ["PKO Bank Polski"], excludedNames: [] };

const LIVE_BY_MODEL = [
  { model: "gpt", metrics: { visibility: 100, averagePosition: 2 }, unansweredAnswers: 0 },
  { model: "aio", metrics: { visibility: null, averagePosition: null }, unansweredAnswers: 3 },
];

/** An API that knows one project and one prompt, recording what it is asked for. */
function liveClient() {
  const calls: Call[] = [];
  const fetch: FetchLike = async (url, init) => {
    const { pathname, search } = new URL(url);
    calls.push({
      path: pathname + search,
      method: init.method ?? "GET",
      body: typeof init.body === "string" ? JSON.parse(init.body) : undefined,
    });

    if (pathname.includes("/competitors/groups")) {
      const groups = pathname.endsWith("/competitors/groups") ? { data: [LIVE_COMPETITOR_GROUP] } : LIVE_COMPETITOR_GROUP;
      return new Response(JSON.stringify(groups), { status: 200 });
    }

    if (init.method === "DELETE") {
      return new Response(null, { status: 204 });
    }

    if (init.method === "POST" && pathname.endsWith("/reject")) {
      return new Response(null, { status: 204 });
    }

    if (init.method === "POST") {
      const created =
        pathname === "/v1/projects"
          ? LIVE_PROJECT
          : pathname.endsWith("/groups")
            ? LIVE_GROUP_SETTINGS
            : pathname === "/v1/feedback"
              ? { status: "sent", receivedAt: "2026-09-29T15:40:00.000Z" }
              : { data: [{ id: "p2", prompt: "how much does acme cost", groupName: "Pricing" }] };
      return new Response(JSON.stringify(created), { status: 201 });
    }

    if (init.method === "PATCH") {
      const patched =
        pathname === `/v1/projects/${LIVE_PROJECT.id}`
          ? LIVE_PROJECT
          : pathname === `/v1/projects/${LIVE_PROJECT.id}/knowledge-base`
            ? { text: "KB text", updatedAt: null }
            : pathname === `/v1/projects/${LIVE_PROJECT.id}/prompts/${LIVE_PROMPT.id}`
              ? LIVE_PROMPT
              : pathname === `/v1/projects/${LIVE_PROJECT.id}/groups/${LIVE_GROUP_SETTINGS.id}`
                ? { ...LIVE_GROUP_SETTINGS, name: "Overall queries" }
                : undefined;
      return patched === undefined
        ? new Response(JSON.stringify({ error: { code: "not_found", message: "No endpoint matches this path." } }), {
            status: 404,
          })
        : new Response(JSON.stringify(patched), { status: 200 });
    }

    if (init.method === "PUT") {
      const putRes =
        pathname === `/v1/projects/${LIVE_PROJECT.id}/competitors/exclusions`
          ? { data: [{ name: "Rival Agency", aliases: [] }] }
          : undefined;
      return putRes === undefined
        ? new Response(JSON.stringify({ error: { code: "not_found", message: "No endpoint matches this path." } }), {
            status: 404,
          })
        : new Response(JSON.stringify(putRes), { status: 200 });
    }

    const body =
      (pathname.endsWith("/integrations/status") ? LIVE_INTEGRATIONS_STATUS : undefined) ??
      googleBody(pathname) ??
      (pathname === "/v1/projects"
        ? { data: [LIVE_PROJECT] }
        : pathname === `/v1/projects/${LIVE_PROJECT.id}`
          ? LIVE_PROJECT
          : pathname.endsWith("/knowledge-base")
            ? { text: "KB text", updatedAt: null }
            : pathname.endsWith("/categories")
            ? { data: [{ id: "c1", name: "Pricing", parentId: null, source: "manual" }] }
            : pathname.endsWith("/prompt-suggestions")
              ? { data: [] }
              : pathname.endsWith("/groups")
                ? { data: [LIVE_GROUP], nextCursor: null }
                : pathname.endsWith("/sources")
                  ? { data: [LIVE_DOMAIN], nextCursor: null }
                  : pathname.endsWith("/competitors/exclusions")
                    ? { data: [{ name: "Rival Agency", aliases: [] }] }
                    : pathname.endsWith("/competitors")
                    ? { data: [LIVE_COMPETITOR], nextCursor: null }
                    : pathname.endsWith("/prompts")
                      ? { data: [LIVE_PROMPT], nextCursor: "next" }
                      : pathname.endsWith(`/prompts/${LIVE_PROMPT.id}`)
                        ? {
                            ...LIVE_PROMPT,
                            byModel: LIVE_BY_MODEL,
                          }
                        : undefined);

    return body === undefined
      ? new Response(JSON.stringify({ error: { code: "not_found", message: "No endpoint matches this path." } }), {
          status: 404,
        })
      : new Response(JSON.stringify(body), { status: 200 });
  };

  const api = new PromptEyeApi({ token: "pe_live_test", baseUrl: "https://example.convex.site", fetch });
  return { client: createLiveClient(api), calls };
}

describe("createLiveClient", () => {
  it("serves what the API has from the API", async () => {
    const { client, calls } = liveClient();

    await expect(client.listProjects()).resolves.toEqual({ data: [LIVE_PROJECT] });
    await expect(client.getProject(LIVE_PROJECT.id)).resolves.toEqual(LIVE_PROJECT);
    await client.listCategories(LIVE_PROJECT.id);
    await client.listPromptSuggestions(LIVE_PROJECT.id, { groupId: "g1" });

    expect(calls.map((call) => call.path)).toEqual([
      "/v1/projects",
      `/v1/projects/${LIVE_PROJECT.id}`,
      `/v1/projects/${LIVE_PROJECT.id}/categories`,
      `/v1/projects/${LIVE_PROJECT.id}/prompt-suggestions?groupId=g1`,
    ]);
  });

  it("rejects a prompt suggestion through the API", async () => {
    const { client, calls } = liveClient();

    await expect(client.rejectPromptSuggestion(LIVE_PROJECT.id, "s1")).resolves.toBeUndefined();
    expect(calls).toEqual([
      { path: `/v1/projects/${LIVE_PROJECT.id}/prompt-suggestions/s1/reject`, method: "POST", body: undefined },
    ]);
  });

  it("passes the period and filters of a prompt listing to the API", async () => {
    const { client, calls } = liveClient();

    const page = await client.listPrompts(LIVE_PROJECT.id, { ...RANGE, groupId: "g1", limit: 10 });

    expect(page).toEqual({ data: [LIVE_PROMPT], nextCursor: "next" });
    expect(calls[0].path).toBe(
      `/v1/projects/${LIVE_PROJECT.id}/prompts?startDate=2026-08-16&endDate=2026-09-15&groupId=g1&limit=10`
    );
  });

  it("reads one prompt with its per-assistant breakdown", async () => {
    const { client, calls } = liveClient();

    const prompt = await client.getPrompt(LIVE_PROJECT.id, LIVE_PROMPT.id, RANGE);

    expect(prompt.byModel).toEqual(LIVE_BY_MODEL);
    expect(calls[0].path).toBe(
      `/v1/projects/${LIVE_PROJECT.id}/prompts/${LIVE_PROMPT.id}?startDate=2026-08-16&endDate=2026-09-15`
    );
  });

  it("lists prompt groups for the period", async () => {
    const { client, calls } = liveClient();

    await expect(client.listPromptGroups(LIVE_PROJECT.id, RANGE)).resolves.toEqual({
      data: [LIVE_GROUP],
      nextCursor: null,
    });
    expect(calls[0].path).toBe(`/v1/projects/${LIVE_PROJECT.id}/groups?startDate=2026-08-16&endDate=2026-09-15`);
  });

  it("ranks cited domains, narrowed to one assistant", async () => {
    const { client, calls } = liveClient();

    await expect(client.listSources(LIVE_PROJECT.id, { ...RANGE, model: "gpt", limit: 5 })).resolves.toEqual({
      data: [LIVE_DOMAIN],
      nextCursor: null,
    });
    expect(calls[0].path).toBe(
      `/v1/projects/${LIVE_PROJECT.id}/sources?startDate=2026-08-16&endDate=2026-09-15&model=gpt&limit=5`
    );
  });

  it("forwards includeOffers when ranking cited domains", async () => {
    const { client, calls } = liveClient();

    await client.listSources(LIVE_PROJECT.id, { ...RANGE, includeOffers: true });

    expect(calls[0].path).toBe(
      `/v1/projects/${LIVE_PROJECT.id}/sources?startDate=2026-08-16&endDate=2026-09-15&includeOffers=true`
    );
  });

  it("ranks competitors for the period", async () => {
    const { client, calls } = liveClient();

    const page = await client.listCompetitors(LIVE_PROJECT.id, { ...RANGE, limit: 20 });

    expect(page.data[0].shareOfVoice).toBe(18);
    expect(calls[0].path).toBe(
      `/v1/projects/${LIVE_PROJECT.id}/competitors?startDate=2026-08-16&endDate=2026-09-15&limit=20`
    );
  });

  it("posts a new project", async () => {
    const { client, calls } = liveClient();

    await expect(client.createProject({ brand: "Acme", domain: "acme.example", country: "DE" })).resolves.toEqual(
      LIVE_PROJECT
    );

    expect(calls[0]).toEqual({
      path: "/v1/projects",
      method: "POST",
      body: { brand: "Acme", domain: "acme.example", country: "DE" },
    });
  });

  it("posts hand-written prompts in one call", async () => {
    const { client, calls } = liveClient();

    const added = await client.addPrompts(LIVE_PROJECT.id, [
      { prompt: "how much does acme cost", groupName: "Pricing" },
    ]);

    expect(added.data[0].groupName).toBe("Pricing");
    expect(calls[0]).toEqual({
      path: `/v1/projects/${LIVE_PROJECT.id}/prompts`,
      method: "POST",
      body: { prompts: [{ prompt: "how much does acme cost", groupName: "Pricing" }] },
    });
  });

  it("posts a missing-capability report to the feedback endpoint", async () => {
    const { client, calls } = liveClient();

    await expect(
      client.reportMissingCapability({ need: "Export prompts as CSV", attemptedAction: "Exporting prompts" })
    ).resolves.toEqual({ status: "sent", receivedAt: "2026-09-29T15:40:00.000Z" });

    expect(calls[0]).toEqual({
      path: "/v1/feedback",
      method: "POST",
      body: { need: "Export prompts as CSV", attemptedAction: "Exporting prompts" },
    });
  });

  it("reads Google's own figures for the project's site", async () => {
    const { client, calls } = liveClient();

    await expect(client.getGoogleStatus(LIVE_PROJECT.id)).resolves.toEqual(LIVE_GOOGLE_STATUS);
    await expect(client.getSearchSummary(LIVE_PROJECT.id, RANGE)).resolves.toEqual(LIVE_SEARCH);
    await expect(client.getAiSearchSummary(LIVE_PROJECT.id, RANGE)).resolves.toEqual(LIVE_AI_SEARCH);
    await expect(
      client.getAiTrafficSummary(LIVE_PROJECT.id, { ...RANGE, assistant: "openai" })
    ).resolves.toEqual(LIVE_ANALYTICS);

    expect(calls.map((call) => call.path)).toEqual([
      `/v1/projects/${LIVE_PROJECT.id}/traffic/google/status`,
      `/v1/projects/${LIVE_PROJECT.id}/traffic/google/search?startDate=2026-08-16&endDate=2026-09-15`,
      `/v1/projects/${LIVE_PROJECT.id}/traffic/google/search/ai?startDate=2026-08-16&endDate=2026-09-15`,
      `/v1/projects/${LIVE_PROJECT.id}/traffic/google/analytics?startDate=2026-08-16&endDate=2026-09-15&assistant=openai`,
    ]);
  });

  it("reads which integrations the project has", async () => {
    const { client, calls } = liveClient();

    await expect(client.getIntegrationsStatus(LIVE_PROJECT.id)).resolves.toEqual(LIVE_INTEGRATIONS_STATUS);

    expect(calls.map((call) => call.path)).toEqual([`/v1/projects/${LIVE_PROJECT.id}/integrations/status`]);
  });

  it("ranks Search Console rows and the AI sessions apart", async () => {
    const { client, calls } = liveClient();

    await expect(client.listSearchQueries(LIVE_PROJECT.id, { ...RANGE, limit: 5 })).resolves.toEqual({
      data: [LIVE_SEARCH_QUERY],
      nextCursor: null,
    });
    await expect(client.listSearchPages(LIVE_PROJECT.id, RANGE)).resolves.toEqual({
      data: [LIVE_SEARCH_PAGE],
      nextCursor: null,
    });
    await expect(
      client.listAiTrafficSources(LIVE_PROJECT.id, { ...RANGE, assistant: "anthropic", limit: 5 })
    ).resolves.toEqual({ data: [LIVE_ANALYTICS_SOURCE], nextCursor: null });
    await expect(client.listAiTrafficPages(LIVE_PROJECT.id, RANGE)).resolves.toEqual({
      data: [LIVE_ANALYTICS_PAGE],
      nextCursor: null,
    });

    expect(calls.map((call) => call.path)).toEqual([
      `/v1/projects/${LIVE_PROJECT.id}/traffic/google/search/queries?startDate=2026-08-16&endDate=2026-09-15&limit=5`,
      `/v1/projects/${LIVE_PROJECT.id}/traffic/google/search/pages?startDate=2026-08-16&endDate=2026-09-15`,
      `/v1/projects/${LIVE_PROJECT.id}/traffic/google/analytics/sources?startDate=2026-08-16&endDate=2026-09-15&assistant=anthropic&limit=5`,
      `/v1/projects/${LIVE_PROJECT.id}/traffic/google/analytics/pages?startDate=2026-08-16&endDate=2026-09-15`,
    ]);
  });

  it("updates a project via PATCH", async () => {
    const { client, calls } = liveClient();

    await expect(client.updateProject(LIVE_PROJECT.id, { name: "New Name" })).resolves.toEqual(LIVE_PROJECT);
    expect(calls[0]).toEqual({
      path: `/v1/projects/${LIVE_PROJECT.id}`,
      method: "PATCH",
      body: { name: "New Name" },
    });
  });

  it("updates knowledge base via PATCH", async () => {
    const { client, calls } = liveClient();

    await expect(client.updateKnowledgeBase(LIVE_PROJECT.id, { industry: "SaaS" })).resolves.toEqual({
      text: "KB text",
      updatedAt: null,
    });
    expect(calls[0]).toEqual({
      path: `/v1/projects/${LIVE_PROJECT.id}/knowledge-base`,
      method: "PATCH",
      body: { industry: "SaaS" },
    });
  });

  it("updates a prompt via PATCH", async () => {
    const { client, calls } = liveClient();
    const settings = { ...LIVE_PROMPT } as Record<string, unknown>;
    delete settings.metrics;
    delete settings.change;

    await expect(client.updatePrompt(LIVE_PROJECT.id, LIVE_PROMPT.id, { status: "paused" })).resolves.toEqual(
      settings
    );
    expect(calls[0]).toEqual({
      path: `/v1/projects/${LIVE_PROJECT.id}/prompts/${LIVE_PROMPT.id}`,
      method: "PATCH",
      body: { status: "paused" },
    });
  });

  it("creates, renames and deletes a prompt group through the API", async () => {
    const { client, calls } = liveClient();

    await expect(client.createPromptGroup(LIVE_PROJECT.id, { name: "Overall" })).resolves.toEqual(
      LIVE_GROUP_SETTINGS
    );
    await expect(
      client.updatePromptGroup(LIVE_PROJECT.id, LIVE_GROUP_SETTINGS.id, { name: "Overall queries" })
    ).resolves.toMatchObject({ name: "Overall queries" });
    await expect(client.deletePromptGroup(LIVE_PROJECT.id, LIVE_GROUP_SETTINGS.id)).resolves.toBeUndefined();

    expect(calls).toEqual([
      { path: `/v1/projects/${LIVE_PROJECT.id}/groups`, method: "POST", body: { name: "Overall" } },
      {
        path: `/v1/projects/${LIVE_PROJECT.id}/groups/${LIVE_GROUP_SETTINGS.id}`,
        method: "PATCH",
        body: { name: "Overall queries" },
      },
      {
        path: `/v1/projects/${LIVE_PROJECT.id}/groups/${LIVE_GROUP_SETTINGS.id}`,
        method: "DELETE",
        body: undefined,
      },
    ]);
  });

  it("lists and replaces competitor exclusions", async () => {
    const { client, calls } = liveClient();

    await expect(client.listCompetitorExclusions(LIVE_PROJECT.id)).resolves.toEqual({
      data: [{ name: "Rival Agency", aliases: [] }],
    });
    expect(calls[0]).toEqual({
      path: `/v1/projects/${LIVE_PROJECT.id}/competitors/exclusions`,
      method: "GET",
      body: undefined,
    });

    await expect(
      client.replaceCompetitorExclusions(LIVE_PROJECT.id, [{ name: "Rival Agency", aliases: [] }])
    ).resolves.toEqual({
      data: [{ name: "Rival Agency", aliases: [] }],
    });
    expect(calls[1]).toEqual({
      path: `/v1/projects/${LIVE_PROJECT.id}/competitors/exclusions`,
      method: "PUT",
      body: { exclusions: [{ name: "Rival Agency", aliases: [] }] },
    });
  });

  it("reads, merges and ungroups competitor groups", async () => {
    const { client, calls } = liveClient();
    const groupsPath = `/v1/projects/${LIVE_PROJECT.id}/competitors/groups`;

    await expect(client.listCompetitorGroups(LIVE_PROJECT.id)).resolves.toEqual({ data: [LIVE_COMPETITOR_GROUP] });
    await expect(
      client.mergeCompetitors(LIVE_PROJECT.id, ["PKO BP", "PKO Bank Polski"], "PKO BP")
    ).resolves.toEqual(LIVE_COMPETITOR_GROUP);
    await expect(client.ungroupCompetitors(LIVE_PROJECT.id, "g1")).resolves.toEqual(LIVE_COMPETITOR_GROUP);

    expect(calls).toEqual([
      { path: groupsPath, method: "GET", body: undefined },
      { path: `${groupsPath}/merge`, method: "POST", body: { names: ["PKO BP", "PKO Bank Polski"], groupName: "PKO BP" } },
      { path: `${groupsPath}/g1/ungroup`, method: "POST", body: undefined },
    ]);
  });
});

describe("live client products", () => {
  const shelf = {
    from: "2026-08-16",
    to: "2026-09-15",
    firstBoxDay: "2026-08-20",
    share: 12.5,
    presence: 40,
    boxes: 8,
    promptsWithBoxes: 2,
    promptsTotal: 5,
    clientShop: { shopKey: "acme", name: "Acme", host: "acme.example" },
    shopsAheadOfClient: [],
    prompts: [],
    weeks: [],
  };

  const page = { data: [], nextCursor: null };

  function productClient() {
    const paths: string[] = [];
    const fetch: FetchLike = async (url) => {
      const { pathname, search } = new URL(url);
      paths.push(pathname + search);
      const body = pathname.endsWith("/products/shelf") ? shelf : page;
      return new Response(JSON.stringify(body), { status: 200 });
    };
    const api = new PromptEyeApi({ token: "pe_live_test", baseUrl: "https://example.convex.site", fetch });
    return { client: createLiveClient(api), paths };
  }

  it("reads the shelf through the products resource", async () => {
    const { client, paths } = productClient();

    await expect(client.getProductShelf("p1", { promptId: "pr1" })).resolves.toEqual(shelf);

    expect(paths).toEqual(["/v1/projects/p1/products/shelf?promptId=pr1"]);
  });

  it("sends every product query to its own endpoint", async () => {
    const { client, paths } = productClient();

    await client.listProductOffers("p1", { mine: true });
    await client.listProductRatings("p1", { belowTypical: true });
    await client.listProductIssues("p1", { type: "stock" });
    await client.listProductShops("p1", {});
    await client.listProducts("p1", { q: "shoe" });

    expect(paths).toEqual([
      "/v1/projects/p1/products/offers?mine=true",
      "/v1/projects/p1/products/ratings?belowTypical=true",
      "/v1/projects/p1/products/issues?type=stock",
      "/v1/projects/p1/products/shops",
      "/v1/projects/p1/products?q=shoe",
    ]);
  });
});

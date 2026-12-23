import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { CallToolResult, Tool } from "@modelcontextprotocol/sdk/types.js";
import { PromptEyeApi, type FetchLike } from "../../api/index.js";
import { createLiveClient } from "../../client/live-client.js";
import { createMcpServer } from "../../server.js";

const BASE_URL = "https://api.example";

const SOURCE_TYPES = {
  data: [
    { day: "2026-09-01", model: "gpt", sourceType: "news_media", ownDomain: false, links: 6 },
    { day: "2026-09-01", model: "gpt", sourceType: "corporate", ownDomain: true, links: 2 },
  ],
  totals: [
    { sourceType: "news_media", links: 6, share: 75 },
    { sourceType: "corporate", links: 2, share: 25 },
  ],
  coverage: 1,
  nextCursor: "c2",
};

const TRACKED_CONTENTS = {
  data: [{ url: "https://news.example/post", title: "Acme in the news", sourceType: "news_media", sponsored: true }],
  nextCursor: null,
};

const PORTAL_OFFER = {
  offerId: "a-4821",
  type: "sponsoredArticle",
  scope: "portal",
  price: 450,
  currency: "PLN",
  isFollow: true,
  isPermanent: false,
};

const PORTAL = {
  domain: "portal.example",
  url: "https://portal.example",
  matchPercent: 100,
  priceFrom: 450,
  currency: "PLN",
  offers: [PORTAL_OFFER],
};

const PORTALS = { data: [PORTAL], nextCursor: "c2" };

const TOOLS = ["get_source_types_over_time", "list_tracked_contents", "list_topical_portals"];

async function connectedTo(status: number, body: unknown) {
  const urls: string[] = [];
  const methods: string[] = [];
  const fetch: FetchLike = async (url, init) => {
    urls.push(url);
    methods.push(init.method ?? "GET");
    return new Response(JSON.stringify(body), { status });
  };
  const server = createMcpServer({
    client: createLiveClient(new PromptEyeApi({ token: "pe_live_test_token", baseUrl: BASE_URL, fetch })),
    baseUrl: BASE_URL,
  });

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test-client", version: "0.0.0" });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  const { tools } = await client.listTools();

  const call = async (name: string, args: Record<string, unknown>) =>
    (await client.callTool({ name, arguments: args })) as CallToolResult;
  const toolNamed = (name: string): Tool => {
    const tool = tools.find((candidate) => candidate.name === name);
    expect(tool?.name).toBe(name);
    return tool as Tool;
  };

  return { call, toolNamed, urls, methods };
}

describe("get_source_types_over_time", () => {
  it("reads the source types of the project with every filter passed through", async () => {
    const { call, urls, methods } = await connectedTo(200, SOURCE_TYPES);

    const result = await call("get_source_types_over_time", {
      projectId: "p1",
      startDate: "2026-09-01",
      endDate: "2026-09-30",
      model: "gpt",
      limit: 500,
      cursor: "c1",
    });

    expect(result.isError).toBeFalsy();
    expect(urls).toEqual([
      `${BASE_URL}/v1/projects/p1/source-types?startDate=2026-09-01&endDate=2026-09-30&model=gpt&limit=500&cursor=c1`,
    ]);
    expect(methods).toEqual(["GET"]);
    expect(result.structuredContent).toEqual(SOURCE_TYPES);
    expect(result.content).toEqual([{ type: "text", text: JSON.stringify(SOURCE_TYPES) }]);
  });

  it("sends no filter the caller did not give", async () => {
    const { call, urls } = await connectedTo(200, SOURCE_TYPES);

    await call("get_source_types_over_time", { projectId: "p1" });

    expect(urls).toEqual([`${BASE_URL}/v1/projects/p1/source-types`]);
  });

  it("answers an empty period with no rows, no totals and no further page", async () => {
    const empty = { data: [], totals: [], coverage: 0, nextCursor: null };
    const { call } = await connectedTo(200, empty);

    const result = await call("get_source_types_over_time", { projectId: "p1" });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual(empty);
  });

  it.each([
    ["a missing project", {}],
    ["a limit above 500", { projectId: "p1", limit: 501 }],
    ["a limit of zero", { projectId: "p1", limit: 0 }],
    ["a date that is not YYYY-MM-DD", { projectId: "p1", startDate: "01.09.2026" }],
    ["an unknown model", { projectId: "p1", model: "unknown" }],
  ])("refuses %s without calling the API", async (_case, args) => {
    const { call, toolNamed, urls } = await connectedTo(200, SOURCE_TYPES);
    toolNamed("get_source_types_over_time");

    const result = await call("get_source_types_over_time", args);

    expect(result.isError).toBe(true);
    expect(urls).toEqual([]);
  });

  it("advertises rows, totals, coverage and nextCursor", async () => {
    const { toolNamed } = await connectedTo(200, SOURCE_TYPES);

    const schema = toolNamed("get_source_types_over_time").outputSchema;

    expect(schema?.required).toEqual(expect.arrayContaining(["data", "totals", "coverage", "nextCursor"]));
    expect(schema?.properties).toMatchObject({
      data: { items: { required: expect.arrayContaining(["day", "model", "sourceType", "ownDomain", "links"]) } },
      totals: { items: { required: expect.arrayContaining(["sourceType", "links", "share"]) } },
    });
  });

  it("tells the model to read totals before paging the daily rows", async () => {
    const { toolNamed } = await connectedTo(200, SOURCE_TYPES);

    expect(toolNamed("get_source_types_over_time").description).toContain("totals");
  });

  it("reports an answer without totals as an error", async () => {
    const { data, coverage, nextCursor } = SOURCE_TYPES;
    const { call, toolNamed } = await connectedTo(200, { data, coverage, nextCursor });
    toolNamed("get_source_types_over_time");

    const result = await call("get_source_types_over_time", { projectId: "p1" });

    expect(result.isError).toBe(true);
  });

  it.each([
    [404, "not_found", "No project with this identifier exists."],
    [422, "not_available", "Source types are not available for this account."],
    [503, "service_unavailable", "The source type service is unavailable."],
  ])("passes the API's reason on for a %i answer", async (status, code, message) => {
    const { call } = await connectedTo(status, { error: { code, message } });

    const result = await call("get_source_types_over_time", { projectId: "p1" });

    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain(message);
  });
});

describe("list_tracked_contents", () => {
  it("reads one page of the project's tracked contents with limit and cursor passed through", async () => {
    const { call, urls, methods } = await connectedTo(200, TRACKED_CONTENTS);

    const result = await call("list_tracked_contents", { projectId: "p1", limit: 200, cursor: "c1" });

    expect(result.isError).toBeFalsy();
    expect(urls).toEqual([`${BASE_URL}/v1/projects/p1/tracked-contents?limit=200&cursor=c1`]);
    expect(methods).toEqual(["GET"]);
    expect(result.structuredContent).toEqual(TRACKED_CONTENTS);
    expect(result.content).toEqual([{ type: "text", text: JSON.stringify(TRACKED_CONTENTS) }]);
  });

  it("answers a project without tracked contents with an empty page", async () => {
    const empty = { data: [], nextCursor: null };
    const { call, urls } = await connectedTo(200, empty);

    const result = await call("list_tracked_contents", { projectId: "p1" });

    expect(urls).toEqual([`${BASE_URL}/v1/projects/p1/tracked-contents`]);
    expect(result.structuredContent).toEqual(empty);
  });

  it.each([
    ["a missing project", {}],
    ["a limit above 200", { projectId: "p1", limit: 201 }],
    ["a limit of zero", { projectId: "p1", limit: 0 }],
  ])("refuses %s without calling the API", async (_case, args) => {
    const { call, toolNamed, urls } = await connectedTo(200, TRACKED_CONTENTS);
    toolNamed("list_tracked_contents");

    const result = await call("list_tracked_contents", args);

    expect(result.isError).toBe(true);
    expect(urls).toEqual([]);
  });

  it("advertises the rows and nextCursor", async () => {
    const { toolNamed } = await connectedTo(200, TRACKED_CONTENTS);

    const schema = toolNamed("list_tracked_contents").outputSchema;

    expect(schema?.required).toEqual(expect.arrayContaining(["data", "nextCursor"]));
    expect(schema?.properties).toMatchObject({
      data: { items: { required: expect.arrayContaining(["url", "title", "sourceType", "sponsored"]) } },
    });
  });

  it.each([
    [404, "not_found", "No project with this identifier exists."],
    [503, "service_unavailable", "Tracked contents are unavailable right now."],
  ])("passes the API's reason on for a %i answer", async (status, code, message) => {
    const { call } = await connectedTo(status, { error: { code, message } });

    const result = await call("list_tracked_contents", { projectId: "p1" });

    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain(message);
  });
});

describe("list_topical_portals", () => {
  it("reads one page of the project's portals with limit and cursor passed through", async () => {
    const { call, urls, methods } = await connectedTo(200, PORTALS);

    const result = await call("list_topical_portals", { projectId: "a/b", limit: 100, cursor: "c1" });

    expect(result.isError).toBeFalsy();
    expect(urls).toEqual([`${BASE_URL}/v1/projects/a%2Fb/topical-portals?limit=100&cursor=c1`]);
    expect(methods).toEqual(["GET"]);
    expect(result.structuredContent).toEqual(PORTALS);
    expect(result.content).toEqual([{ type: "text", text: JSON.stringify(PORTALS) }]);
  });

  it("sends no paging the caller did not give", async () => {
    const { call, urls } = await connectedTo(200, PORTALS);

    await call("list_topical_portals", { projectId: "p1" });

    expect(urls).toEqual([`${BASE_URL}/v1/projects/p1/topical-portals`]);
  });

  it("answers a project without matched portals with an empty page", async () => {
    const empty = { data: [], nextCursor: null };
    const { call } = await connectedTo(200, empty);

    const result = await call("list_topical_portals", { projectId: "p1" });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual(empty);
  });

  it("keeps a portal without match, price or offers", async () => {
    const bare = { data: [{ ...PORTAL, matchPercent: null, priceFrom: null, offers: [] }], nextCursor: null };
    const { call } = await connectedTo(200, bare);

    const result = await call("list_topical_portals", { projectId: "p1" });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual(bare);
  });

  it("answers an offer type and scope added later", async () => {
    const offers = [{ ...PORTAL_OFFER, type: "podcastSlot", scope: "network" }];
    const later = { data: [{ ...PORTAL, offers }], nextCursor: null };
    const { call } = await connectedTo(200, later);

    const result = await call("list_topical_portals", { projectId: "p1" });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual(later);
  });

  it("drops a supplier field the API might send with an offer", async () => {
    const offers = [{ ...PORTAL_OFFER, provider: "linkhouse" }];
    const { call } = await connectedTo(200, { data: [{ ...PORTAL, offers }], nextCursor: null });

    const result = await call("list_topical_portals", { projectId: "p1" });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({ data: [PORTAL], nextCursor: null });
    expect(JSON.stringify(result)).not.toMatch(/provider|linkhouse/i);
  });

  it("answers an offerId and url that add_to_backlink_cart sends on as they are", async () => {
    const cart = { projectId: "p1", items: [], totals: [], cartUrl: "https://app.example/cart", updatedAt: null };
    const sent: unknown[] = [];
    const fetch: FetchLike = async (url, init) => {
      if (init.method !== "POST") return new Response(JSON.stringify(PORTALS), { status: 200 });
      sent.push(JSON.parse(init.body as string));
      return new Response(JSON.stringify({ data: cart, rejected: [], contentProblems: [] }), { status: 200 });
    };
    const server = createMcpServer({
      client: createLiveClient(new PromptEyeApi({ token: "pe_live_test_token", baseUrl: BASE_URL, fetch })),
      baseUrl: BASE_URL,
    });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test-client", version: "0.0.0" });
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    const listed = (await client.callTool({ name: "list_topical_portals", arguments: { projectId: "p1" } })) as CallToolResult;
    expect(listed.isError).toBeFalsy();
    const [portal] = (listed.structuredContent as typeof PORTALS).data;
    const items = [{ offerId: portal.offers[0].offerId, url: portal.url }];
    const added = await client.callTool({ name: "add_to_backlink_cart", arguments: { projectId: "p1", items } });

    expect(added.isError).toBeFalsy();
    expect(sent).toEqual([{ items: [{ offerId: "a-4821", url: "https://portal.example" }] }]);
  });

  it.each([
    ["a missing project", {}],
    ["a limit above 100", { projectId: "p1", limit: 101 }],
    ["a limit of zero", { projectId: "p1", limit: 0 }],
  ])("refuses %s without calling the API", async (_case, args) => {
    const { call, toolNamed, urls } = await connectedTo(200, PORTALS);
    toolNamed("list_topical_portals");

    const result = await call("list_topical_portals", args);

    expect(result.isError).toBe(true);
    expect(urls).toEqual([]);
  });

  it("advertises the portals, their offers without a provider and nextCursor", async () => {
    const { toolNamed } = await connectedTo(200, PORTALS);

    const schema = toolNamed("list_topical_portals").outputSchema;

    expect(schema?.required).toEqual(expect.arrayContaining(["data", "nextCursor"]));
    expect(schema?.properties).toMatchObject({
      data: {
        items: {
          required: expect.arrayContaining(["domain", "url", "matchPercent", "priceFrom", "currency", "offers"]),
          properties: {
            offers: { items: { required: expect.arrayContaining(["offerId", "type", "price", "currency"]) } },
          },
        },
      },
    });
    expect(JSON.stringify(schema)).not.toMatch(/"provider"/);
  });

  it("tells the model to pass offerId and url to the cart once the user agrees", async () => {
    const { toolNamed } = await connectedTo(200, PORTALS);

    const description = toolNamed("list_topical_portals").description;

    expect(description).toContain("add_to_backlink_cart");
    expect(description).toContain("offerId");
    expect(description).toContain("url");
    expect(description).toMatch(/\byes\b|agree|approv|confirm/i);
  });

  it.each([
    [402, "plan_limit_exceeded", "The workspace that pays for this project has a lapsed subscription."],
    [403, "insufficient_scope", "This key may only read this project."],
    [404, "not_found", "No project with this identifier exists."],
    [422, "not_available", "Topical portals are not available for this account."],
    [429, "rate_limited", "Too many requests for this API key."],
    [503, "service_unavailable", "Topical portals are unavailable right now."],
  ])("passes the API's reason on for a %i answer", async (status, code, message) => {
    const { call } = await connectedTo(status, { error: { code, message } });

    const result = await call("list_topical_portals", { projectId: "p1" });

    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain(message);
  });
});

describe("source insight tools", () => {
  it.each(TOOLS)("registers %s as read-only", async (name) => {
    const { toolNamed } = await connectedTo(200, {});

    expect(toolNamed(name).annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
  });

  it.each(TOOLS)("names no supplier anywhere in the listing of %s", async (name) => {
    const { toolNamed } = await connectedTo(200, {});

    expect(JSON.stringify(toolNamed(name))).not.toMatch(/linkhouse|whitepress/i);
  });
});

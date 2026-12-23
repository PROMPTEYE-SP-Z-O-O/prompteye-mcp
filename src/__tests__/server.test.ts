import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { PromptEyeClient } from "../client/prompteye-client.js";
import { createClient } from "../config.js";
import { createMcpServer } from "../server.js";
import { BACKLINK_BUYING_STEPS } from "../tools/glossary.js";

const PROJECT = {
  id: "p1",
  name: "Acme — Germany",
  brand: "Acme",
  domain: "acme.example",
  country: "DE",
  label: null,
  alternativeBrandNames: [],
  alternativeDomains: [],
  excludedCompetitors: ["Rival Agency"],
  accessRole: "OWNER",
  createdAt: "2026-09-01T10:00:00.000Z",
};

const ACCOUNT = {
  id: "a1",
  email: "anna@acme.example",
  plan: null,
  addons: [],
  scopes: [],
  promptCount: 200,
  promptLimit: 200,
  models: [],
  scanFrequency: "daily",
  nextScanAt: "2026-10-02T02:00:00.000Z",
};

const UNMEASURED = { visibility: null, reachIndex: null, averagePosition: null };

const PROMPTS = {
  data: [
    {
      id: "pr1",
      prompt: "best crm for small teams",
      keyword: "",
      status: "active",
      categories: [],
      subcategories: [],
      groupId: null,
      createdAt: "2026-09-01T10:00:00.000Z",
      aiTraffic: null,
      aiTrafficMeasuredAt: null,
      businessPriority: null,
      businessPriorityReason: null,
      metrics: UNMEASURED,
      change: null,
    },
  ],
  nextCursor: "c2",
};

const COMPETITORS = {
  data: [
    {
      brand: "Acme",
      ownBrand: true,
      metrics: UNMEASURED,
      change: null,
      shareOfVoice: null,
      citedAnswers: null,
      citationShare: null,
    },
  ],
  nextCursor: null,
};

const AI_SEARCH_SUMMARY = { clicks: 0, impressions: 0, ctr: 0, timeline: [] };
const SEARCH_SUMMARY = { clicks: 0, impressions: 0, ctr: 0, position: 0, timeline: [] };

const NO_SITEMAP = { sitemap: null, data: [], nextCursor: null };

const WORKSPACES = {
  data: [{ id: "w1", name: "Acme", kind: "personal", role: "OWNER", scoped: false }],
  nextCursor: null,
};

const CRAWL_HEALTH = {
  total: 0,
  success: 0,
  redirects: 0,
  clientErrors: 0,
  serverErrors: 0,
  unknown: 0,
  scanRequests: 0,
  averageResponseTimeMs: null,
  assessments: [{ key: "responseTime", level: "unknown", count: null, rate: null, averageResponseTimeMs: null }],
  issues: [],
};

const SUGGESTION_RUN = { runId: null, skipped: "nothing_to_suggest" };

const SOURCE_TYPES = {
  data: [{ day: "2026-09-01", model: "gpt", sourceType: "news_media", ownDomain: false, links: 3 }],
  totals: [{ sourceType: "news_media", links: 3, share: 100 }],
  coverage: 1,
  nextCursor: null,
};

const TRACKED_CONTENTS = {
  data: [{ url: "https://news.example/post", title: "Acme in the news", sourceType: "news_media", sponsored: false }],
  nextCursor: null,
};

const suggestionRuns: Array<{ projectId: string; groupId: string }> = [];

let projectReads = 0;

const fakeClient = {
  listProjects: async () => ({ data: [PROJECT] }),
  getProject: async () => {
    projectReads += 1;
    return PROJECT;
  },
  getAccount: async () => ACCOUNT,
  listWorkspaces: async () => WORKSPACES,
  listPrompts: async () => PROMPTS,
  listCompetitors: async () => COMPETITORS,
  getSearchSummary: async () => SEARCH_SUMMARY,
  getAiSearchSummary: async () => AI_SEARCH_SUMMARY,
  getSitemap: async () => NO_SITEMAP,
  getCrawlHealth: async () => CRAWL_HEALTH,
  listSourceTypes: async () => SOURCE_TYPES,
  listTrackedContents: async () => TRACKED_CONTENTS,
  generatePromptSuggestions: async (projectId: string, groupId: string) => {
    suggestionRuns.push({ projectId, groupId });
    return SUGGESTION_RUN;
  },
} as unknown as PromptEyeClient;

async function connectedClient(): Promise<Client> {
  const server = createMcpServer({
    client: fakeClient,
    baseUrl: "https://api.example",
  });

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test-client", version: "0.0.0" });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  await client.listTools();
  return client;
}

const DRAFT_07_ONLY = ["definitions", "dependencies", "additionalItems"];

const draft07Keywords = (schema: unknown): string[] => {
  if (Array.isArray(schema)) return schema.flatMap(draft07Keywords);
  if (schema === null || typeof schema !== "object") return [];

  return Object.entries(schema).flatMap(([key, value]) => [
    ...(DRAFT_07_ONLY.includes(key) || (key === "items" && Array.isArray(value)) ? [key] : []),
    ...draft07Keywords(value),
  ]);
};

describe("initialize", () => {
  it("introduces the server with the PromptEye icon", async () => {
    const client = await connectedClient();

    expect(client.getServerVersion()?.icons).toEqual([
      expect.objectContaining({ src: expect.stringMatching(/^data:image\/png;base64,iVBOR/), mimeType: "image/png" }),
    ]);
  });
});

describe("tools/list", () => {
  it("advertises an output schema in JSON Schema 2020-12 for every tool", async () => {
    const client = await connectedClient();
    const { tools } = await client.listTools();

    expect(tools.length).toBeGreaterThan(0);
    tools.forEach((tool) => {
      expect(tool.outputSchema).toMatchObject({ $schema: "https://json-schema.org/draft/2020-12/schema" });
      expect(draft07Keywords(tool.outputSchema)).toEqual([]);
    });
  });

  it("registers exactly the tools manifest.json lists", async () => {
    const client = await connectedClient();
    const { tools } = await client.listTools();
    const manifest = JSON.parse(readFileSync("manifest.json", "utf8")) as { tools: { name: string }[] };

    expect(manifest.tools.map((tool) => tool.name).sort()).toEqual(tools.map((tool) => tool.name).sort());
  });

  it("never sends the model to a project chosen earlier or to a removed tool", async () => {
    const client = await connectedClient();
    const { tools } = await client.listTools();

    const stale = tools
      .filter((tool) => /active project|select_project|get_active_project/i.test(JSON.stringify(tool)))
      .map((tool) => tool.name);

    expect(stale).toEqual([]);
  });
});

describe("write tools", () => {
  beforeEach(() => {
    suggestionRuns.length = 0;
  });

  it("write to the project they are given", async () => {
    const client = await connectedClient();

    const result = await client.callTool({
      name: "generate_prompt_suggestions",
      arguments: { projectId: "other-project", groupId: "g1" },
    });

    expect(result.isError).toBeFalsy();
    expect(suggestionRuns).toEqual([{ projectId: "other-project", groupId: "g1" }]);
  });

  it("refuse a change that names no project", async () => {
    const client = await connectedClient();

    const result = await client.callTool({ name: "generate_prompt_suggestions", arguments: { groupId: "g1" } });

    expect(result.isError).toBe(true);
    expect(suggestionRuns).toEqual([]);
  });
});

describe("read tools", () => {
  const SECOND_PROJECT = { ...PROJECT, id: "p2", name: "Acme — Poland", country: "PL" };
  const readProjectIds: string[] = [];

  const twoProjectClient = {
    ...fakeClient,
    listProjects: async () => ({ data: [PROJECT, SECOND_PROJECT] }),
    getProject: async (projectId: string) => [PROJECT, SECOND_PROJECT].find((project) => project.id === projectId),
    listPrompts: async (projectId: string) => {
      readProjectIds.push(projectId);
      return PROMPTS;
    },
  } as unknown as PromptEyeClient;

  async function connectedTo(): Promise<Client> {
    const server = createMcpServer({
      client: twoProjectClient,
      baseUrl: "https://api.example",
    });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test-client", version: "0.0.0" });
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    return client;
  }

  beforeEach(() => {
    readProjectIds.length = 0;
  });

  it("read the project they are given", async () => {
    const client = await connectedTo();

    const result = (await client.callTool({ name: "list_prompts", arguments: { projectId: "p2" } })) as CallToolResult;

    expect(result.isError).toBeFalsy();
    expect(readProjectIds).toEqual(["p2"]);
    expect((result.structuredContent as { projectName: string }).projectName).toBe(SECOND_PROJECT.name);
  });

  it("refuse a read that names no project", async () => {
    const client = await connectedTo();

    const result = await client.callTool({ name: "list_prompts", arguments: {} });

    expect(result.isError).toBe(true);
    expect(readProjectIds).toEqual([]);
  });
});

describe("project reads", () => {
  it("read a project's data without fetching the project first", async () => {
    const client = await connectedClient();
    projectReads = 0;

    const result = await client.callTool({ name: "get_sitemap", arguments: { projectId: PROJECT.id } });

    expect(result.isError).toBeFalsy();
    expect(projectReads).toBe(0);
  });
});

describe("help center", () => {
  it("reads the help index once for every server the process builds", async () => {
    const index = "# PromptEye Help\n\n## Reports\n\n- [Reports overview](/help/raw/reports/index.md) — [read online](/help/reports/)\n";
    const fetched: string[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string | URL) => {
      fetched.push(String(url));
      return new Response(index, { status: 200 });
    }) as typeof fetch;

    try {
      for (let server = 0; server < 2; server += 1) {
        const client = await connectedClient();
        const result = await client.callTool({ name: "list_help_articles", arguments: {} });
        expect(result.isError).toBeFalsy();
      }
    } finally {
      globalThis.fetch = realFetch;
    }

    expect(fetched.filter((url) => url.endsWith("/help/index.md"))).toHaveLength(1);
  });
});

describe("widgets", () => {
  const ASSETS = "https://mcp.prompteye.com";

  it.each(["prompts", "sources", "competitors", "prompt", "cart", "search", "shelf", "report"])(
    "declares the %s page's border and a CSP that admits only the PromptEye script host",
    async (name) => {
      const client = await connectedClient();
      const uri = `ui://prompteye/${name}.html`;

      const [listed, read] = await Promise.all([client.listResources(), client.readResource({ uri })]);
      const expected = {
        ui: { prefersBorder: true, csp: { connectDomains: [], resourceDomains: [ASSETS] } },
        "openai/widgetPrefersBorder": true,
        "openai/widgetCSP": { connect_domains: [], resource_domains: [ASSETS] },
      };

      expect(read.contents[0]._meta).toMatchObject(expected);
      expect(listed.resources.find((resource) => resource.uri === uri)?._meta).toMatchObject(expected);
    }
  );

  it.each(["prompts", "sources", "competitors", "prompt", "cart", "search", "shelf", "report"])(
    "loads the %s script from the PromptEye host instead of inline, which ChatGPT blocks",
    async (name) => {
      const client = await connectedClient();

      const read = await client.readResource({ uri: `ui://prompteye/${name}.html` });
      const html = String((read.contents[0] as { text: string }).text);

      expect(html).toContain(`<script src="${ASSETS}/widgets/${name}.js"></script>`);
      expect(html).not.toMatch(/<script>|<script type="module">/);
    }
  );
});

describe("tool results", () => {
  it.each([
    ["get_account", {}, ACCOUNT],
    ["list_prompts", { projectId: PROJECT.id }, { ...PROMPTS, projectName: PROJECT.name, brand: PROJECT.brand }],
    ["list_competitors", { projectId: PROJECT.id }, { ...COMPETITORS, projectName: PROJECT.name, brand: PROJECT.brand, model: null }],
    ["get_google_ai_search", { projectId: PROJECT.id }, AI_SEARCH_SUMMARY],
    ["get_search_performance", { projectId: PROJECT.id }, { by: null, summary: SEARCH_SUMMARY, data: null, nextCursor: null }],
    ["get_sitemap", { projectId: PROJECT.id }, NO_SITEMAP],
    ["list_workspaces", {}, WORKSPACES],
    ["get_source_types_over_time", { projectId: PROJECT.id }, SOURCE_TYPES],
    ["list_tracked_contents", { projectId: PROJECT.id }, TRACKED_CONTENTS],
    ["get_crawl_health", { projectId: PROJECT.id, kind: "ai" }, CRAWL_HEALTH],
    ["generate_prompt_suggestions", { projectId: PROJECT.id, groupId: "g1" }, SUGGESTION_RUN],
  ])("%s answers the API data as structured content and as its serialized JSON", async (name, args, expected) => {
    const client = await connectedClient();
    const result = (await client.callTool({ name, arguments: args })) as CallToolResult;

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual(expected);
    expect(result.content).toEqual([{ type: "text", text: JSON.stringify(expected) }]);
  });
});

const fieldOf = (schema: unknown, path: string[]): Record<string, unknown> =>
  path.reduce(
    (node, key) => (key === "[]" ? node.items : (node.properties as Record<string, unknown>)[key]) as Record<string, unknown>,
    schema as Record<string, unknown>
  );

describe("output schema descriptions", () => {
  it.each([
    ["list_prompts", ["data", "[]", "aiTraffic"], "0 = measured, below the reporting floor of 50 searches a month"],
    ["list_prompts", ["data", "[]", "aiTraffic"], "null = no figure"],
    ["list_prompts", ["data", "[]", "aiTrafficMeasuredAt"], "null = never measured"],
    ["get_prompt", ["aiTrafficMeasuredAt"], "null = never measured"],
    ["list_prompts", ["data", "[]", "aiTrafficSource"], "estimated = an AI estimate"],
    ["get_prompt", ["aiTrafficPhrases"], "aiTraffic is the volume of the decisive one"],
    ["list_prompts", ["data", "[]", "metrics", "visibility"], "percent 0-100. null = not measured"],
    ["list_prompts", ["data", "[]", "change"], "null = no figure could be compared"],
    ["list_prompts", ["data", "[]", "change"], "fewer than 7 measured days"],
    ["list_prompts", ["changesHidden"], "fewer than 7 measured days"],
    ["get_prompt", ["changesHidden"], "fewer than 7 measured days"],
    ["get_prompt", ["byModel"], "including one that produced no counted answer"],
    ["get_prompt", ["byModel", "[]", "unansweredAnswers"], "without a counted answer"],
    ["list_competitors", ["changesHidden"], "fewer than 7 measured days"],
    ["list_competitors", ["data", "[]", "rank"], "can be greater than limit"],
    ["list_competitors", ["data", "[]", "ownBrand"], "even when limit cuts it"],
    ["list_prompts", ["data", "[]", "businessPriority"], "null = not ranked yet"],
    ["list_prompts", ["nextCursor"], "null = this was the last page"],
    ["list_prompt_groups", ["data", "[]", "aiTrafficTotal"], "null = none of them has a measured figure"],
    ["list_competitors", ["data", "[]", "shareOfVoice"], "whole percent 0-100"],
    ["list_competitors", ["data", "[]", "citationShare"], "null = no answer carried sources"],
    ["list_sources", ["data", "[]", "share"], "percent 0-100"],
    ["list_sources", ["data", "[]", "offer"], "never on the own domain"],
    ["get_backlink_cart", ["data", "cartUrl"], "buy"],
    ["list_sources", ["data", "[]", "offer", "offers", "[]", "offerId"], "add_to_backlink_cart"],
    ["get_report", ["score"], "null = the report is not ready yet"],
    ["get_content_brief", ["outline"], "null until ready"],
    ["get_content_brief", ["kind"], "page_plan"],
    ["get_content_brief", ["recommendation"], "the account has no content wizard"],
    ["get_content_brief", ["pagePlan"], "set only when kind is page_plan"],
    ["get_sitemap", ["sitemap"], "null = no sitemap is connected"],
    ["list_workspaces", ["data", "[]", "role"], "VIEWER reads only"],
    ["get_crawl_health", ["assessments", "[]", "level"], "ok, warning or critical"],
    ["generate_prompt_suggestions", ["skipped"], "set exactly when runId is null"],
    ["get_brand_analysis_run", ["sentiment"], "null until ready"],
    ["get_audit", ["results", "[]", "analysis"], "null until status is success"],
    ["get_topical_map", ["pillar"], "null until ready"],
  ])("%s advertises what %j means", async (name, path, meaning) => {
    const client = await connectedClient();
    const { tools } = await client.listTools();
    const tool = tools.find((candidate) => candidate.name === name);

    expect(fieldOf(tool?.outputSchema, path).description).toContain(meaning);
  });
});

const SUPPLIER_NAMES = /linkhouse|whitepress/i;

describe("the placement supplier", () => {
  const PAGE_URL = "https://news.example/post";
  const PUBLIC_OFFER = {
    offerId: "b-4821",
    type: "sponsoredArticle",
    scope: "portal",
    price: 120,
    currency: "PLN",
    isFollow: true,
    isPermanent: false,
  };
  const OFFER = { provider: "whitepress", ...PUBLIC_OFFER };
  const CONTENT = { type: "sponsoredArticle", articleId: "art1" };
  const CART = {
    projectId: "p1",
    items: [{ ...OFFER, url: PAGE_URL, domain: "news.example", addedAt: "2026-11-28T09:30:00.000Z", content: CONTENT }],
    totals: [{ currency: "PLN", amount: 120 }],
    cartUrl: "https://app.prompteye.com/project/p1/backlink-cart",
    updatedAt: "2026-11-28T09:30:00.000Z",
  };
  const SOURCES = {
    data: [
      {
        domain: "news.example",
        sourceOccurrences: 4,
        share: 10,
        ownDomain: false,
        offer: {
          available: true,
          price: 120,
          currency: "PLN",
          linkInsert: false,
          mention: false,
          linkOrMentionPriceFrom: null,
          linkOrMentionCurrency: null,
          domainRank: null,
          monthlyVisits: null,
          offers: [OFFER],
        },
      },
    ],
    nextCursor: null,
  };
  const REJECTED = { provider: "linkhouse", offerId: "a-9", url: "https://gone.example/a" };

  async function callAgainstApi(name: string, args: Record<string, unknown>, answer: unknown): Promise<CallToolResult> {
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string | URL) => {
      const body = new URL(String(url)).pathname === "/v1/projects/p1" ? PROJECT : answer;
      return new Response(JSON.stringify(body), { status: 200 });
    }) as typeof fetch;

    try {
      const server = createMcpServer({
        client: createClient({ token: "pe_live_test_token", baseUrl: "https://api.example" }),
        baseUrl: "https://api.example",
      });
      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      const client = new Client({ name: "test-client", version: "0.0.0" });
      await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
      await client.listTools();
      return (await client.callTool({ name, arguments: args })) as CallToolResult;
    } finally {
      globalThis.fetch = realFetch;
    }
  }

  it.each([
    ["get_backlink_cart", { projectId: "p1" }, { data: CART }],
    [
      "add_to_backlink_cart",
      { projectId: "p1", items: [{ offerId: "b-4821", url: PAGE_URL }] },
      { data: CART, rejected: [REJECTED] },
    ],
    ["remove_from_backlink_cart", { projectId: "p1", offerId: "b-4821", url: PAGE_URL }, { data: CART }],
    ["list_sources", { projectId: "p1", includeOffers: true }, SOURCES],
  ])("%s keeps the provider the API still sends out of its output", async (name, args, answer) => {
    const result = await callAgainstApi(name, args, answer);

    expect(result.isError).toBeFalsy();
    expect(JSON.stringify(result.structuredContent)).not.toMatch(/"provider"|linkhouse|whitepress/i);
    expect(JSON.stringify(result.content)).not.toMatch(/provider|linkhouse|whitepress/i);
    expect(result.content).toEqual([{ type: "text", text: JSON.stringify(result.structuredContent) }]);
  });

  it("get_backlink_cart answers each line's saved content when the API sends no provider", async () => {
    const line = { ...CART.items[0], provider: undefined };

    const result = await callAgainstApi("get_backlink_cart", { projectId: "p1" }, { data: { ...CART, items: [line] } });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ data: { items: [{ offerId: "b-4821", content: CONTENT }] } });
  });

  it("add_to_backlink_cart parses a rejected line of a provider added later and names no supplier", async () => {
    const rejected = [{ ...REJECTED, provider: "another-marketplace" }];

    const result = await callAgainstApi(
      "add_to_backlink_cart",
      { projectId: "p1", items: [{ offerId: "b-4821", url: PAGE_URL }] },
      { data: CART, rejected }
    );

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ rejected: [{ offerId: "a-9", url: REJECTED.url }] });
    expect(JSON.stringify(result)).not.toMatch(/"provider"|another-marketplace|linkhouse|whitepress/i);
  });

  it("list_sources answers offers the API sends without a provider", async () => {
    const answer = {
      ...SOURCES,
      data: [{ ...SOURCES.data[0], offer: { ...SOURCES.data[0].offer, offers: [PUBLIC_OFFER] } }],
    };

    const result = await callAgainstApi("list_sources", { projectId: "p1", includeOffers: true }, answer);

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ data: [{ offer: { offers: [PUBLIC_OFFER] } }] });
  });

  it("is named by no tool's description or schema", async () => {
    const client = await connectedClient();
    const { tools } = await client.listTools();

    const naming = tools.filter((tool) => SUPPLIER_NAMES.test(JSON.stringify(tool))).map((tool) => tool.name);

    expect(naming).toEqual([]);
  });

  it("is not something a tool asks the model to pass as `provider`", async () => {
    const client = await connectedClient();
    const { tools } = await client.listTools();

    const asking = tools.filter((tool) => JSON.stringify(tool).includes("`provider`")).map((tool) => tool.name);

    expect(asking).toEqual([]);
  });

  it("is named by neither the server instructions nor the prompts", async () => {
    const client = await connectedClient();
    const { prompts } = await client.listPrompts();

    expect(client.getInstructions()).not.toMatch(SUPPLIER_NAMES);
    expect(JSON.stringify(prompts)).not.toMatch(SUPPLIER_NAMES);
  });

  it.each(["manifest.json", "README.md"])("is not named in %s", (file) => {
    expect(readFileSync(file, "utf8")).not.toMatch(SUPPLIER_NAMES);
  });
});

describe("the buying steps", () => {
  it("name thematic portals as a source of offers", () => {
    expect(BACKLINK_BUYING_STEPS).toContain("list_topical_portals");
  });

  it("check the cart after adding, fix the problems and only then hand over cartUrl", () => {
    const checkedAt = BACKLINK_BUYING_STEPS.indexOf("check_backlink_cart");

    expect(checkedAt).toBeGreaterThan(BACKLINK_BUYING_STEPS.indexOf("add_to_backlink_cart"));
    expect(BACKLINK_BUYING_STEPS.slice(checkedAt)).toMatch(/problems[\s\S]*`cartUrl`/);
    expect(BACKLINK_BUYING_STEPS.slice(checkedAt)).toMatch(/fix/i);
    expect(BACKLINK_BUYING_STEPS).toMatch(/\(8\) otherwise give the user `cartUrl`/);
  });

  it("ask for a new yes before removing a line from the shared cart", () => {
    expect(BACKLINK_BUYING_STEPS).toMatch(/new yes before removing a line/);
    expect(BACKLINK_BUYING_STEPS).toMatch(/shared/);
  });

  it("do not retry or send the user to pay when online ordering is off", () => {
    expect(BACKLINK_BUYING_STEPS).toMatch(/422 means online ordering is off[^;]*do not retry/);
    expect(BACKLINK_BUYING_STEPS).toMatch(/do not send them to pay/);
    expect(BACKLINK_BUYING_STEPS).toMatch(/`cartUrl` is then only for viewing the cart/);
  });

  it("read the status of the purchase after the user has paid", () => {
    const readAt = BACKLINK_BUYING_STEPS.indexOf("list_purchases");

    expect(readAt).toBeGreaterThan(BACKLINK_BUYING_STEPS.indexOf("`cartUrl`"));
    expect(readAt).toBeGreaterThan(BACKLINK_BUYING_STEPS.indexOf("check_backlink_cart"));
  });
});

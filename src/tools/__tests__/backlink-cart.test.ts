import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { PromptEyeApiError } from "../../api/errors.js";
import { PromptEyeApi, type FetchLike } from "../../api/index.js";
import { createLiveClient } from "../../client/live-client.js";
import { createMcpServer } from "../../server.js";
import type { PromptEyeClient } from "../../client/prompteye-client.js";
import { registerBacklinkCartTools } from "../backlink-cart.js";

const CART_URL = "https://app.prompteye.com/project/p1/backlink-cart";

const PUBLIC_LINE = {
  offerId: "4821",
  type: "sponsoredArticle",
  scope: "portal",
  price: 120,
  currency: "PLN",
  isFollow: true,
  isPermanent: false,
  url: "https://news.example/post",
  domain: "news.example",
  addedAt: "2026-11-28T09:30:00.000Z",
};

const LINE = { provider: "whitepress", ...PUBLIC_LINE };

const CART = {
  projectId: "p1",
  items: [LINE],
  totals: [{ currency: "PLN", amount: 120 }],
  cartUrl: CART_URL,
  updatedAt: "2026-11-28T09:30:00.000Z",
};

const PUBLIC_CART = { ...CART, items: [PUBLIC_LINE] };

const REF = { offerId: "b-4821", url: "https://news.example/post" };
const MISSING_REF = { offerId: "a-999", url: "https://gone.example/a" };

const ARTICLE_CONTENT = { type: "sponsoredArticle", articleId: "art1" };
const LINK_CONTENT = { type: "linkInsert", targetUrl: "https://acme.example/pricing" };
const CONTENT_PROBLEM = { offerId: "b-4821", url: "https://news.example/post", code: "ARTICLE_NOT_READY" };

const FULL_MESSAGE =
  "A backlink cart holds at most 100 lines. Nothing was added; remove lines or add fewer.";
const FROZEN_MESSAGE = "The workspace that pays for this project has a lapsed subscription.";

const calls: Array<{ method: string; args: unknown[] }> = [];

const fakeClient = {
  getBacklinkCart: async (...args: unknown[]) => {
    calls.push({ method: "getBacklinkCart", args });
    return { data: CART };
  },
  addToBacklinkCart: async (...args: unknown[]) => {
    calls.push({ method: "addToBacklinkCart", args });
    const [projectId] = args as [string];
    if (projectId === "full") {
      throw new PromptEyeApiError(422, {
        error: { code: "not_available", message: FULL_MESSAGE },
      });
    }
    if (projectId === "frozen") {
      throw new PromptEyeApiError(402, {
        error: { code: "plan_limit_exceeded", message: FROZEN_MESSAGE },
      });
    }
    const contentProblems = projectId === "draft" ? [CONTENT_PROBLEM] : [];
    return { data: CART, rejected: [MISSING_REF], contentProblems };
  },
  removeFromBacklinkCart: async (...args: unknown[]) => {
    calls.push({ method: "removeFromBacklinkCart", args });
    return { data: { ...CART, items: [], totals: [] } };
  },
} as unknown as PromptEyeClient;

async function connectedClient(): Promise<Client> {
  const server = new McpServer({ name: "test", version: "0.0.0" });
  registerBacklinkCartTools(server, {
    client: fakeClient,
    baseUrl: "https://api.example",
  });

  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test-client", version: "0.0.0" });
  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport),
  ]);
  return client;
}

beforeEach(() => {
  calls.length = 0;
});

describe("backlink cart tools", () => {
  it("get_backlink_cart answers the cart with its totals and cartUrl", async () => {
    const client = await connectedClient();
    const result = await client.callTool({
      name: "get_backlink_cart",
      arguments: { projectId: "p1" },
    });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({ data: PUBLIC_CART });
    expect(calls).toEqual([{ method: "getBacklinkCart", args: ["p1"] }]);
  });

  it("add_to_backlink_cart hands the references to the API and answers the rejected ones", async () => {
    const client = await connectedClient();
    const items = [REF, MISSING_REF];
    const result = await client.callTool({
      name: "add_to_backlink_cart",
      arguments: { projectId: "p1", items },
    });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({
      data: PUBLIC_CART,
      rejected: [MISSING_REF],
      contentProblems: [],
    });
    expect(calls).toEqual([
      { method: "addToBacklinkCart", args: ["p1", items] },
    ]);
  });

  it("add_to_backlink_cart passes each line's content to the API unchanged", async () => {
    const client = await connectedClient();
    const items = [
      { ...REF, content: ARTICLE_CONTENT },
      { ...MISSING_REF, content: LINK_CONTENT },
    ];
    const result = await client.callTool({
      name: "add_to_backlink_cart",
      arguments: { projectId: "p1", items },
    });

    expect(result.isError).toBeFalsy();
    expect(calls).toEqual([{ method: "addToBacklinkCart", args: ["p1", items] }]);
  });

  it("add_to_backlink_cart hands 100 lines, with and without content, to the API unchanged", async () => {
    const client = await connectedClient();
    const contents = [ARTICLE_CONTENT, LINK_CONTENT, undefined];
    const items = Array.from({ length: 100 }, (_, index) => {
      const content = contents[index % contents.length];
      return { ...REF, offerId: `b-${index}`, ...(content && { content }) };
    });
    const result = await client.callTool({
      name: "add_to_backlink_cart",
      arguments: { projectId: "p1", items },
    });

    expect(result.isError).toBeFalsy();
    expect(calls).toStrictEqual([{ method: "addToBacklinkCart", args: ["p1", items] }]);
  });

  it("add_to_backlink_cart answers the content problems the API reports", async () => {
    const client = await connectedClient();
    const result = await client.callTool({
      name: "add_to_backlink_cart",
      arguments: { projectId: "draft", items: [{ ...REF, content: ARTICLE_CONTENT }] },
    });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ contentProblems: [CONTENT_PROBLEM] });
  });

  it("add_to_backlink_cart asks for the offer, page and content, not for a provider", async () => {
    const client = await connectedClient();
    const { tools } = await client.listTools();
    const schema = tools.find((tool) => tool.name === "add_to_backlink_cart")?.inputSchema as unknown as {
      properties: { items: { items: { properties: Record<string, unknown> } } };
    };

    expect(Object.keys(schema.properties.items.items.properties).sort()).toEqual(["content", "offerId", "url"]);
  });

  it("remove_from_backlink_cart does not ask for a provider", async () => {
    const client = await connectedClient();
    const { tools } = await client.listTools();
    const tool = tools.find((candidate) => candidate.name === "remove_from_backlink_cart");

    expect(Object.keys(tool?.inputSchema.properties ?? {}).sort()).toEqual(["offerId", "projectId", "url"]);
  });

  it("add_to_backlink_cart passes the API's reason on when the cart is full", async () => {
    const client = await connectedClient();
    const result = await client.callTool({
      name: "add_to_backlink_cart",
      arguments: { projectId: "full", items: [REF] },
    });

    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain(FULL_MESSAGE);
  });

  it("add_to_backlink_cart passes the API's reason on when the workspace plan has lapsed", async () => {
    const client = await connectedClient();
    const result = await client.callTool({
      name: "add_to_backlink_cart",
      arguments: { projectId: "frozen", items: [REF] },
    });

    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain(FROZEN_MESSAGE);
  });

  it("add_to_backlink_cart refuses an empty items list without calling the API", async () => {
    const client = await connectedClient();
    const result = await client.callTool({
      name: "add_to_backlink_cart",
      arguments: { projectId: "p1", items: [] },
    });

    expect(result.isError).toBe(true);
    expect(calls).toEqual([]);
  });

  it("add_to_backlink_cart refuses 101 items without calling the API", async () => {
    const client = await connectedClient();
    const items = Array.from({ length: 101 }, (_, index) => ({
      ...REF,
      offerId: String(index),
    }));
    const result = await client.callTool({
      name: "add_to_backlink_cart",
      arguments: { projectId: "p1", items },
    });

    expect(result.isError).toBe(true);
    expect(calls).toEqual([]);
  });

  it("add_to_backlink_cart accepts exactly 100 items", async () => {
    const client = await connectedClient();
    const items = Array.from({ length: 100 }, (_, index) => ({
      ...REF,
      offerId: String(index),
    }));
    const result = await client.callTool({
      name: "add_to_backlink_cart",
      arguments: { projectId: "p1", items },
    });

    expect(result.isError).toBeFalsy();
    expect(calls).toEqual([{ method: "addToBacklinkCart", args: ["p1", items] }]);
  });

  it("remove_from_backlink_cart hands the neutral offer id and page to the API", async () => {
    const client = await connectedClient();
    const result = await client.callTool({
      name: "remove_from_backlink_cart",
      arguments: { projectId: "p1", ...REF },
    });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({
      data: { ...CART, items: [], totals: [] },
    });
    expect(calls).toEqual([
      { method: "removeFromBacklinkCart", args: ["p1", REF] },
    ]);
  });

  it("annotates the read tool read-only, and adding and removing destructive and idempotent", async () => {
    const client = await connectedClient();
    const { tools } = await client.listTools();
    const annotations = (name: string) =>
      tools.find((tool) => tool.name === name)?.annotations;

    expect(annotations("get_backlink_cart")?.readOnlyHint).toBe(true);
    expect(annotations("add_to_backlink_cart")?.readOnlyHint).toBe(false);
    expect(annotations("add_to_backlink_cart")?.destructiveHint).toBe(true);
    expect(annotations("add_to_backlink_cart")?.idempotentHint).toBe(true);
    expect(annotations("remove_from_backlink_cart")?.readOnlyHint).toBe(false);
    expect(annotations("remove_from_backlink_cart")?.destructiveHint).toBe(true);
  });
});

const BASE_URL = "https://api.example";

const CHECK_PROBLEM = {
  offerId: "a-5310",
  url: "https://blog.example/guide",
  code: "CONTENT_MISSING",
  message: "The line has no content yet. Add an article or a target URL.",
};

const LINK_LIMIT_PROBLEM = {
  offerId: "b-4821",
  url: "https://news.example/post",
  code: "TOO_MANY_LINKS",
  limit: 2,
  message: "The offer does not allow the link to be added.",
};

const NOT_READY = { data: { readyToPay: false, problems: [CHECK_PROBLEM, LINK_LIMIT_PROBLEM], cartUrl: CART_URL } };

const READY = { data: { readyToPay: true, problems: [], cartUrl: CART_URL } };

async function connectedToApi(status: number, body: unknown, headers: Record<string, string> = {}) {
  const urls: string[] = [];
  const methods: string[] = [];
  const fetch: FetchLike = async (url, init) => {
    urls.push(url);
    methods.push(init.method ?? "GET");
    return new Response(JSON.stringify(body), { status, headers });
  };
  const server = createMcpServer({
    client: createLiveClient(new PromptEyeApi({ token: "pe_live_test_token", baseUrl: BASE_URL, fetch })),
    baseUrl: BASE_URL,
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test-client", version: "0.0.0" });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  const { tools } = await client.listTools();

  const check = async (args: Record<string, unknown>) =>
    (await client.callTool({ name: "check_backlink_cart", arguments: args })) as CallToolResult;
  const checkTool = () => {
    const tool = tools.find((candidate) => candidate.name === "check_backlink_cart");
    expect(tool?.name).toBe("check_backlink_cart");
    return tool!;
  };

  return { check, checkTool, urls, methods };
}

describe("check_backlink_cart", () => {
  it("reads the check of the project's cart and answers every problem and the cartUrl", async () => {
    const { check, urls, methods } = await connectedToApi(200, NOT_READY);

    const result = await check({ projectId: "a/b" });

    expect(result.isError).toBeFalsy();
    expect(urls).toEqual([`${BASE_URL}/v1/projects/a%2Fb/backlink-cart/check`]);
    expect(methods).toEqual(["GET"]);
    expect(result.structuredContent).toEqual(NOT_READY);
    expect(result.content).toEqual([{ type: "text", text: JSON.stringify(NOT_READY) }]);
  });

  it("answers a cart that is ready to pay with no problems and the cartUrl", async () => {
    const { check } = await connectedToApi(200, READY);

    const result = await check({ projectId: "p1" });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual(READY);
  });

  it("answers a problem code added later", async () => {
    const later = { data: { ...NOT_READY.data, problems: [{ ...CHECK_PROBLEM, code: "PUBLISHER_ON_HOLIDAY" }] } };
    const { check } = await connectedToApi(200, later);

    const result = await check({ projectId: "p1" });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual(later);
  });

  it("drops a supplier field the API might send with a problem", async () => {
    const problems = [{ ...CHECK_PROBLEM, provider: "whitepress" }];
    const { check } = await connectedToApi(200, { data: { ...NOT_READY.data, problems } });

    const result = await check({ projectId: "p1" });

    expect(result.isError).toBeFalsy();
    expect(JSON.stringify(result)).not.toMatch(/provider|whitepress/i);
  });

  it("refuses a call that names no project without calling the API", async () => {
    const { check, checkTool, urls } = await connectedToApi(200, READY);
    checkTool();

    const result = await check({});

    expect(result.isError).toBe(true);
    expect(urls).toEqual([]);
  });

  it("is read-only", async () => {
    const { checkTool } = await connectedToApi(200, READY);

    expect(checkTool().annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
  });

  it("advertises readiness, the problems with code, limit and message, and the cartUrl, without a provider", async () => {
    const { checkTool } = await connectedToApi(200, READY);

    const schema = checkTool().outputSchema;

    expect(schema?.properties).toMatchObject({
      data: {
        required: expect.arrayContaining(["readyToPay", "problems", "cartUrl"]),
        properties: {
          problems: {
            items: {
              required: expect.arrayContaining(["offerId", "url", "code", "message"]),
              properties: { limit: { type: "number" } },
            },
          },
        },
      },
    });
    expect(JSON.stringify(schema)).not.toMatch(/"provider"/);
  });

  it("says that the user pays in the app, the assistant never pays and only saved content is checked", async () => {
    const { checkTool } = await connectedToApi(200, READY);

    const { description = "" } = checkTool();

    expect(description).toContain("readyToPay");
    expect(description).toContain("cartUrl");
    expect(description).toMatch(/user[^.]*pays?\b/i);
    expect(description).toMatch(/never pay|you (do not|cannot|can't) pay|pays? nothing|charges nothing/i);
    expect(description).toMatch(/\bsaved\b/i);
    expect(description).not.toMatch(/linkhouse|whitepress|provider/i);
  });

  it.each([
    [402, "plan_limit_exceeded", "The workspace that pays for this project has a lapsed subscription."],
    [403, "insufficient_scope", "This key may only read this project."],
    [404, "not_found", "No project with this identifier exists."],
    [422, "not_available", "Online ordering is off: the cart cannot be checked or paid."],
    [429, "rate_limited", "Too many checks of this backlink cart."],
    [503, "service_unavailable", "The purchase service is unavailable."],
  ])("passes the API's reason on for a %i answer", async (status, code, message) => {
    const { check } = await connectedToApi(status, { error: { code, message } });

    const result = await check({ projectId: "p1" });

    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain(message);
  });

  it("says how long to wait when the check is rate limited", async () => {
    const body = { error: { code: "rate_limited", message: "Too many checks of this backlink cart." } };
    const { check } = await connectedToApi(429, body, { "Retry-After": "30" });

    const result = await check({ projectId: "p1" });

    expect(JSON.stringify(result.content)).toContain("Retry after 30 s.");
  });
});

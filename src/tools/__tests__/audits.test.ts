import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { PromptEyeApi } from "../../api/index.js";
import { createLiveClient } from "../../client/live-client.js";
import { registerAuditTools } from "../audits.js";

async function call(name: string, args: Record<string, unknown>, status: number, answer: unknown) {
  const bodies: unknown[] = [];
  const api = new PromptEyeApi({
    token: "pe_live_test",
    baseUrl: "https://api.test",
    fetch: async (_url, init) => {
      bodies.push(typeof init.body === "string" ? JSON.parse(init.body) : undefined);
      return new Response(JSON.stringify(answer), { status });
    },
  });
  const context = { client: createLiveClient(api), baseUrl: "https://api.test" };
  const server = new McpServer({ name: "test", version: "0.0.0" });
  registerAuditTools(server, context);

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const mcp = new Client({ name: "test-client", version: "0.0.0" });
  await Promise.all([server.connect(serverTransport), mcp.connect(clientTransport)]);
  await mcp.listTools();

  const result = (await mcp.callTool({ name, arguments: args })) as CallToolResult;
  return { result, bodies };
}

const RUNNING = {
  id: "a1",
  projectId: "p1",
  url: "https://example.com/",
  status: "running",
  startDate: "2026-09-28T09:24:11.000Z",
  endDate: null,
  score: null,
  urlCount: null,
  pageCount: null,
  summary: null,
  issues: null,
};

const ISSUE = {
  typeId: "title_missing_or_duplicate",
  level: "P1",
  owner: "editorial",
  effort: "5min",
  objectsCount: 3,
  pagesCount: 3,
  checked: true,
  acknowledged: false,
  intentional: false,
};

const done = (issue: Record<string, unknown>) => ({
  ...RUNNING,
  status: "done",
  endDate: "2026-09-28T09:25:02.000Z",
  score: 72,
  urlCount: 140,
  pageCount: 96,
  summary: { P1: 1, P2: 0, P3: 0 },
  issues: [issue],
});

describe("audit tools", () => {
  it.each([
    ["a started audit", 201, RUNNING],
    ["the host the site redirects to", 200, { redirectsTo: "https://www.example.com/" }],
  ])("create_audit answers %s", async (_label, status, answer) => {
    const args = { projectId: "p1", url: "https://example.com/" };

    const { result, bodies } = await call("create_audit", args, status, answer);

    expect(result.content).toEqual([{ type: "text", text: JSON.stringify(answer) }]);
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual(answer);
    expect(bodies).toEqual([args]);
  });

  it.each([
    ["with issue texts", done({ ...ISSUE, name: "Missing title", meaning: "Why", howToFix: "How" })],
    ["with issue codes alone", done(ISSUE)],
  ])("get_audit answers a finished audit %s", async (_label, audit) => {
    const { result } = await call("get_audit", { auditId: "a1" }, 200, audit);

    expect(result.content).toEqual([{ type: "text", text: JSON.stringify(audit) }]);
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual(audit);
  });
});

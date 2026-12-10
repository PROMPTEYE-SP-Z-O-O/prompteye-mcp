import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { PromptEyeClient } from "../../client/prompteye-client.js";
import { createMcpServer } from "../../server.js";

const PROJECT = {
  id: "p1",
  name: "Acme — Germany",
  brand: "Acme",
  domain: "acme.example",
  country: "DE",
  label: null,
  alternativeBrandNames: [],
  alternativeDomains: [],
  excludedCompetitors: [],
  accessRole: "OWNER",
  createdAt: "2026-09-01T10:00:00.000Z",
};

const NAMED = {
  id: "r1:gpt",
  resultId: "r1",
  date: "2026-12-09",
  promptId: "pr1",
  prompt: "best crm for small teams",
  model: "gpt",
  brand: "named",
  position: 2,
  text: "Several tools track this. Acme reports…",
  sources: [{ url: "https://example.com/guide", domain: "example.com", title: null }],
};

const NOT_COUNTED = { ...NAMED, id: "r1:perplexity", model: "perplexity", brand: "not_counted", position: null, text: "", sources: [] };

async function connect(client: PromptEyeClient): Promise<Client> {
  const server = createMcpServer({ client, baseUrl: "https://api.example" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const mcp = new Client({ name: "test-client", version: "0.0.0" });
  await Promise.all([server.connect(serverTransport), mcp.connect(clientTransport)]);
  await mcp.listTools();
  return mcp;
}

describe("get_prompt_answers", () => {
  it("returns an answer the API marks not_counted alongside the others", async () => {
    const page = { data: [NAMED, NOT_COUNTED], nextCursor: null };
    const client = {
      getProject: async () => PROJECT,
      listAnswers: async () => page,
    } as unknown as PromptEyeClient;
    const mcp = await connect(client);

    const result = (await mcp.callTool({ name: "get_prompt_answers", arguments: { projectId: PROJECT.id } })) as CallToolResult;

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual(page);
  });

  it("still filters by named or missing only", async () => {
    const mcp = await connect({ getProject: async () => PROJECT, listAnswers: async () => ({ data: [], nextCursor: null }) } as unknown as PromptEyeClient);

    const { tools } = await mcp.listTools();
    const tool = tools.find((t) => t.name === "get_prompt_answers");

    expect((tool?.inputSchema.properties?.brand as { enum: string[] }).enum).toEqual(["named", "missing"]);
  });
});

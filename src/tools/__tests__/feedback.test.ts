import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { PromptEyeApi } from "../../api/index.js";
import { createLiveClient } from "../../client/live-client.js";
import { registerFeedbackTools } from "../feedback.js";

describe("report_missing_capability", () => {
  it("confirms the report was sent", async () => {
    const sent = { status: "sent", receivedAt: "2026-09-29T15:40:00.000Z" };
    const api = new PromptEyeApi({
      token: "pe_live_test",
      baseUrl: "https://api.test",
      fetch: async () => new Response(JSON.stringify(sent), { status: 201 }),
    });
    const server = new McpServer({ name: "test", version: "0.0.0" });
    registerFeedbackTools(server, { client: createLiveClient(api), baseUrl: "https://api.test" });

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const mcp = new Client({ name: "test-client", version: "0.0.0" });
    await Promise.all([server.connect(serverTransport), mcp.connect(clientTransport)]);
    await mcp.listTools();

    const result = (await mcp.callTool({
      name: "report_missing_capability",
      arguments: { need: "Export prompts", attemptedAction: "Exporting", confirmedByUser: true },
    })) as CallToolResult;

    expect(result.content).toEqual([{ type: "text", text: JSON.stringify(sent) }]);
    expect(result.isError).toBeFalsy();
  });
});

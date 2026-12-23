import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ListToolsRequestSchema, type ListToolsRequest, type ListToolsResult, type Tool } from "@modelcontextprotocol/sdk/types.js";
import { createClient, serverName, serverVersion, type ApiCredentials } from "./config.js";
import { notifyOnUnauthorized } from "./client/unauthorized.js";
import { SERVER_ICONS } from "./icon.js";
import { SERVER_INSTRUCTIONS } from "./instructions.js";
import { registerPromptWorkflows } from "./prompts.js";
import { registerWidget } from "./widgets.js";
import { registerAccountTools } from "./tools/account.js";
import { CART_WIDGET, registerBacklinkCartTools } from "./tools/backlink-cart.js";
import { registerAuditTools } from "./tools/audits.js";
import { registerBrandAnalysisTools } from "./tools/analysis.js";
import { registerCompetitorGroupTools } from "./tools/competitor-groups.js";
import { COMPETITORS_WIDGET, registerCompetitorTools } from "./tools/competitors.js";
import { registerContentTools } from "./tools/content.js";
import { registerFeedbackTools } from "./tools/feedback.js";
import { registerHelpTools } from "./tools/help.js";
import { SEARCH_WIDGET, registerGoogleTools } from "./tools/google.js";
import { registerIntegrationTools } from "./tools/integrations.js";
import { registerTrafficTools } from "./tools/traffic.js";
import { SOURCES_WIDGET, registerSourceTools } from "./tools/evidence.js";
import { registerSourceInsightTools } from "./tools/source-insights.js";
import { PROMPTS_WIDGET, PROMPT_WIDGET, registerPromptTools } from "./tools/prompts.js";
import { SHELF_WIDGET, registerProductTools } from "./tools/products.js";
import { registerProjectTools } from "./tools/projects.js";
import { registerPurchaseTools } from "./tools/purchases.js";
import { REPORT_WIDGET, registerReportTools } from "./tools/reports.js";
import { registerSchemaTools } from "./tools/schema.js";
import { registerTopicalMapTools } from "./tools/maps.js";
import { registerWorkspaceTools } from "./tools/workspaces.js";
import type { ToolContext } from "./tools/result.js";

const JSON_SCHEMA_2020_12 = "https://json-schema.org/draft/2020-12/schema";

const withDraft202012OutputSchema = (tool: Tool): Tool =>
  tool.outputSchema === undefined ? tool : { ...tool, outputSchema: { ...tool.outputSchema, $schema: JSON_SCHEMA_2020_12 } };

type ToolListing = (request: ListToolsRequest, extra: unknown) => ListToolsResult | Promise<ListToolsResult>;

const listingDraft202012OutputSchemas =
  (listTools: ToolListing): ToolListing =>
  async (request, extra) => {
    const result = await listTools(request, extra);
    return { ...result, tools: result.tools.map(withDraft202012OutputSchema) };
  };

function advertiseDraft202012OutputSchemas(server: McpServer): void {
  const protocol = server.server;
  const setRequestHandler = protocol.setRequestHandler.bind(protocol) as (schema: object, handler: ToolListing) => void;

  protocol.setRequestHandler = ((schema: object, handler: ToolListing) =>
    setRequestHandler(
      schema,
      schema === ListToolsRequestSchema ? listingDraft202012OutputSchemas(handler) : handler
    )) as typeof protocol.setRequestHandler;
}

export function buildToolContext(credentials: ApiCredentials, onUnauthorized?: () => void): ToolContext {
  const client = onUnauthorized ? notifyOnUnauthorized(createClient(credentials), onUnauthorized) : createClient(credentials);
  return { client, baseUrl: credentials.baseUrl };
}

export function createMcpServer(context: ToolContext): McpServer {
  const server = new McpServer(
    { name: serverName, version: serverVersion, icons: SERVER_ICONS },
    { capabilities: { resources: {}, prompts: {} }, instructions: SERVER_INSTRUCTIONS }
  );

  advertiseDraft202012OutputSchemas(server);

  registerPromptWorkflows(server);

  registerAccountTools(server, context);
  registerWorkspaceTools(server, context);
  registerProjectTools(server, context);

  registerWidget(
    server,
    PROMPTS_WIDGET,
    "PromptEye Prompts",
    "The prompts a project is tracked on, with the visibility each earned in the period"
  );
  registerWidget(
    server,
    PROMPT_WIDGET,
    "PromptEye Prompt",
    "One prompt, with the visibility each assistant gives the brand on it"
  );
  registerPromptTools(server, context);

  // Each page is registered next to the tool that renders it.
  registerWidget(
    server,
    SOURCES_WIDGET,
    "PromptEye Sources",
    "The domains the assistants cite on a project's prompts, ranked by share of citations"
  );
  registerSourceTools(server, context);
  registerSourceInsightTools(server, context);
  registerWidget(
    server,
    CART_WIDGET,
    "PromptEye Backlink Cart",
    "The placements in the backlink cart, with a link to open the cart in PromptEye"
  );
  registerBacklinkCartTools(server, context);
  registerPurchaseTools(server, context);

  registerWidget(
    server,
    COMPETITORS_WIDGET,
    "PromptEye Competitors",
    "The brands answering alongside a project's own, ranked by visibility, then position"
  );
  registerCompetitorTools(server, context);
  registerCompetitorGroupTools(server, context);
  registerWidget(
    server,
    SHELF_WIDGET,
    "PromptEye Product Shelf",
    "How often ChatGPT's product boxes carry the client's shop"
  );
  registerProductTools(server, context);
  registerContentTools(server, context);
  registerSchemaTools(server, context);
  registerIntegrationTools(server, context);
  registerWidget(
    server,
    SEARCH_WIDGET,
    "PromptEye Google Search",
    "Clicks, impressions and click-through rate of the site in Google"
  );
  registerGoogleTools(server, context);
  registerTrafficTools(server, context);
  registerBrandAnalysisTools(server, context);
  registerAuditTools(server, context);
  registerTopicalMapTools(server, context);
  registerWidget(
    server,
    REPORT_WIDGET,
    "PromptEye Report",
    "One public visibility report for a brand"
  );
  registerReportTools(server, context);
  registerHelpTools(server);
  registerFeedbackTools(server, context);

  return server;
}

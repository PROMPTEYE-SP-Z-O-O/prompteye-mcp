import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { DEFAULT_LIMIT, dateRangeShape, modelFilterShape, paginationShape } from "../schemas/common.js";
import { SourceTypePageSchema, TopicalPortalPageSchema, TrackedContentPageSchema } from "../schemas/prompteye.js";
import { READ_ONLY, handled, ok, type ToolContext } from "./result.js";
import { projectIdShape } from "./project-id.js";

const MAX_SOURCE_TYPE_LIMIT = 500;
const MAX_TOPICAL_PORTAL_LIMIT = 100;

export function registerSourceInsightTools(server: McpServer, { client }: ToolContext): void {
  server.registerTool(
    "get_source_types_over_time",
    {
      title: "Read the cited source types over time",
      description:
        "What kinds of sites the assistants cite on the project's prompts — news media, company websites, " +
        "forums, review platforms and so on — counted in links per day, assistant and type. Call this to see " +
        "which kind of publication carries the answers before picking single domains with list_sources.\n\n" +
        "Read `totals` first: it covers the whole period and filter on every page, with each type's `share` as " +
        "a percentage from 0 to 100. `coverage` is a fraction from 0 to 1: how much of those links have a " +
        "type at all. Page through `data` with `cursor` only when the daily trend is needed, because a month " +
        "can be thousands of rows. Rows are ordered by day, assistant and type, and the brand's own domains " +
        "are counted in separate rows (`ownDomain`).\n\n" +
        "Without a date range the last 30 days are read; a range is at most one year. The API refuses the " +
        "call when source types are not available for the account. `model` must be one of the assistants " +
        "available on the account.",
      annotations: READ_ONLY,
      inputSchema: {
        ...projectIdShape,
        ...dateRangeShape,
        ...modelFilterShape,
        limit: z
          .number()
          .int()
          .min(1)
          .max(MAX_SOURCE_TYPE_LIMIT)
          .optional()
          .describe(`How many daily rows to return, at most ${MAX_SOURCE_TYPE_LIMIT}. Defaults to ${DEFAULT_LIMIT}.`),
        cursor: paginationShape.cursor,
      },
      outputSchema: SourceTypePageSchema.shape,
    },
    async ({ projectId, ...args }) => handled(async () => ok(await client.listSourceTypes(projectId, args)))
  );

  server.registerTool(
    "list_tracked_contents",
    {
      title: "List the publications in Your content",
      description:
        "The publications in the project's Your content list — articles, videos, posts and podcasts on any " +
        "domain, not only the brand's own — oldest first, each with its source type and whether it is marked as " +
        "sponsored. The list is filled in by the user. Call this to see what has been added to the list, for " +
        "example before proposing where to publish next. It says nothing about whether an assistant cited a " +
        "publication; compare the addresses with list_source_pages for that, but note that list_source_pages " +
        "shows only the most cited pages of the period, so a publication missing there may still have been cited.",
      annotations: READ_ONLY,
      inputSchema: { ...projectIdShape, ...paginationShape },
      outputSchema: TrackedContentPageSchema.shape,
    },
    async ({ projectId, ...args }) => handled(async () => ok(await client.listTrackedContents(projectId, args)))
  );

  server.registerTool(
    "list_topical_portals",
    {
      title: "List topical portals for the project's site",
      description:
        "Portals where a sponsored article could be published, matched to the topics of the project's website, " +
        "the closest match first. A portal need not be cited by any assistant yet, so this is a second source of " +
        "offers next to list_sources. `matchPercent` is relative to the best portal of the list, which has 100. " +
        "`priceFrom` is indicative; the price to pay is the `price` of an entry in `offers`. Prices are without " +
        "VAT. The list holds at most 300 portals.\n\n" +
        "Show the user the portals, offers and prices, and only after they agree pass the chosen `offerId` and " +
        "that portal's `url` to add_to_backlink_cart.",
      annotations: READ_ONLY,
      inputSchema: {
        ...projectIdShape,
        limit: z
          .number()
          .int()
          .min(1)
          .max(MAX_TOPICAL_PORTAL_LIMIT)
          .optional()
          .describe(`How many portals to return, at most ${MAX_TOPICAL_PORTAL_LIMIT}. Defaults to ${DEFAULT_LIMIT}.`),
        cursor: paginationShape.cursor,
      },
      outputSchema: TopicalPortalPageSchema.shape,
    },
    async ({ projectId, ...args }) => handled(async () => ok(await client.listTopicalPortals(projectId, args)))
  );
}

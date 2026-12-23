import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerAppTool } from "@modelcontextprotocol/ext-apps/server";
import { z } from "zod";
import { widgetMeta, widgetUri } from "../widgets.js";
import { BacklinkCartCheckResponseSchema } from "../schemas/prompteye.js";
import {
  PublicAddBacklinkCartItemsResponseSchema,
  PublicBacklinkCartItemRequestSchema,
  PublicBacklinkCartSchema,
  toPublicAddBacklinkCartItemsResult,
  toPublicBacklinkCart,
} from "./supplier.mapper.js";
import { BACKLINK_BUYING_STEPS, BACKLINK_CONTENT_PROBLEMS } from "./glossary.js";
import { DELETES, READ_ONLY, REPLACES, handled, ok, type ToolContext } from "./result.js";
import { projectIdShape } from "./project-id.js";

export const CART_WIDGET = "cart";

const MAX_CART_ITEMS = 100;

const NOTHING_BOUGHT =
  "This buys and charges nothing: it only prepares the cart. The user pays only in the PromptEye app, at `cartUrl`. ";

const CART_LINK =
  "When you give the user `cartUrl`, say the order is not placed until they pay there. Prices are the ones seen " +
  "when each line was added; the app checks the live price before payment. If check_backlink_cart answered 422, " +
  "online ordering is off: do not send the user to pay, `cartUrl` is then only for viewing the cart.";

export function registerBacklinkCartTools(server: McpServer, { client }: ToolContext): void {
  registerAppTool(
    server,
    "get_backlink_cart",
    {
      title: "Get the backlink cart",
      description:
        NOTHING_BOUGHT +
        "The backlink placements picked for the project: each line with its offer, page, price, currency and " +
        "saved content, the totals per currency, and `cartUrl`, the link to the cart in the PromptEye app. Use it " +
        "only when the user wants to buy backlinks or asks what is in the cart.\n\n" +
        CART_LINK,
      annotations: READ_ONLY,
      inputSchema: { ...projectIdShape },
      outputSchema: { data: PublicBacklinkCartSchema },
      _meta: widgetMeta(widgetUri(CART_WIDGET), "Reading the cart…", "Read the cart"),
    },
    async ({ projectId }) =>
      handled(async () => {
        const { data } = await client.getBacklinkCart(projectId);
        return ok({ data: toPublicBacklinkCart(data) });
      })
  );

  server.registerTool(
    "check_backlink_cart",
    {
      title: "Check whether the backlink cart can be paid",
      description:
        "Read-only: buys, charges and changes nothing. You never pay; the user pays in the app. " +
        "Runs the checks made before a payment on the project's cart and lists what stops it, line by line, each " +
        "with a `code` and a `message` saying what to do. Call it after adding to the cart. Only the content saved " +
        "with the cart is checked, not what the user is still typing in the app, and a changed price or " +
        "availability can still show up at payment.\n\n" +
        "`readyToPay` true means nothing was found that stops the payment, not that anything is paid: the user " +
        "still pays in the app at `cartUrl`. A 422 means online ordering is off: do not retry, tell the user the cart " +
        "cannot be paid online for now and do not send them to pay; `cartUrl` is then only for viewing the cart. " +
        "At most 30 checks per project in 10 minutes; 429 = too many, wait before trying again. 402 means the " +
        "workspace's plan has lapsed. 403 = this key or role may only read the project.",
      annotations: READ_ONLY,
      inputSchema: { ...projectIdShape },
      outputSchema: BacklinkCartCheckResponseSchema.shape,
    },
    async ({ projectId }) => handled(async () => ok(await client.checkBacklinkCart(projectId)))
  );

  server.registerTool(
    "add_to_backlink_cart",
    {
      title: "Add placements to the backlink cart",
      description:
        NOTHING_BOUGHT +
        "Puts backlink placements in the project's cart, with what to publish on them, up to " +
        `${MAX_CART_ITEMS} per call. Use it only when the user wants to buy backlinks. Take \`offerId\` from ` +
        "list_sources called with includeOffers=true (data[].offer.offers[]) or from list_topical_portals " +
        "(data[].offers[]): copy it unchanged from the exact entry the user approved, and set `url` to 'https://' + " +
        "the domain of the sources row that entry is listed under, or to the portal's `url`. Price, " +
        "currency and type are not sent. A line already in the cart keeps its price; `content` sent for it replaces " +
        "the saved content, which a colleague may have set: read the cart first and ask before replacing it.\n\n" +
        BACKLINK_BUYING_STEPS +
        "\n\n" +
        BACKLINK_CONTENT_PROBLEMS +
        "\n\n" +
        "The answer's `rejected` lists references there is no offer for, or that are not available to this " +
        "account; the rest were added. Tell the user which were rejected. 422 means nothing was added; pass the " +
        `API's reason on. A cart holds at most ${MAX_CART_ITEMS} lines: remove some with ` +
        "remove_from_backlink_cart when it is full. If the reason says content cannot be saved, add the lines " +
        "without `content` and the user fills it in the app. 429 = too many calls; wait before trying again. 402 " +
        "means the workspace's plan or payment blocks changes; pass the API's reason on. 403 = this key or role " +
        "may only read the project.\n\n" +
        "Hand over `cartUrl` only after check_backlink_cart. " +
        CART_LINK,
      annotations: REPLACES,
      inputSchema: {
        ...projectIdShape,
        items: z
          .array(PublicBacklinkCartItemRequestSchema)
          .min(1)
          .max(MAX_CART_ITEMS)
          .describe(`The offers to add, 1 to ${MAX_CART_ITEMS}.`),
      },
      outputSchema: PublicAddBacklinkCartItemsResponseSchema.shape,
    },
    async ({ projectId, items }) =>
      handled(async () =>
        ok(toPublicAddBacklinkCartItemsResult(await client.addToBacklinkCart(projectId, items)))
      )
  );

  server.registerTool(
    "remove_from_backlink_cart",
    {
      title: "Remove a placement from the backlink cart",
      description:
        NOTHING_BOUGHT +
        "Removes one line from the project's cart, identified by `offerId` and `url` as " +
        "get_backlink_cart shows them. Removing a line that is not in the cart is not an error. Confirm with " +
        "the user which line to remove. 403 = this key or role may only read the project.\n\n" +
        CART_LINK,
      annotations: DELETES,
      inputSchema: {
        ...projectIdShape,
        offerId: z.string().min(1).describe("The line's offerId."),
        url: z.string().min(1).describe("The line's url."),
      },
      outputSchema: { data: PublicBacklinkCartSchema },
    },
    async ({ projectId, offerId, url }) =>
      handled(async () => {
        const { data } = await client.removeFromBacklinkCart(projectId, { offerId, url });
        return ok({ data: toPublicBacklinkCart(data) });
      })
  );
}

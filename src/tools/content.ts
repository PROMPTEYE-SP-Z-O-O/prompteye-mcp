import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { paginationShape } from "../schemas/common.js";
import {
  CONTENT_PAGE_TYPES,
  ContentArticleSchema,
  ContentArticleSummarySchema,
  ContentBriefSchema,
  IndexingRequestSchema,
  NextCursorSchema,
} from "../schemas/prompteye.js";
import { CONTENT_GENERATION } from "./glossary.js";
import { DESTRUCTIVE_WRITES, READ_ONLY, WRITES, handled, ok, type ToolContext } from "./result.js";
import { projectIdShape } from "./project-id.js";

export function registerContentTools(server: McpServer, { client }: ToolContext): void {
  server.registerTool(
    "create_content_brief",
    {
      title: "Order a content brief for a prompt",
      description:
        "Starts content generation for the project: orders a brief — a title and an H2/H3 " +
        "outline for an article, or a page plan — that targets one prompt. Call this when the user wants PromptEye to " +
        "generate content, write an article, or close a visibility gap on a prompt where the brand is " +
        "rarely or never named.\n\n" +
        CONTENT_GENERATION +
        "\n\nPass promptId when the article targets a prompt the project already tracks, so the brief " +
        "is linked to it and that prompt's visibility is what measures the article; a prompt that is not " +
        "tracked can still get a brief, but nothing will measure its impact. With promptId, on an account " +
        "that has the content wizard, the brief goes through the wizard's steps: PromptEye chooses the page " +
        "type, finds the client page and the action, reads the offer facts from the client pages, and writes " +
        "a page plan for a category, service or brand page, or an article brief otherwise; the brief's prompt " +
        "is then the tracked prompt's text. On an account without the content wizard, a call with promptId " +
        "orders an ordinary article brief. pageType and targetUrl fix the page type and the page for this " +
        "brief instead of letting PromptEye choose them; without them the brief follows the choice saved in " +
        "the content wizard for the prompt. The brief never changes the wizard's choice or plan for the " +
        "prompt. pageType and targetUrl need promptId — without it the call is refused — and sending either " +
        "on an account without the content wizard is refused with not_available. On an account with the " +
        "content wizard, while a brief of the same tracked prompt is still `processing`, a call without " +
        "pageType and targetUrl, or with the same ones, returns that brief, and one with another pageType or " +
        "targetUrl is refused with conflict (409); past 5 briefs per tracked prompt in 10 minutes or 50 per " +
        "project a day the call is refused with rate_limited (429). Otherwise every call orders a new brief, " +
        "so asking twice for the same prompt makes two. The " +
        "brief comes back `processing`; read it with get_content_brief a little later.",
      annotations: WRITES,
      inputSchema: {
        ...projectIdShape,
        prompt: z
          .string()
          .min(1)
          .describe(
            "The question the article should answer, phrased the way someone would put it to an " +
              "assistant. For a tracked prompt, its text as list_prompts reports it."
          ),
        promptId: z
          .string()
          .min(1)
          .optional()
          .describe("Id of the tracked prompt the content targets, as list_prompts reports it."),
        pageType: z
          .enum(CONTENT_PAGE_TYPES)
          .optional()
          .describe(
            "The kind of page to write for, instead of letting PromptEye choose it: a guide or comparison " +
              "article, or a category, product, service or brand page. Needs promptId."
          ),
        targetUrl: z
          .string()
          .min(1)
          .optional()
          .describe(
            "The full http(s) address of the client page the content goes to, instead of letting PromptEye " +
              "find it. Needs promptId."
          ),
      },
      outputSchema: ContentBriefSchema.shape,
    },
    async ({ projectId, prompt, promptId, pageType, targetUrl }) =>
      handled(async () => {
        const brief = await client.createContentBrief({
          projectId,
          prompt,
          trackerId: promptId,
          pageType,
          targetUrl,
        });
        return ok(brief);
      })
  );

  server.registerTool(
    "get_content_brief",
    {
      title: "Read one content brief",
      description:
        "One content brief in full: for an article, its title, its H2/H3 outline with the notes and FAQ " +
        "questions for each section, the fan-out phrases it covers, and the phrases that deserve an " +
        "article of their own; for a page, its page plan. Call this after create_content_brief until `status` is `ready` or " +
        "`error`; the title, outline and pagePlan stay empty while it is `processing`, though `kind` and " +
        "`recommendation` may already be set. Read `kind` to tell what the brief is: it is set on every ready " +
        "brief and says which fields carry it: `article` — the title and outline — or `page_plan`, whose " +
        "`pagePlan` holds the meta title and description, the sections with their facts from the client " +
        "pages, and the FAQ; `title` is null for a page plan. For a brief ordered with promptId, " +
        "`recommendation` holds what PromptEye chose — the page type, action, client page and rationale — " +
        "and the questions AI assistants asked around the prompt (`fanoutQuestions`).\n\n" +
        CONTENT_GENERATION,
      annotations: READ_ONLY,
      inputSchema: {
        briefId: z.string().min(1).describe("Id of the brief, as create_content_brief reports it."),
      },
      outputSchema: ContentBriefSchema.shape,
    },
    async ({ briefId }) =>
      handled(async () => {
        const brief = await client.getContentBrief(briefId);
        return ok(brief);
      })
  );

  server.registerTool(
    "create_article",
    {
      title: "Write the article for a content brief",
      description:
        "Has PromptEye write the article for a content brief: the brief's title and H2/H3 outline, filled " +
        "in with the project's brand description and knowledge base, in the language of the project's " +
        "market. Call this when the user wants the article itself written, once get_content_brief reports " +
        "the brief `ready`; a brief that is still `processing` or failed is refused. It works only for a " +
        "brief of kind `article`: a page plan (kind `page_plan`) is refused with a conflict. Before calling it, " +
        "show the user the brief from get_content_brief — its title and H2/H3 outline — and wait for their " +
        "explicit yes; a request to write an article is not that yes, since the outline decides what gets " +
        "written and the article uses the plan's allowance.\n\n" +
        CONTENT_GENERATION +
        "\n\nRequesting it is instant; writing takes a few minutes. The article comes back `processing` " +
        "— read it with get_article until `status` is no longer `processing`. A brief has one article: " +
        "calling this again for a brief whose article is already written rewrites it and replaces the " +
        "previous text, and it is refused while the article is still being written. Each written article " +
        "counts against the plan's monthly article limit.",
      annotations: DESTRUCTIVE_WRITES,
      inputSchema: {
        briefId: z
          .string()
          .min(1)
          .describe("Id of the brief to write the article for, as create_content_brief reports it."),
        confirmedByUser: z
          .literal(true)
          .describe(
            "Must be true, and only set it once the user has seen the brief's title and outline and " +
              "explicitly agreed in this conversation to have this article written."
          ),
      },
      outputSchema: ContentArticleSchema.shape,
    },
    async ({ briefId }) =>
      handled(async () => {
        const article = await client.createContentArticle(briefId);
        return ok(article);
      })
  );

  server.registerTool(
    "save_article",
    {
      title: "Save an article written outside PromptEye",
      description:
        "Saves the Markdown text of an article that was written or edited outside PromptEye — for example " +
        "by the user's own assistant from the brief — as the article of a content brief, so it is stored in " +
        "PromptEye at the brief and the prompt it measures and shows in the app's Content library. Use it " +
        "when the user wrote the article themselves or had you write it from get_content_brief; do not use " +
        "create_article for that, which has PromptEye write the text. The brief must be `ready`. It works " +
        "only for a brief of kind `article`: a page plan (kind `page_plan`) is refused with a conflict. Nothing is " +
        "generated and nothing counts against the plan's monthly article limit. A brief has one article: " +
        "when it has none, this creates it as a `draft`; when it already has one, the text replaces the " +
        "current text and the article keeps its status. It is refused while PromptEye is still writing the " +
        "article. Returns the article with its id, to read with get_article or record with record_published_article; " +
        "the user finds it in the app under Content (https://app.prompteye.com/content).\n\n" +
        CONTENT_GENERATION,
      annotations: DESTRUCTIVE_WRITES,
      inputSchema: {
        briefId: z.string().min(1).describe("Id of the brief the article belongs to, as create_content_brief reports it."),
        content: z
          .string()
          .min(1)
          .describe("The full article text in Markdown, with ## and ### headings, up to 50000 characters."),
        title: z
          .string()
          .min(1)
          .optional()
          .describe("The article title. Left out, the brief's title is kept."),
      },
      outputSchema: ContentArticleSchema.shape,
    },
    async ({ briefId, content, title }) =>
      handled(async () => {
        const article = await client.saveContentArticle(briefId, content, title);
        return ok(article);
      })
  );

  server.registerTool(
    "get_article",
    {
      title: "Read one article",
      description:
        "One article with its full text in Markdown. Call this after create_article until `status` is no " +
        "longer `processing`: `draft` means the text is written and in `content`, `error` means " +
        "generation failed — `error` says why. `content` is empty while it is `processing`. `ready`, " +
        "`published` and `tracked` are later steps of a written article: `ready` means the team approved it " +
        "for publishing in the app, and its text is in `content` as well.\n\n" +
        CONTENT_GENERATION,
      annotations: READ_ONLY,
      inputSchema: {
        articleId: z
          .string()
          .min(1)
          .describe("Id of the article, as create_article or list_articles reports it."),
      },
      outputSchema: ContentArticleSchema.shape,
    },
    async ({ articleId }) =>
      handled(async () => {
        const article = await client.getContentArticle(articleId);
        return ok(article);
      })
  );

  server.registerTool(
    "list_articles",
    {
      title: "List the articles of the project",
      description:
        "Every article of the project, newest first, without its text — read one with get_article. " +
        "Lists the articles PromptEye wrote from a brief and the texts the team added in the app. Briefs " +
        "whose article has not been requested yet are not listed; read those with get_content_brief.\n\n" +
        CONTENT_GENERATION,
      annotations: READ_ONLY,
      inputSchema: { ...projectIdShape, ...paginationShape },
      outputSchema: { data: z.array(ContentArticleSummarySchema), nextCursor: NextCursorSchema },
    },
    async ({ projectId, ...args }) =>
      handled(async () => {
        const page = await client.listContentArticles(projectId, args);
        return ok(page);
      })
  );

  server.registerTool(
    "record_published_article",
    {
      title: "Record an article's publication",
      description:
        "Records that an article is already live on the user's site at the given address and marks it " +
        "`published`, the same as saving the live URL in the PromptEye app. From then on PromptEye shows " +
        "it as published content and follows whether the assistants cite that page. Call this once the " +
        "user has published the text from get_article on their own site. The article must be written " +
        "first — `draft`, `ready`, `published` or `tracked` are accepted; one still `processing` or in " +
        "`error` is refused. Calling it again " +
        "with another address replaces the URL and keeps the first publication date.\n\n" +
        CONTENT_GENERATION,
      annotations: DESTRUCTIVE_WRITES,
      inputSchema: {
        articleId: z
          .string()
          .min(1)
          .describe("Id of the article, as create_article or list_articles reports it."),
        url: z.string().min(1).describe("The full http(s) address the article went live at."),
      },
      outputSchema: ContentArticleSchema.shape,
    },
    async ({ articleId, url }) =>
      handled(async () => {
        const article = await client.publishContentArticle(articleId, url);
        return ok(article);
      })
  );

  server.registerTool(
    "request_indexing",
    {
      title: "Request indexing of a published article",
      description:
        "Sends the live URL of a published article to the indexing service, the same as Request indexing " +
        "in the PromptEye app; PromptEye then checks whether the search engine picked the page up. Call it " +
        "after record_published_article. The article must be `published` or `tracked` with a live URL, otherwise it " +
        "is refused. A URL is sent at most once every 7 days and never once it is indexed; then nothing is " +
        "sent, submitted is false and skipped says why — tell the user rather than retrying. Indexing helps a " +
        "page get cited but guarantees nothing.\n\n" +
        CONTENT_GENERATION,
      annotations: WRITES,
      inputSchema: {
        articleId: z
          .string()
          .min(1)
          .describe("Id of the article, as create_article or list_articles reports it."),
      },
      outputSchema: IndexingRequestSchema.shape,
    },
    async ({ articleId }) =>
      handled(async () => {
        const result = await client.requestContentArticleIndexing(articleId);
        return ok(result);
      })
  );
}

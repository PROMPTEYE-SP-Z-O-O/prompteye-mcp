import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  COUNTRY_CODES,
  KnowledgeBaseSchema,
  ProjectSchema,
  PublicLinkSchema,
  SCAN_FREQUENCY_VALUES,
} from "../schemas/prompteye.js";
import type { Project } from "../schemas/prompteye.js";
import { FIRST_MEASUREMENT, PROMPT_GENERATION } from "./glossary.js";
import { DESTRUCTIVE_WRITES, READ_ONLY, WRITES, handled, ok, type ToolContext } from "./result.js";
import { projectIdShape } from "./project-id.js";

const ProjectOutputSchema = ProjectSchema.omit({ excludedCompetitors: true });

const toProjectOutput = (project: Project) => ProjectOutputSchema.parse(project);

const EXCLUSIONS_POINTER =
  "Brands kept out of competitor rankings are not part of the project payload; read them with " +
  "list_competitor_exclusions and change them with set_competitor_exclusions.";

export function registerProjectTools(server: McpServer, { client }: ToolContext): void {
  server.registerTool(
    "list_projects",
    {
      title: "List projects",
      description:
        "Every project the API key reaches, newest first, with the access the key has to each. A " +
        "project is one brand tracked in one market, and it is the root of everything else PromptEye " +
        "measures. Call this first and pass the id of the project in question as projectId to every other " +
        "tool. Without workspaceId the list mixes every workspace the key reaches, clients' included; " +
        "check a row's workspaceName before changing that project. " +
        "Each row includes its label, brand/name and domain; use these fields together " +
        "to identify a project. Projects with different labels are distinct: do not call them duplicates " +
        "based only on similar brand names. When unsure which one the user means, ask using the labels " +
        "and domains shown, and use the id of the confirmed one. Each row also carries how often that " +
        "project is asked (scanFrequency) and when its next run starts (nextScanAt); a project asked " +
        "weekly has no new answers between its runs. A paused project (paused: true) is not asked at all and " +
        "has a null nextScanAt.",
      annotations: READ_ONLY,
      inputSchema: {
        workspaceId: z
          .string()
          .min(1)
          .optional()
          .describe(
            "Only the projects of this workspace, as list_workspaces reports it. A workspace the key does not reach lists nothing."
          ),
      },
      outputSchema: { data: z.array(ProjectOutputSchema) },
    },
    async (args) =>
      handled(async () => {
        const list = await client.listProjects(args);
        return ok({ ...list, data: list.data.map(toProjectOutput) });
      })
  );

  server.registerTool(
    "create_project",
    {
      title: "Create a project",
      description:
        "Starts tracking one brand in one market. The project is the unit everything else hangs off — " +
        "prompts, answers, competitors and the visibility computed from them. Pass the id it returns " +
        "as projectId to the following tools.\n\n" +
        "A brand tracked in several markets needs one project per market: the same `brand` with a " +
        "different `country`. Check list_projects first; creating a second project for a brand and " +
        "market already tracked is refused.\n\n" +
        "Creating a project counts against the workspace plan. Nothing is asked of the assistants " +
        "until the project has prompts — " +
        PROMPT_GENERATION +
        "\n\n" +
        FIRST_MEASUREMENT,
      annotations: WRITES,
      inputSchema: {
        brand: z
          .string()
          .min(1)
          .max(120)
          .describe(
            "The brand name as it is written in answers. Visibility is measured against this name, so " +
              "write it the way an assistant would, not as a legal entity."
          ),
        domain: z
          .string()
          .min(3)
          .max(253)
          .describe("Primary domain of the brand, without protocol or path, e.g. prompteye.com."),
        country: z
          .enum(COUNTRY_CODES)
          .describe(
            "Market to track the brand in, as an ISO 3166-1 alpha-2 code such as PL, DE or US. GLOB is " +
              "kept only for projects created earlier; a new project with it is rejected with 400."
          ),
        name: z
          .string()
          .min(1)
          .max(120)
          .optional()
          .describe("Display name of the project. Defaults to the brand name."),
        label: z.string().min(1).max(40).optional().describe("Short label used to group projects in listings."),
        alternativeBrandNames: z
          .array(z.string().min(1).max(120))
          .max(20)
          .optional()
          .describe(
            "Other spellings that count as naming the brand — a space, a suffix, a common misspelling. " +
              "Without these, answers using them read as the brand being absent."
          ),
        alternativeDomains: z
          .array(z.string().min(3).max(253))
          .max(20)
          .optional()
          .describe("Further domains owned by the brand; citations of them count as its own."),
        excludedCompetitors: z
          .array(z.string().min(1).max(120))
          .max(50)
          .optional()
          .describe(
            "Brands to keep out of the competitor set — agencies, resellers or anything that is not a " +
              "rival, so share of voice is not diluted by them. Each name becomes one exclusion without " +
              "aliases; list_competitor_exclusions reads them back and set_competitor_exclusions adds aliases."
          ),
        workspaceId: z
          .string()
          .min(1)
          .optional()
          .describe(
            "Workspace to create the project in, as list_workspaces reports it. Defaults to the personal " +
              "workspace of the account behind the key, or to its only workspace when it has no personal one; " +
              "an account that belongs to several and has no personal one must name one."
          ),
      },
      outputSchema: ProjectOutputSchema.shape,
    },
    async (args) =>
      handled(async () => {
        const project = await client.createProject(args);
        return ok(toProjectOutput(project));
      })
  );

  server.registerTool(
    "update_project",
    {
      title: "Update project settings",
      description:
        "Correct what the project tracks: change the display name, grouping label, primary domain, " +
        "alternative brand spellings, and alternative domains, or set how often its prompts are asked " +
        "(scanFrequency), or pause or resume its data collection (paused).\n\n" +
        "Note: alternativeBrandNames and alternativeDomains are replaced as a whole rather than appended to, " +
        "so pass the complete list. Neither the brand name nor the market country can be changed here because " +
        "historical measurements depend on them (a different brand/market is a separate project).\n\n" +
        "Before changing alternativeBrandNames, warn the user that historical visibility metrics will be rebuilt. " +
        "The rebuild may take up to an hour. During that time, aggregated reads such as list_competitors and " +
        "list_prompt_groups may be temporarily unavailable.\n\n" +
        "WARNING — paused: true STOPS DATA COLLECTION for the whole project: none of its prompts are asked " +
        "again (no scheduled runs, and newly added prompts are not measured) until paused: false resumes. " +
        "Before pausing, confirm with the user that they want to stop collecting data. Existing results stay; " +
        "prompts still count toward the plan limit.\n\n" +
        EXCLUSIONS_POINTER,
      annotations: DESTRUCTIVE_WRITES,
      inputSchema: {
        ...projectIdShape,
        name: z.string().min(1).max(120).optional().describe("Display name of the project. Defaults to the brand name."),
        label: z.string().min(1).max(40).optional().describe("Short label used to group projects in listings."),
        domain: z.string().min(3).max(253).optional().describe("Primary domain of the brand, without protocol or path, e.g. prompteye.com."),
        alternativeBrandNames: z
          .array(z.string().min(1).max(120))
          .max(20)
          .optional()
          .describe(
            "Other spellings that count as naming the brand. Replaces the existing list and triggers a rebuild " +
              "of historical visibility metrics that may take up to an hour; warn the user that aggregate reads " +
              "may be temporarily unavailable during the rebuild."
          ),
        alternativeDomains: z
          .array(z.string().min(3).max(253))
          .max(20)
          .optional()
          .describe("Further domains owned by the brand whose citations count as its own. Replaces the existing list."),
        scanFrequency: z
          .enum(SCAN_FREQUENCY_VALUES)
          .optional()
          .describe(
            "How often the project's prompts are asked; daily is the default. Only accounts with scan-frequency " +
              "control may change it: any other account gets an error saying it is not available, and nothing in " +
              "the call is changed. A new frequency does not rebuild historical metrics. Leave it out unless the " +
              "user asked to change how often the project is scanned."
          ),
        paused: z
          .boolean()
          .optional()
          .describe(
            "Pause (true) or resume (false) the project. true STOPS COLLECTING DATA for the whole project: none of " +
              "its prompts are asked again, on schedule or when newly added, and its nextScanAt becomes null, until " +
              "false resumes it. Existing results stay and prompts still count toward the plan limit. Only set it " +
              "when the user explicitly asks to pause or resume; confirm with the user before pausing."
          ),
      },
      outputSchema: ProjectOutputSchema.shape,
    },
    async ({ projectId, ...args }) =>
      handled(async () => {
        const project = await client.updateProject(projectId, args);
        return ok(toProjectOutput(project));
      })
  );

  server.registerTool(
    "set_project_public_link",
    {
      title: "Share the project under a public link",
      description:
        "Publishes the project under a link anyone can open without logging in, or takes that link down. " +
        "Whoever has the link sees the project's visibility read-only, the same view the app shares from project settings.\n\n" +
        "Before publishing, confirm with the user that the project's data may be visible to anyone holding the link. " +
        "Publishing a project that is already public answers the link it already has, so it is safe to call again to " +
        "read the link back; list_projects also shows it as publicUrl. Taking the link down and publishing again " +
        "creates a new link and the old one stops working, so warn the user before disabling a link they have handed out.",
      annotations: DESTRUCTIVE_WRITES,
      inputSchema: {
        ...projectIdShape,
        enabled: z.boolean().describe("true publishes the project under a public link, false takes the link down."),
      },
      outputSchema: PublicLinkSchema.shape,
    },
    async ({ projectId, enabled }) =>
      handled(async () => {
        const publicLink = await client.setProjectPublicLink(projectId, enabled);
        return ok(publicLink);
      })
  );

  server.registerTool(
    "get_knowledge_base",
    {
      title: "Read what the project knows about the brand",
      description:
        "The description of the brand the project measures against — what the company sells and to " +
        "whom. Everything PromptEye writes for the project reads this first, so it is worth knowing " +
        "what a brand is being judged against before trusting a prompt or a competitor.",
      annotations: READ_ONLY,
      inputSchema: { ...projectIdShape },
      outputSchema: KnowledgeBaseSchema.shape,
    },
    async ({ projectId }) =>
      handled(async () => {
        const knowledgeBase = await client.getKnowledgeBase(projectId);
        return ok(knowledgeBase);
      })
  );

  server.registerTool(
    "update_knowledge_base",
    {
      title: "Describe the brand better in the knowledge base",
      description:
        "Updates what the project knows about the brand — who buys it, where it sells, and what makes it distinct. " +
        "Everything PromptEye generates for the project (prompts, suggestions, analyses) leans on these fields, " +
        "so keeping them accurate ensures generated content and evaluation criteria match reality.\n\n" +
        "Only provided fields are updated; omitted fields keep their current values.",
      annotations: DESTRUCTIVE_WRITES,
      inputSchema: {
        ...projectIdShape,
        industry: z.string().max(4000).optional().describe("The industry the brand sells into, e.g. 'AI search analytics'."),
        productCategory: z
          .string()
          .max(4000)
          .optional()
          .describe("What kind of product or service it is, in buyer words, e.g. 'Brand visibility monitoring for AI assistants'."),
        targetAudience: z.string().max(4000).optional().describe("Who buys it, e.g. 'Marketing and SEO teams at B2B software companies'."),
        icp: z.string().max(4000).optional().describe("Ideal customer profile: the target buyer persona."),
        operatingArea: z.string().max(4000).optional().describe("Where the brand sells, e.g. 'Europe, US'."),
        description: z
          .string()
          .max(4000)
          .optional()
          .describe("Full description of what the brand does. Prompt generation leans heavily on this."),
      },
      outputSchema: KnowledgeBaseSchema.shape,
    },
    async ({ projectId, ...args }) =>
      handled(async () => {
        const knowledgeBase = await client.updateKnowledgeBase(projectId, args);
        return ok(knowledgeBase);
      })
  );
}

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { AuditRedirectSchema, AuditSchema, AuditUsageSchema } from "../schemas/prompteye.js";
import { projectIdShape } from "./project-id.js";
import { READ_ONLY, WRITES, handled, ok, type ToolContext } from "./result.js";

export function registerAuditTools(server: McpServer, { client }: ToolContext): void {
  server.registerTool(
    "create_audit",
    {
      title: "Start a site audit",
      description:
        "Starts an audit of a project's site: PromptEye reads its pages and checks the on-page signals " +
        "that help a page get cited by AI assistants. One audit covers the site, not a list of pages.\n\n" +
        "Starting is instant; the audit runs for minutes or hours, depending on the size of the site, and " +
        "comes back `running`. Do not wait or poll in a loop: tell the user how long it can take, give them " +
        "the audit id and read it later with get_audit. Do not start another audit for the same site while " +
        "one is running.\n\n" +
        "When the site answers from another host, the result is only `redirectsTo`: nothing was started " +
        "or counted, so call again with that address as url.\n\n" +
        "A workspace may start a limited number of audits each calendar month, 20 by default; failed " +
        "audits do not count. With none left, or in a frozen workspace, the API answers 402. Check " +
        "get_audit_usage first.",
      annotations: WRITES,
      inputSchema: {
        ...projectIdShape,
        url: z
          .string()
          .min(1)
          .optional()
          .describe("Address to start from, with its protocol. Left out, the project's domain."),
      },
      outputSchema: { ...AuditSchema.partial().shape, ...AuditRedirectSchema.partial().shape },
    },
    async (input) =>
      handled(async () => {
        const audit = await client.createAudit(input);
        return ok(audit);
      })
  );

  server.registerTool(
    "get_audit",
    {
      title: "Read one audit",
      description:
        "One site audit: its status, score, open issues per priority and every issue with its code " +
        "(typeId), priority, owner, effort and counts. `score`, `summary` and `issues` are null until " +
        "`status` is `done`. An issue with `checked` false is a check that could not run, not a finding.\n\n" +
        "While `status` is `running`, do not wait or poll in a loop: tell the user it can take minutes or " +
        "hours, give them the audit id and read it later. Do not start another audit for the same site " +
        "while one is running.",
      annotations: READ_ONLY,
      inputSchema: {
        auditId: z.string().min(1).describe("Id of the audit, as create_audit reports it."),
      },
      outputSchema: AuditSchema.shape,
    },
    async ({ auditId }) =>
      handled(async () => {
        const audit = await client.getAudit(auditId);
        return ok(audit);
      })
  );

  server.registerTool(
    "get_audit_usage",
    {
      title: "Check the monthly site audit quota",
      description:
        "How many site audits the workspace of a project may start this calendar month (UTC), how many " +
        "it has started and how many remain — the same limit create_audit checks itself. Failed audits " +
        "are not counted.",
      annotations: READ_ONLY,
      inputSchema: projectIdShape,
      outputSchema: AuditUsageSchema.shape,
    },
    async (args) =>
      handled(async () => {
        const usage = await client.getAuditUsage(args);
        return ok(usage);
      })
  );
}

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PromptEyeClient } from "../../client/prompteye-client.js";
import type { Project } from "../../schemas/prompteye.js";
import { registerProjectTools } from "../projects.js";

const PROJECT_OUTPUT = {
  id: "k9project",
  name: "Acme — Germany",
  brand: "Acme",
  domain: "acme.example",
  country: "DE",
  label: null,
  alternativeBrandNames: [],
  alternativeDomains: [],
  accessRole: "OWNER",
  createdAt: "2026-09-01T10:00:00.000Z",
};

const PROJECT: Project = {
  ...PROJECT_OUTPUT,
  excludedCompetitors: ["Rival Agency", "Rival", "Rival Agency GmbH", "Marketplace"],
};

const PUBLIC_LINK = { isPublic: true, url: "https://app.prompteye.com/public/project/3f9a1c7e5b2d" };

const publicLinkCalls: Array<{ projectId: string; enabled: boolean }> = [];

const fakeClient = {
  listProjects: async () => ({ data: [PROJECT] }),
  getProject: async () => PROJECT,
  createProject: async () => PROJECT,
  updateProject: async () => PROJECT,
  setProjectPublicLink: async (projectId: string, enabled: boolean) => {
    publicLinkCalls.push({ projectId, enabled });
    return enabled ? PUBLIC_LINK : { isPublic: false, url: null };
  },
} as unknown as PromptEyeClient;

async function connectedClient(): Promise<Client> {
  const server = new McpServer({ name: "test", version: "0.0.0" });
  registerProjectTools(server, {
    client: fakeClient,
    baseUrl: "https://api.example",
  });

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test-client", version: "0.0.0" });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return client;
}

describe("project tools keep competitor exclusions to list_competitor_exclusions", () => {
  it.each([
    ["update_project", { projectId: PROJECT.id, name: "Acme DE" }],
    ["create_project", { brand: "Acme", domain: "acme.example", country: "DE" }],
  ])("%s answers the project without the flattened exclusion list", async (tool, args) => {
    const client = await connectedClient();
    const result = await client.callTool({ name: tool, arguments: args });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual(PROJECT_OUTPUT);
  });

  it("list_projects answers every project without the flattened exclusion list", async () => {
    const client = await connectedClient();
    const result = await client.callTool({ name: "list_projects", arguments: {} });

    expect(result.structuredContent).toEqual({ data: [PROJECT_OUTPUT] });
  });

  it("list_projects keeps the workspace each project lives in", async () => {
    const inClientWorkspace = { ...PROJECT, workspaceId: "m976client", workspaceName: "Client Co" };
    const listProjects = fakeClient.listProjects;
    fakeClient.listProjects = async () => ({ data: [inClientWorkspace] });
    const client = await connectedClient();
    const result = await client.callTool({ name: "list_projects", arguments: {} });
    fakeClient.listProjects = listProjects;

    expect(result.structuredContent).toEqual({
      data: [{ ...PROJECT_OUTPUT, workspaceId: "m976client", workspaceName: "Client Co" }],
    });
  });

  it("list_projects passes on each project's own scan frequency and next scan", async () => {
    const weekly = { ...PROJECT, scanFrequency: "weekly", nextScanAt: "2026-11-16T00:00:00.000Z" };
    const listProjects = fakeClient.listProjects;
    fakeClient.listProjects = async () => ({ data: [weekly] });
    const client = await connectedClient();
    const result = await client.callTool({ name: "list_projects", arguments: {} });
    fakeClient.listProjects = listProjects;

    expect(result.structuredContent).toEqual({
      data: [{ ...PROJECT_OUTPUT, scanFrequency: "weekly", nextScanAt: "2026-11-16T00:00:00.000Z" }],
    });
  });

  it("points update_project at list_competitor_exclusions", async () => {
    const client = await connectedClient();
    const { tools } = await client.listTools();
    const described = (name: string) => tools.find((tool) => tool.name === name)?.description ?? "";

    expect(described("update_project")).toContain("list_competitor_exclusions");
  });
});

describe("update_project scanFrequency", () => {
  it("passes the new scan frequency to the API and answers the project it returns", async () => {
    const updates: unknown[] = [];
    const updateProject = fakeClient.updateProject;
    fakeClient.updateProject = (async (projectId: string, body: unknown) => {
      updates.push({ projectId, body });
      return { ...PROJECT, scanFrequency: "weekly" };
    }) as PromptEyeClient["updateProject"];
    const client = await connectedClient();
    const result = await client.callTool({
      name: "update_project",
      arguments: { projectId: PROJECT.id, scanFrequency: "weekly" },
    });
    fakeClient.updateProject = updateProject;

    expect(result.isError).toBeFalsy();
    expect(updates).toEqual([{ projectId: PROJECT.id, body: { scanFrequency: "weekly" } }]);
    expect(result.structuredContent).toEqual({ ...PROJECT_OUTPUT, scanFrequency: "weekly" });
  });

  it("refuses a frequency outside the five the API takes", async () => {
    const client = await connectedClient();

    const result = await client.callTool({
      name: "update_project",
      arguments: { projectId: PROJECT.id, scanFrequency: "hourly" },
    });

    expect(result.isError).toBe(true);
  });

  it("names the accepted frequencies and the account restriction in its input schema", async () => {
    const client = await connectedClient();
    const { tools } = await client.listTools();
    const field = tools.find((tool) => tool.name === "update_project")?.inputSchema.properties?.scanFrequency as
      | { enum?: string[]; description?: string }
      | undefined;

    expect(field?.enum).toEqual(["thriceDaily", "twiceDaily", "daily", "everyTwoDays", "weekly"]);
    expect(field?.description).toContain("not available");
  });
});

describe("update_project paused", () => {
  it("passes paused to the API and answers the paused project with no next scan", async () => {
    const updates: unknown[] = [];
    const updateProject = fakeClient.updateProject;
    fakeClient.updateProject = (async (projectId: string, body: unknown) => {
      updates.push({ projectId, body });
      return { ...PROJECT, paused: true, nextScanAt: null };
    }) as PromptEyeClient["updateProject"];
    const client = await connectedClient();
    const result = await client.callTool({
      name: "update_project",
      arguments: { projectId: PROJECT.id, paused: true },
    });
    fakeClient.updateProject = updateProject;

    expect(result.isError).toBeFalsy();
    expect(updates).toEqual([{ projectId: PROJECT.id, body: { paused: true } }]);
    expect(result.structuredContent).toEqual({ ...PROJECT_OUTPUT, paused: true, nextScanAt: null });
  });

  it("passes paused false to the API to resume the project", async () => {
    const updates: unknown[] = [];
    const updateProject = fakeClient.updateProject;
    fakeClient.updateProject = (async (projectId: string, body: unknown) => {
      updates.push({ projectId, body });
      return { ...PROJECT, paused: false, nextScanAt: "2026-12-01T00:00:00.000Z" };
    }) as PromptEyeClient["updateProject"];
    const client = await connectedClient();
    const result = await client.callTool({
      name: "update_project",
      arguments: { projectId: PROJECT.id, paused: false },
    });
    fakeClient.updateProject = updateProject;

    expect(result.isError).toBeFalsy();
    expect(updates).toEqual([{ projectId: PROJECT.id, body: { paused: false } }]);
    expect(result.structuredContent).toEqual({
      ...PROJECT_OUTPUT,
      paused: false,
      nextScanAt: "2026-12-01T00:00:00.000Z",
    });
  });

  it("list_projects answers a paused project with a null next scan", async () => {
    const paused = { ...PROJECT, paused: true, nextScanAt: null };
    const listProjects = fakeClient.listProjects;
    fakeClient.listProjects = async () => ({ data: [paused] });
    const client = await connectedClient();
    const result = await client.callTool({ name: "list_projects", arguments: {} });
    fakeClient.listProjects = listProjects;

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({ data: [{ ...PROJECT_OUTPUT, paused: true, nextScanAt: null }] });
  });

  it("warns in the tool and the field that pausing stops data collection", async () => {
    const client = await connectedClient();
    const { tools } = await client.listTools();
    const tool = tools.find((candidate) => candidate.name === "update_project");
    const field = tool?.inputSchema.properties?.paused as { type?: string; description?: string } | undefined;

    expect(tool?.description).toContain("STOPS DATA COLLECTION");
    expect(field?.type).toBe("boolean");
    expect(field?.description).toContain("STOPS COLLECTING DATA");
  });
});

describe("set_project_public_link", () => {
  beforeEach(() => {
    publicLinkCalls.length = 0;
  });

  it("publishes the given project and answers its link", async () => {
    const client = await connectedClient();

    const result = await client.callTool({
      name: "set_project_public_link",
      arguments: { projectId: PROJECT.id, enabled: true },
    });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual(PUBLIC_LINK);
    expect(publicLinkCalls).toEqual([{ projectId: PROJECT.id, enabled: true }]);
  });

  it("takes the link of the given project down", async () => {
    const client = await connectedClient();

    const result = await client.callTool({
      name: "set_project_public_link",
      arguments: { projectId: PROJECT.id, enabled: false },
    });

    expect(result.structuredContent).toEqual({ isPublic: false, url: null });
    expect(publicLinkCalls).toEqual([{ projectId: PROJECT.id, enabled: false }]);
  });

  it("refuses a change that names no project", async () => {
    const client = await connectedClient();

    const result = await client.callTool({ name: "set_project_public_link", arguments: { enabled: true } });

    expect(result.isError).toBe(true);
    expect(publicLinkCalls).toEqual([]);
  });
});

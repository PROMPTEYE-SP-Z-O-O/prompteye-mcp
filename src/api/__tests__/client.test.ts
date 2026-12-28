import { ZodError } from "zod";
import { PromptEyeApi } from "../client.js";
import { PromptEyeApiError } from "../errors.js";
import type { FetchLike } from "../http.js";
import { toolMessageFor } from "../../client/errors.js";
import type { BacklinkCartItemRef } from "../schemas.js";

const TOKEN = "pe_live_test_token";
const BASE_URL = "https://example.convex.site";

/** A fetch that answers with `response` and records what it was asked for. */
function stubFetch(response: Response) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, init });
    return response;
  };
  return { api: new PromptEyeApi({ token: TOKEN, baseUrl: BASE_URL, fetch }), calls };
}

const json = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status });

const account = {
  id: "k17f4b2c9d8e6a5b3c1d0e9f",
  email: "anna@prompteye.com",
  plan: { key: "3", name: "Pro" },
  addons: ["claude"],
  scopes: ["api_access"],
  promptCount: 128,
  promptLimit: 200,
  models: ["gpt", "perplexity", "claude"],
  scanFrequency: "daily",
  nextScanAt: "2026-09-21T02:00:00.000Z",
};

describe("PromptEyeApi", () => {
  it("requires a token and a base URL", () => {
    expect(() => new PromptEyeApi({ token: " ", baseUrl: BASE_URL })).toThrow(TypeError);
    expect(() => new PromptEyeApi({ token: TOKEN, baseUrl: " " })).toThrow(TypeError);
  });

  it("sends the token as a Bearer credential", async () => {
    const { api, calls } = stubFetch(json(200, account));

    await expect(api.account.get()).resolves.toEqual(account);

    expect(calls[0].url).toBe(`${BASE_URL}/v1/me`);
    expect(calls[0].init.headers).toMatchObject({ Authorization: `Bearer ${TOKEN}` });
  });

  it("builds project paths and the group filter", async () => {
    const { api, calls } = stubFetch(json(200, { data: [] }));

    await api.promptSuggestions.list("a/b", { groupId: "g 1" });

    expect(calls[0].url).toBe(`${BASE_URL}/v1/projects/a%2Fb/prompt-suggestions?groupId=g+1`);
  });

  it("drops unknown fields and accepts enumeration values added later", async () => {
    const { api } = stubFetch(json(200, { ...account, addons: ["gemini"], addedLater: true }));

    const result = await api.account.get();

    expect(result.addons).toEqual(["gemini"]);
    expect(result).not.toHaveProperty("addedLater");
  });

  it("rejects a response of the wrong shape", async () => {
    const { api } = stubFetch(json(200, { ...account, promptCount: "many" }));

    await expect(api.account.get()).rejects.toBeInstanceOf(ZodError);
  });

  it("throws the error body with the API's own message", async () => {
    const body = { error: { code: "not_found", message: "No project with this identifier exists." } };
    const { api } = stubFetch(json(404, body));

    const error = await api.projects.get("missing").catch((e: unknown) => e);

    expect(error).toBeInstanceOf(PromptEyeApiError);
    expect(error).toMatchObject({
      status: 404,
      code: "not_found",
      body,
      message: "No project with this identifier exists.",
    });
  });

  it("falls back to the generic text when the API's message is blank", async () => {
    const { api } = stubFetch(json(404, { error: { code: "not_found", message: "  " } }));

    await expect(api.projects.get("missing")).rejects.toMatchObject({
      message: "The resource does not exist, or the API key does not reach it.",
    });
  });

  it.each([
    ["internal_error", "The request could not be completed.", "Retrying a moment later is safe."],
    ["project_metrics_rebuilding", "Metrics are rebuilding.", "Tell the user the metrics are rebuilding"],
  ])("keeps the guidance for %s after the API's own message", async (code, message, guidance) => {
    const { api } = stubFetch(json(code === "internal_error" ? 500 : 409, { error: { code, message } }));

    const error = (await api.account.get().catch((e: unknown) => e)) as Error;

    expect(error.message.startsWith(message)).toBe(true);
    expect(error.message).toContain(guidance);
  });

  it("reads a bare error code", async () => {
    const { api } = stubFetch(json(401, { error: "UNAUTHORIZED" }));

    await expect(api.account.get()).rejects.toMatchObject({
      status: 401,
      code: "unauthorized",
      message: "The API key is missing, malformed or revoked.",
    });
  });

  it("shows the API's own message for a rate limit, which names the limit hit", async () => {
    const message =
      "Too many briefs through the content wizard: at most 5 per tracked prompt in 10 minutes and 50 per project a day.";
    const { api } = stubFetch(json(429, { error: { code: "rate_limited", message } }));

    const error = await api.contentBriefs.get("b1").catch((e: unknown) => e);

    expect(error).toMatchObject({ status: 429, code: "rate_limited", message });
    expect(toolMessageFor(error)).toContain(message);
  });

  it("falls back to the generic rate-limit text when the API sends no message", async () => {
    const { api } = stubFetch(json(429, { error: "RATE_LIMITED" }));

    await expect(api.account.get()).rejects.toMatchObject({ message: "Too many requests for this API key." });
  });

  it("shows the API's own message for a failed validation", async () => {
    const message = "No prompt group with this identifier is in this project.";
    const { api } = stubFetch(json(400, { error: { code: "invalid_request", message } }));

    const error = await api.projects.get("p").catch((e: unknown) => e);

    expect(toolMessageFor(error)).toContain(message);
  });

  it("throws on a non-JSON failure too", async () => {
    const { api } = stubFetch(new Response("<html>Bad gateway</html>", { status: 502 }));

    await expect(api.account.get()).rejects.toMatchObject({ status: 502, code: undefined, body: undefined });
  });

  it("patches a project and returns updated project", async () => {
    const project = {
      id: "p1",
      name: "Acme",
      brand: "Acme",
      domain: "acme.com",
      country: "PL",
      label: null,
      alternativeBrandNames: ["Acme Corp"],
      alternativeDomains: ["acme.io"],
      excludedCompetitors: [],
      accessRole: "OWNER",
      createdAt: "2026-09-10T09:24:11.000Z",
    };
    const { api, calls } = stubFetch(json(200, project));

    const result = await api.projects.update("p1", { name: "Acme New" });

    expect(result).toEqual(project);
    expect(calls[0].url).toBe(`${BASE_URL}/v1/projects/p1`);
    expect(calls[0].init.method).toBe("PATCH");
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ name: "Acme New" });
  });

  it("patches knowledge base and returns updated knowledge base", async () => {
    const kb = {
      text: "Industry: Tech",
      profile: {
        industry: "Tech",
        productCategory: null,
        targetAudience: null,
        icp: null,
        operatingArea: null,
        description: null,
      },
      updatedAt: "2026-09-10T09:24:11.000Z",
    };
    const { api, calls } = stubFetch(json(200, kb));

    const result = await api.knowledgeBase.update("p1", { industry: "Tech" });

    expect(result).toEqual(kb);
    expect(calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/knowledge-base`);
    expect(calls[0].init.method).toBe("PATCH");
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ industry: "Tech" });
  });

  it("patches a prompt and returns settings", async () => {
    const settings = {
      id: "prompt1",
      prompt: "test prompt",
      keyword: "",
      status: "paused",
      categories: [],
      subcategories: [],
      groupId: null,
      createdAt: "2026-09-10T09:24:11.000Z",
      aiTraffic: null,
      businessPriority: "high",
      businessPriorityReason: "Important",
    };
    const { api, calls } = stubFetch(json(200, settings));

    const result = await api.prompts.update("p1", "prompt1", { status: "paused" });

    expect(result).toEqual(settings);
    expect(calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/prompts/prompt1`);
    expect(calls[0].init.method).toBe("PATCH");
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ status: "paused" });
  });

  it("keeps when the AI traffic was measured, and reads an API that does not send it yet", async () => {
    const settings = {
      id: "prompt1",
      prompt: "best tools",
      keyword: "",
      status: "active",
      categories: [],
      subcategories: [],
      groupId: null,
      createdAt: "2026-09-10T09:24:11.000Z",
      aiTraffic: 0,
      aiTrafficMeasuredAt: "2026-09-29T10:00:00.000Z",
      businessPriority: null,
      businessPriorityReason: null,
    };
    const older = { ...settings, aiTrafficMeasuredAt: undefined };

    await expect(stubFetch(json(200, settings)).api.prompts.update("p1", "prompt1", {})).resolves.toEqual(settings);
    await expect(stubFetch(json(200, older)).api.prompts.update("p1", "prompt1", {})).resolves.not.toHaveProperty(
      "aiTrafficMeasuredAt"
    );
  });

  it("lists prompts with the source of their AI traffic but without the measured phrases", async () => {
    const prompt = {
      id: "prompt1",
      prompt: "best tools",
      keyword: "",
      status: "active",
      categories: [],
      subcategories: [],
      groupId: null,
      createdAt: "2026-09-10T09:24:11.000Z",
      aiTraffic: 1900,
      aiTrafficMeasuredAt: "2026-11-17T05:30:00.000Z",
      aiTrafficSource: "measured",
      businessPriority: null,
      businessPriorityReason: null,
      metrics: { visibility: null, reachIndex: null, averagePosition: null },
      change: null,
    };
    const phrases = [{ phrase: "best tools", volume: 1880, measuredAt: "2026-11-17T05:30:00.000Z", decisive: true }];

    const page = await stubFetch(json(200, { data: [{ ...prompt, aiTrafficPhrases: phrases }], nextCursor: null })).api.prompts.list(
      "p1",
      {}
    );

    expect(page.data).toEqual([prompt]);
  });

  const prompt = {
    id: "prompt1",
    prompt: "best tools",
    keyword: "",
    status: "active",
    categories: [],
    subcategories: [],
    groupId: null,
    createdAt: "2026-09-10T09:24:11.000Z",
    aiTraffic: null,
    aiTrafficMeasuredAt: null,
    businessPriority: null,
    businessPriorityReason: null,
    metrics: { visibility: null, reachIndex: null, averagePosition: null },
    change: null,
  };

  describe("period comparison", () => {
    const competitor = {
      brand: "Acme",
      ownBrand: true,
      metrics: { visibility: 40, reachIndex: 30, averagePosition: 2 },
      change: null,
      shareOfVoice: 12,
      citedAnswers: 3,
      citationShare: 5,
    };

    it("keeps changesHidden on prompt pages, prompts and competitor pages, and rank on competitors", async () => {
      const promptPage = { data: [prompt], nextCursor: null, changesHidden: true };
      const detail = { ...prompt, byModel: [], changesHidden: true };
      const competitorPage = { data: [{ ...competitor, rank: 14 }], nextCursor: null, changesHidden: false };

      await expect(stubFetch(json(200, promptPage)).api.prompts.list("p1")).resolves.toEqual(promptPage);
      await expect(stubFetch(json(200, detail)).api.prompts.get("p1", "prompt1")).resolves.toEqual(detail);
      await expect(stubFetch(json(200, competitorPage)).api.competitors.list("p1")).resolves.toEqual(competitorPage);
    });

    it("still reads responses from an API that sends neither changesHidden nor rank", async () => {
      const promptPage = { data: [prompt], nextCursor: null };
      const detail = { ...prompt, byModel: [] };
      const competitorPage = { data: [competitor], nextCursor: null };

      await expect(stubFetch(json(200, promptPage)).api.prompts.list("p1")).resolves.toEqual(promptPage);
      await expect(stubFetch(json(200, detail)).api.prompts.get("p1", "prompt1")).resolves.toEqual(detail);
      await expect(stubFetch(json(200, competitorPage)).api.competitors.list("p1")).resolves.toEqual(competitorPage);
    });
  });

  describe("per-assistant breakdown of a prompt", () => {
    it("keeps unansweredAnswers and null metrics of an assistant without a counted answer", async () => {
      const detail = {
        ...prompt,
        byModel: [
          { model: "gpt", metrics: { visibility: 40, averagePosition: 2 }, unansweredAnswers: 0 },
          { model: "aio", metrics: { visibility: null, averagePosition: null }, unansweredAnswers: 3 },
        ],
      };

      await expect(stubFetch(json(200, detail)).api.prompts.get("p1", "prompt1")).resolves.toEqual(detail);
    });

    it("still reads an assistant entry from an API that sends no unansweredAnswers", async () => {
      const detail = { ...prompt, byModel: [{ model: "gpt", metrics: { visibility: 40, averagePosition: 2 } }] };

      await expect(stubFetch(json(200, detail)).api.prompts.get("p1", "prompt1")).resolves.toEqual(detail);
    });
  });

  it("creates, changes and deletes a prompt group", async () => {
    const group = { id: "g1", name: "Overall", description: null, order: 2, promptCount: 0 };
    const created = stubFetch(json(201, group));

    await expect(created.api.promptGroups.create("p1", { name: "Overall" })).resolves.toEqual(group);
    expect(created.calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/groups`);
    expect(created.calls[0].init.method).toBe("POST");
    expect(JSON.parse(created.calls[0].init.body as string)).toEqual({ name: "Overall" });

    const updated = stubFetch(json(200, { ...group, description: "Broad questions." }));

    await expect(
      updated.api.promptGroups.update("p1", "g 1", { description: "Broad questions.", order: 0 })
    ).resolves.toMatchObject({ description: "Broad questions." });
    expect(updated.calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/groups/g%201`);
    expect(updated.calls[0].init.method).toBe("PATCH");
    expect(JSON.parse(updated.calls[0].init.body as string)).toEqual({ description: "Broad questions.", order: 0 });

    const deleted = stubFetch(new Response(null, { status: 204 }));

    await expect(deleted.api.promptGroups.delete("p1", "g1")).resolves.toBeUndefined();
    expect(deleted.calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/groups/g1`);
    expect(deleted.calls[0].init.method).toBe("DELETE");
    expect(deleted.calls[0].init.body).toBeUndefined();
  });

  it("carries the reason a group with prompts cannot be deleted", async () => {
    const message =
      "The prompt group still has prompts. Move them to another group or ungroup them, then delete the group.";
    const { api } = stubFetch(json(409, { error: { code: "conflict", message } }));

    const error = await api.promptGroups.delete("p1", "g1").catch((e: unknown) => e);

    expect(error).toBeInstanceOf(PromptEyeApiError);
    expect(error).toMatchObject({ status: 409, code: "conflict", message });
  });

  it("gets competitor exclusions", async () => {
    const exclusions = [{ name: "Competitor A", aliases: ["CompA"] }];
    const { api, calls } = stubFetch(json(200, { data: exclusions }));

    const list = await api.competitors.listExclusions("p1");
    expect(list).toEqual({ data: exclusions });
    expect(calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/competitors/exclusions`);
    expect(calls[0].init.method).toBe("GET");
  });

  it("replaces competitor exclusions via PUT", async () => {
    const exclusions = [{ name: "Competitor A", aliases: ["CompA"] }];
    const { api, calls } = stubFetch(json(200, { data: exclusions }));

    const result = await api.competitors.replaceExclusions("p1", exclusions);
    expect(result).toEqual({ data: exclusions });
    expect(calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/competitors/exclusions`);
    expect(calls[0].init.method).toBe("PUT");
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ exclusions });
  });

  it("posts a missing-capability report with the key", async () => {
    const feedback = { status: "sent", receivedAt: "2026-09-29T15:40:00.000Z" };
    const { api, calls } = stubFetch(json(201, feedback));

    const result = await api.feedback.create({
      need: "Export the prompt list as CSV",
      attemptedAction: "Exporting prompts for a client deck",
    });

    expect(result).toEqual(feedback);
    expect(calls[0].url).toBe(`${BASE_URL}/v1/feedback`);
    expect(calls[0].init.method).toBe("POST");
    expect(calls[0].init.headers).toMatchObject({ Authorization: `Bearer ${TOKEN}` });
    expect(JSON.parse(calls[0].init.body as string)).toEqual({
      need: "Export the prompt list as CSV",
      attemptedAction: "Exporting prompts for a client deck",
    });
  });

  describe("public reports", () => {
    const report = {
      id: "r1",
      brand: "Acme",
      domain: "acme.example",
      email: "lead@acme.example",
      status: "processing",
      score: null,
      reach: "national",
      country: "PL",
      language: "pl",
      utm: null,
      leadStatus: "new",
      projectId: null,
      contactCount: 0,
      createdAt: "2026-09-20T09:00:00.000Z",
      readyAt: null,
      url: "https://reports.example/r1",
    };

    it("creates a report without sending the API key", async () => {
      const { api, calls } = stubFetch(json(201, report));

      const result = await api.reports.create({
        agencyId: "a1",
        brand: "Acme",
        email: "lead@acme.example",
        website: "acme.example",
      });

      expect(result).toEqual({
        report: {
          id: "r1",
          brand: "Acme",
          domain: "acme.example",
          status: "processing",
          score: null,
          reach: "national",
          country: "PL",
          language: "pl",
          createdAt: "2026-09-20T09:00:00.000Z",
          readyAt: null,
          url: "https://reports.example/r1",
        },
        reused: false,
      });
      expect(calls[0].url).toBe(`${BASE_URL}/v1/reports`);
      expect(calls[0].init.method).toBe("POST");
      // The endpoint is public: a key would be handed over for nothing.
      expect(calls[0].init.headers).not.toHaveProperty("Authorization");
      expect(JSON.parse(calls[0].init.body as string)).toEqual({
        agencyId: "a1",
        brand: "Acme",
        email: "lead@acme.example",
        website: "acme.example",
      });
    });

    it("accepts optional place field when creating a report", async () => {
      const reportWithPlace = { ...report, place: "Poznań" };
      const { api, calls } = stubFetch(json(201, reportWithPlace));

      const result = await api.reports.create({
        agencyId: "a1",
        brand: "Acme",
        email: "lead@acme.example",
        website: "acme.example",
        place: "Poznań",
      });

      expect(result.report.place).toBe("Poznań");
      expect(JSON.parse(calls[0].init.body as string)).toEqual({
        agencyId: "a1",
        brand: "Acme",
        email: "lead@acme.example",
        website: "acme.example",
        place: "Poznań",
      });
    });

    it("reports a 200 as a report that was answered again rather than rebuilt", async () => {
      const { api } = stubFetch(json(200, { ...report, status: "ready", score: 42 }));

      const result = await api.reports.create({ agencyId: "a1", brand: "Acme", email: "lead@acme.example" });

      expect(result.reused).toBe(true);
      expect(result.report.score).toBe(42);
    });

    it("passes on whether the reused report is emailed to this address", async () => {
      const { api } = stubFetch(
        json(200, { ...report, status: "ready", score: 42, emailStatus: "not_sent_different_email" })
      );

      const result = await api.reports.create({ agencyId: "a1", brand: "Acme", email: "other@acme.example" });

      expect(result.report.emailStatus).toBe("not_sent_different_email");
    });

    it("still hands back the ordered report when the email status is not known yet", async () => {
      const { api } = stubFetch(json(201, { ...report, emailStatus: "a_status_added_later" }));

      const result = await api.reports.create({ agencyId: "a1", brand: "Acme", email: "lead@acme.example" });

      expect(result.report.emailStatus).toBe("a_status_added_later");
    });

    it("still hands back the ordered report when the email status is missing", async () => {
      const { api } = stubFetch(json(201, report));

      const result = await api.reports.create({ agencyId: "a1", brand: "Acme", email: "lead@acme.example" });

      expect(result.report.id).toBe("r1");
      expect(result.report.emailStatus).toBeUndefined();
    });

    it("lists reports with the key and the page window", async () => {
      const { api, calls } = stubFetch(json(200, { data: [report], nextCursor: "50" }));

      const page = await api.reports.list({ limit: 50, cursor: "0" });

      expect(page).toEqual({ data: [report], nextCursor: "50" });
      expect(calls[0].url).toBe(`${BASE_URL}/v1/reports?limit=50&cursor=0`);
      expect(calls[0].init.headers).toMatchObject({ Authorization: `Bearer ${TOKEN}` });
    });

    it("reads one report by id", async () => {
      const detail = {
        ...report,
        status: "ready",
        score: 42,
        industry: "SaaS",
        monthlySearches: 1900,
        prompts: ["best crm for agencies"],
        rankingPhrases: ["crm for agencies"],
        competitors: [{ name: "Rival", score: 61 }],
        models: [{ model: "gpt", score: 42, answers: 3, averagePosition: 2.5 }],
        examples: [
          {
            prompt: "best crm for agencies",
            response: "…",
            model: "gpt",
            sources: [{ url: "https://g2.com/x", title: null }],
          },
        ],
        contacts: [
          {
            type: "calendly",
            createdAt: "2026-09-20T10:00:00.000Z",
            email: null,
            phone: null,
            meetingAt: "2026-09-22T09:00:00.000Z",
            inviteeEmail: "lead@acme.example",
          },
        ],
      };
      const { api, calls } = stubFetch(json(200, detail));

      await expect(api.reports.get("r 1")).resolves.toEqual(detail);
      expect(calls[0].url).toBe(`${BASE_URL}/v1/reports/r%201`);
    });
  });

  describe("content briefs", () => {
    const brief = {
      id: "b1",
      status: "processing",
      projectId: "j57",
      trackerId: "m42",
      prompt: "best crm for small teams",
      error: null,
      title: null,
      originalTitle: null,
      titleChangeAnnotation: null,
      fanoutSource: null,
      fanoutError: null,
      fanoutVariants: null,
      phrasesForArticle: null,
      separateArticles: null,
      outline: null,
      sourceTextMatchPercentage: null,
      kind: null,
      recommendation: null,
      pagePlan: null,
      requestedAt: "2026-09-28T09:24:11.000Z",
      readyAt: null,
    };

    it("requests a brief with the key and the prompt it targets", async () => {
      const { api, calls } = stubFetch(json(201, brief));

      await expect(
        api.contentBriefs.create({ projectId: "j57", prompt: "best crm for small teams", trackerId: "m42" })
      ).resolves.toEqual(brief);

      expect(calls[0].url).toBe(`${BASE_URL}/v1/content/briefs`);
      expect(calls[0].init.method).toBe("POST");
      expect(calls[0].init.headers).toMatchObject({ Authorization: `Bearer ${TOKEN}` });
      expect(JSON.parse(calls[0].init.body as string)).toEqual({
        projectId: "j57",
        prompt: "best crm for small teams",
        trackerId: "m42",
      });
    });

    it("sends the page type, client page chosen for a tracked prompt", async () => {
      const { api, calls } = stubFetch(json(201, brief));

      await api.contentBriefs.create({
        projectId: "j57",
        prompt: "best crm for small teams",
        trackerId: "m42",
        pageType: "category",
        targetUrl: "https://example.com/crm",
      });

      expect(JSON.parse(calls[0].init.body as string)).toEqual({
        projectId: "j57",
        prompt: "best crm for small teams",
        trackerId: "m42",
        pageType: "category",
        targetUrl: "https://example.com/crm",
      });
    });

    it("keeps the recommendation and the page plan of a page-plan brief", async () => {
      const pagePlanBrief = {
        ...brief,
        status: "ready",
        kind: "page_plan",
        recommendation: {
          pageType: "category",
          action: "expand",
          targetUrl: "https://example.com/crm",
          pageTopic: "CRM for small teams",
          rationale: "AI answers cite category pages of shops for this prompt.",
          fanoutQuestions: ["crm pricing"],
        },
        pagePlan: {
          h1: null,
          address: null,
          metaTitle: "CRM for Small Teams | Example",
          metaDescription: "Compare CRM plans for teams of 2 to 20.",
          aboveList: "Pick a CRM by team size.",
          sections: [
            {
              heading: "How to choose a CRM",
              purpose: "Answer the selection question.",
              contents: "Compare by team size.",
              seoPhrases: ["crm for small teams"],
              fanoutQuestions: ["which crm is cheapest"],
              table: true,
              facts: [{ text: "Free shipping over 200 PLN", url: "https://example.com/shipping" }],
            },
          ],
          faq: ["Is there a free plan?"],
          insertAfter: null,
          keep: [],
          skipped: [],
        },
        readyAt: "2026-09-28T09:25:02.000Z",
      };
      const { api } = stubFetch(json(200, pagePlanBrief));

      await expect(api.contentBriefs.get("b1")).resolves.toEqual(pagePlanBrief);
    });

    it("reads one brief by id", async () => {
      const { api, calls } = stubFetch(json(200, brief));

      await expect(api.contentBriefs.get("b 1")).resolves.toEqual(brief);
      expect(calls[0].url).toBe(`${BASE_URL}/v1/content/briefs/b%201`);
    });

    const article = {
      id: "a1",
      status: "processing",
      error: null,
      projectId: "j57",
      briefId: "b1",
      prompt: "best crm for small teams",
      title: "Best CRM for Small Teams in 2026",
      source: "generated_article",
      publishUrl: null,
      publishedAt: null,
      createdAt: "2026-09-28T09:24:11.000Z",
      updatedAt: "2026-09-28T09:24:11.000Z",
      content: null,
    };

    it("asks for the article of a brief without a body", async () => {
      const { api, calls } = stubFetch(json(202, article));

      await expect(api.contentArticles.create("b 1")).resolves.toEqual(article);

      expect(calls[0].url).toBe(`${BASE_URL}/v1/content/briefs/b%201/article`);
      expect(calls[0].init.method).toBe("POST");
      expect(calls[0].init.body).toBeUndefined();
      expect(calls[0].init.headers).toMatchObject({ Authorization: `Bearer ${TOKEN}` });
    });

    it("lists the articles of a project page by page", async () => {
      const summary = { ...article, content: undefined };
      const { api, calls } = stubFetch(json(200, { data: [summary], nextCursor: "c2" }));

      await expect(api.contentArticles.list("j57", { limit: 10, cursor: "c1" })).resolves.toEqual({
        data: [summary],
        nextCursor: "c2",
      });

      const url = new URL(calls[0].url);
      expect(url.pathname).toBe("/v1/content/articles");
      expect(Object.fromEntries(url.searchParams)).toEqual({ projectId: "j57", limit: "10", cursor: "c1" });
    });

    it("reads one article by id", async () => {
      const { api, calls } = stubFetch(json(200, { ...article, status: "draft", content: "## Heading" }));

      await expect(api.contentArticles.get("a 1")).resolves.toMatchObject({ status: "draft", content: "## Heading" });
      expect(calls[0].url).toBe(`${BASE_URL}/v1/content/articles/a%201`);
    });

    it("saves the text of an article written outside PromptEye", async () => {
      const { api, calls } = stubFetch(json(200, { ...article, status: "draft", content: "## Heading" }));

      await expect(
        api.contentArticles.save("b 1", { content: "## Heading", title: "T" })
      ).resolves.toMatchObject({ status: "draft", content: "## Heading" });

      expect(calls[0].url).toBe(`${BASE_URL}/v1/content/briefs/b%201/article`);
      expect(calls[0].init.method).toBe("PUT");
      expect(JSON.parse(String(calls[0].init.body))).toEqual({ content: "## Heading", title: "T" });
    });

    it("marks an article as published at its live address", async () => {
      const { api, calls } = stubFetch(json(200, { ...article, status: "published", publishUrl: "https://example.com/x" }));

      await expect(api.contentArticles.publish("a 1", "https://example.com/x")).resolves.toMatchObject({
        status: "published",
      });
      expect(calls[0].url).toBe(`${BASE_URL}/v1/content/articles/a%201/publication`);
      expect(calls[0].init.method).toBe("POST");
      expect(JSON.parse(String(calls[0].init.body))).toEqual({ url: "https://example.com/x" });
    });

    it("requests indexing of an article's live address", async () => {
      const { api, calls } = stubFetch(json(202, { submitted: true, skipped: null }));

      await expect(api.contentArticles.requestIndexing("a 1")).resolves.toEqual({ submitted: true, skipped: null });
      expect(calls[0].url).toBe(`${BASE_URL}/v1/content/articles/a%201/indexing`);
      expect(calls[0].init.method).toBe("POST");
    });
  });

  describe("traffic", () => {
    it("sends every bot filter the API takes", async () => {
      const { api, calls } = stubFetch(json(200, { data: [], nextCursor: null }));

      await api.traffic.events("p1", {
        startDate: "2026-08-16",
        endDate: "2026-09-15",
        kind: "ai",
        vendor: "OpenAI",
        botId: "chatgpt-user",
        status: "4xx",
        path: "/pricing",
        limit: 20,
        cursor: "50",
      });

      expect(calls[0].url).toBe(
        `${BASE_URL}/v1/projects/p1/traffic/events?startDate=2026-08-16&endDate=2026-09-15` +
          "&kind=ai&vendor=OpenAI&botId=chatgpt-user&status=4xx&path=%2Fpricing&limit=20&cursor=50"
      );
    });

    it("reads a count with its partial flag", async () => {
      const counts = {
        data: [
          {
            key: "chatgpt-user",
            label: "ChatGPT-User",
            count: 412,
            uniquePaths: 38,
            lastAt: "2026-09-20T14:03:12.000Z",
          },
        ],
        nextCursor: null,
        partial: true,
      };
      const { api, calls } = stubFetch(json(200, counts));

      await expect(api.traffic.countEvents("p1", { groupBy: "bot", kind: "ai" })).resolves.toEqual(counts);
      expect(calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/traffic/events/count?groupBy=bot&kind=ai`);
    });

    it("reads a sitemap that was never connected", async () => {
      const { api, calls } = stubFetch(json(200, { sitemap: null, data: [], nextCursor: null }));

      await expect(api.traffic.sitemap("p1", { active: "true" })).resolves.toEqual({
        sitemap: null,
        data: [],
        nextCursor: null,
      });
      expect(calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/traffic/sitemap?active=true`);
    });

    it("reads the crawl rows of one path", async () => {
      const crawl = {
        path: "/pricing",
        botId: "googlebot",
        name: "Googlebot",
        vendor: "Google",
        botType: "search-engine",
        kind: "seo",
        firstVisitAt: "2026-07-02T03:11:09.000Z",
        lastVisitAt: "2026-09-20T02:40:51.000Z",
        visitCount: 27,
        lastStatusCode: 200,
      };
      const { api, calls } = stubFetch(json(200, { data: [crawl], nextCursor: null }));

      await expect(api.traffic.crawls("p1", { path: "/pricing" })).resolves.toEqual({
        data: [crawl],
        nextCursor: null,
      });
      expect(calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/traffic/crawls?path=%2Fpricing`);
    });
  });

  describe("google", () => {
    it("reads a project with nothing bound", async () => {
      const status = {
        searchConsole: { connected: false, siteUrl: null, permissionLevel: null, sync: null },
        analytics: {
          connected: true,
          propertyId: "412345678",
          propertyName: "example.com",
          accountName: "Example",
          sync: { lastSyncedAt: null, failedSince: "2026-09-18T04:00:00.000Z", error: "permission_denied" },
        },
      };
      const { api, calls } = stubFetch(json(200, status));

      await expect(api.google.status("p1")).resolves.toEqual(status);
      expect(calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/traffic/google/status`);
    });

    it("sends the period to the Search Console summary", async () => {
      const summary = { clicks: 0, impressions: 0, ctr: 0, position: 0, timeline: [] };
      const { api, calls } = stubFetch(json(200, summary));

      await expect(
        api.google.search("p1", { startDate: "2026-08-16", endDate: "2026-09-15" })
      ).resolves.toEqual(summary);
      expect(calls[0].url).toBe(
        `${BASE_URL}/v1/projects/p1/traffic/google/search?startDate=2026-08-16&endDate=2026-09-15`
      );
    });

    it("sends the period to the AI search summary", async () => {
      const summary = { clicks: 0, impressions: 0, ctr: 0, timeline: [] };
      const { api, calls } = stubFetch(json(200, summary));

      await expect(
        api.google.aiSearch("p1", { startDate: "2026-08-16", endDate: "2026-09-15" })
      ).resolves.toEqual(summary);
      expect(calls[0].url).toBe(
        `${BASE_URL}/v1/projects/p1/traffic/google/search/ai?startDate=2026-08-16&endDate=2026-09-15`
      );
    });

    it("narrows the AI sessions to one assistant", async () => {
      const { api, calls } = stubFetch(json(200, { data: [], nextCursor: null }));

      await api.google.analyticsSources("p1", { assistant: "openai", limit: 10 });

      expect(calls[0].url).toBe(
        `${BASE_URL}/v1/projects/p1/traffic/google/analytics/sources?assistant=openai&limit=10`
      );
    });
  });

  describe("integrations", () => {
    it("reads which integrations the project has", async () => {
      const status = {
        searchConsole: { connected: true, reason: null },
        analytics: { connected: true, reason: "sync_failing" },
        botLogs: { connected: false, reason: "not_connected" },
        sitemap: { connected: false, reason: "not_connected" },
      };
      const { api, calls } = stubFetch(json(200, status));

      await expect(api.integrations.status("p1")).resolves.toEqual(status);
      expect(calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/integrations/status`);
      expect(calls[0].init.method).toBe("GET");
    });
  });

  describe("workspaces", () => {
    it("pages the workspaces of the account", async () => {
      const workspace = { id: "w1", name: "Example Agency", kind: "team", role: "MEMBER", scoped: false };
      const { api, calls } = stubFetch(json(200, { data: [workspace], nextCursor: null }));

      await expect(api.workspaces.list({ limit: 10 })).resolves.toEqual({ data: [workspace], nextCursor: null });
      expect(calls[0].url).toBe(`${BASE_URL}/v1/workspaces?limit=10`);
    });

    it("narrows the project listing to one workspace", async () => {
      const { api, calls } = stubFetch(json(200, { data: [] }));

      await api.projects.list({ workspaceId: "w1" });

      expect(calls[0].url).toBe(`${BASE_URL}/v1/projects?workspaceId=w1`);
    });
  });

  describe("categories and suggestions", () => {
    it("posts a subcategory", async () => {
      const category = { id: "c2", name: "Pricing", parentId: "c1", source: "manual" };
      const { api, calls } = stubFetch(json(201, category));

      await expect(api.categories.create("p1", { name: "Pricing", parentCategoryId: "c1" })).resolves.toEqual(category);
      expect(calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/categories`);
      expect(calls[0].init.method).toBe("POST");
      expect(JSON.parse(calls[0].init.body as string)).toEqual({ name: "Pricing", parentCategoryId: "c1" });
    });

    it("accepts a suggestion as written with an empty body", async () => {
      const { api, calls } = stubFetch(json(200, { trackerId: "pr9" }));

      await expect(api.promptSuggestions.accept("p1", "s1", {})).resolves.toEqual({ trackerId: "pr9" });
      expect(calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/prompt-suggestions/s1/accept`);
      expect(calls[0].init.body).toBe("{}");
    });

    it("rejects a suggestion with no body and an empty 204 answer", async () => {
      const { api, calls } = stubFetch(new Response(null, { status: 204 }));

      await expect(api.promptSuggestions.reject("p1", "s 1")).resolves.toBeUndefined();
      expect(calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/prompt-suggestions/s%201/reject`);
      expect(calls[0].init.method).toBe("POST");
      expect(calls[0].init.body).toBeUndefined();
    });

    it("reads the availability and schedules a run for a group", async () => {
      const availability = {
        canRun: false,
        reason: "cooldown",
        pendingSuggestionCount: 2,
        availableSlots: 5,
        lastRun: {
          status: "completed",
          startedAt: "2026-09-08T06:31:00.000Z",
          finishedAt: "2026-09-08T06:33:40.000Z",
          producedCount: 4,
          emptyReason: null,
          error: null,
        },
      };
      const read = stubFetch(json(200, availability));
      await expect(read.api.promptSuggestions.availability("p1", "g1")).resolves.toEqual(availability);
      expect(read.calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/prompt-groups/g1/suggestions/availability`);

      const scheduled = stubFetch(json(200, { runId: null, skipped: "cooldown" }));
      await expect(scheduled.api.promptSuggestions.generate("p1", "g1")).resolves.toEqual({ runId: null, skipped: "cooldown" });
      expect(scheduled.calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/prompt-groups/g1/suggestions/generate`);
      expect(scheduled.calls[0].init.method).toBe("POST");
      expect(scheduled.calls[0].init.body).toBeUndefined();
    });
  });

  describe("backlink cart", () => {
    const line = {
      provider: "whitepress",
      offerId: "4821",
      type: "sponsoredArticle",
      scope: "portal",
      price: 120,
      currency: "PLN",
      isFollow: true,
      isPermanent: false,
      url: "https://news.example/post",
      domain: "news.example",
      addedAt: "2026-11-28T09:30:00.000Z",
    };
    const cart = {
      projectId: "p1",
      items: [line],
      totals: [{ currency: "PLN", amount: 120 }],
      cartUrl: "https://app.prompteye.com/project/p1/backlink-cart",
      updatedAt: "2026-11-28T09:30:00.000Z",
    };
    const ref = { provider: "whitepress", offerId: "4821", url: "https://news.example/post?a=1&b=2" };

    it("reads the cart of a project", async () => {
      const { api, calls } = stubFetch(json(200, { data: cart }));

      await expect(api.backlinkCart.get("p1")).resolves.toEqual({ data: cart });
      expect(calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/backlink-cart`);
      expect(calls[0].init.method).toBe("GET");
    });

    it("posts the references and keeps the rejected ones", async () => {
      const rejected = [{ provider: "linkhouse", offerId: "9", url: "https://gone.example/a" }];
      const { api, calls } = stubFetch(json(200, { data: cart, rejected }));

      await expect(api.backlinkCart.addItems("p1", [ref])).resolves.toEqual({ data: cart, rejected, contentProblems: [] });
      expect(calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/backlink-cart/items`);
      expect(calls[0].init.method).toBe("POST");
      expect(JSON.parse(calls[0].init.body as string)).toEqual({ items: [ref] });
    });

    it("deletes a line by provider, offer and percent-encoded page in the query", async () => {
      const { api, calls } = stubFetch(json(200, { data: { ...cart, items: [], totals: [] } }));

      await expect(api.backlinkCart.removeItem("p1", ref)).resolves.toEqual({
        data: { ...cart, items: [], totals: [] },
      });
      const url = new URL(calls[0].url);
      expect(url.pathname).toBe("/v1/projects/p1/backlink-cart/items");
      expect(calls[0].url).toContain(`url=${encodeURIComponent(ref.url)}`);
      expect(Object.fromEntries(url.searchParams)).toEqual(ref);
      expect(calls[0].init.method).toBe("DELETE");
      expect(calls[0].init.headers).toMatchObject({ Authorization: `Bearer ${TOKEN}` });
    });

    const neutralLine = { ...line, provider: undefined, offerId: "b-4821" };
    const neutralCart = { ...cart, items: [neutralLine] };
    const neutralRef = { offerId: "b-4821", url: "https://news.example/post" };
    const articleContent = { type: "sponsoredArticle", articleId: "art1" };
    const linkContent = { type: "linkInsert", targetUrl: "https://acme.example/pricing" };

    it("parses a cart whose lines carry no provider", async () => {
      const { api } = stubFetch(json(200, { data: neutralCart }));

      await expect(api.backlinkCart.get("p1")).resolves.toEqual({ data: neutralCart });
    });

    it("keeps the saved content of the cart lines", async () => {
      const saved = {
        ...cart,
        items: [
          { ...neutralLine, content: articleContent },
          { ...neutralLine, offerId: "a-77", type: "linkInsert", content: linkContent },
        ],
      };
      const { api } = stubFetch(json(200, { data: saved }));

      const result = await api.backlinkCart.get("p1");

      expect(result.data.items).toMatchObject([{ content: articleContent }, { content: linkContent }]);
    });

    it("posts each line's content unchanged", async () => {
      const items = [
        { ...neutralRef, content: articleContent },
        { offerId: "a-77", url: "https://news.example/other", content: linkContent },
      ] as BacklinkCartItemRef[];
      const { api, calls } = stubFetch(json(200, { data: cart, rejected: [], contentProblems: [] }));

      await api.backlinkCart.addItems("p1", items);

      expect(JSON.parse(calls[0].init.body as string)).toEqual({ items });
    });

    it("keeps the content problems of an added line", async () => {
      const contentProblems = [{ offerId: "b-4821", url: "https://news.example/post", code: "ARTICLE_NOT_FOUND" }];
      const { api } = stubFetch(json(200, { data: cart, rejected: [], contentProblems }));

      await expect(api.backlinkCart.addItems("p1", [ref])).resolves.toMatchObject({ contentProblems });
    });

    it("keeps a content problem code added later", async () => {
      const contentProblems = [{ offerId: "b-4821", url: "https://news.example/post", code: "ARTICLE_ARCHIVED" }];
      const { api } = stubFetch(json(200, { data: cart, rejected: [], contentProblems }));

      await expect(api.backlinkCart.addItems("p1", [ref])).resolves.toMatchObject({ contentProblems });
    });

    it("still parses a cart whose line carries a content type added later", async () => {
      const content = { type: "pressRelease", releaseId: "r1" };
      const { api } = stubFetch(json(200, { data: { ...neutralCart, items: [{ ...neutralLine, content }] } }));

      await expect(api.backlinkCart.get("p1")).resolves.toMatchObject({ data: { items: [{ offerId: "b-4821" }] } });
    });

    it("answers an empty list of content problems when the API sends none", async () => {
      const { api } = stubFetch(json(200, { data: cart, rejected: [] }));

      await expect(api.backlinkCart.addItems("p1", [ref])).resolves.toMatchObject({ contentProblems: [] });
    });

    it("parses rejected references that carry no provider", async () => {
      const rejected = [{ offerId: "a-9", url: "https://gone.example/a" }];
      const { api } = stubFetch(json(200, { data: neutralCart, rejected }));

      await expect(api.backlinkCart.addItems("p1", [ref])).resolves.toMatchObject({ rejected });
    });

    it("deletes a line by neutral offer id and page without a provider", async () => {
      const { api, calls } = stubFetch(json(200, { data: { ...cart, items: [], totals: [] } }));

      await api.backlinkCart.removeItem("p1", neutralRef as BacklinkCartItemRef);

      expect(Object.fromEntries(new URL(calls[0].url).searchParams)).toEqual(neutralRef);
    });

    it("parses source offers that carry no provider", async () => {
      const offers = [
        {
          offerId: "a-77",
          type: "sponsoredArticle",
          scope: "article",
          price: 450,
          currency: "PLN",
          isFollow: true,
          isPermanent: true,
        },
      ];
      const offer = {
        available: true,
        price: 450,
        currency: "PLN",
        linkInsert: false,
        mention: false,
        linkOrMentionPriceFrom: null,
        linkOrMentionCurrency: null,
        domainRank: null,
        monthlyVisits: null,
        offers,
      };
      const { api } = stubFetch(
        json(200, { data: [{ domain: "g2.com", sourceOccurrences: 4, share: 10, ownDomain: false, offer }], nextCursor: null })
      );

      const result = await api.sources.list("p1", { includeOffers: true });

      expect(result.data[0].offer?.offers).toEqual(offers);
    });

    it("throws the API's reason when the cart is full", async () => {
      const message = "A backlink cart holds at most 100 lines. Nothing was added; remove lines or add fewer.";
      const { api } = stubFetch(json(422, { error: { code: "not_available", message } }));

      const error = await api.backlinkCart.addItems("p1", [ref]).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(PromptEyeApiError);
      expect(error).toMatchObject({ status: 422, code: "not_available", message });
    });

    it("uses the API message for plan_limit_exceeded", async () => {
      const message = "The Pro plan does not include backlink carts.";
      const { api } = stubFetch(json(402, { error: { code: "plan_limit_exceeded", message } }));

      const error = await api.backlinkCart.addItems("p1", [ref]).catch((e: unknown) => e);

      expect(error).toMatchObject({ status: 402, code: "plan_limit_exceeded", message });
    });

    it("falls back to the generic text for plan_limit_exceeded without an API message", async () => {
      const { api } = stubFetch(json(402, { error: { code: "plan_limit_exceeded" } }));

      const error = await api.backlinkCart.addItems("p1", [ref]).catch((e: unknown) => e);

      expect(error).toMatchObject({ code: "plan_limit_exceeded", message: "The workspace plan does not allow this." });
    });

    it("keeps offerId and provider of the offers in the source ranking", async () => {
      const offers = [
        {
          provider: "linkhouse",
          offerId: "77",
          type: "sponsoredArticle",
          scope: "article",
          price: 450,
          currency: "PLN",
          isFollow: true,
          isPermanent: true,
        },
      ];
      const offer = {
        available: true,
        price: 450,
        currency: "PLN",
        linkInsert: false,
        mention: false,
        linkOrMentionPriceFrom: null,
        linkOrMentionCurrency: null,
        domainRank: null,
        monthlyVisits: null,
        offers,
      };
      const { api } = stubFetch(
        json(200, { data: [{ domain: "g2.com", sourceOccurrences: 4, share: 10, ownDomain: false, offer }], nextCursor: null })
      );

      const result = await api.sources.list("p1", { includeOffers: true });

      expect(result.data[0].offer?.offers).toEqual(offers);
    });
  });

  describe("source types and tracked contents", () => {
    const sourceTypes = {
      data: [{ day: "2026-09-01", model: "gpt", sourceType: "news_media", ownDomain: false, links: 3 }],
      totals: [{ sourceType: "news_media", links: 3, share: 100 }],
      coverage: 0.5,
      nextCursor: "c2",
    };
    const tracked = { url: "https://news.example/post", title: "Acme in the news", sourceType: "news_media", sponsored: true };

    it("reads the source types of a project with the period, assistant and page", async () => {
      const { api, calls } = stubFetch(json(200, sourceTypes));

      await expect(
        api.sourceTypes.list("a/b", { startDate: "2026-09-01", endDate: "2026-09-30", model: "gpt", limit: 500, cursor: "c1" })
      ).resolves.toEqual(sourceTypes);

      expect(calls[0].url).toBe(
        `${BASE_URL}/v1/projects/a%2Fb/source-types?startDate=2026-09-01&endDate=2026-09-30&model=gpt&limit=500&cursor=c1`
      );
      expect(calls[0].init.method).toBe("GET");
    });

    it("keeps a source type added later", async () => {
      const later = { ...sourceTypes, totals: [{ sourceType: "podcast", links: 3, share: 100 }] };
      const { api } = stubFetch(json(200, later));

      await expect(api.sourceTypes.list("p1")).resolves.toEqual(later);
    });

    it("rejects source types without totals", async () => {
      const { data, coverage, nextCursor } = sourceTypes;
      const { api } = stubFetch(json(200, { data, coverage, nextCursor }));

      await expect(api.sourceTypes.list("p1")).rejects.toBeInstanceOf(ZodError);
    });

    it("reads one page of the tracked contents of a project", async () => {
      const { api, calls } = stubFetch(json(200, { data: [tracked], nextCursor: null }));

      await expect(api.trackedContents.list("a/b", { limit: 200, cursor: "c1" })).resolves.toEqual({
        data: [tracked],
        nextCursor: null,
      });

      expect(calls[0].url).toBe(`${BASE_URL}/v1/projects/a%2Fb/tracked-contents?limit=200&cursor=c1`);
      expect(calls[0].init.method).toBe("GET");
    });
  });

  describe("topical portals, cart check and purchases", () => {
    const offer = {
      offerId: "a-4821",
      type: "sponsoredArticle",
      scope: "portal",
      price: 450,
      currency: "PLN",
      isFollow: true,
      isPermanent: false,
    };
    const portal = {
      domain: "portal.example",
      url: "https://portal.example",
      matchPercent: null,
      priceFrom: null,
      currency: "PLN",
      offers: [offer],
    };
    const check = {
      data: {
        readyToPay: false,
        problems: [{ offerId: "a-4821", url: "https://portal.example", code: "SOMETHING_NEW", message: "Fix it." }],
        cartUrl: "https://app.prompteye.com/project/p1/backlink-cart",
      },
    };
    const item = { id: "i1", domain: null, url: "https://news.example/post", type: "sponsoredArticle", status: "on_hold" };
    const purchase = {
      id: "o1",
      createdAt: "2026-12-01T10:00:00.000Z",
      currency: "PLN",
      amountNet: 100,
      status: "disputed",
      items: [item],
    };

    it("reads one page of the topical portals of a project", async () => {
      const page = { data: [portal], nextCursor: "c2" };
      const { api, calls } = stubFetch(json(200, page));

      await expect(api.topicalPortals.list("a/b", { limit: 100, cursor: "c1" })).resolves.toEqual(page);

      expect(calls[0].url).toBe(`${BASE_URL}/v1/projects/a%2Fb/topical-portals?limit=100&cursor=c1`);
      expect(calls[0].init.method).toBe("GET");
    });

    it("reads the check of a cart, keeping a problem code added later", async () => {
      const { api, calls } = stubFetch(json(200, check));

      await expect(api.backlinkCart.check("a/b")).resolves.toEqual(check);

      expect(calls[0].url).toBe(`${BASE_URL}/v1/projects/a%2Fb/backlink-cart/check`);
      expect(calls[0].init.method).toBe("GET");
    });

    it("rejects a cart check without readyToPay", async () => {
      const { problems, cartUrl } = check.data;
      const { api } = stubFetch(json(200, { data: { problems, cartUrl } }));

      await expect(api.backlinkCart.check("p1")).rejects.toBeInstanceOf(ZodError);
    });

    it("reads one page of purchases, keeping statuses added later", async () => {
      const page = { data: [purchase], nextCursor: null };
      const { api, calls } = stubFetch(json(200, page));

      await expect(api.purchases.list("a/b", { cursor: "c1" })).resolves.toEqual(page);

      expect(calls[0].url).toBe(`${BASE_URL}/v1/projects/a%2Fb/purchases?cursor=c1`);
      expect(calls[0].init.method).toBe("GET");
    });
  });

  describe("source pages", () => {
    it("ranks the cited pages of one assistant", async () => {
      const page = { url: "https://example.com/pricing", domain: "example.com", sourceOccurrences: 7, share: 3.84615, ownDomain: false };
      const { api, calls } = stubFetch(json(200, { data: [page], nextCursor: null }));

      await expect(api.sources.listPages("p1", { model: "gpt", limit: 5 })).resolves.toEqual({ data: [page], nextCursor: null });
      expect(calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/sources/pages?model=gpt&limit=5`);
    });
  });

  describe("answers", () => {
    const answer = {
      id: "r1:gpt",
      resultId: "r1",
      date: "2026-09-09",
      promptId: "p1",
      prompt: "best crm for agencies",
      model: "gpt",
      brand: "named",
      position: 2,
      text: "Several tools track this. Acme reports\u2026",
      sources: [{ url: "https://example.com/guide", domain: "example.com", title: null }],
    };

    it("sends every answer filter and reads the page", async () => {
      const { api, calls } = stubFetch(json(200, { data: [answer], nextCursor: '{"a":1}' }));

      await expect(
        api.answers.list("p1", {
          startDate: "2026-08-16",
          endDate: "2026-09-15",
          resultId: "r1",
          promptId: "p1",
          model: "gpt",
          brand: "named",
          search: "pricing",
          limit: 10,
          cursor: '{"a":1}',
        })
      ).resolves.toEqual({ data: [answer], nextCursor: '{"a":1}' });
      expect(calls[0].url).toBe(
        `${BASE_URL}/v1/projects/p1/answers?startDate=2026-08-16&endDate=2026-09-15&resultId=r1&promptId=p1` +
          "&model=gpt&brand=named&search=pricing&limit=10&cursor=%7B%22a%22%3A1%7D"
      );
    });

    it("reads an answer that did not name the brand", async () => {
      const missing = { ...answer, brand: "missing", position: null, sources: [] };
      const { api } = stubFetch(json(200, { data: [missing], nextCursor: null }));

      await expect(api.answers.list("p1")).resolves.toEqual({ data: [missing], nextCursor: null });
    });

    it("reads an answer left out of the percentages", async () => {
      const notCounted = { ...answer, brand: "not_counted", position: null, text: "", sources: [] };
      const { api } = stubFetch(json(200, { data: [notCounted], nextCursor: null }));

      await expect(api.answers.list("p1")).resolves.toEqual({ data: [notCounted], nextCursor: null });
    });
  });

  describe("prompt scope", () => {
    it("scopes the competitor ranking to one group", async () => {
      const { api, calls } = stubFetch(json(200, { data: [], nextCursor: null }));

      await api.competitors.list("p1", { groupId: "g1", limit: 5 });
      expect(calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/competitors?groupId=g1&limit=5`);
    });

    it("asks the source ranking for sponsored offers only when set", async () => {
      const offer = {
        available: true,
        price: 450,
        currency: "PLN",
        linkInsert: true,
        mention: false,
        linkOrMentionPriceFrom: 200,
        linkOrMentionCurrency: "PLN",
        domainRank: 61,
        monthlyVisits: 120000,
      };
      const { api, calls } = stubFetch(
        json(200, { data: [{ domain: "g2.com", sourceOccurrences: 4, share: 10, ownDomain: false, offer }], nextCursor: null })
      );

      await expect(api.sources.list("p1", { includeOffers: true, limit: 5 })).resolves.toMatchObject({ data: [{ offer }] });
      expect(calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/sources?includeOffers=true&limit=5`);
    });

    it("parses an offer that only sells a link insert", async () => {
      const offer = {
        available: true,
        price: null,
        currency: null,
        linkInsert: true,
        mention: false,
        linkOrMentionPriceFrom: 200,
        linkOrMentionCurrency: "PLN",
        domainRank: null,
        monthlyVisits: null,
      };
      const { api } = stubFetch(
        json(200, { data: [{ domain: "g2.com", sourceOccurrences: 4, share: 10, ownDomain: false, offer }], nextCursor: null })
      );

      await expect(api.sources.list("p1", { includeOffers: true })).resolves.toMatchObject({ data: [{ offer }] });
    });

    it("parses an offer that has no offers list", async () => {
      const offer = {
        available: false,
        price: null,
        currency: null,
        linkInsert: false,
        mention: false,
        linkOrMentionPriceFrom: null,
        linkOrMentionCurrency: null,
        domainRank: null,
        monthlyVisits: null,
      };
      const { api } = stubFetch(
        json(200, { data: [{ domain: "g2.com", sourceOccurrences: 4, share: 10, ownDomain: false, offer }], nextCursor: null })
      );

      const result = await api.sources.list("p1", { includeOffers: true });

      expect(result.data[0].offer?.offers).toBeUndefined();
    });

    it("leaves includeOffers out of the source ranking request when false", async () => {
      const { api, calls } = stubFetch(json(200, { data: [], nextCursor: null }));

      await api.sources.list("p1", { includeOffers: false });
      expect(calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/sources`);
    });

    it("scopes the source ranking to a category and subcategory", async () => {
      const { api, calls } = stubFetch(json(200, { data: [], nextCursor: null }));

      await api.sources.list("p1", { categoryId: "c1", subcategoryId: "s1" });
      expect(calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/sources?categoryId=c1&subcategoryId=s1`);
    });
  });

  describe("crawl health", () => {
    it("scores one kind of crawler for the period", async () => {
      const health = {
        total: 812,
        success: 780,
        redirects: 18,
        clientErrors: 10,
        serverErrors: 4,
        unknown: 0,
        scanRequests: 0,
        averageResponseTimeMs: 240,
        assessments: [{ key: "4xx", level: "ok", count: 10, rate: 0.012, averageResponseTimeMs: null }],
        issues: [],
      };
      const { api, calls } = stubFetch(json(200, health));

      await expect(api.traffic.health("p1", { kind: "ai", startDate: "2026-09-01" })).resolves.toEqual(health);
      expect(calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/traffic/health?kind=ai&startDate=2026-09-01`);
    });
  });

  describe("brand analysis", () => {
    it("starts a run and reads it back", async () => {
      const run = {
        id: "r1",
        projectId: "p1",
        status: "processing",
        createdAt: "2026-09-28T09:24:11.000Z",
        updatedAt: "2026-09-28T09:24:11.000Z",
        activePromptCount: 42,
        usedResultCount: 40,
        maxContextGaps: 10,
        gaps: [],
        sentiment: null,
        totalCost: null,
        error: null,
      };
      const started = stubFetch(json(201, run));
      await expect(started.api.brandAnalysis.createRun("p1")).resolves.toEqual(run);
      expect(started.calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/analysis/runs`);
      expect(started.calls[0].init.method).toBe("POST");

      const read = stubFetch(json(200, run));
      await expect(read.api.brandAnalysis.getRun("p1", "r1")).resolves.toEqual(run);
      expect(read.calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/analysis/runs/r1`);
    });

    it("reads whether a run can start", async () => {
      const availability = {
        canRun: true,
        reason: "ready",
        activePromptCount: 42,
        usedResultCount: 40,
        latestTrackScoreResultTimestamp: null,
      };
      const { api, calls } = stubFetch(json(200, availability));

      await expect(api.brandAnalysis.availability("p1")).resolves.toEqual(availability);
      expect(calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/analysis/availability`);
    });
  });

  describe("audits", () => {
    const running = {
      id: "5b3f1c0e-8a2d-4e6b-9c1f-2d7a4b8e9f10",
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
    const issue = {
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
    const done = {
      ...running,
      status: "done",
      endDate: "2026-09-28T09:25:02.000Z",
      score: 72,
      urlCount: 140,
      pageCount: 96,
      summary: { P1: 1, P2: 0, P3: 0 },
      issues: [issue],
    };

    it("starts a site audit for a project", async () => {
      const { api, calls } = stubFetch(json(201, running));

      await expect(api.audits.create({ projectId: "p1", url: "https://example.com/" })).resolves.toEqual(running);
      expect(calls[0].url).toBe(`${BASE_URL}/v1/audits`);
      expect(JSON.parse(calls[0].init.body as string)).toEqual({ projectId: "p1", url: "https://example.com/" });
    });

    it("answers where the site lives when it redirects to another host", async () => {
      const redirect = { redirectsTo: "https://www.example.com/" };
      const { api } = stubFetch(json(200, redirect));

      await expect(api.audits.create({ projectId: "p1" })).resolves.toEqual(redirect);
    });

    it.each([
      ["with issue texts", { ...done, issues: [{ ...issue, name: "Missing title", meaning: "Why", howToFix: "How" }] }],
      ["with issue codes alone", done],
    ])("reads a finished audit %s", async (_label, audit) => {
      const { api, calls } = stubFetch(json(200, audit));

      await expect(api.audits.get("a1")).resolves.toEqual(audit);
      expect(calls[0].url).toBe(`${BASE_URL}/v1/audits/a1`);
    });

    it("reads the quota of a project's workspace", async () => {
      const { api, calls } = stubFetch(json(200, { limit: 20, used: 0, remaining: 20 }));

      await expect(api.audits.usage({ projectId: "p1" })).resolves.toEqual({ limit: 20, used: 0, remaining: 20 });
      expect(calls[0].url).toBe(`${BASE_URL}/v1/audits/usage?projectId=p1`);
    });
  });

  describe("topical maps", () => {
    const summary = {
      id: "m1",
      projectId: "p1",
      topic: "cloud backup for small teams",
      language: "en",
      status: "processing",
      createdAt: "2026-09-28T09:24:11.000Z",
      generationCost: null,
    };
    const map = { ...summary, pillar: null, clusters: [], errorMessage: null };

    it("posts a topic and lists the maps", async () => {
      const created = stubFetch(json(201, map));
      await expect(created.api.topicalMaps.create("p1", { topic: map.topic, language: "en" })).resolves.toEqual(map);
      expect(created.calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/maps`);
      expect(JSON.parse(created.calls[0].init.body as string)).toEqual({ topic: map.topic, language: "en" });

      const listed = stubFetch(json(200, { data: [summary] }));
      await expect(listed.api.topicalMaps.list("p1")).resolves.toEqual({ data: [summary] });
      expect(listed.calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/maps`);
    });

    it("reads a map and regenerates one of its categories", async () => {
      const read = stubFetch(json(200, map));
      await expect(read.api.topicalMaps.get("p1", "m1")).resolves.toEqual(map);
      expect(read.calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/maps/m1`);

      const regenerated = stubFetch(json(200, map));
      await expect(regenerated.api.topicalMaps.regenerateCluster("p1", "m1", { category: "Pricing" })).resolves.toEqual(map);
      expect(regenerated.calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/maps/m1/regenerate`);
      expect(JSON.parse(regenerated.calls[0].init.body as string)).toEqual({ category: "Pricing" });
    });
  });
});

describe("products", () => {
  const shop = {
    shopKey: "allegro",
    name: "Allegro",
    domain: "allegro.pl",
    isMine: false,
    isMarketplace: true,
    share: 41.5,
    presence: 60,
    boxes: 12,
    positions: 30,
  };

  const product = {
    productKey: "k1",
    title: "Trail shoe",
    imageUrl: null,
    answers: 7,
    lastDay: "2026-09-14",
    clientPosition: 2,
    offersCount: 4,
    clientPrice: 299,
    currency: "PLN",
    cheapest: { shopKey: "allegro", name: "Allegro", domain: "allegro.pl", price: 279 },
    gapAmount: 20,
    gapPercent: 7.2,
    isMine: true,
  };

  const issue = {
    id: "price:k1",
    type: "price",
    product: { itemId: "k1", title: "Trail shoe", imageUrl: null, link: null },
    group: null,
    before: { amount: 299, currency: "PLN" },
    after: { amount: 279, currency: "PLN" },
    answers: 7,
    lastDay: "2026-09-14",
    weight: 7,
  };

  it("reads the shelf for a period and a prompt group", async () => {
    const shelf = {
      from: "2026-08-16",
      to: "2026-09-15",
      firstBoxDay: null,
      share: null,
      presence: null,
      boxes: 0,
      promptsWithBoxes: 0,
      promptsTotal: 3,
      clientShop: null,
      shopsAheadOfClient: [],
      prompts: [],
      weeks: [],
    };
    const { api, calls } = stubFetch(json(200, shelf));

    await expect(api.products.shelf("p1", { startDate: "2026-08-16", groupId: "g1" })).resolves.toEqual(shelf);

    expect(calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/products/shelf?startDate=2026-08-16&groupId=g1`);
  });

  it("lists shops and reads one by its key", async () => {
    const list = stubFetch(json(200, { data: [shop], nextCursor: null }));
    await expect(list.api.products.shops("p1", { limit: 5 })).resolves.toEqual({ data: [shop], nextCursor: null });
    expect(list.calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/products/shops?limit=5`);

    const detail = { ...shop, meanPosition: 2.1, firstPlaces: 3, shopsAheadOfClient: [], prompts: [], weeks: [] };
    const read = stubFetch(json(200, detail));
    await expect(read.api.products.shop("p1", "a/b")).resolves.toEqual(detail);
    expect(read.calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/products/shops/a%2Fb`);
  });

  it("lists products with their filters and reads one by its key", async () => {
    const list = stubFetch(json(200, { data: [product], nextCursor: null }));
    await list.api.products.list("p1", { mine: true, shop: "allegro", q: "shoe" });
    expect(list.calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/products?mine=true&shop=allegro&q=shoe`);

    const read = stubFetch(json(200, product));
    await expect(read.api.products.get("p1", "k 1")).resolves.toEqual(product);
    expect(read.calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/products/k%201`);
  });

  it("lists offers, ratings and issues with their filters", async () => {
    const offer = {
      productKey: "k1",
      shopKey: "allegro",
      shop: "Allegro",
      domain: "allegro.pl",
      position: 1,
      price: 279,
      currency: "PLN",
      condition: "new",
      isMine: false,
      isCheapest: true,
      gapAmount: 0,
      gapPercent: 0,
    };
    const offers = stubFetch(json(200, { data: [offer], nextCursor: null }));
    await expect(offers.api.products.offers("p1", { productKey: "k1", shopKey: "allegro" })).resolves.toEqual({
      data: [offer],
      nextCursor: null,
    });
    expect(offers.calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/products/offers?productKey=k1&shopKey=allegro`);

    const ratings = stubFetch(json(200, { data: [], nextCursor: null }));
    await ratings.api.products.ratings("p1", { belowTypical: true });
    expect(ratings.calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/products/ratings?belowTypical=true`);

    const issues = stubFetch(json(200, { data: [issue], nextCursor: null }));
    await expect(issues.api.products.issues("p1", { type: "price" })).resolves.toEqual({
      data: [issue],
      nextCursor: null,
    });
    expect(issues.calls[0].url).toBe(`${BASE_URL}/v1/projects/p1/products/issues?type=price`);
  });

  it("keeps the three shapes of an issue's before and after", async () => {
    const stock = { ...issue, type: "stock", before: "in_stock", after: "out_of_stock" };
    const drop = {
      ...issue,
      type: "shelf_drop",
      product: null,
      group: { groupId: "g1", name: "Shoes" },
      before: { week: { from: "2026-08-03", to: "2026-08-09" }, share: 40 },
      after: { week: { from: "2026-08-10", to: "2026-08-16" }, share: 12.5 },
    };
    const { api } = stubFetch(json(200, { data: [stock, drop], nextCursor: null }));

    await expect(api.products.issues("p1")).resolves.toEqual({ data: [stock, drop], nextCursor: null });
  });

  it("rejects an issue of an unknown type", async () => {
    const { api } = stubFetch(json(200, { data: [{ ...issue, type: "other" }], nextCursor: null }));

    await expect(api.products.issues("p1")).rejects.toBeInstanceOf(ZodError);
  });
});

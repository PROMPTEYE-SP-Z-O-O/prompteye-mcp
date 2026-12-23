import { HttpClient, type FetchLike } from "./http.js";
import {
  AccountResource,
  AnswersResource,
  AuditsResource,
  BacklinkCartResource,
  BrandAnalysisResource,
  CategoriesResource,
  CompetitorsResource,
  ContentArticlesResource,
  ContentBriefsResource,
  FeedbackResource,
  GoogleResource,
  IntegrationsResource,
  KnowledgeBaseResource,
  ProductsResource,
  ProjectsResource,
  PromptGroupsResource,
  PromptsResource,
  PromptSuggestionsResource,
  ReportsResource,
  SourcesResource,
  SourceTypesResource,
  TopicalPortalsResource,
  PurchasesResource,
  TopicalMapsResource,
  TrackedContentsResource,
  TrafficResource,
  WorkspacesResource,
} from "./resources.js";

export const DEFAULT_TIMEOUT_MS = 30_000;

export interface PromptEyeApiOptions {
  /** An API key, `pe_live_…`. */
  token: string;
  /** API root of the deployment the token belongs to. */
  baseUrl: string;
  /** Defaults to {@link DEFAULT_TIMEOUT_MS}. */
  timeoutMs?: number;
  /** Defaults to the global `fetch`. */
  fetch?: FetchLike;
  /** Sent with every request. */
  headers?: Record<string, string>;
}

/**
 * ```ts
 * const api = new PromptEyeApi({ token, baseUrl });
 * const { data: projects } = await api.projects.list();
 * ```
 *
 * Both values are at https://app.prompteye.com/integrations.
 */
export class PromptEyeApi {
  readonly account: AccountResource;
  readonly workspaces: WorkspacesResource;
  readonly projects: ProjectsResource;
  readonly knowledgeBase: KnowledgeBaseResource;
  readonly categories: CategoriesResource;
  readonly prompts: PromptsResource;
  readonly promptGroups: PromptGroupsResource;
  readonly promptSuggestions: PromptSuggestionsResource;
  readonly sources: SourcesResource;
  readonly sourceTypes: SourceTypesResource;
  readonly trackedContents: TrackedContentsResource;
  readonly topicalPortals: TopicalPortalsResource;
  readonly backlinkCart: BacklinkCartResource;
  readonly purchases: PurchasesResource;
  readonly answers: AnswersResource;
  readonly competitors: CompetitorsResource;
  readonly reports: ReportsResource;
  readonly contentBriefs: ContentBriefsResource;
  readonly contentArticles: ContentArticlesResource;
  readonly google: GoogleResource;
  readonly traffic: TrafficResource;
  readonly integrations: IntegrationsResource;
  readonly feedback: FeedbackResource;
  readonly brandAnalysis: BrandAnalysisResource;
  readonly audits: AuditsResource;
  readonly topicalMaps: TopicalMapsResource;
  readonly products: ProductsResource;

  constructor(options: PromptEyeApiOptions) {
    if (!options.token?.trim()) throw new TypeError("token is required.");
    if (!options.baseUrl?.trim()) throw new TypeError("baseUrl is required.");

    const http = new HttpClient({
      token: options.token.trim(),
      baseUrl: options.baseUrl.trim().replace(/\/+$/, ""),
      timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      fetch: options.fetch ?? ((url, init) => fetch(url, init)),
      headers: options.headers ?? {},
    });

    this.account = new AccountResource(http);
    this.workspaces = new WorkspacesResource(http);
    this.projects = new ProjectsResource(http);
    this.knowledgeBase = new KnowledgeBaseResource(http);
    this.categories = new CategoriesResource(http);
    this.prompts = new PromptsResource(http);
    this.promptGroups = new PromptGroupsResource(http);
    this.promptSuggestions = new PromptSuggestionsResource(http);
    this.sources = new SourcesResource(http);
    this.sourceTypes = new SourceTypesResource(http);
    this.trackedContents = new TrackedContentsResource(http);
    this.topicalPortals = new TopicalPortalsResource(http);
    this.backlinkCart = new BacklinkCartResource(http);
    this.purchases = new PurchasesResource(http);
    this.answers = new AnswersResource(http);
    this.competitors = new CompetitorsResource(http);
    this.reports = new ReportsResource(http);
    this.contentBriefs = new ContentBriefsResource(http);
    this.contentArticles = new ContentArticlesResource(http);
    this.google = new GoogleResource(http);
    this.traffic = new TrafficResource(http);
    this.integrations = new IntegrationsResource(http);
    this.feedback = new FeedbackResource(http);
    this.brandAnalysis = new BrandAnalysisResource(http);
    this.audits = new AuditsResource(http);
    this.topicalMaps = new TopicalMapsResource(http);
    this.products = new ProductsResource(http);
  }
}

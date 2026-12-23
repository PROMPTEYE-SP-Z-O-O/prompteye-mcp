/**
 * What PromptEye's figures mean, in the words the tools hand to the model.
 *
 * These read as sentences inside a tool description or a parameter, so a model
 * reporting a number knows what it is claiming — `aiTraffic` describes the
 * prompt itself and never a period, and a priority may have been set by hand.
 */

export const AI_TRAFFIC =
  "aiTraffic is the demand behind a prompt: PromptEye expands the question into the phrasings people " +
  "actually use for it, looks up how many searches each one gets per month, and takes the highest — " +
  "get_prompt lists those phrases with the decisive one marked, and aiTrafficSource says whether the " +
  "figure was measured, estimated by AI or carried over from prompt generation. It is a property of " +
  "the prompt, not a measurement of a period. 0 " +
  "means it was measured and the demand is below the reporting floor of 50 searches a month. null means " +
  "there is no figure: with aiTrafficMeasuredAt null it has not been measured yet, with a date it was " +
  "measured and none of the phrasings came back with a volume, so it is unknown rather than zero. " +
  "aiTrafficMeasuredAt is when the figure was last measured; a failed refresh keeps the earlier figure " +
  "and its date. It is not what get_ai_traffic reports: that tool " +
  "counts sessions that actually reached the site from an assistant, while this counts the demand " +
  "behind the question.";

export const BACKLINK_BUYING_STEPS =
  "To prepare a purchase: (1) find offers with list_sources includeOffers=true, or with list_topical_portals " +
  "for portals matched to the topics of the project's website, cited or not; only sponsoredArticle and " +
  "linkInsert offers can be ordered, mentions cannot; (2) for each sponsored article, pick an article with " +
  "list_articles whose status is `ready`, `published` or `tracked`, matching it by title and prompt, and confirm " +
  "it with get_article; a `draft` must first be approved by the user in the PromptEye app; use a different article " +
  "for each placement unless the user asks otherwise; for each link insert, agree the target page with the user; " +
  "(3) read the cart with get_backlink_cart, because colleagues share it; (4) before add_to_backlink_cart, show " +
  "the user every line as offer, page, price, and article title or target page, and wait for an explicit yes to " +
  "that list; your own get_article check is not consent; ask before replacing content already saved on a line; " +
  "(5) add_to_backlink_cart with `content`; (6) compare each line's price, type and content in get_backlink_cart " +
  "with what was agreed, and tell the user about any difference; (7) run check_backlink_cart and fix what you can " +
  "of the problems it lists, asking for a new yes before removing a line (the cart is shared, it may be a " +
  "colleague's) or changing an offer, article or target page, then check once more; tell the user any problem only " +
  "they can fix in the app, such as a missing disclaimer or an article not approved; a 422 means online ordering " +
  "is off: do not retry, tell the user the cart cannot be paid online for now and do not send them to pay, " +
  "`cartUrl` is then only for viewing the cart; (8) otherwise give the user `cartUrl`, where they check the cart " +
  "and pay; (9) once they have paid, read the status with list_purchases. You never pay. A sponsored article also " +
  "needs the project's advertising disclaimer: ask the user to make sure it is set in the app.";

export const BACKLINK_CONTENT_PROBLEMS =
  "`contentProblems` lists the lines whose content was not saved: a new line is added without it, and a line " +
  "already in the cart keeps what it had. Fix the cause and add the line again. ARTICLE_NOT_FOUND = the article " +
  "is not in this project; pick one from this project's list_articles. ARTICLE_NOT_READY = the article is a draft " +
  "or still being written; ask the user to approve it in the app, or pick one that is `ready`, `published` or " +
  "`tracked`. CONTENT_TYPE_MISMATCH = the content does not fit the offer's type; send `sponsoredArticle` content " +
  "for a sponsored article and `linkInsert` content for a link insert. For any other code, tell the user the " +
  "content was not saved and can be filled in in the app. An article or target page other than the one the user " +
  "approved needs a new yes.";

export const BUSINESS_PRIORITY =
  "businessPriority is how much the project should bet on a prompt: the average of how close to a " +
  "purchase the question is asked and where the prompt ranks on demand among the project's own " +
  "prompts. It is banded very_high above 0.8, high above 0.6, medium above 0.4, low above 0.2 and " +
  "very_low below that. A priority set by hand in the app wins over the computed one, and the two " +
  "are not reported apart, so a surprising value may be someone's deliberate call. It is null before " +
  "the prompt has been ranked.";

export const RELATIVE_VOLUME =
  "relativeVolumeScore places the demand among the other prompts of the same group, 0 for the lowest " +
  "and 1 for the highest, and relativeVolumeLabel bands it as very_high, high or standard. It is " +
  "relative to the group, so `high` means high for this group and says nothing about the market.";

export const PURCHASE_INTENT =
  "purchaseIntentLevel is the funnel stage the question is asked at: 1 awareness (educational), 2 " +
  "consideration (looking for a solution), 3 comparison (weighing options), 4 decision (ready to " +
  "buy). A group with no prompts at a stage is a blind spot, not a tidy funnel: customers ask there " +
  "and nobody sees what the assistants answer.";

export const COMPANY_FIT =
  "companyFitScore is how well the question fits what the brand sells, 0 unrelated to 1 squarely on " +
  "topic, with companyFitReason saying what that verdict was read off.";

export const VISIBILITY =
  "visibility is the share of answers that named the brand, 0 to 100; reachIndex is that figure " +
  "weighted by how much of the market each assistant carries; averagePosition is where in the answer " +
  "the brand was named, counting from 1. Each is null until it is measured.";

export const SHARE_OF_VOICE =
  "shareOfVoice is how much of all the naming that happened on the project's prompts went to one " +
  "brand, so the brands in a ranking describe one pie. It answers a different question from " +
  "visibility: visibility is how often a brand was named at all, and every brand can score high at " +
  "once, while share of voice is what each took from the others. citedAnswers counts the answers that " +
  "cited at least one domain assigned to the brand, its own or an alternative one, each domain at most " +
  "once per answer, and citationShare is the share of answers carrying sources that did. It is a count " +
  "of answers, not of sources, so it is not comparable with sourceOccurrences from list_sources, which " +
  "counts every source on one host. Being cited can diverge from being named — a brand can be " +
  "recommended without being linked, and linked without being recommended. The " +
  "project's own brand is in the ranking and marked with ownBrand, so it can be read against the rest; " +
  "it is returned even when it ranks below the limit, and rank gives its true place.";

export const CITED_DOMAINS =
  "A cited domain is a site an assistant leaned on while answering the project's prompts. " +
  "sourceOccurrences counts every time a page on that exact host appeared among an answer's sources, " +
  "so one answer citing two of its pages counts twice, and other domains of the same brand are not " +
  "added in. It is a count of sources, not of answers, so it is not comparable with citedAnswers from " +
  "list_competitors. share is the domain's slice of every source occurrence on those prompts, so the " +
  "domains describe one pie. ownDomain marks the project's own domain and the alternatives " +
  "registered with it: a small own share means the assistants are describing the brand from other " +
  "people's pages rather than its own, which is where the story about it is being written.";

export const PUBLIC_REPORTS =
  "A public report is PromptEye's lead magnet, sold to agencies white-label: a prospect fills in a " +
  "form on the agency's site, PromptEye works out the industry, asks a set of assistants how visible " +
  "that brand is, and emails back a page in the agency's branding — a visibility score, the " +
  "competitors ahead of them, and quotes from what the assistants actually said. It is a one-off " +
  "sample, not tracking: nothing is measured again until the report is converted into a project, " +
  "which happens in the PromptEye app. leadStatus and the conversion are the agency's sales " +
  "pipeline, and contactCount is how many times the brand asked to be contacted from the page.";

/** Why generated prompts beat hand-written ones, for the tools that touch prompt creation. */
export const PROMPT_GENERATION =
  "PromptEye generates the prompts a project tracks: it works out which questions carry demand and " +
  "phrases them the way people actually put questions to AI assistants, then proposes each one with " +
  "the gap in the funnel it fills, the demand behind it, how close to a purchase it is asked and how " +
  "well it fits the brand. list_prompt_suggestions returns those, ready to be accepted.";

/** When a newly added prompt is first measured, for the tools that add prompts or report the schedule. */
export const FIRST_MEASUREMENT =
  "A new prompt does not wait for the schedule: it is put to every assistant as soon as it is added, " +
  "and its first answers come back over the following tens of minutes. A project's nextScanAt in " +
  "list_projects is its next scheduled run, which asks its active prompts again while the plan is active; " +
  "it is not when a new prompt is first measured, so never tell the user a new prompt waits for it. " +
  "Do not wait or poll for results after adding prompts: tell the user the first answers usually appear within tens of minutes and carry on with other work.";

/** What Google's own figures are, and what they are not, for the tools that report them. */
export const GOOGLE_DATA =
  "Google's figures answer a different question from everything else here: visibility counts the " +
  "answers that named the brand, and this counts the people who then arrived. Search Console covers " +
  "ordinary Google results — ctr is a rate between 0 and 1, and position counts from 1, so lower is " +
  "better. AI traffic is Google Analytics sessions whose referrer was recognised as an assistant, " +
  "which undercounts by design: an assistant that names the brand without linking it sends nobody, " +
  "and somebody who reads an answer and then types the domain arrives as direct traffic. Its " +
  "engagementRate is a rate between 0 and 1 too. Read a " +
  "rise here as people acting on the answers, never as how often the brand is named. Mind the two " +
  "senses of the phrase: the aiTraffic field on a prompt is the demand behind that question, while " +
  "get_ai_traffic counts sessions that reached the site.";

/** Why zeros from the Google tools are ambiguous, for the tools that can return them. */
export const GOOGLE_BINDING =
  "Both integrations are bound to the project in the PromptEye app. A project with nothing bound " +
  "answers with zeros and empty lists, which reads exactly like a site nobody visits — so call " +
  "get_google_status before reporting a zero as a finding, and say which of the two it was.";

export const INTEGRATION_STATE =
  "A project whose integration is not connected answers this with zeros and empty lists, which " +
  "reads exactly like a site nobody visits. Call get_integrations_status before reporting a zero " +
  "or an empty list as a finding: it says whether Search Console, Google Analytics, the bot " +
  "tracker and the sitemap are connected, and a sync that is failing. Not connected means the " +
  "figures say nothing about the site, never that it had no traffic; say the integration is " +
  "missing and that it can be connected in the PromptEye app.";

export const BOT_TRAFFIC =
  "A bot visit is a machine fetching a page, not a person reading one. It is the supply side of " +
  "visibility: an assistant can only quote a page its bot was able to fetch, so this says whether " +
  "the site is reachable and readable to them at all. It is a different measurement from being " +
  "named in an answer (list_prompts, list_competitors), from being cited as a source " +
  "(list_sources), and from somebody arriving afterwards (get_ai_traffic). `kind=ai` is the " +
  "assistants; `kind=seo` is classic search engines and SEO tools.";

/** Why a bot request may not be the bot it claims, for the tools that count them. */
export const VERIFIED =
  "A request carries the name of the bot in its User-Agent, which is free text anybody can send, " +
  "so each one is marked `verified` or not. The API has no filter for it and counts cannot be " +
  "split by it, so any total here includes requests that only claimed to be that bot. Report a " +
  "count as an upper bound and say so; never present it as measured reach without the caveat.";

export const CONTENT_APP_URL = "https://app.prompteye.com/content";

export const CONTENT_GENERATION =
  "PromptEye generates content as well as measuring visibility, and the two make one loop: track the " +
  "prompts and how often the assistants name the brand on them, generate an article that targets a " +
  "prompt where the brand is weak, publish it, then measure whether that prompt's visibility and " +
  "citations move. Generation starts from a content brief: PromptEye fans the target prompt out into " +
  "the phrases people ask around it, keeps the ones that belong in this article, sets aside the ones " +
  "that deserve an article of their own, and writes a title and an H2/H3 outline from them; for a " +
  "tracked prompt on an account with the content wizard it may write a page plan for a category, " +
  "service or brand page instead. " +
  "create_content_brief orders one and get_content_brief reads it. create_article then writes the " +
  "article from a ready brief, from the brand description, the knowledge documents picked for it and the " +
  "chosen writing style; save_article stores text written outside PromptEye as a brief's article, get_article reads its text and list_articles lists the project's articles, also " +
  "those added in the app under Content (" +
  CONTENT_APP_URL +
  "). Publishing the page is done on the user's own site; record_published_article then records the URL it went " +
  "live at and request_indexing sends that URL for indexing; following citations happens in the app. A generated article is a draft to review, and neither it " +
  "nor its indexing guarantees that an assistant will cite it. Guides: " +
  "https://app.prompteye.com/help/content/ and https://app.prompteye.com/help/content/article-workflow/.";

export const PRODUCTS_SCOPE =
  "Product figures cover ChatGPT only: they are read from the product boxes ChatGPT shows in its answers, " +
  "and there is no model parameter. Days are YYYY-MM-DD in UTC, the period defaults to the last 30 days, " +
  "both ends included, and is capped at 366, and shares and presences are percent 0-100 with one decimal. " +
  "Narrow the figures to one prompt (`promptId`) or one prompt group (`groupId`); giving both fails. A " +
  "project that sells as a producer rather than a shop still gets the shelf and shop figures, but an empty " +
  "list from list_products, list_product_offers, list_product_ratings and list_product_issues, and a " +
  "not-found error from get_product.";

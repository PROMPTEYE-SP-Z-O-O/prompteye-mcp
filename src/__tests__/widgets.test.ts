import vm from "vm";
import { widgetScript } from "../widgets.js";

type HostMessage = { method?: string; params?: { height?: number } };
type OpenAiGlobals = { theme: string; toolOutput: unknown };

const EMPTY_RESULT = { data: [], nextCursor: null, projectName: "Example", brand: "Example", model: null };

/** Runs a widget's script the way a host page does, and reports what it rendered and sent to the host. */
function runWidget(name: string, openai?: OpenAiGlobals) {
  let height = 400;
  let resized: () => void = () => undefined;
  const script = widgetScript(name);
  if (script === undefined) throw new Error(`No script for widget ${name}`);

  const sent: HostMessage[] = [];
  const listeners = new Map<string, (event: unknown) => void>();
  const root = { innerHTML: "", querySelector: () => null };
  const context = { textContent: "" };
  const document = {
    getElementById: (id: string) => (id === "root" ? root : context),
    documentElement: { setAttribute: () => undefined, style: {}, getBoundingClientRect: () => ({ height }) },
  };
  const window = {
    openai,
    innerWidth: 700,
    ResizeObserver: class {
      constructor(callback: () => void) {
        resized = callback;
      }
      observe() {}
    },
    addEventListener: (type: string, listener: (event: unknown) => void) => listeners.set(type, listener),
    parent: { postMessage: (message: HostMessage) => sent.push(message) },
  };

  vm.runInNewContext(script, { window, document });
  const grow = (to: number) => {
    height = to;
    resized();
  };
  return { root, listeners, sent, grow, methods: () => sent.map((message) => message.method) };
}

describe.each(["prompts", "competitors", "sources", "prompt", "cart", "search", "shelf", "report"])("the %s widget", (name) => {
  it("starts the handshake and renders when ChatGPT has the result ready at load", () => {
    const widget = runWidget(name, { theme: "dark", toolOutput: EMPTY_RESULT });

    expect(widget.methods()[0]).toBe("ui/initialize");
    expect(widget.root.innerHTML).not.toBe("");
    expect(widget.root.innerHTML).not.toContain("could not be rendered");
  });

  it("renders a result ChatGPT delivers after load", () => {
    const widget = runWidget(name, { theme: "dark", toolOutput: null });
    expect(widget.methods()).toEqual(["ui/initialize"]);
    expect(widget.root.innerHTML).toBe("");

    widget.listeners.get("openai:set_globals")?.({ detail: { globals: { toolOutput: EMPTY_RESULT } } });

    expect(widget.root.innerHTML).not.toBe("");
    expect(widget.root.innerHTML).not.toContain("could not be rendered");
  });

  it("starts the handshake on a host without window.openai", () => {
    expect(runWidget(name).methods()).toEqual(["ui/initialize"]);
  });
});

describe("widget size", () => {
  it("is reported again when the page changes height after rendering, as when a font arrives", () => {
    const widget = runWidget("prompts", { theme: "dark", toolOutput: EMPTY_RESULT });

    widget.grow(520);

    expect(widget.sent.at(-1)?.params?.height).toBe(520);
  });
});

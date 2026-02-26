import { Readability } from "@mozilla/readability";
import { JSDOM } from "jsdom";
import TurndownService from "turndown";

function formatAsOfLosAngeles(d = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}`;
}

async function fetchHtml(url: string): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: {
        "user-agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
        accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
      redirect: "follow",
    });
    if (!resp.ok) {
      throw new Error(`Fetch failed (${resp.status})`);
    }
    return await resp.text();
  } finally {
    clearTimeout(timeout);
  }
}

function htmlToMarkdown(html: string): string {
  const td = new TurndownService({
    headingStyle: "atx",
    codeBlockStyle: "fenced",
    emDelimiter: "_",
    bulletListMarker: "-",
  });

  td.remove([
    "script",
    "style",
    "noscript",
    "img",
    "svg",
    "canvas",
    "video",
    "audio",
    "iframe",
    "form",
    "button",
    "input",
    "textarea",
    "select",
    "figure",
    "picture",
    "source",
  ]);

  td.addRule("stripEmptyLinks", {
    filter: (node) => node.nodeName === "A" && !(node as HTMLAnchorElement).href,
    replacement: (content) => content,
  });

  const md = td.turndown(html);
  return md
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

export async function articleToMarkdown(url: string): Promise<string> {
  const html = await fetchHtml(url);
  const dom = new JSDOM(html, { url });

  const reader = new Readability(dom.window.document);
  const parsed = reader.parse();

  const title =
    parsed?.title?.trim() ||
    dom.window.document.title?.trim() ||
    "Untitled";

  const contentHtml = parsed?.content ?? dom.window.document.body?.innerHTML ?? "";
  const markdownBody = htmlToMarkdown(contentHtml);

  const asOf = formatAsOfLosAngeles();
  const header = [`# ${title}`, "", `Source: ${url}`, `As of ${asOf} Los Angeles`, "", "---", ""].join(
    "\n",
  );

  return `${header}${markdownBody}\n`.trim() + "\n";
}


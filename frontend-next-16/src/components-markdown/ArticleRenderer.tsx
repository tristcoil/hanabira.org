// Shared renderer for long-form markdown articles (kanji lists).
// Replaces github-markdown-css with design-system styling: Nord dark mode,
// callout blockquotes, mobile-safe tables, anchored headings, and CJK-aware
// text runs (proper Japanese font stack via the lang attribute).
// Pure component - usable from both server and client components.

import React, { isValidElement, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import gfm from "remark-gfm";
import {
  ArrowTopRightOnSquareIcon,
  ExclamationTriangleIcon,
  InformationCircleIcon,
  LightBulbIcon,
  MusicalNoteIcon,
} from "@heroicons/react/24/outline";
import SpoilerText from "./SpoilerText";

// ---------------------------------------------------------------------------
// ||spoiler|| support - a remark plugin that turns ||text|| into a marked span
// (mdast `data.hName`/`hProperties` control the emitted element), which the
// `span` component override renders as click-to-reveal.
// ---------------------------------------------------------------------------

const SPOILER_RE = /\|\|([\s\S]+?)\|\|/g;

interface MdNode {
  type: string;
  value?: string;
  children?: MdNode[];
  data?: { hName?: string; hProperties?: Record<string, string> };
}

function remarkSpoiler() {
  return (tree: MdNode) => {
    const walk = (node: MdNode) => {
      if (!node || !Array.isArray(node.children)) return;
      const out: MdNode[] = [];
      let changed = false;
      for (const child of node.children) {
        if (child.type === "text" && child.value && child.value.includes("||")) {
          const value = child.value;
          const parts: MdNode[] = [];
          let last = 0;
          let m: RegExpExecArray | null;
          SPOILER_RE.lastIndex = 0;
          while ((m = SPOILER_RE.exec(value)) !== null) {
            if (m.index > last) parts.push({ type: "text", value: value.slice(last, m.index) });
            parts.push({
              type: "emphasis",
              data: { hName: "span", hProperties: { "data-spoiler": "true" } },
              children: [{ type: "text", value: m[1] }],
            });
            last = m.index + m[0].length;
          }
          if (parts.length) {
            if (last < value.length) parts.push({ type: "text", value: value.slice(last) });
            out.push(...parts);
            changed = true;
            continue;
          }
        }
        walk(child);
        out.push(child);
      }
      if (changed) node.children = out;
    };
    walk(tree);
    return tree;
  };
}

// ---------------------------------------------------------------------------
// Helpers (exported so pages can build TOCs / heros from the same markdown)

export function slugifyHeading(text: string): string {
  return (
    text
      .toLowerCase()
      .trim()
      // keep latin (incl. accents), digits, spaces, hyphens, and CJK/kana
      .replace(
        /[^a-z0-9\s\-À-ɏ　-ヿ㐀-䶿一-鿿豈-﫿]/g,
        ""
      )
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "") || "section"
  );
}


export interface ArticleHeading {
  id: string;
  text: string;
}




// ---------------------------------------------------------------------------
// CJK text runs → lang-tagged spans (font stacks assigned in globals.css)

const JA_CHARS = "\\u3000-\\u30ff\\u3400-\\u4dbf\\u4e00-\\u9fff\\uf900-\\ufaff";
const CJK_SPLIT = new RegExp(`([${JA_CHARS}]+)`);

function wrapCJK(children: ReactNode): ReactNode {
  return React.Children.map(children, (child) => {
    if (typeof child !== "string" || !CJK_SPLIT.test(child)) return child;
    // With a single capture group, split() alternates plain / captured parts.
    return child.split(CJK_SPLIT).map((part, i) =>
      part && i % 2 === 1 ? (
        <span key={i} lang="ja">
          {part}
        </span>
      ) : (
        part
      )
    );
  });
}

function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement(node)) return textOf((node.props as { children?: ReactNode }).children);
  return "";
}

// ---------------------------------------------------------------------------
// Blockquote → callout panels (matched on the quote's leading emoji/keyword)

const CALLOUTS = [
  {
    // Warning first so "important" doesn't fall through to info.
    test: /^\s*(⚠️|⚠|❗|warning\b|caution\b|important\b)/i,
    icon: ExclamationTriangleIcon,
    box: "border-yellow-400 bg-yellow-50 dark:border-[#ebcb8b] dark:bg-[#ebcb8b]/20",
    iconCls: "text-yellow-600 dark:text-[#ebcb8b]",
  },
  {
    test: /^\s*(💡|✅|tip\b|hint\b|pro tip\b)/i,
    icon: LightBulbIcon,
    box: "border-green-400 bg-green-50 dark:border-[#a3be8c] dark:bg-[#a3be8c]/20",
    iconCls: "text-green-600 dark:text-[#a3be8c]",
  },
  {
    test: /^\s*(🎵|🎶)/,
    icon: MusicalNoteIcon,
    box: "border-purple-400 bg-purple-50 dark:border-[#b48ead] dark:bg-[#b48ead]/20",
    iconCls: "text-purple-600 dark:text-[#b48ead]",
  },
  {
    test: /^\s*(📝|ℹ️|note\b|remember\b)/i,
    icon: InformationCircleIcon,
    box: "border-blue-400 bg-blue-50 dark:border-[#5e81ac] dark:bg-[#5e81ac]/25",
    iconCls: "text-blue-600 dark:text-[#88c0d0]",
  },
];

// ---------------------------------------------------------------------------

function buildComponents(stripH1: boolean, noImages = false, inlineImagePrefix?: string): Components {
  return {
    h1: stripH1
      ? () => null
      : ({ children }) => (
          <h1 className="mb-6 mt-2 text-3xl font-bold tracking-tight text-gray-900 dark:text-[#eceff4] sm:text-4xl">
            {wrapCJK(children)}
          </h1>
        ),
    h2: ({ children }) => {
      const id = slugifyHeading(textOf(children));
      return (
        <h2
          id={id}
          className="group mb-4 mt-10 scroll-mt-24 border-b border-gray-200 pb-2 text-2xl font-bold tracking-tight text-gray-900 first:mt-0 dark:border-[#4c566a] dark:text-[#eceff4]"
        >
          {wrapCJK(children)}
          <a
            href={`#${id}`}
            aria-label="Link to this section"
            className="ml-2 text-indigo-300 no-underline opacity-0 transition-opacity group-hover:opacity-100 dark:text-[#5e81ac]"
          >
            #
          </a>
        </h2>
      );
    },
    h3: ({ children }) => (
      <h3 className="mb-3 mt-8 text-xl font-semibold text-gray-900 dark:text-[#eceff4]">
        {wrapCJK(children)}
      </h3>
    ),
    h4: ({ children }) => (
      <h4 className="mb-2 mt-6 text-base font-semibold text-gray-900 dark:text-[#eceff4]">
        {wrapCJK(children)}
      </h4>
    ),
    p: ({ children }) => (
      <p className="my-4 leading-7 text-gray-700 dark:text-[#d8dee9]">{wrapCJK(children)}</p>
    ),
    strong: ({ children }) => (
      <strong className="font-semibold text-gray-900 dark:text-[#eceff4]">
        {wrapCJK(children)}
      </strong>
    ),
    em: ({ children }) => <em className="italic">{wrapCJK(children)}</em>,
    ul: ({ children }) => (
      <ul className="my-4 list-disc space-y-1.5 pl-6 marker:text-indigo-400 dark:marker:text-[#81a1c1]">
        {children}
      </ul>
    ),
    ol: ({ children }) => (
      <ol className="my-4 list-decimal space-y-1.5 pl-6 marker:font-medium marker:text-indigo-400 dark:marker:text-[#81a1c1]">
        {children}
      </ol>
    ),
    li: ({ children }) => (
      <li className="leading-7 text-gray-700 dark:text-[#d8dee9]">{wrapCJK(children)}</li>
    ),
    a: ({ href, children }) => {
      const external = /^https?:\/\//.test(href || "") && !(href || "").includes("hanabira.org");
      return (
        <a
          href={href}
          {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          className="font-medium text-indigo-600 underline decoration-indigo-300 underline-offset-2 hover:text-indigo-800 dark:text-[#88c0d0] dark:decoration-[#5e81ac]/60 dark:hover:text-[#5e81ac]"
        >
          {wrapCJK(children)}
          {external && (
            <ArrowTopRightOnSquareIcon className="ml-0.5 inline h-3.5 w-3.5 align-[-0.1em]" />
          )}
        </a>
      );
    },
    blockquote: ({ children }) => {
      const callout = CALLOUTS.find((c) => c.test.test(textOf(children).trim()));
      if (callout) {
        const Icon = callout.icon;
        return (
          <blockquote className={`my-6 flex gap-3 rounded-r-lg border-l-4 px-4 py-3 ${callout.box}`}>
            <Icon className={`mt-1 h-5 w-5 shrink-0 ${callout.iconCls}`} aria-hidden="true" />
            <div className="min-w-0 leading-7 text-gray-700 dark:text-[#d8dee9] [&_p]:!my-1 [&_ul]:!my-1">
              {children}
            </div>
          </blockquote>
        );
      }
      return (
        <blockquote className="my-6 rounded-r-lg border-l-4 border-indigo-300 bg-gray-50 px-4 py-3 text-gray-600 dark:border-[#5e81ac] dark:bg-[#2e3440] dark:text-[#d8dee9] [&_p]:!my-1.5">
          {children}
        </blockquote>
      );
    },
    table: ({ children }) => (
      <div className="my-6 overflow-x-auto rounded-lg border border-gray-200 shadow-sm dark:border-[#4c566a] dark:shadow-lg">
        <table className="w-full border-collapse text-sm">{children}</table>
      </div>
    ),
    thead: ({ children }) => <thead className="bg-gray-50 dark:bg-[#434c5e]">{children}</thead>,
    tbody: ({ children }) => (
      <tbody className="divide-y divide-gray-100 dark:divide-[#4c566a]">{children}</tbody>
    ),
    tr: ({ children }) => (
      <tr className="even:bg-gray-50/60 dark:even:bg-[#434c5e]/40">{children}</tr>
    ),
    th: ({ children, style }) => (
      <th
        style={style}
        className="border-b border-gray-200 px-4 py-3 text-left font-semibold text-gray-700 dark:border-[#4c566a] dark:text-[#eceff4]"
      >
        {wrapCJK(children)}
      </th>
    ),
    td: ({ children, style }) => (
      <td style={style} className="px-4 py-2.5 align-top text-gray-700 dark:text-[#d8dee9]">
        {wrapCJK(children)}
      </td>
    ),
    hr: () => (
      <hr className="my-10 h-px border-0 bg-gradient-to-r from-transparent via-gray-300 to-transparent dark:via-[#4c566a]" />
    ),
    code: ({ children }) => (
      <code className="rounded-md bg-gray-100 px-1.5 py-0.5 text-[0.9em] font-medium text-gray-800 dark:bg-[#434c5e] dark:text-[#eceff4]">
        {wrapCJK(children)}
      </code>
    ),
    pre: ({ children }) => (
      <pre className="my-6 overflow-x-auto rounded-lg bg-gray-900 p-4 text-sm leading-6 text-gray-100 dark:border dark:border-[#4c566a] dark:bg-[#2e3440] dark:text-[#d8dee9]">
        {children}
      </pre>
    ),
    // ||spoiler|| spans (see remarkSpoiler); everything else passes through.
    span: ({ children, ...props }) => {
      const marked = (props as Record<string, unknown>)["data-spoiler"];
      if (!marked) return <span {...props}>{children}</span>;
      return <SpoilerText>{children}</SpoilerText>;
    },
    img: ({ src, alt }) => {
      // An image renders inline only when it's fully trusted:
      //  - noImages: never inline (all images become links).
      //  - inlineImagePrefix set (user-generated forum): inline ONLY for our own
      //    uploaded media (same-origin); any external host -> link, so a post
      //    can't plant a tracking pixel that leaks every viewer's IP.
      //  - neither set (curated articles): inline as before.
      const s = typeof src === "string" ? src : "";
      const inline = !noImages && (inlineImagePrefix ? s.startsWith(inlineImagePrefix) : true);
      return inline ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={alt || ""}
          loading="lazy"
          className="mx-auto my-6 h-auto max-w-full rounded-lg shadow dark:shadow-lg"
        />
      ) : (
        <a
          href={s || undefined}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="text-indigo-600 dark:text-[#88c0d0] underline break-all"
        >
          {alt || "image"} ↗
        </a>
      );
    },
  };
}

export default function ArticleRenderer({
  content,
  stripH1 = false,
  className = "",
  noImages = false,
  inlineImagePrefix,
  spoilers = false,
}: {
  content: string;
  /** Drop the markdown H1 when the page renders its own designed header. */
  stripH1?: boolean;
  className?: string;
  /** Render images as links - for untrusted user-generated markdown. */
  noImages?: boolean;
  /** Only render images inline when their src starts with this prefix (e.g. our
   *  own upload path); external images become links. For user-generated content
   *  where inline uploads are wanted but third-party tracking pixels are not. */
  inlineImagePrefix?: string;
  /** Enable ``||spoiler||`` click-to-reveal. Opt-in (forum only) so ``||`` in
   *  existing articles is never mistaken for a spoiler. */
  spoilers?: boolean;
}) {
  const remarkPlugins = spoilers ? [gfm, remarkSpoiler] : [gfm];
  return (
    <div className={`article-body ${className}`.trim()}>
      <ReactMarkdown
        remarkPlugins={remarkPlugins}
        components={buildComponents(stripH1, noImages, inlineImagePrefix)}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

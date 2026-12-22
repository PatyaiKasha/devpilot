import Markdown from 'react-markdown';
import rehypeSanitize from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';

import { classNames } from '../../../components/class-names.js';

import styles from './markdown-view.module.css';

// Markdown is stored as source text and sanitized when rendered (contract
// §7.7). Three layers keep a document from running code in the page:
// - react-markdown builds React elements, never an HTML string, and drops raw
//   HTML in the source (there is no rehype-raw);
// - its URL transform drops `javascript:` and other unsafe link targets;
// - rehype-sanitize (GitHub's allow-list) removes any element, attribute or
//   URL protocol outside that list, and prefixes ids so a document cannot
//   clobber ones of the page.
const REMARK_PLUGINS = [remarkGfm];
const REHYPE_PLUGINS = [rehypeSanitize];

// The page has its own <h1>: document headings start one level lower.
const shiftHeading = (level) => {
  const Heading = `h${Math.min(level + 1, 6)}`;
  return function ShiftedHeading({ node: _node, ...props }) {
    return <Heading {...props} />;
  };
};

const COMPONENTS = {
  h1: shiftHeading(1),
  h2: shiftHeading(2),
  h3: shiftHeading(3),
  h4: shiftHeading(4),
  h5: shiftHeading(5),
  // Links leave the app in a new tab, without the opener or the referrer.
  a: function ExternalLink({ node: _node, href, children, ...props }) {
    const external = typeof href === 'string' && /^https?:/i.test(href);
    return (
      <a href={href} {...props} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
        {children}
      </a>
    );
  },
  // Wide code and tables scroll sideways: focusable, so the arrow keys scroll them too.
  pre: function ScrollableCode({ node: _node, ...props }) {
    return <pre tabIndex={0} {...props} />;
  },
  table: function ScrollableTable({ node: _node, ...props }) {
    return <table tabIndex={0} {...props} />;
  },
};

/** A knowledge document's Markdown `content`, rendered and sanitized. */
export function MarkdownView({ content, className, ...props }) {
  return (
    <div className={classNames(styles.markdown, className)} {...props}>
      <Markdown remarkPlugins={REMARK_PLUGINS} rehypePlugins={REHYPE_PLUGINS} components={COMPONENTS}>
        {content}
      </Markdown>
    </div>
  );
}

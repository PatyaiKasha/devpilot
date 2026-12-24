import { memo } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

import { canFormat, remarkResult } from '../result-markdown.js';
import { visibleText } from '../run-display.js';

import styles from './run-result.module.css';

const REMARK_PLUGINS = [remarkGfm, remarkResult];

// A second layer behind remarkResult: no element that loads or opens something.
const ELEMENTS = [
  'p', 'br', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'em', 'strong', 'code', 'pre',
  'table', 'thead', 'tbody', 'tr', 'th', 'td', 'h1', 'h2',
];

// The block has an <h2>: the headings of the answer start one level lower.
const shiftHeading = (level) => {
  const Heading = `h${Math.min(level + 2, 6)}`;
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
  // Wide code and tables scroll sideways: focusable, so the arrow keys scroll them too.
  pre: function ScrollableCode({ node: _node, ...props }) {
    return <pre tabIndex={0} {...props} />;
  },
  table: function ScrollableTable({ node: _node, ...props }) {
    return <table tabIndex={0} {...props} />;
  },
};

/**
 * The final answer of the agent, with limited formatting (`result-markdown.js`).
 * Not `MarkdownView`, which is for documents of the owner: here nothing is
 * loaded, no link can be clicked, and hidden characters are spelled out.
 */
export const RunResult = memo(function RunResult({ result }) {
  const source = visibleText(result);
  if (!canFormat(source)) {
    return (
      <>
        <p className={styles.note}>This result is too long or too complex to format, so it is shown as it was written.</p>
        <p className={styles.source}>{source}</p>
      </>
    );
  }
  return (
    <div className={styles.result}>
      <Markdown remarkPlugins={REMARK_PLUGINS} allowedElements={ELEMENTS} components={COMPONENTS}>
        {source}
      </Markdown>
    </div>
  );
});

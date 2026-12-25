import React, { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import {
  extractLoCodes,
  parseInlineLeaf,
  parseTutorBlocks,
  type TutorBlockNode,
  type TutorInlineNode,
} from '../utils/stemTutor';
import { useAppLanguage } from '../hooks/useAppLanguage';

interface TutorMessageRendererProps {
  content: string;
  onOpenLo?: (target: { code: string; subjectId: string }) => void;
}

function renderLatexHtml(expression: string, displayMode: boolean): string {
  try {
    return katex.renderToString(expression, {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    });
  } catch {
    return expression;
  }
}

function InlineNodes({ nodes }: { nodes: TutorInlineNode[] }) {
  return (
    <>
      {nodes.map((node, idx) => {
        if (node.type === 'bold') {
          const hasNested = node.value.includes('$') || node.value.includes('`');
          return (
            <strong key={idx} className="font-bold text-[var(--ink)]">
              {hasNested ? <InlineNodes nodes={parseInlineLeaf(node.value)} /> : node.value}
            </strong>
          );
        }
        if (node.type === 'italic') {
          const hasNested = node.value.includes('$') || node.value.includes('`');
          return (
            <em key={idx} className="italic">
              {hasNested ? <InlineNodes nodes={parseInlineLeaf(node.value)} /> : node.value}
            </em>
          );
        }
        if (node.type === 'code') {
          return (
            <code
              key={idx}
              dir="ltr"
              className="inline-block font-mono text-[0.86em] px-1.5 py-0.5 mx-0.5 rounded bg-[var(--subtle)] border border-[var(--border)] text-[var(--accent)]"
            >
              {node.value}
            </code>
          );
        }
        if (node.type === 'inline_math') {
          return (
            <span
              key={idx}
              dir="ltr"
              className="inline-block align-baseline mx-1 text-[var(--ink)]"
              dangerouslySetInnerHTML={{ __html: renderLatexHtml(node.value, false) }}
            />
          );
        }
        return <React.Fragment key={idx}>{node.value}</React.Fragment>;
      })}
    </>
  );
}

function BlockRenderer({ block }: { block: TutorBlockNode }) {
  switch (block.type) {
    case 'heading': {
      const sizeClass =
        block.level === 1
          ? 'text-base sm:text-lg font-extrabold text-[var(--ink)] pt-2'
          : block.level === 2
            ? 'text-[15px] sm:text-base font-bold text-[var(--ink)] pt-2'
            : 'text-sm sm:text-[15px] font-bold text-[var(--accent)] pt-1.5';
      return (
        <h3 dir="auto" className={sizeClass}>
          <InlineNodes nodes={block.children} />
        </h3>
      );
    }
    case 'paragraph':
      return (
        <p dir="auto" className="text-sm sm:text-[15px] leading-7 text-[var(--ink)]">
          <InlineNodes nodes={block.children} />
        </p>
      );
    case 'unordered_list':
      return (
        <ul dir="auto" className="list-disc ps-5 space-y-1.5 text-sm sm:text-[15px] leading-7 text-[var(--ink)]">
          {block.items.map((item, idx) => (
            <li key={idx}>
              <InlineNodes nodes={item} />
            </li>
          ))}
        </ul>
      );
    case 'ordered_list':
      return (
        <ol dir="auto" className="list-decimal ps-5 space-y-1.5 text-sm sm:text-[15px] leading-7 text-[var(--ink)]">
          {block.items.map((item, idx) => (
            <li key={idx}>
              <InlineNodes nodes={item} />
            </li>
          ))}
        </ol>
      );
    case 'math_block':
      return (
        <div
          dir="ltr"
          className="my-2 px-4 py-3 rounded-xl bg-[var(--subtle)] border border-[var(--border)] overflow-x-auto text-center text-[var(--ink)]"
          dangerouslySetInnerHTML={{ __html: renderLatexHtml(block.value, true) }}
        />
      );
    case 'code_block':
      return (
        <pre
          dir="ltr"
          className="my-2 p-3.5 rounded-xl bg-[var(--subtle)] border border-[var(--border)] overflow-x-auto text-xs sm:text-sm font-mono text-[var(--ink)] text-left"
        >
          <code>{block.value}</code>
        </pre>
      );
    case 'divider':
      return <hr className="border-t border-[var(--border)]/70 my-3" />;
  }
}

export const TutorMessageRenderer: React.FC<TutorMessageRendererProps> = ({ content, onOpenLo }) => {
  const { t } = useAppLanguage();
  const blocks = useMemo(() => parseTutorBlocks(content), [content]);
  const loRefs = useMemo(() => extractLoCodes(content), [content]);

  return (
    <div className="space-y-2.5">
      {blocks.map((block, idx) => (
        <BlockRenderer key={idx} block={block} />
      ))}

      {onOpenLo && loRefs.length > 0 && (
        <div className="pt-2.5 mt-3 border-t border-[var(--border)]/80 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[var(--ink-muted)] font-semibold">
            {t('Learning Outcomes:', 'روابط نواتج التعلم:')}
          </span>
          {loRefs.map((ref) => (
            <button
              key={ref.code}
              type="button"
              onClick={() => onOpenLo(ref)}
              dir="ltr"
              className="font-mono font-bold text-[var(--accent)] hover:underline underline-offset-4 px-1.5 py-0.5 rounded bg-[var(--subtle)] cursor-pointer"
            >
              {ref.code}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

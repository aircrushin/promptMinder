'use client';

import { useMemo, useRef, useEffect } from 'react';
import { ScrollArea } from '@/components/ui/scroll-area';
import { diffLines } from 'diff';

const TINT = { added: 'bg-green-500/20 dark:bg-green-500/10', removed: 'bg-red-500/20 dark:bg-red-500/10' };
const lineCls = (type) => `px-4 py-1 min-h-[1.5rem] whitespace-pre-wrap break-words ${TINT[type] || (type === 'unchanged' ? 'text-foreground' : '')}`;
const numCls = (type) => `inline-block w-12 text-right pr-4 text-xs text-muted-foreground select-none ${TINT[type] || ''}`;

function DiffPane({ label, scrollRef, chunks, side, borderRight }) {
  const contentKey = side === 'left' ? 'leftContent' : 'rightContent';
  const lineKey = side === 'left' ? 'leftLine' : 'rightLine';
  return (
    <div className={`flex-1 flex flex-col${borderRight ? ' border-r' : ''}`}>
      <div className="bg-muted/50 px-4 py-2 border-b text-sm font-medium">{label}</div>
      <ScrollArea ref={scrollRef} className="flex-1">
        <div className="font-mono text-sm">
          {chunks.map((chunk) =>
            chunk[contentKey] === null ? (
              <div key={chunk.key} className={lineCls('unchanged')} style={{ minHeight: '1.5rem' }}>
                <span className={numCls('unchanged')} />
              </div>
            ) : (
              <div key={chunk.key} className={lineCls(chunk.type)}>
                <span className={numCls(chunk.type)}>{chunk[lineKey]}</span>
                <span>{chunk[contentKey]}</span>
              </div>
            )
          )}
        </div>
      </ScrollArea>
    </div>
  );
}

export default function PromptDiffViewer({ oldContent = '', newContent = '', t }) {
  const leftScrollRef = useRef(null);
  const rightScrollRef = useRef(null);
  const isScrollingRef = useRef(false);

  const diffResult = useMemo(() => {
    if (!oldContent && !newContent) return { chunks: [], hasChanges: false };
    const chunks = [];
    let leftLine = 1;
    let rightLine = 1;
    diffLines(oldContent || '', newContent || '').forEach((change, index) => {
      const lines = change.value.split('\n');
      if (lines[lines.length - 1] === '') lines.pop();
      const type = change.added ? 'added' : change.removed ? 'removed' : 'unchanged';
      lines.forEach((line, lineIndex) => {
        chunks.push({
          type,
          leftLine: change.added ? null : leftLine++,
          rightLine: change.removed ? null : rightLine++,
          leftContent: change.added ? null : line,
          rightContent: change.removed ? null : line,
          key: `${type}-${index}-${lineIndex}`,
        });
      });
    });
    return { chunks, hasChanges: chunks.some((c) => c.type !== 'unchanged') };
  }, [oldContent, newContent]);

  useEffect(() => {
    const leftContainer = leftScrollRef.current;
    const rightContainer = rightScrollRef.current;
    if (!leftContainer || !rightContainer) return;
    let leftVp = null;
    let rightVp = null;
    const makeHandler = (src, dst) => () => {
      if (isScrollingRef.current) return;
      isScrollingRef.current = true;
      dst.scrollTop = src.scrollTop;
      setTimeout(() => { isScrollingRef.current = false; }, 50);
    };
    let onLeft = null;
    let onRight = null;
    const timer = setTimeout(() => {
      leftVp = leftContainer.querySelector('[data-radix-scroll-area-viewport]');
      rightVp = rightContainer.querySelector('[data-radix-scroll-area-viewport]');
      if (!leftVp || !rightVp) return;
      onLeft = makeHandler(leftVp, rightVp);
      onRight = makeHandler(rightVp, leftVp);
      leftVp.addEventListener('scroll', onLeft);
      rightVp.addEventListener('scroll', onRight);
    }, 100);
    return () => {
      clearTimeout(timer);
      if (leftVp && onLeft) leftVp.removeEventListener('scroll', onLeft);
      if (rightVp && onRight) rightVp.removeEventListener('scroll', onRight);
    };
  }, [oldContent, newContent]);

  const dp = t?.promptDiffPage || {};
  if (!diffResult.hasChanges && oldContent === newContent) {
    return <div className="flex items-center justify-center h-full text-muted-foreground"><p>{dp.noChanges || '两个版本内容完全相同'}</p></div>;
  }

  return (
    <div className="flex h-full border rounded-lg overflow-hidden">
      <DiffPane label={dp.oldVersionLabel || '旧版本'} scrollRef={leftScrollRef} chunks={diffResult.chunks} side="left" borderRight />
      <DiffPane label={dp.newVersionLabel || '新版本'} scrollRef={rightScrollRef} chunks={diffResult.chunks} side="right" />
    </div>
  );
}

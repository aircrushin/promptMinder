'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';

function getPageNumbers(currentPage, totalPages) {
  if (totalPages <= 5) return Array.from({ length: totalPages }, (_, i) => i + 1);
  const range = [];
  for (let i = 1; i <= totalPages; i++) {
    if (i === 1 || i === totalPages || (i >= currentPage - 2 && i <= currentPage + 2)) range.push(i);
  }
  const out = [];
  let prev = 0;
  for (const i of range) {
    if (prev && i - prev === 2) out.push(prev + 1);
    else if (prev && i - prev !== 1) out.push('...');
    out.push(i);
    prev = i;
  }
  return out;
}

export function Pagination({
  currentPage = 1, totalPages = 1, onPageChange, showSizeChanger = false, pageSize = 10,
  onPageSizeChange, pageSizeOptions = [10, 20, 50, 100], total = 0, showQuickJumper = true,
  showTotal = true, className = '', t,
}) {
  const [jumpPage, setJumpPage] = useState('');
  if (totalPages <= 1) return null;
  const tp = t?.pagination || {};

  const handlePageJump = (e) => {
    if (e.key !== 'Enter') return;
    const page = parseInt(jumpPage, 10);
    if (page >= 1 && page <= totalPages) {
      onPageChange(page);
      setJumpPage('');
    }
  };

  const navBtn = (Icon, target, disabled, hiddenMobile) => (
    <Button variant="outline" size="sm" onClick={() => !disabled && onPageChange(target)} disabled={disabled} className={`${hiddenMobile ? 'hidden md:inline-flex ' : ''}h-10 w-10 p-0`}>
      <Icon className="h-4 w-4" />
    </Button>
  );

  return (
    <div className={`flex flex-col gap-3 sm:gap-4 md:flex-row md:items-center md:justify-between ${className}`}>
      {showTotal && (
        <div className="text-sm text-muted-foreground text-center md:text-left">
          {tp.total?.replace('{total}', total) || `共 ${total} 条数据`}
        </div>
      )}
      <div className="flex items-center justify-center gap-2">
        {navBtn(ChevronsLeft, 1, currentPage <= 1, true)}
        {navBtn(ChevronLeft, currentPage - 1, currentPage <= 1, false)}
        <div className="hidden md:flex items-center gap-1">
          {getPageNumbers(currentPage, totalPages).map((page, index) =>
            page === '...' ? (
              <span key={index} className="px-2 text-muted-foreground">...</span>
            ) : (
              <Button key={index} variant={currentPage === page ? 'default' : 'outline'} size="sm" onClick={() => onPageChange(page)} className="h-10 w-10 p-0">
                {page}
              </Button>
            )
          )}
        </div>
        <div className="md:hidden min-w-[100px] text-center text-sm font-medium">{currentPage} / {totalPages}</div>
        {navBtn(ChevronRight, currentPage + 1, currentPage >= totalPages, false)}
        {navBtn(ChevronsRight, totalPages, currentPage >= totalPages, true)}
      </div>
      <div className="hidden md:flex items-center gap-4">
        {showSizeChanger && (
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">{tp.itemsPerPage || '每页'}</span>
            <select value={pageSize} onChange={(e) => onPageSizeChange?.(parseInt(e.target.value, 10))} className="h-8 px-2 text-sm border rounded border-input bg-background">
              {pageSizeOptions.map((size) => <option key={size} value={size}>{size}</option>)}
            </select>
            <span className="text-sm text-muted-foreground">{tp.items || '条'}</span>
          </div>
        )}
        {showQuickJumper && (
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">{tp.goTo || '跳至'}</span>
            <Input type="number" min={1} max={totalPages} value={jumpPage} onChange={(e) => setJumpPage(e.target.value)} onKeyDown={handlePageJump} className="h-8 w-16 text-center text-sm" placeholder={currentPage.toString()} />
            <span className="text-sm text-muted-foreground">{tp.page || '页'}</span>
          </div>
        )}
      </div>
    </div>
  );
}

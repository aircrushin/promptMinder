'use client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import Image from 'next/image';
import { Copy, Share2, Trash2, Clock, PlusCircle, Heart, Bell, Braces } from 'lucide-react';
import { extractVariables } from '@/lib/promptVariables';

const onEnterOrSpace = (fn) => (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn?.(); } };

export const PromptGridSkeleton = () => (
  <div className="mt-6 sm:mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
    <Card className="group relative border p-4 sm:p-5 bg-card border-dashed h-[160px] sm:h-[180px] flex items-center justify-center">
      <div className="flex flex-col items-center gap-2"><Skeleton className="h-10 w-10 rounded-full" /><Skeleton className="h-5 w-24" /></div>
    </Card>
    {Array.from({ length: 5 }, (_, i) => (
      <Card key={i} className="group relative p-4 sm:p-5 bg-card border border-border/40">
        <div className="space-y-4">
          <div className="flex justify-between items-start">
            <div className="space-y-2"><Skeleton className="h-6 w-[180px]" /><Skeleton className="h-4 w-[240px]" /></div>
            <Skeleton className="h-8 w-24 rounded-lg" />
          </div>
          <div className="flex flex-wrap gap-2">
            <Skeleton className="h-5 w-16 rounded-full" /><Skeleton className="h-5 w-20 rounded-full" /><Skeleton className="h-5 w-14 rounded-full" />
          </div>
          <div className="flex items-center gap-2"><Skeleton className="h-4 w-4" /><Skeleton className="h-4 w-32" /></div>
        </div>
      </Card>
    ))}
  </div>
);

export function PromptGrid({
  groups, onCreatePrompt, onCopyPrompt, onSharePrompt, onDeletePrompt,
  onOpenVersions, onOpenPrompt, onToggleFavorite, onToggleSubscription,
  favoriteStatus = {}, translations, user, role, isPersonal,
}) {
  const pageCopy = translations?.promptsPage;
  const variableTemplate = translations?.variableInputs?.variableCount;
  const createLabel = pageCopy?.newPromptCard ?? '创建提示词';

  return (
    <div className="mt-6 sm:mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
      <Card
        onClick={onCreatePrompt} role="button" tabIndex={0} onKeyDown={onEnterOrSpace(onCreatePrompt)} aria-label={createLabel}
        className="group relative border p-4 sm:p-5 hover:shadow-xl transition-all duration-300 ease-in-out bg-card cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring border-dashed h-[160px] sm:h-[180px] flex items-center justify-center overflow-hidden"
      >
        <div className="flex flex-col items-center gap-3 text-muted-foreground group-hover:scale-110 transition-transform duration-300">
          <div className="bg-primary/10 p-3 rounded-full"><PlusCircle className="h-8 w-8 text-primary" /></div>
          <span className="text-sm font-medium">{createLabel}</span>
        </div>
        <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
      </Card>

      {groups.map(({ title, versions }) => {
        const latest = versions[0];
        const variables = extractVariables(latest.content);
        const hasVariables = variables.length > 0;
        const variableLabel = hasVariables ? (variableTemplate ? variableTemplate.replace('{count}', String(variables.length)) : `${variables.length} 变量`) : null;
        const canManage = isPersonal || latest.created_by === user?.id || latest.user_id === user?.id || role === 'admin' || role === 'owner';
        const isFavorited = favoriteStatus[latest.id] || false;
        const isSubscribed = latest.is_subscribed || false;
        const tags = Array.isArray(latest.tags) ? latest.tags : (latest.tags || '').split(',').filter((t) => t.trim());
        const handleCardClick = () => (versions.length > 1 ? onOpenVersions?.(versions) : onOpenPrompt?.(latest.id));

        const actions = [
          {
            key: 'fav', label: isFavorited ? '取消收藏' : '收藏提示词', onClick: () => onToggleFavorite?.(latest.id, isFavorited),
            cls: isFavorited ? 'bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-400' : 'text-gray-400 hover:bg-red-50 hover:text-red-500 dark:text-muted-foreground dark:hover:bg-red-950/30 dark:hover:text-red-300',
            icon: <Heart className={`h-4 w-4 transition-transform duration-300 ${isFavorited ? 'fill-current' : ''}`} />,
          },
          { key: 'copy', label: '复制提示词', onClick: () => onCopyPrompt?.(latest.content), cls: 'hover:bg-accent hover:text-primary', icon: <Copy className="h-4 w-4" /> },
          { key: 'share', label: '分享提示词', onClick: () => onSharePrompt?.(latest.id), cls: 'hover:bg-accent hover:text-primary', icon: <Share2 className="h-4 w-4" /> },
          !isPersonal && {
            key: 'sub', label: isSubscribed ? '取消订阅提示词' : '订阅提示词', onClick: () => onToggleSubscription?.(latest.id, isSubscribed),
            cls: isSubscribed ? 'text-blue-600 bg-blue-50 dark:text-blue-300 dark:bg-blue-950/30' : 'hover:bg-accent hover:text-primary',
            icon: <Bell className={`h-4 w-4 ${isSubscribed ? 'fill-current' : ''}`} />,
          },
          canManage && {
            key: 'del', label: '删除提示词', onClick: () => onDeletePrompt?.(latest.id),
            cls: 'text-destructive hover:text-destructive hover:bg-destructive/10', icon: <Trash2 className="h-4 w-4" />,
          },
        ].filter(Boolean);

        return (
          <Card
            key={title} role="button" tabIndex={0} onKeyDown={onEnterOrSpace(handleCardClick)} aria-label={title} onClick={handleCardClick}
            className="group relative rounded-lg border p-4 sm:p-5 hover:shadow-lg transition-all duration-300 ease-in-out bg-card cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring overflow-hidden"
          >
            <div className="absolute inset-0 bg-gradient-to-br from-primary/5 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
            <div className="space-y-4 relative z-10">
              <div className="flex justify-between items-start gap-2">
                <div>
                  <h3 className="text-base sm:text-lg font-semibold line-clamp-1 mb-2 group-hover:text-primary transition-colors">{title}</h3>
                  {latest.description && <p className="text-sm text-muted-foreground line-clamp-2">{latest.description}</p>}
                </div>
                <div className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-all duration-200 bg-background/90 backdrop-blur-sm rounded-lg p-1 shadow-sm">
                  <div className="flex items-center gap-1">
                    {actions.map(({ key, label, onClick, cls, icon }) => (
                      <Button key={key} variant="ghost" size="icon" aria-label={label} className={`h-11 w-11 sm:h-10 sm:w-10 transition-all duration-300 ${cls}`} onClick={(e) => { e.stopPropagation(); onClick(); }}>
                        {icon}
                      </Button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {tags.map((tag) => (
                  <span key={tag} className="bg-secondary/50 text-secondary-foreground text-xs px-2.5 py-0.5 rounded-full font-medium">#{tag.trim()}</span>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground pt-1">
                <div className="flex items-center gap-1"><Clock className="h-3 w-3" />{new Date(latest.updated_at).toLocaleString()}</div>
                {!isPersonal && latest.creator && (
                  <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full border border-border/50" title={`Created by ${latest.creator.fullName || latest.creator.email}`}>
                    <div className="h-4 w-4 rounded-full overflow-hidden bg-secondary ring-1 ring-border/50 flex-shrink-0">
                      {latest.creator.imageUrl ? (
                        <Image src={latest.creator.imageUrl} alt="" width={16} height={16} unoptimized className="h-full w-full object-cover" />
                      ) : (
                        <div className="h-full w-full flex items-center justify-center text-[10px] font-medium">
                          {(latest.creator.firstName?.[0] || latest.creator.email?.[0] || '?').toUpperCase()}
                        </div>
                      )}
                    </div>
                    <span className="text-xs text-muted-foreground truncate max-w-[80px]">
                      {latest.creator.fullName || latest.creator.firstName || latest.creator.username || latest.creator.email?.split('@')[0]}
                    </span>
                  </div>
                )}
                {hasVariables && (
                  <div className="flex items-center gap-1 bg-orange-100 text-orange-700 px-2 py-0.5 rounded-full dark:bg-orange-950/30 dark:text-orange-300">
                    <Braces className="h-3 w-3" /><span>{variableLabel}</span>
                  </div>
                )}
                {versions.length > 1 && (
                  <div className="flex items-center gap-1 bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                    <span>{pageCopy?.versionsCount ? pageCopy.versionsCount.replace('{count}', String(versions.length)) : `${versions.length} versions`}</span>
                  </div>
                )}
                {latest.pending_count > 0 && (
                  <div className="flex items-center gap-1 bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full dark:bg-amber-950/30 dark:text-amber-300">
                    <span>{latest.pending_count} 待审批</span>
                  </div>
                )}
              </div>
            </div>
          </Card>
        );
      })}
    </div>
  );
}

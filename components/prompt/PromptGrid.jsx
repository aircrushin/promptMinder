"use client";

import { memo, useMemo, useCallback } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import Image from "next/image";
import { Copy, Share2, Trash2, Clock, PlusCircle, Heart, Bell } from "lucide-react";
import { extractVariables } from "@/lib/promptVariables";

const DATE_FORMATTER = typeof Intl !== "undefined"
  ? new Intl.DateTimeFormat(undefined, {
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
    })
  : null;
const FORMATTED_DATE_CACHE = new Map();
const MAX_DATE_CACHE_SIZE = 512;

export function formatPromptDate(value) {
  if (!value) return "";
  const key = typeof value === "string" ? value : String(value);
  const cached = FORMATTED_DATE_CACHE.get(key);
  if (cached !== undefined) return cached;

  const date = value instanceof Date ? value : new Date(value);
  const formatted = Number.isNaN(date.getTime())
    ? ""
    : (DATE_FORMATTER ? DATE_FORMATTER.format(date) : date.toLocaleString());

  if (FORMATTED_DATE_CACHE.size >= MAX_DATE_CACHE_SIZE) {
    const oldestKey = FORMATTED_DATE_CACHE.keys().next().value;
    if (oldestKey !== undefined) FORMATTED_DATE_CACHE.delete(oldestKey);
  }
  FORMATTED_DATE_CACHE.set(key, formatted);
  return formatted;
}

const PromptCardSkeleton = () => (
  <Card className="group relative p-4 sm:p-5 hover:shadow-md transition-all bg-card border border-border/40">
    <div className="space-y-4">
      <div className="flex justify-between items-start">
        <div className="space-y-2">
          <Skeleton className="h-6 w-[180px]" />
          <Skeleton className="h-4 w-[240px]" />
        </div>
        <Skeleton className="h-8 w-24 rounded-lg" />
      </div>
      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-5 w-16 rounded-full" />
        <Skeleton className="h-5 w-20 rounded-full" />
        <Skeleton className="h-5 w-14 rounded-full" />
      </div>
      <div className="flex items-center gap-2">
        <Skeleton className="h-4 w-4" />
        <Skeleton className="h-4 w-32" />
      </div>
    </div>
  </Card>
);

export const PromptGridSkeleton = () => (
  <div className="mt-6 sm:mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
    <Card className="group relative border p-4 sm:p-5 hover:shadow-md transition-all bg-card cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring border-dashed h-[160px] sm:h-[180px] flex items-center justify-center">
      <div className="flex flex-col items-center gap-2">
        <Skeleton className="h-10 w-10 rounded-full" />
        <Skeleton className="h-5 w-24" />
      </div>
    </Card>
    {Array.from({ length: 5 }).map((_, index) => (
      <PromptCardSkeleton key={index} />
    ))}
  </div>
);

const NewPromptCard = memo(function NewPromptCard({ onClick, label }) {
  return (
    <Card
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onClick?.();
        }
      }}
      aria-label={label}
      className="group relative border p-4 sm:p-5 hover:shadow-xl transition-all duration-300 ease-in-out bg-card cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring border-dashed h-[160px] sm:h-[180px] flex items-center justify-center overflow-hidden"
    >
      <div className="flex flex-col items-center gap-3 text-muted-foreground group-hover:scale-110 transition-transform duration-300">
        <div className="bg-primary/10 p-3 rounded-full">
          <PlusCircle className="h-8 w-8 text-primary" />
        </div>
        <span className="text-sm font-medium">{label}</span>
      </div>
      <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
    </Card>
  );
});

const PromptGridCard = memo(function PromptGridCard({
  title,
  versions,
  isFavorited,
  isPersonal,
  userId,
  isManager,
  variableTemplate,
  versionsCountTemplate,
  onCopyPrompt,
  onSharePrompt,
  onDeletePrompt,
  onOpenVersions,
  onOpenPrompt,
  onToggleFavorite,
  onToggleSubscription,
}) {
  const latestPrompt = versions[0];

  const variableCount = useMemo(
    () => extractVariables(latestPrompt.content).length,
    [latestPrompt.content]
  );
  const hasVariables = variableCount > 0;
  const variableLabel = hasVariables
    ? (variableTemplate
        ? variableTemplate.replace("{count}", variableCount.toString())
        : `${variableCount} 变量`)
    : null;

  const tagList = useMemo(() => {
    if (Array.isArray(latestPrompt.tags)) return latestPrompt.tags;
    return (latestPrompt.tags || "").split(",").filter((tag) => tag.trim());
  }, [latestPrompt.tags]);

  const formattedUpdatedAt = useMemo(
    () => formatPromptDate(latestPrompt.updated_at),
    [latestPrompt.updated_at]
  );

  const isCreator = latestPrompt.created_by === userId || latestPrompt.user_id === userId;
  const canManage = isPersonal || isCreator || isManager;
  const isSubscribed = latestPrompt.is_subscribed || false;

  const handleCardClick = useCallback(() => {
    if (versions.length > 1) {
      onOpenVersions?.(versions);
      return;
    }
    onOpenPrompt?.(latestPrompt.id);
  }, [versions, onOpenVersions, onOpenPrompt, latestPrompt.id]);

  return (
    <Card
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          handleCardClick();
        }
      }}
      aria-label={title}
      className="group relative rounded-lg border p-4 sm:p-5 hover:shadow-lg transition-all duration-300 ease-in-out bg-card cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring overflow-hidden"
      onClick={handleCardClick}
    >
      <div className="absolute inset-0 bg-gradient-to-br from-primary/5 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
      <div className="space-y-4 relative z-10">
        <div className="flex justify-between items-start gap-2">
          <div>
            <h3 className="text-base sm:text-lg font-semibold line-clamp-1 mb-2 group-hover:text-primary transition-colors">
              {title}
            </h3>
            {latestPrompt.description && (
              <p className="text-sm text-muted-foreground line-clamp-2">
                {latestPrompt.description}
              </p>
            )}
          </div>
          <div className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-all duration-200 bg-background/90 backdrop-blur-sm rounded-lg p-1 shadow-sm">
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon"
                onClick={(event) => {
                  event.stopPropagation();
                  onToggleFavorite?.(latestPrompt.id, isFavorited);
                }}
                aria-label={isFavorited ? "取消收藏" : "收藏提示词"}
                className={`h-11 w-11 sm:h-10 sm:w-10 transition-all duration-300 ${
                  isFavorited
                    ? 'bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-400'
                    : 'text-gray-400 hover:bg-red-50 hover:text-red-500 dark:text-muted-foreground dark:hover:bg-red-950/30 dark:hover:text-red-300'
                }`}
              >
                <Heart className={`h-4 w-4 transition-transform duration-300 ${isFavorited ? 'fill-current' : ''}`} />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={(event) => {
                  event.stopPropagation();
                  onCopyPrompt?.(latestPrompt.content);
                }}
                aria-label="复制提示词"
                className="h-11 w-11 sm:h-10 sm:w-10 hover:bg-accent hover:text-primary"
              >
                <Copy className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={(event) => {
                  event.stopPropagation();
                  onSharePrompt?.(latestPrompt.id);
                }}
                aria-label="分享提示词"
                className="h-11 w-11 sm:h-10 sm:w-10 hover:bg-accent hover:text-primary"
              >
                <Share2 className="h-4 w-4" />
              </Button>
              {!isPersonal && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={(event) => {
                    event.stopPropagation();
                    onToggleSubscription?.(latestPrompt.id, isSubscribed);
                  }}
                  aria-label={isSubscribed ? "取消订阅提示词" : "订阅提示词"}
                  className={`h-11 w-11 sm:h-10 sm:w-10 ${
                    isSubscribed ? 'text-blue-600 bg-blue-50 dark:text-blue-300 dark:bg-blue-950/30' : 'hover:bg-accent hover:text-primary'
                  }`}
                >
                  <Bell className={`h-4 w-4 ${isSubscribed ? 'fill-current' : ''}`} />
                </Button>
              )}
              {canManage && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={(event) => {
                    event.stopPropagation();
                    onDeletePrompt?.(latestPrompt.id);
                  }}
                  aria-label="删除提示词"
                  className="h-11 w-11 sm:h-10 sm:w-10 text-destructive hover:text-destructive hover:bg-destructive/10"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {tagList.map((tag) => (
            <span
              key={tag}
              className="bg-secondary/50 text-secondary-foreground text-xs px-2.5 py-0.5 rounded-full font-medium"
            >
              #{tag.trim()}
            </span>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground pt-1">
          <div className="flex items-center gap-1">
            <Clock className="h-3 w-3" />
            {formattedUpdatedAt}
          </div>
          {!isPersonal && latestPrompt.creator && (
            <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full border border-border/50" title={`Created by ${latestPrompt.creator.fullName || latestPrompt.creator.email}`}>
              <div className="h-4 w-4 rounded-full overflow-hidden bg-secondary ring-1 ring-border/50 flex-shrink-0">
                {latestPrompt.creator.imageUrl ? (
                  <Image
                    src={latestPrompt.creator.imageUrl}
                    alt=""
                    width={16}
                    height={16}
                    unoptimized
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="h-full w-full flex items-center justify-center text-[10px] font-medium">
                    {(latestPrompt.creator.firstName?.[0] || latestPrompt.creator.email?.[0] || '?').toUpperCase()}
                  </div>
                )}
              </div>
              <span className="text-xs text-muted-foreground truncate max-w-[80px]">
                {latestPrompt.creator.fullName || latestPrompt.creator.firstName || latestPrompt.creator.username || latestPrompt.creator.email?.split('@')[0]}
              </span>
            </div>
          )}
          {hasVariables && (
            <div className="flex items-center gap-1 bg-orange-100 text-orange-700 px-2 py-0.5 rounded-full dark:bg-orange-950/30 dark:text-orange-300">
              <svg
                className="h-3 w-3"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h4"
                />
              </svg>
              <span>{variableLabel}</span>
            </div>
          )}
          {versions.length > 1 && (
            <div className="flex items-center gap-1 bg-primary/10 text-primary px-2 py-0.5 rounded-full">
              <span>
                {versionsCountTemplate
                  ? versionsCountTemplate.replace("{count}", versions.length.toString())
                  : `${versions.length} versions`}
              </span>
            </div>
          )}
          {latestPrompt.pending_count > 0 && (
            <div className="flex items-center gap-1 bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full dark:bg-amber-950/30 dark:text-amber-300">
              <span>{latestPrompt.pending_count} 待审批</span>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
});

export const PromptGrid = memo(function PromptGrid({
  groups,
  onCreatePrompt,
  onCopyPrompt,
  onSharePrompt,
  onDeletePrompt,
  onOpenVersions,
  onOpenPrompt,
  onToggleFavorite,
  onToggleSubscription,
  favoriteStatus = {},
  translations,
  user,
  role,
  isPersonal,
}) {
  const pageCopy = translations?.promptsPage;
  const variableTemplate = translations?.variableInputs?.variableCount;
  const versionsCountTemplate = pageCopy?.versionsCount;
  const userId = user?.id;
  const isManager = role === 'admin' || role === 'owner';

  return (
    <div className="mt-6 sm:mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
      <NewPromptCard
        onClick={onCreatePrompt}
        label={pageCopy?.newPromptCard ?? "创建提示词"}
      />
      {groups.map(({ title, versions }) => {
        const latestPrompt = versions[0];
        return (
          <PromptGridCard
            key={latestPrompt.lineage_id || latestPrompt.id || title}
            title={title}
            versions={versions}
            isFavorited={Boolean(favoriteStatus[latestPrompt.id])}
            isPersonal={isPersonal}
            userId={userId}
            isManager={isManager}
            variableTemplate={variableTemplate}
            versionsCountTemplate={versionsCountTemplate}
            onCopyPrompt={onCopyPrompt}
            onSharePrompt={onSharePrompt}
            onDeletePrompt={onDeletePrompt}
            onOpenVersions={onOpenVersions}
            onOpenPrompt={onOpenPrompt}
            onToggleFavorite={onToggleFavorite}
            onToggleSubscription={onToggleSubscription}
          />
        );
      })}
    </div>
  );
});

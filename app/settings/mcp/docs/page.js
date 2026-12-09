'use client'

import { useMemo } from 'react'
import { AlertTriangle, BookOpenText, Bot, Plug, ShieldCheck, TerminalSquare, Wand2, Wrench } from 'lucide-react'
import { useLanguage } from '@/contexts/LanguageContext'
import enMessages from '@/messages/en.json'
import zhMessages from '@/messages/zh.json'
import {
  CommandBlock,
  DEFAULT_ORIGIN,
  InfoCardGrid,
  McpAuthCards,
  McpShortcutsGrid,
  McpToolsGrid,
  QuickstartGrid,
  SectionTitle,
  SettingsHeader,
  getCommonCopy,
  useOrigin,
} from '@/components/settings/SettingsDocsUI'

const EXTRA_DOCS = {
  zh: {
    quickstartSteps: [
      { index: '01', title: '复制 MCP 地址', description: '所有客户端都连接这个 Streamable HTTP 地址。', code: `${DEFAULT_ORIGIN}/mcp` },
      { index: '02', title: '加到 AI 客户端', description: 'Cursor 写入 mcp.json，Claude Code 执行一条命令，ChatGPT 粘贴到自定义连接器。', code: `claude mcp add --transport http promptminder ${DEFAULT_ORIGIN}/mcp` },
      { index: '03', title: '完成 OAuth 授权', description: '客户端会显示 Needs login。点登录后在浏览器完成 PromptMinder 授权。', code: 'Open the login prompt in your MCP client, then approve PromptMinder.' },
      { index: '04', title: '试一次查询', description: '用斜杠快捷方式或自然语言让 agent 取出提示词。', code: '/code-review' },
    ],
    extraShortcut: { example: 'team:<uuid>', body: '把本次查询限制在指定团队。也可单独传 team_id 参数。' },
    examples: [
      { title: '斜杠快捷方式', commands: ['用 PromptMinder 找出 /code-review，按它的步骤审查这次改动。'] },
      { title: '自然语言', commands: ['帮我在 PromptMinder 里找周报相关提示词。'] },
      { title: '先选工作区再搜索', commands: ['先列出我的 PromptMinder 团队，再在其中搜 tag:sql。'] },
      { title: '写入提示词', commands: ['把这段课程初始化说明存进 PromptMinder 个人空间，标题用 v4.4-G4S1-U1-L3 课程初始化。'] },
      { title: '更新或删除', commands: ['更新刚才那条提示词的标签为课程，确认后删除旧草稿。'] },
    ],
    troubleshootingItems: [
      { title: 'Needs login', body: '客户端还没完成 OAuth。点 Login，在浏览器登录 PromptMinder 并批准访问。' },
      { title: 'HTTP 401', body: 'OAuth token 无效或已过期。断开后重新授权。如果用的是 CLI Token，确认 token 仍有效且以 Bearer 发送。' },
      { title: '搜不到结果', body: '先调用 list_teams 确认工作区。不传 team_id 会搜全部可访问空间；个人空间不要传团队 id。试试更短的词或 /标题快捷方式。' },
      { title: '无法更新或删除', body: '只有创建者或团队管理员能直接改写。删除还必须 confirm=true。开启审批的团队会先生成待审批请求。' },
      { title: 'Incompatible auth server / DCR', body: 'Cursor 只认 Dynamic Client Registration。Clerk 元数据没有 registration_endpoint，再点 Login 也不会过。把 CLI Token 写成 Authorization: Bearer，或等本服务的 /oauth/register 生效后再试 OAuth。' },
      { title: 'Claude Desktop 不认 url', body: '旧版只支持本地 stdio。改用 npx -y mcp-remote <MCP 地址> 做桥接，或升级到支持远程 MCP 的版本。' },
    ],
  },
  en: {
    quickstartSteps: [
      { index: '01', title: 'Copy the MCP URL', description: 'Every client connects to this Streamable HTTP endpoint.', code: `${DEFAULT_ORIGIN}/mcp` },
      { index: '02', title: 'Add it to a client', description: 'Write mcp.json in Cursor, run one Claude Code command, or paste the URL into a ChatGPT connector.', code: `claude mcp add --transport http promptminder ${DEFAULT_ORIGIN}/mcp` },
      { index: '03', title: 'Complete OAuth', description: 'The client shows Needs login until you approve PromptMinder in the browser.', code: 'Open the login prompt in your MCP client, then approve PromptMinder.' },
      { index: '04', title: 'Try a lookup', description: 'Ask the agent to fetch a prompt with a slash shortcut or a short phrase.', code: '/code-review' },
    ],
    extraShortcut: { example: 'team:<uuid>', body: 'Limit this lookup to one team. You can also pass a team_id argument.' },
    examples: [
      { title: 'Slash shortcut', commands: ['Use PromptMinder to load /code-review and follow its steps for this change.'] },
      { title: 'Natural language', commands: ['Find my weekly report prompts in PromptMinder.'] },
      { title: 'Pick a workspace first', commands: ['List my PromptMinder teams, then search tag:sql in one of them.'] },
      { title: 'Create a prompt', commands: ['Save this lesson-init note to my PromptMinder personal workspace with title v4.4-G4S1-U1-L3 course setup.'] },
      { title: 'Update or delete', commands: ['Update that prompt tag to course, then delete the old draft after I confirm.'] },
    ],
    troubleshootingItems: [
      { title: 'Needs login', body: 'OAuth is not finished. Click Login and approve PromptMinder in the browser.' },
      { title: 'HTTP 401', body: 'The OAuth token is invalid or expired. Disconnect and authorize again. For a CLI token, confirm it is still active and sent as Bearer.' },
      { title: 'No matches', body: 'Call list_teams first. Omitting team_id searches every accessible workspace; do not pass a team id for personal scope. Try a shorter phrase or a /title shortcut.' },
      { title: 'Cannot update or delete', body: 'Only the creator or team managers can write immediately. Deletion also requires confirm=true. Approval-enabled teams create a pending change request first.' },
      { title: 'Incompatible auth server / DCR', body: 'Cursor only accepts Dynamic Client Registration. Clerk metadata has no registration_endpoint, so Login will keep failing. Send a CLI token as Authorization: Bearer, or retry OAuth after /oauth/register is live.' },
      { title: 'Claude Desktop rejects url', body: 'Older builds only support local stdio. Bridge with npx -y mcp-remote <MCP URL>, or upgrade to a build that supports remote MCP.' },
    ],
  },
}

const prettyJson = (value) => JSON.stringify(value, null, 2)

export default function McpDocsPage() {
  const { language, t } = useLanguage()
  const origin = useOrigin()
  const isEn = language === 'en'
  const msgMcp = (isEn ? enMessages : zhMessages).mcp
  const extra = isEn ? EXTRA_DOCS.en : EXTRA_DOCS.zh
  const fallback = { ...msgMcp, ...msgMcp.docs, ...extra, shortcuts: [...msgMcp.shortcuts, extra.extraShortcut] }
  const translations = { ...fallback, ...(t?.mcp?.docs || {}) }
  const common = getCommonCopy(language, t)

  const mcpUrl = `${origin}/mcp`
  const tokenConfig = useMemo(() => prettyJson({ mcpServers: { promptminder: { url: mcpUrl, headers: { Authorization: 'Bearer pm_xxx' } } } }), [mcpUrl])
  const vscodeConfig = useMemo(() => prettyJson({ servers: { promptminder: { type: 'http', url: mcpUrl } } }), [mcpUrl])
  const claudeDesktopRemote = useMemo(() => prettyJson({ mcpServers: { promptminder: { command: 'npx', args: ['-y', 'mcp-remote', mcpUrl] } } }), [mcpUrl])
  const claudeCommand = `claude mcp add --transport http promptminder ${mcpUrl}`
  const discoveryEndpoints = [
    mcpUrl,
    `${origin}/.well-known/oauth-protected-resource/mcp`,
    `${origin}/.well-known/oauth-authorization-server`,
    `${origin}/oauth/register`,
  ]
  const quickstartSteps = translations.quickstartSteps.map((step) =>
    step.index === '01' ? { ...step, code: mcpUrl } : step.index === '02' ? { ...step, code: claudeCommand } : step,
  )
  const clientBlocks = [
    { title: translations.cursorTitle, description: translations.cursorDescription, commands: [tokenConfig] },
    { title: translations.claudeCodeTitle, description: translations.claudeCodeDescription, commands: [claudeCommand] },
    { title: translations.claudeDesktopTitle, description: translations.claudeDesktopDescription, commands: [claudeDesktopRemote] },
    { title: translations.chatgptTitle, description: translations.chatgptDescription, commands: [mcpUrl] },
    { title: translations.vscodeTitle, description: translations.vscodeDescription, commands: [vscodeConfig] },
    { title: translations.windsurfTitle, description: translations.windsurfDescription, commands: [tokenConfig] },
    { title: translations.otherTitle, description: translations.otherDescription, commands: [mcpUrl] },
  ]

  return (
    <div className="min-h-screen bg-white dark:bg-card">
      <div className="mx-auto flex max-w-5xl flex-col gap-10 px-6 py-12">
        <SettingsHeader
          backHref="/settings/mcp"
          backLabel={translations.backAction}
          icon={BookOpenText}
          badge={translations.pageBadge}
          title={translations.pageTitle}
          status={translations.pageStatus}
          description={translations.pageDescription}
          overviewCards={translations.overviewCards}
        />

        <section className="space-y-4">
          <SectionTitle icon={TerminalSquare} title={translations.quickstartTitle} description={translations.quickstartDescription} />
          <QuickstartGrid steps={quickstartSteps} copyLabel={common.copy} copiedLabel={common.copied} />
        </section>

        <section className="space-y-4">
          <SectionTitle icon={Plug} title={translations.clientsTitle} description={translations.clientsDescription} />
          <div className="space-y-4">
            {clientBlocks.map((block) => <CommandBlock key={block.title} {...block} copyLabel={common.copy} copiedLabel={common.copied} />)}
          </div>
        </section>

        <section className="space-y-4">
          <SectionTitle icon={Wand2} title={translations.toolsTitle} description={translations.toolsDescription} />
          <McpToolsGrid tools={translations.tools} />
          <div className="border border-black p-5 dark:border-border">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.24em] text-black dark:text-foreground">{translations.promptTitle}</p>
            <p className="mt-2 text-sm leading-relaxed text-black/58 dark:text-foreground/58">{translations.promptDescription}</p>
          </div>
        </section>

        <section className="space-y-4">
          <SectionTitle icon={Wrench} title={translations.shortcutTitle} description={translations.shortcutDescription} />
          <McpShortcutsGrid shortcuts={translations.shortcuts} />
        </section>

        <section className="space-y-4">
          <SectionTitle icon={Bot} title={translations.examplesTitle} description={translations.examplesDescription} />
          <div className="space-y-4">
            {translations.examples.map((example) => <CommandBlock key={example.title} title={example.title} commands={example.commands} copyLabel={common.copy} copiedLabel={common.copied} />)}
          </div>
        </section>

        <section className="space-y-4">
          <SectionTitle icon={ShieldCheck} title={translations.discoveryTitle} description={translations.discoveryDescription} />
          <CommandBlock title={translations.discoveryTitle} commands={discoveryEndpoints} copyLabel={common.copy} copiedLabel={common.copied} />
        </section>

        <section className="space-y-4">
          <SectionTitle icon={AlertTriangle} title={translations.troubleshootingTitle} description={translations.troubleshootingDescription} />
          <InfoCardGrid items={translations.troubleshootingItems} />
        </section>

        <McpAuthCards translations={translations} tokenConfig={tokenConfig} />
      </div>
    </div>
  )
}

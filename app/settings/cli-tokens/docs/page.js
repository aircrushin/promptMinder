'use client'

import {
  AlertTriangle,
  BookOpenText,
  Bot,
  TerminalSquare,
  Wrench,
} from 'lucide-react'
import { useLanguage } from '@/contexts/LanguageContext'
import {
  CommandBlock,
  InfoCardGrid,
  QuickstartGrid,
  SectionTitle,
  SettingsHeader,
  getCommonCopy,
} from '@/components/settings/SettingsDocsUI'

const CMD = {
  quickstart: [
    'npm i -g @aircrushin/promptminder-cli',
    'export PROMPTMINDER_TOKEN=pm_xxx',
    'promptminder auth login --token pm_xxx',
    'promptminder team list',
  ],
  installUpdate: [
    'node --version',
    'npm list -g @aircrushin/promptminder-cli --depth=0',
    'npm i -g @aircrushin/promptminder-cli@latest',
  ],
  authTeams: [
    'promptminder auth login --token <token>',
    'promptminder auth logout',
    'promptminder team list',
    'promptminder prompt list --team team-uuid-xyz',
  ],
  prompts: [
    'promptminder prompt list --tag writing --search assistant --page 1 --limit 20',
    'promptminder prompt get prompt-id --team team-uuid-xyz',
    'promptminder prompt create --title "SQL helper" --content "Write clean SQL" --tags sql,assistant',
    'promptminder prompt update prompt-id --title "SQL helper v2" --content "Write careful SQL"',
    'promptminder prompt delete prompt-id --yes',
  ],
  workspaceSkills: [
    'promptminder skill list --team <team-id> --search review',
    'promptminder skill import ./review-skill --team <team-id> --version 1.0.0',
    'promptminder skill get <prompt-id> --team <team-id>',
    'promptminder skill update <prompt-id> ./review-skill --team <team-id> --version 1.0.1',
    'promptminder skill install <prompt-id> --team <team-id> --target codex',
    'promptminder skill install <prompt-id> --team <team-id> --version 1.0.1 --out-dir ./reviewed-skills',
    'promptminder-agent skill.list --input \'{"team":"<team-id>"}\'',
    'promptminder-agent skill.get --input \'{"id":"<prompt-id>","team":"<team-id>"}\'',
    'promptminder-agent skill.import --input \'{"directory":"./review-skill","team":"<team-id>"}\'',
    'promptminder-agent skill.update --input \'{"id":"<prompt-id>","directory":"./review-skill","version":"1.0.1","team":"<team-id>"}\'',
    'promptminder-agent skill.install --input \'{"id":"<prompt-id>","team":"<team-id>","out-dir":"./reviewed-skills"}\'',
  ],
  tags: [
    'promptminder tag list --include-public true',
    'promptminder tag create --name growth',
    'promptminder tag update tag-id --name lifecycle',
    'promptminder tag delete tag-id --yes',
  ],
  agentExamples: [
    ['promptminder-agent prompt.list'],
    ['promptminder-agent prompt.get --input \'{"id":"prompt-id"}\''],
    ['promptminder-agent prompt.create --input \'{"title":"SQL helper","content":"Write clean SQL","team":"team-uuid"}\''],
    ['cat payload.json | promptminder-agent prompt.create --stdin'],
  ],
  skillsInstall: [
    ['npm i -g @aircrushin/promptminder-cli', 'npx skills add aircrushin/promptminder-cli-skill'],
    ['npx skills list'],
  ],
  compatibility: [
    'promptminder skills install',
    'promptminder skills install --target codex',
    'promptminder skills list',
    'promptminder skills path',
  ],
}

const COPY = {
  zh: {
    pageBadge: '文档',
    pageTitle: 'CLI 与 Skills 使用说明',
    pageStatus: 'reference',
    pageDescription: '这页集中说明 PromptMinder CLI、promptminder-agent 和独立 skill 的推荐安装方式，适合本地调试、自动化脚本和 AI agent 接入时直接查阅。',
    backAction: '返回 Tokens',
    repoAction: '独立 Skill 仓库',
    overviewCards: [
      { title: 'CLI', body: 'JSON stdout/stderr 约定、token 认证、team 作用域，以及 prompt / tag 的日常操作。' },
      { title: 'Skills', body: '面向 Cursor、Claude Code、Codex CLI 等 agent 运行环境的独立 skill 安装方式。' },
    ],
    quickstartTitle: '快速开始',
    quickstartDescription: '需要 Node.js ≥ 20。安装 CLI 后，环境变量与本地登录任选一种，再验证连接。',
    quickstartSteps: [
      { index: '01', title: '安装 CLI', description: '全局安装 PromptMinder CLI。公开版本为 0.1.3；工作区 Skill 命令属于尚未发布的 0.2.0。', code: CMD.quickstart[0] },
      { index: '02', title: '认证方式一：环境变量', description: '在 Tokens 页面创建 token，明文只显示一次。脚本和 AI agent 推荐设置环境变量；使用此方式后无需本地登录。', code: CMD.quickstart[1] },
      { index: '03', title: '认证方式二：本地登录（可选）', description: '个人机器也可将 token 保存到 ~/.promptminder/config.json。优先级为 --token → PROMPTMINDER_TOKEN → 本地配置；旧环境变量会覆盖新保存的 token。', code: CMD.quickstart[2] },
      { index: '04', title: '验证连接', description: '查询可访问的团队以验证 token；后续操作使用 --team 指定目标团队。', code: CMD.quickstart[3] },
    ],
    cliReferenceTitle: 'CLI 常用命令',
    cliReferenceDescription: 'API 成功响应走 stdout JSON，错误走 stderr JSON。下方单独标注尚未发布的 0.2.0 工作区 Skill 命令。',
    cliGroups: [
      { title: '安装与更新', description: '需要 Node.js ≥ 20。查看已安装版本，或更新到 npm 最新公开版本（当前为 0.1.3）。', commands: CMD.installUpdate },
      { title: '认证与团队', description: '个人空间默认不传 `--team`；非个人 workspace 才显式带 team id。', commands: CMD.authTeams },
      { title: 'Prompt 操作', description: '内容输入只能三选一：`--content`、`--content-file` 或 `--stdin`。', commands: CMD.prompts },
      { title: '工作区 Skill（0.2.0，尚未发布）', description: '以下命令仅在仓库 0.2.0 中实现，npm 0.1.3 不支持。单数 skill 管理工作区技能包，复数 skills 管理内置 CLI 使用指南。不传 --team 使用个人空间；安装默认写入当前项目 .cursor/skills，不覆盖现有目录。ID 指向保存的版本快照，--version 可选择同一版本链中的标签；启用团队审批时须审批通过后才能安装。技能包需要含 name、description 的 SKILL.md，最多 200 个文件、总计 2 MB。', commands: CMD.workspaceSkills },
      { title: 'Tag 操作', description: '标签命令也支持 `--team`，并可以决定是否包含公共标签。', commands: CMD.tags },
    ],
    agentTitle: 'Agent Wrapper',
    agentDescription: '`promptminder-agent` 适合脚本和 AI agent pipeline。动作使用 dot notation，输入统一走一个 JSON 对象。',
    agentRulesTitle: '关键规则',
    agentRules: [
      '动作名必须写成 `prompt.list`、`prompt.get` 这种点号形式，不是空格子命令。',
      '传参优先用 `--input`，内容是单个 JSON 对象；复杂场景也可以用 `--stdin` 读 JSON。',
      '非个人团队空间用 `team` 字段或 CLI 的 `--team` 明确指定作用域。',
    ],
    agentExamples: [
      { title: '列出 prompts', commands: CMD.agentExamples[0] },
      { title: '获取指定 prompt', commands: CMD.agentExamples[1] },
      { title: '在团队空间创建 prompt', commands: CMD.agentExamples[2] },
      { title: '从文件流读取 JSON', commands: CMD.agentExamples[3] },
    ],
    skillsTitle: 'Skills 安装',
    skillsDescription: '如果你希望 Cursor、Claude Code、Codex CLI 之类的 agent 正确理解 PromptMinder CLI 的认证、team 作用域和 JSON 输入输出，优先安装独立 skill 仓库。',
    skillsHighlightTitle: '推荐路径',
    skillsHighlightBody: '官方推荐安装 `aircrushin/promptminder-cli-skill`。这个仓库是对外分发的主路径，比 CLI 内置兼容安装更适合新接入场景。',
    skillsInstallBlocks: [
      { title: '安装独立 skill', description: '先装 CLI，再把 skill 加入本地 skills 索引。', commands: CMD.skillsInstall[0] },
      { title: '验证安装', description: '用 list 查看已安装的 skill；find 只搜索可发现的 skill，不能验证本地安装。', commands: CMD.skillsInstall[1] },
    ],
    compatibilityTitle: '兼容安装路径',
    compatibilityDescription: 'CLI 仍保留 bundled skill 安装命令，但现在它主要用于兼容旧方式，不再是推荐入口。',
    compatibilityNoteTitle: '兼容说明',
    compatibilityNoteBody: '如果你的环境已经依赖 CLI 内置 skills，可以继续使用这些命令；新接入优先走独立 GitHub skill 仓库。',
    compatibilityCommands: CMD.compatibility,
    troubleshootingTitle: '常见问题排查',
    troubleshootingDescription: '先看 stderr 里的 JSON 错误消息，再对照下面几类高频问题。',
    troubleshootingItems: [
      { title: 'Missing token', body: '没有找到 `--token`、`PROMPTMINDER_TOKEN` 或本地保存的认证配置。先设置环境变量，或重新执行 `promptminder auth login --token <token>`。' },
      { title: 'HTTP 401', body: 'token 无效、过期或已删除。重新创建后更新正在使用的认证来源；旧 PROMPTMINDER_TOKEN 会覆盖本地登录，auth logout 也不会清除环境变量。' },
      { title: '团队作用域错误', body: '访问非个人 workspace 时要传 `--team <uuid>`。参数名固定是 `--team`，不是 `--team-id`。' },
      { title: 'Agent 命令格式错误', body: '`promptminder-agent prompt list` 会失败，必须写成 `promptminder-agent prompt.list`。如果需要参数，放进 `--input` 的 JSON 对象里。' },
      { title: '内容来源冲突', body: '创建或更新 prompt 时，`--content`、`--content-file`、`--stdin` 只能保留一个，否则 CLI 会直接报错。' },
    ],
  },
  en: {
    pageBadge: 'Documentation',
    pageTitle: 'CLI + Skills guide',
    pageStatus: 'reference',
    pageDescription: 'This page collects the recommended setup for PromptMinder CLI, `promptminder-agent`, and the standalone skill repository so local scripts and AI agents can integrate without guesswork.',
    backAction: 'Back to tokens',
    repoAction: 'Standalone skill repo',
    overviewCards: [
      { title: 'CLI', body: 'JSON stdout/stderr conventions, token auth, team scoping, and prompt or tag operations.' },
      { title: 'Skills', body: 'Standalone skill installation for Cursor, Claude Code, Codex CLI, and similar agent runtimes.' },
    ],
    quickstartTitle: 'Quick start',
    quickstartDescription: 'Requires Node.js ≥ 20. Install the CLI, choose either an environment variable or local login, then verify connectivity.',
    quickstartSteps: [
      { index: '01', title: 'Install the CLI', description: 'Install the global package. The public version is 0.1.3; workspace Skill commands belong to unreleased 0.2.0.', code: CMD.quickstart[0] },
      { index: '02', title: 'Auth option 1: Environment variable', description: 'Create a token on the Tokens page; its plain text is shown once. Scripts and AI agents should use an environment variable. Local login is then unnecessary.', code: CMD.quickstart[1] },
      { index: '03', title: 'Auth option 2: Local login (optional)', description: 'On a personal machine, save the token to ~/.promptminder/config.json instead. Precedence: --token → PROMPTMINDER_TOKEN → saved config. An old environment token overrides a newly saved token.', code: CMD.quickstart[2] },
      { index: '04', title: 'Verify connectivity', description: 'List accessible teams to verify the token, then pass --team when targeting a team workspace.', code: CMD.quickstart[3] },
    ],
    cliReferenceTitle: 'CLI quick reference',
    cliReferenceDescription: 'API success responses go to stdout as JSON; errors go to stderr as JSON. Unreleased 0.2.0 workspace Skill commands are labeled separately below.',
    cliGroups: [
      { title: 'Install and update', description: 'Requires Node.js ≥ 20. Check the installed version or update to the latest public npm version (currently 0.1.3).', commands: CMD.installUpdate },
      { title: 'Auth and teams', description: 'Personal workspace calls omit `--team`; non-personal workspaces should pass an explicit team id.', commands: CMD.authTeams },
      { title: 'Prompt operations', description: 'Content input is mutually exclusive: use exactly one of `--content`, `--content-file`, or `--stdin`.', commands: CMD.prompts },
      { title: 'Workspace Skills (0.2.0, unreleased)', description: 'These commands exist in repository version 0.2.0 and are unavailable in npm 0.1.3. Singular skill manages workspace packages; plural skills manages bundled CLI instructions. Omit --team for personal scope. Installation defaults to project .cursor/skills and never overwrites an existing directory. IDs identify saved snapshots; --version selects a label in the same lineage. Team approval must complete before a proposal can be installed. Packages require SKILL.md with name and description, at most 200 files and 2 MB total.', commands: CMD.workspaceSkills },
      { title: 'Tag operations', description: 'Tag commands also support `--team` and optional public tag inclusion.', commands: CMD.tags },
    ],
    agentTitle: 'Agent wrapper',
    agentDescription: '`promptminder-agent` is the better fit for scripts and AI agent pipelines. Actions use dot notation and inputs are passed as a single JSON object.',
    agentRulesTitle: 'Key rules',
    agentRules: [
      'Write actions as `prompt.list` or `prompt.get`, never as space-separated subcommands.',
      'Use `--input` for a single JSON payload, or `--stdin` when you want to pipe JSON from another process.',
      'For non-personal workspaces, include a `team` field or pass `--team` explicitly so scope is unambiguous.',
    ],
    agentExamples: [
      { title: 'List prompts', commands: CMD.agentExamples[0] },
      { title: 'Fetch one prompt', commands: CMD.agentExamples[1] },
      { title: 'Create a prompt in a team workspace', commands: CMD.agentExamples[2] },
      { title: 'Pipe JSON from a file', commands: CMD.agentExamples[3] },
    ],
    skillsTitle: 'Skills install',
    skillsDescription: 'If you want Cursor, Claude Code, Codex CLI, and similar agents to use PromptMinder CLI correctly, install the standalone skill repository first.',
    skillsHighlightTitle: 'Recommended path',
    skillsHighlightBody: 'The recommended install target is `aircrushin/promptminder-cli-skill`. That repository is the public distribution path and the best default for new integrations.',
    skillsInstallBlocks: [
      { title: 'Install the standalone skill', description: 'Install the CLI first, then add the skill into the local skills index.', commands: CMD.skillsInstall[0] },
      { title: 'Verify installation', description: 'Use list to inspect installed skills. find searches discoverable skills and does not verify local installation.', commands: CMD.skillsInstall[1] },
    ],
    compatibilityTitle: 'Compatibility path',
    compatibilityDescription: 'The CLI still ships bundled skill installation commands, but they are now a compatibility path rather than the primary recommendation.',
    compatibilityNoteTitle: 'Compatibility note',
    compatibilityNoteBody: 'Keep using these commands if an older setup already depends on bundled skills. For new setups, prefer the standalone GitHub skill repository.',
    compatibilityCommands: CMD.compatibility,
    troubleshootingTitle: 'Troubleshooting',
    troubleshootingDescription: 'Read the stderr JSON first, then map it to one of these common failure modes.',
    troubleshootingItems: [
      { title: 'Missing token', body: 'No `--token`, `PROMPTMINDER_TOKEN`, or saved auth config was found. Export the env var or run `promptminder auth login --token <token>` again.' },
      { title: 'HTTP 401', body: 'The token is invalid, expired, or revoked. Update the active auth source. An old PROMPTMINDER_TOKEN overrides saved login; auth logout does not clear the environment variable.' },
      { title: 'Wrong workspace scope', body: 'Use `--team <uuid>` for non-personal workspaces. The flag is always `--team`, never `--team-id`.' },
      { title: 'Wrong agent syntax', body: '`promptminder-agent prompt list` fails. Use `promptminder-agent prompt.list` and move arguments into the JSON payload passed to `--input`.' },
      { title: 'Conflicting content sources', body: 'For prompt create or update, keep only one of `--content`, `--content-file`, or `--stdin`.' },
    ],
  },
}

export default function CliTokensDocsPage() {
  const { language, t } = useLanguage()
  const fallback = language === 'en' ? COPY.en : COPY.zh
  const translations = { ...fallback, ...(t?.cliTokens?.docs || {}) }
  const common = getCommonCopy(language, t)

  return (
    <div className="min-h-screen bg-white dark:bg-card">
      <div className="mx-auto flex max-w-5xl flex-col gap-10 px-6 py-12">
        <SettingsHeader
          backHref="/settings/cli-tokens"
          backLabel={translations.backAction}
          rightHref="https://github.com/aircrushin/promptminder-cli-skill"
          rightLabel={translations.repoAction}
          rightExternal
          icon={BookOpenText}
          badge={translations.pageBadge}
          title={translations.pageTitle}
          status={translations.pageStatus}
          description={translations.pageDescription}
          overviewCards={translations.overviewCards}
        />

        <section className="space-y-4">
          <SectionTitle icon={TerminalSquare} title={translations.quickstartTitle} description={translations.quickstartDescription} />
          <QuickstartGrid steps={translations.quickstartSteps} copyLabel={common.copy} copiedLabel={common.copied} />
        </section>

        <section className="space-y-4">
          <SectionTitle icon={Wrench} title={translations.cliReferenceTitle} description={translations.cliReferenceDescription} />
          <div className="space-y-4">
            {translations.cliGroups.map((group) => (
              <CommandBlock key={group.title} title={group.title} description={group.description} commands={group.commands} copyLabel={common.copy} copiedLabel={common.copied} />
            ))}
          </div>
        </section>

        <section className="space-y-4">
          <SectionTitle icon={Bot} title={translations.agentTitle} description={translations.agentDescription} />
          <div className="grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
            <div className="border border-black p-5 dark:border-border">
              <div className="mb-4 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-black/35 dark:text-foreground/35" />
                <p className="font-mono text-xs font-semibold uppercase tracking-[0.24em] text-black dark:text-foreground">{translations.agentRulesTitle}</p>
              </div>
              <ul className="space-y-3">
                {translations.agentRules.map((rule) => (
                  <li key={rule} className="border-l border-black pl-3 text-sm leading-relaxed text-black/62 dark:border-border dark:text-foreground/62">{rule}</li>
                ))}
              </ul>
            </div>
            <div className="space-y-4">
              {translations.agentExamples.map((example) => (
                <CommandBlock key={example.title} title={example.title} commands={example.commands} copyLabel={common.copy} copiedLabel={common.copied} />
              ))}
            </div>
          </div>
        </section>

        <section className="space-y-4">
          <SectionTitle icon={BookOpenText} title={translations.skillsTitle} description={translations.skillsDescription} />
          <div className="border border-black dark:border-border">
            <div className="border-b border-black bg-black px-5 py-4 text-white dark:border-border">
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.24em]">{translations.skillsHighlightTitle}</p>
              <p className="mt-1 max-w-3xl text-sm leading-relaxed text-white/70 dark:text-foreground/70">{translations.skillsHighlightBody}</p>
            </div>
            <div className="space-y-4 px-5 py-5">
              {translations.skillsInstallBlocks.map((block) => (
                <CommandBlock key={block.title} title={block.title} description={block.description} commands={block.commands} copyLabel={common.copy} copiedLabel={common.copied} />
              ))}
            </div>
          </div>
        </section>

        <section className="space-y-4">
          <SectionTitle icon={AlertTriangle} title={translations.compatibilityTitle} description={translations.compatibilityDescription} />
          <div className="grid gap-4 lg:grid-cols-[0.95fr_1.05fr]">
            <div className="border border-black p-5 dark:border-border">
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.24em] text-black dark:text-foreground">{translations.compatibilityNoteTitle}</p>
              <p className="mt-2 text-sm leading-relaxed text-black/58 dark:text-foreground/58">{translations.compatibilityNoteBody}</p>
            </div>
            <CommandBlock title={translations.compatibilityTitle} commands={translations.compatibilityCommands} copyLabel={common.copy} copiedLabel={common.copied} />
          </div>
        </section>

        <section className="space-y-4">
          <SectionTitle icon={AlertTriangle} title={translations.troubleshootingTitle} description={translations.troubleshootingDescription} />
          <InfoCardGrid items={translations.troubleshootingItems} />
        </section>
      </div>
    </div>
  )
}

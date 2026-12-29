import base from './base.json' with { type: 'json' }
import type { RuntimePlugin } from './schema.ts'

export const version = base.version
export const upstream = 'https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v' + base.version
export const services = base.services
export const groups = {
  agent: '智能体与协作', model: '模型与上下文', tool: '工具与技能', control: '授权与隔离',
  session: '会话与存储', system: '运行环境',
}
export type Group = keyof typeof groups
export type Plugin = {
  id: string, name: string, module: string, group: Group, path?: string, inject?: string[],
  runtime?: RuntimePlugin, reference?: string, extension?: boolean,
}
const names: Record<Group, Record<string, string>> = {
  agent: {
    agent:'智能体管理', 'agent-loop':'智能体循环', 'agent-preset-registry':'智能体预设',
    'agent-instructions':'智能体指令', subagent:'子智能体管理', 'agent-team':'智能体团队',
    'tool-agent-team':'团队协作工具', 'subagent-spawn-in-process':'进程内创建助手',
    'subagent-fork-in-process':'进程内分叉助手', 'tool-subagent':'委派子任务',
    'tool-subagent-control':'跟进子任务', 'tool-subagent-fork':'分叉子任务', goal:'目标管理',
    'goal-round-driver':'目标推进', 'command-goal':'目标命令', 'plan-mode':'计划模式',
    'user-questions':'向用户提问', 'agent-default-model':'默认模型',
    im:'即时通讯', 'experimental-tool-subagent-oar':'实验性子智能体', 'tool-ask-user':'向用户提问工具',
  },
  model: {
    llm:'模型服务', 'llm-retry':'模型重试', 'llm-deepseek':'DeepSeek API 适配器',
    'llm-deepseek-account':'DeepSeek 账号适配器', 'llm-pi-ai':'多模型适配器',
    'deepseek-llm-api-extensions':'DeepSeek 接口扩展', 'auxiliary-model':'辅助模型',
    'auxiliary-model-session-title':'标题模型', 'auxiliary-model-timeline-report':'时间线报告模型',
    'auxiliary-model-translation':'翻译模型', 'auxiliary-model-auto-review':'自动审核模型',
    'system-prompt':'系统提示词', 'token-meter':'Token 计量', 'compaction-basic':'上下文压缩',
    'command-compact':'压缩命令', 'tool-result-pruner':'工具结果裁剪', 'image-offload':'图像卸载',
    'repeat-tool-reminder':'重复调用提醒', 'working-directory-context':'工作目录上下文',
    'session-title-llm':'模型生成标题',
  },
  tool: {
    tools:'工具调度', 'tool-registry-native':'原生工具注册表', 'tool-registry-ptc':'编程调用注册表',
    'ptc-runtime':'编程调用环境', jobs:'后台作业', 'tool-jobs':'作业控制', 'tool-fs':'文件读写',
    'tool-fs-search':'文件检索', 'tool-bash':'Bash 命令', 'tool-pwsh':'PowerShell 命令',
    'tool-todo':'待办清单', 'tool-goal':'目标工具', 'tool-skill':'调用技能', skill:'技能管理',
    'skill-filesystem':'本地技能', 'upstream-skills':'上游技能', web:'网络服务',
    'tool-web':'网页检索', 'web-search-deepseek':'DeepSeek 搜索', 'web-deepseek-api':'搜索接口',
    'web-fetch-http':'网页读取', 'mcp-resources':'MCP 资源', commands:'斜杠命令',
    'command-feedback':'反馈命令', 'tool-plugin-manager':'管理插件工具', 'timeout-policy':'调用超时策略',
    'tool-document':'文档处理', 'tool-present':'成果交付', 'tool-cordis':'运行时检查',
    'tool-bash-persistent':'持久 Bash 终端','tool-pwsh-persistent':'持久 PowerShell 终端',
    'tool-str-replace-editor':'文本编辑器','tool-terminal':'终端工具','terminal-panel':'终端面板',
    'tool-schedule':'计划任务','tool-lsp':'语言服务','experimental-tool-worktree':'工作树管理',
    'tool-workspace-dependencies':'工作区依赖','experimental-browser-use-stagehand-native':'实验性浏览器工具',
  },
  control: {
    authorization:'授权服务', credentials:'本地凭据服务', sandbox:'本地沙箱',
    'sandbox-policy':'沙箱策略', 'bash-sandbox':'Bash 隔离', 'pwsh-sandbox':'PowerShell 隔离',
    'fs-sandbox':'文件系统隔离', 'fs-observation-policy':'文件访问策略', approval:'操作审批',
    'exec-host-policy':'执行主机策略',
    permission:'权限预设', 'remote-access':'远程访问控制', 'deepseek-auth':'DeepSeek 身份验证',
  },
  session: {
    session:'会话事件', 'session-log-deepseek':'会话日志投递', 'session-title':'会话标题',
    'session-persistence-jsonl':'会话持久化', 'session-data-persisted':'持久化数据服务',
    'attachment-local':'本地附件', 'session-query-sqlite':'会话查询', 'session-search-sqlite':'会话搜索',
    'session-projection':'会话视图', 'session-projection-cache':'会话视图缓存', storage:'存储服务',
    'storage-json':'JSON 存储', 'storage-domain':'存储域', 'session-checkpoint-policy':'会话检查点',
    'spill-local':'大结果本地存储', 'spill-policy':'大结果存储策略', 'session-environment':'会话环境',
    'tool-session-control':'会话控制工具','tool-session-list':'会话列表工具','tool-session-query':'会话追踪工具',
  },
  system: {
    'plugin-manager':'插件管理', timer:'定时器', hmr:'模块热更新', typert:'类型注册表',
    'typert-loader':'类型加载器', 'typert-gateway':'接口网关', 'plugin-package-inventory-deepseek':'插件包清单',
    'config-editor':'配置编辑器', settings:'偏好设置', 'deepseek-account':'DeepSeek 账号',
    'working-directory':'工作目录', otel:'遥测服务', 'session-telemetry-otel':'会话遥测',
    subprocess:'子进程', 'cli-account':'命令行账号', 'shell-env':'终端环境',
    'plugin-market':'插件市场',
  },
}

export const plugins: Plugin[] = base.entries.map((entry,index) => {
  const group = (Object.keys(groups) as Group[]).find(g => names[g][entry.id]) ?? 'system'
  return { ...entry, name: names[group][entry.id] ?? entry.id, group, extension:index>=base.baseCount }
})
export const byPlugin = new Map(plugins.map(p => [p.id, p]))
export function runtimePlugin(item: RuntimePlugin): Plugin {
  const matches = plugins.filter(p => p.module === item.module)
  const ref = matches.find(p => p.id === item.id || item.id.endsWith(':' + p.id)) ?? (matches.length === 1 ? matches[0] : undefined)
  return {
    id: item.id, module: item.module, name: ref?.name ?? item.module.split('/').pop() ?? item.id,
    group: ref?.group ?? 'system', path: ref?.path, inject: ref?.inject, runtime: item, reference: ref?.id,
  }
}

// These are reference associations with the stock profile, never an assertion
// that a particular Fiber handled a call in a customized installation.
const labels = new Map(Object.entries({
  im_history:'读取聊天记录', im_members:'查看聊天成员', im_read:'读取消息', im_read_file:'读取消息文件',
  im_read_image:'读取消息图片', im_reply:'回复消息', im_send:'发送即时消息', im_send_file:'发送文件',
  session_send_message:'发送会话消息', plugin_manager:'管理插件', plugin_market:'浏览插件市场',
  list_mcp_resource_templates:'列出 MCP 模板', list_mcp_resources:'列出 MCP 资源', read_mcp_resource:'读取 MCP 资源',
  stagehand_act:'操作浏览器', stagehand_extract:'提取网页内容', stagehand_navigate:'打开网页',
  stagehand_observe:'观察网页', stagehand_screenshot:'截取网页', stagehand_tabs:'管理浏览器标签',
  ask_user_question:'向用户提问', run_code:'运行程序', exit_plan_mode:'结束计划模式',
  bash:'执行 Bash', pwsh:'执行 PowerShell', document_convert:'转换文档', document_recalculate:'重新计算文档',
  document_render:'渲染文档', present:'交付成果', cordis_inspect:'检查运行时', str_replace_editor:'编辑文本',
  apply_patch:'应用补丁', read:'读取文件', write:'写入文件', edit:'编辑文件', read_image:'读取图片',
  grep:'检索内容', glob:'查找文件', change_host:'切换执行主机', list_host:'列出执行主机',
  terminal_close:'关闭终端', terminal_list:'列出终端', terminal_open:'打开终端', terminal_read:'读取终端',
  terminal_send:'发送终端输入', terminal_signal:'发送终端信号', user_terminal_list:'查看用户终端列表',
  user_terminal_read:'读取用户终端', create_goal:'新建目标', get_goal:'查看目标', update_goal:'更新目标',
  schedule_create:'新建计划任务', schedule_edit:'编辑计划任务', schedule_list:'列出计划任务', schedule_view:'查看计划任务',
  lsp:'查询语言服务', skill:'使用技能', list_session:'列出会话', list_workspace:'列出工作区',
  session_event_read:'读取会话事件', session_event_search:'检索会话事件', session_event_trace:'追踪会话事件',
  session_search:'检索会话', session_trace:'追踪会话', subagent_oar:'调用实验助手', list_subagent_models:'查看助手模型',
  subagent:'委派子任务', subagent_fork:'分叉子任务', interrupt_agent:'中断助手', list_agents:'列出助手',
  send_message:'发送消息', wait_agent:'等待助手', job_kill:'停止后台任务', job_list:'列出后台任务', job_output:'查看任务输出',
  team_task_create:'创建团队任务', team_task_get:'查看团队任务', team_task_list:'列出团队任务', team_task_update:'更新团队任务',
  todo_write:'更新待办', enter_worktree:'进入工作树', exit_worktree:'退出工作树',
  load_workspace_dependencies:'加载工作区依赖', web_search:'检索网页', web_fetch:'读取网页', working_directory:'读取工作目录',
}))
const tools = [...base.tools, {name:'subagent_fork',plugin:'tool-subagent-fork'},
  {name:'working_directory',plugin:'working-directory'}]
export function toolInfo(name: string): [string, string] {
  return [tools.find(t=>t.name===name)?.plugin ?? 'tools', labels.get(name) ?? (name || '工具调用')]
}
export const knownTools = (id:string) => tools.filter(t=>t.plugin===id)
  .map(({name}) => ({ name, label:labels.get(name) ?? name }))

export const events: Record<string, [string, string]> = {
  'action-cards/decision':['操作卡片决定',''], 'agent-preset/selected':['选择智能体预设','agent-preset-registry'],
  'agent/inbox/spliced':['收件箱变动','agent'], 'approval/policy':['审批策略','approval'],
  'model/selection':['切换模型','llm'], 'permission/preset':['权限预设变更','permission'],
  'compaction/prune':['裁剪工具结果','tool-result-pruner'], 'compaction/summary':['生成上下文摘要','compaction-basic'],
  'deliverables/presented':['交付成果','tool-present'], 'developer/message':['开发者上下文','session'],
  'environment/change':['环境变更','session-environment'], 'feedback/message-delete':['移除反馈','command-feedback'],
  'feedback/message-put':['更新反馈','command-feedback'], 'feedback/record':['记录反馈','command-feedback'],
  'goal/change':['调整目标','goal'], 'image/offload':['图像卸载','image-offload'],
  'plan/mode':['计划模式变更','plan-mode'], 'sandbox/mode':['调整沙箱','sandbox-policy'],
  'schedule/change':['更新计划任务','tool-schedule'], 'session-log-deepseek/delivery-accepted':['会话投递确认','session-log-deepseek'],
  'session/end-seed':['继承历史结束','session'], 'session/title':['更新会话标题','session-title'],
  'session/title-llm-request':['标题模型请求','session-title-llm'], 'subagent/model-selection-policy':['子智能体模型策略','subagent'],
  'system/message':['系统提示词更新','system-prompt'], 'team/member':['团队成员变动','agent-team'],
  'team/message/delivered':['团队消息送达','agent-team'], 'team/message/queued':['团队消息入队','agent-team'],
  'team/mode':['切换团队模式','agent-team'], 'team/task':['团队任务更新','agent-team'], 'todo/write':['更新待办','tool-todo'],
  'tool-workflow/agent-end':['工作流助手结束',''], 'tool-workflow/agent-start':['工作流助手启动',''],
  'tool-workflow/run-end':['工具工作流结束',''], 'tool-workflow/run-start':['工具工作流启动',''],
  'web/deepseek-search-llm-request':['搜索模型请求','web-search-deepseek'],
  'working-directory/change':['更改工作目录','working-directory'], 'workspace-root/change':['工作区根目录变更',''],
  'workspace/changes':['工作区变更',''],
}

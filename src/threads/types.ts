export const roles = { viewer: '조회자', reviewer: '검토자', admin: '관리자', owner: '소유자' }
export type Role = keyof typeof roles
export interface Membership { role: Role; account_id: string }
export interface Member { user_id: string; role: Role }
export interface Account {
  id: string
  username: string | null
  connection_status: 'disconnected' | 'connected' | 'expiring' | 'expired' | 'permission_missing'
  scopes: string[]
  expires_at: string | null
  verified_at: string | null
  last_error: string | null
  created_at: string
  runtime_role: string
}

export interface Settings {
  mode: 'semi_auto' | 'auto'
  search_interval_minutes: number
  search_limit: number
  max_analyses_per_run: number
  daily_analysis_limit: number
  daily_publish_limit: number
  automation_enabled: boolean
  generation: number
  active_prompt_id: string | null
  next_run_at: string | null
  paused_reason: string | null
}

export interface Automation extends Settings {
  status: 'stopped' | 'running' | 'paused' | 'error'
  worker_enabled: boolean
  publish_enabled: boolean
  auto_publish_enabled: boolean
  last_error: string | null
}

export interface Dashboard {
  days: number
  statistics: Record<'searched' | 'discovered' | 'analyzed' | 'candidates' | 'published' | 'failed' | 'review_pending' | 'pending' | 'uncertain', number>
  usage_today: { analyses: number; publications: number }
  account: Account
  settings: Settings
}

interface Entry { id: string; created_at: string }
export interface Keyword extends Entry { keyword: string; enabled: boolean; last_searched_at: string | null }
export interface Post extends Entry {
  remote_id: string
  author: string
  body: string
  permalink: string | null
  posted_at: string | null
  keywords: string[]
  retention_until: string
}

export interface Assessment {
  decision: 'candidate' | 'review' | 'skip'
  summary: string
  reason: string
  facts: string[]
  missing_info: string[]
}

export interface Analysis extends Entry, Assessment {
  post_id: string
  model: string
  prompt_version: string
  input_tokens: number | null
  output_tokens: number | null
  elapsed_ms: number | null
}

export interface Draft extends Entry {
  post_id: string
  analysis_id: string
  revision: number
  body: string
  status: 'unreviewed' | 'approved' | 'rejected' | 'superseded' | 'queued' | 'published' | 'uncertain'
  approved_by: string | null
  approved_at: string | null
}

export interface Publication extends Entry {
  post_id: string
  draft_id: string
  status: 'reserved' | 'creating' | 'publishing' | 'published' | 'failed' | 'uncertain'
  container_id: string | null
  reply_id: string | null
  permalink: string | null
  error_code: string | null
  published_at: string | null
}

export interface Job extends Entry {
  kind: 'search' | 'analyze' | 'regenerate' | 'publish'
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled' | 'uncertain'
  attempts: number
  due_at: string
  post_id: string | null
  draft_id: string | null
  keyword: string | null
  actor: string | null
  generation: number | null
  error_code: string | null
  finished_at: string | null
}

export interface Accepted { job_id: string; job_type: Job['kind']; status: 'queued' }
export interface Run extends Entry { keyword: string; found: number; inserted: number; queued: number }
export interface Log extends Entry { event: string; actor: string | null; target: string | null; code: string | null }
export interface Prompt extends Entry { instructions: string; tone: string; created_by: string }
export interface Preview { analysis: Assessment & { comment: string }; elapsed_ms: number; published: false }
export interface Page<T> { items: T[]; next_offset: number | null }
export interface Collections {
  posts: Post
  analyses: Analysis
  drafts: Draft
  publications: Publication
  jobs: Job
  runs: Run
  logs: Log
  prompts: Prompt
}

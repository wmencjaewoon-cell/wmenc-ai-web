export type SearchMode = 'auto' | 'on' | 'off'

export interface ChatOptions {
  web_search: SearchMode
  image_search: SearchMode
  product_search: SearchMode
}

export interface HomeChoice {
  id: string
  name: string
  is_default: boolean
}

export type ChatSearchLocation = { home_id: string } | { location:
  | { source: 'selected_region'; address: string; radius_m?: number }
  | { source: 'current'; latitude: number; longitude: number; consent: true }
}

export interface SearchLocationChoice {
  label: string
  payload: ChatSearchLocation
  representativeRegion?: string
}

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface ClarificationSelection {
  question_id: string
  option_id: string
}

export interface Clarification {
  id: string
  question: string
  options: { id: string; value: string; label: string }[]
  photo_requested?: boolean
  archived?: true
}

export interface ApiErrorDetail {
  code: string
  message: string
  status?: number
  validationCodes?: string[]
}

export interface Source {
  id: number
  title: string
  content: string
  url: string
  engine?: string | null
  publishedDate?: string | null
}

export interface SearchImage {
  id: number
  title: string | null
  image_url: string
  thumbnail_url: string | null
  source_url: string | null
  source_domain: string | null
  description: string | null
  origin?: 'search_result' | 'reviewed_guide'
  content_verification?: 'not_checked' | 'reviewed'
}

export type ProductLinkStatus = 'verified' | 'search_result_only' | 'access_restricted' | 'removed_or_discontinued' | 'unverified' | 'official_search'
export type ProductImageStatus = 'merchant_official' | 'manufacturer_official' | 'matched_search' | 'reference' | 'unverified'

export interface Product {
  id: number
  title: string
  brand: string | null
  material?: string | null
  merchant: string
  merchant_id?: string | null
  product_url: string | null
  listing_number?: string | null
  link_status?: ProductLinkStatus
  link_evidence?: {
    reason: string
    scope: 'core_server'
    http_status: number | null
    robots_http_status: number | null
    checked_at: string | null
  } | null
  fallback_search_url?: string | null
  image_url: string | null
  image_status?: ProductImageStatus
  image_evidence?: {
    source_url: string
    match_basis: 'product_page_metadata' | 'indexed_listing' | 'same_product_url' | 'same_listing_id' | 'official_brand_model'
    engine: string | null
    checked_at: string | null
  } | null
  price: number | null
  currency: string | null
  price_basis: 'search_snippet' | 'provider_metadata' | null
  description: string | null
  specifications?: Record<string, string> | null
  specification_match: 'not_requested' | 'matched_in_search_metadata' | 'unconfirmed'
  availability: string | null
  source_url: string
  engine?: string | null
  retrieved_at?: string
  metadata_source_url?: string | null
  metadata_checked_at?: string | null
  verification_status: 'search_result_only' | 'sale_page_verified'
  link_type: 'product_page' | 'search_page' | 'comparison_page'
}

export type SearchKind = 'web' | 'images' | 'products'
export type SearchStatus = 'skipped' | 'disabled' | 'blocked' | 'no_query' | 'success' |
  'partial' | 'no_results' | 'unavailable' | 'timeout' | 'error'

export interface SearchResponse<Result> {
  query: string
  status: SearchStatus
  results: Result[]
  failed_engines: string[]
}

export interface MerchantSearchLink {
  merchant_id: string
  merchant: string
  url: string
  link_type: 'search_page'
  link_status?: 'official_search'
  product_id?: number | null
  product_title?: string | null
}

export interface ProductSearchAttempt {
  query: string
  merchant_id?: string | null
  scope?: string | null
  status: SearchStatus
  provider_candidates: number
  indexed_detail_pages?: number
  results: number
  detail_pages: number
  engines?: string[]
  engine_hits?: Record<string, number>
  exclusions?: Record<string, number>
  elapsed_ms?: number | null
  failed_engines?: string[]
  engine_failures?: ChatDiagnostics['engine_failures']
  error_code?: string | null
}

export interface ProductSearchResponse extends SearchResponse<Product> {
  merchant_search_links?: MerchantSearchLink[]
  attempts?: ProductSearchAttempt[]
  metadata_checks?: Record<string, number>
  image_checks?: Record<string, number>
  cached?: boolean
}

export type SearchResult =
  | { kind: 'web'; response: SearchResponse<Source> }
  | { kind: 'images'; response: SearchResponse<SearchImage> }
  | { kind: 'products'; response: ProductSearchResponse }

export type Risk = 'low' | 'medium' | 'high' | 'unknown'
export type Difficulty = 'easy' | 'moderate' | 'hard' | 'unknown'
export type Phase = 'prepare' | 'compatibility' | 'remove' | 'repair' | 'verify'
export type RepairAction = 'self_repair' | 'needs_more_info' | 'complex'
export type SpecialistAction = RepairAction | 'expert_required' | 'emergency'
export type ManualStatus = 'not_requested' | 'validated' | 'reviewed_guide' | 'unavailable'

export interface RepairItem {
  id: string | null
  name: string
  image_ids: number[]
  product_ids: number[]
  purchase_condition?: string | null
}

export interface RepairResult {
  issue_area: string
  problem_summary: string
  observations: string[]
  possible_causes: { name: string; reason: string; confirming_sign: string | null; unverified: string }[]
  cause_certainty?: 'unknown' | 'possible'
  risk_level: Risk
  difficulty: Difficulty
  recommended_action: RepairAction
  analysis_status: 'complete' | 'limited' | 'unavailable'
  procedure_status?: 'reviewed' | 'validated' | 'validation_failed' | null
  applicability?: string[]
  validation_failure_codes?: string[]
  hazards: string[]
  safe_checks: string[]
  tools: RepairItem[]
  parts: RepairItem[]
  repair_steps: {
    step_id: string
    phase: Phase
    title: string
    description: string
    precautions: string
    completion_check: string
    source_ids: number[]
    image_ids: number[]
  }[]
  clarification: Clarification | null
  professional_checks: string[]
  service_search?: string[]
  likely_parts: RepairItem[]
  repair_overview: string[]
  stop_conditions: string[]
  sources: { id: number; title: string; url: string }[]
  limitations: string[]
}

export interface ChatResult {
  model: string
  done_reason: string | null
  completion_status?: 'complete' | 'incomplete'
  answer: string
  display_answer?: string | null
  repair_result: RepairResult | null
  search_used: boolean
  search_status: SearchStatus
  search_query: string | null
  sources: Source[]
  image_search_used: boolean
  image_search_status: SearchStatus
  image_queries: string[]
  images: SearchImage[]
  image_groups: { title: string; related_step_id: string | null; image_ids: number[] }[]
  product_search_used: boolean
  product_search_status: SearchStatus
  product_queries: string[]
  products: Product[]
  product_groups: { name: string; product_ids: number[]; compatibility_note: string }[]
  merchant_search_links?: MerchantSearchLink[]
  product_price_order?: boolean
  product_attempts?: ProductSearchAttempt[]
  product_metadata_checks?: Record<string, number>
  product_image_checks?: Record<string, number>
  tools?: ToolResults | null
  diagnostics?: ChatDiagnostics | null
}

export interface ChatResponse extends ChatResult {
  repair_context_token?: string | null
}

export interface NewsResult {
  status: 'requested_date' | 'latest_available' | 'recent' | 'unavailable'
  requested_date: string | null
  articles: {
    source_id: number | null
    title: string
    summary: string
    publisher: string
    url: string
    published_at: string | null
    publication_date: string | null
    edition_date: string | null
    event_date: string | null
    category?: string | null
    evidence_basis?: 'public_article' | 'publisher_metadata' | 'publisher_feed' | 'search_excerpt'
  }[]
  failed_engines: string[]
  requested_start_date?: string | null
  requested_end_date?: string | null
  searched_start_date?: string | null
  searched_end_date?: string | null
  period_expanded?: boolean
  results_limited?: boolean
  notice?: string | null
}

export interface WeatherSource {
  service: 'observation' | 'ultra_short' | 'short' | 'mid'
  issued_at: string
  url: string
  area?: string | null
}

export interface WeatherHour {
  valid_at: string
  temperature_c: number | null
  precipitation_probability_percent: number | null
  sky: string | null
  precipitation: string | null
  precipitation_amount?: string | null
  source?: WeatherSource | null
}

export interface WeatherPeriod {
  period: 'am' | 'pm' | 'day'
  conditions: string | null
  precipitation_probability_percent: number | null
}

export interface DailyForecast {
  date: string
  weekday: string
  minimum_c: number | null
  maximum_c: number | null
  minimum_source: WeatherSource | null
  maximum_source: WeatherSource | null
  period_source: WeatherSource | null
  precipitation_probability_percent: number | null
  precipitation_probability_basis: 'day' | 'period_max' | 'hourly_max' | null
  periods: WeatherPeriod[]
  hourly: WeatherHour[]
  hourly_periods: WeatherPeriod[]
}

export interface WeatherResult {
  status: 'success' | 'partial' | 'unconfigured' | 'location_required' | 'unavailable'
  area: string | null
  location_source?: 'selected_region' | 'current' | 'home' | 'representative_region' | 'work_site' | null
  source_url: string
  observation: {
    observed_at: string
    temperature_c: number | null
    humidity_percent: number | null
    precipitation: string | null
    wind_speed_mps?: number | null
    precipitation_mm_1h?: number | null
    source?: WeatherSource | null
  } | null
  forecast_issued_at: string | null
  temperature_range_issued_at: string | null
  forecast_date: string | null
  minimum_c: number | null
  maximum_c: number | null
  forecasts: WeatherHour[]
  errors: string[]
  requested_start_date?: string | null
  requested_end_date?: string | null
  requested_forecast_at?: string | null
  daily_forecasts?: DailyForecast[] | null
  missing_dates?: string[]
  outlook?: { text: string; source: WeatherSource } | null
  issues?: { code: string }[]
}

export interface NearbyResult {
  status: 'success' | 'partial' | 'no_results' | 'unconfigured' | 'location_required' | 'unsupported_query' | 'unavailable'
  location_source: 'home' | 'selected_region' | 'work_site' | 'current' | null
  area: string | null
  radius_m: number | null
  requested_radius_m?: number | null
  radius_source?: 'request' | 'location' | 'account' | 'default' | null
  queries: string[]
  places: LocalBusiness[]
  errors: string[]
  kind?: 'retail' | 'product_store' | 'repair_service' | null
  notice?: string | null
  radius_expansion_suggested?: boolean
}

export interface LocalBusiness {
  name: string
  category: string
  store_type?: string | null
  distance_m: number
  address: string
  phone: string | null
  latitude: number
  longitude: number
  place_url: string | null
}

export interface CalculationResult {
  operation: string
  status: 'success' | 'invalid' | 'limit_exceeded'
  answer: string
  values: Record<string, string | number>
  error_code: string | null
}

export interface ToolResults {
  news?: NewsResult | null
  weather?: WeatherResult | null
  nearby?: NearbyResult | null
  calculations?: CalculationResult[]
  runs?: ToolRun[]
  section_order?: ('repair' | 'nearby')[]
}

interface ToolRun {
  name: string
  status: string
  elapsed_ms: number
}

export interface ChatDiagnostics {
  elapsed_ms: number
  model_calls: number
  model_elapsed_ms: number
  tools: ToolRun[]
  engine_failures: { engine: string; reason: string; suspended: boolean; http_status: number | null }[]
}

export type ChatEvent =
  | { type: 'delta'; content: string }
  | ({ type: 'done' } & ChatResponse)
  | { type: 'error'; error: ApiErrorDetail }

export interface AnalysisRequest {
  description: string
  categories?: string[]
  symptoms?: string[]
  include_images: boolean
  clarification_answer?: ClarificationSelection
}

export interface SpecialistReport {
  issue_area: string
  problem_summary: string
  observations: string[]
  possible_causes: string[]
  hazards: string[]
  safety_uncertain: boolean
  risk_level: Risk
  recommended_action: SpecialistAction
  repairability: 'repair_possible' | 'replacement_possible' | 'unknown'
  reason: string
  follow_up_questions: string[]
  limitations: string[]
  stop_conditions: string[]
  safe_checks: string[]
  professional_checks: string[]
  likely_parts: string[]
  professional_tools: string[]
  repair_overview: string[]
  purchase_search: { item: string; store_types: string[] }[]
  service_search: string[]
  guide_key: string | null
}

export interface RepairImage {
  id: number
  kind: 'tool' | 'part' | 'target' | 'repair_step' | 'before_after'
  image_url: string
  source_url: string
  description: string
  related_step_ids: string[]
  verification_status: 'reviewed' | 'metadata_matched'
}

export interface ModelAttempt {
  stage: string
  attempt: number
  num_ctx: number
  num_predict: number
  elapsed_seconds: number
  input_tokens: number | null
  output_tokens: number | null
  done_reason: string | null
  error_code: string | null
}

export interface AnalysisResult {
  test_id?: string
  mode: 'web_test'
  status: 'completed' | 'needs_more_info' | 'limited' | 'emergency' | 'failed'
  elapsed_seconds: number
  report: SpecialistReport | null
  clarification: Clarification | null
  presentation?: { difficulty: Difficulty; manual_status: ManualStatus }
  diagnostics?: {
    model: string
    model_assessment: string | null
    diagnosis_type: string
    difficulty: Difficulty
    manual_status: ManualStatus
    guide_id: string | null
    attempts: ModelAttempt[]
    validation_failure_codes: string[]
    target_ids: string[]
    input_tokens: number | null
    output_tokens: number | null
  }
  error: ApiErrorDetail | null
  steps: { step_id: string; phase: Phase; target_id: string | null; title: string; detail: string; image_ids: number[] }[]
  tools: RepairItem[]
  parts: RepairItem[]
  images: RepairImage[]
  searches: { query: string; result_count: number; linked_count: number; status: string }[]
}

export interface UserContext {
  user_id: string
  display_name: string | null
  role: 'user' | 'admin' | null
  representative_region: { region_name: string | null; verified: boolean | null } | null
  radius_m: number | null
}

export interface NearbyPlace {
  id: string | null
  name: string
  distance_m: number
  category: string
  address: string
  phone: string | null
  kind: 'supplies' | 'service'
  features: string[]
  matched_items: string[]
  matched_queries: string[]
  intro: string | null
  verified: boolean | null
  accepts_inquiries: boolean | null
  place_url: string | null
}

export interface NearbyResponse {
  internal: NearbyPlace[]
  external: NearbyPlace[]
  warning: string | null
}

package httpapi

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"climbing-bff/internal/config"
	"climbing-bff/internal/feed"
	"climbing-bff/internal/link"
	"climbing-bff/internal/llm"
	"climbing-bff/internal/search"
)

type Server struct {
	cfg      config.Config
	provider search.Provider
	link     *link.Extractor
	feed     *feed.Service
	llm      *llm.Proxy

	mu        sync.Mutex
	searchMem map[string]cachedSearch
	usage     map[string]*deviceUsage
}

type cachedSearch struct {
	results   []search.Result
	provider  string
	expiresAt time.Time
}

type deviceUsage struct {
	day   string
	count int
	cost  float64
}

func New(cfg config.Config) *Server {
	var provider search.Provider
	switch cfg.SearchProvider {
	case "mock":
		provider = &search.MockProvider{}
	default:
		provider = search.NewBochaProvider(cfg.SearchBaseURL, cfg.SearchAPIKey, cfg.SearchTimeout)
	}
	return &Server{
		cfg:       cfg,
		provider:  provider,
		link:      link.NewExtractor(cfg.LinkTimeout),
		feed:      feed.NewService(8*time.Second, cfg.FeedCacheTTL),
		llm:       llm.NewProxy(cfg.LLMBaseURL, cfg.LLMAPIKey, cfg.LLMModel, cfg.LLMTimeout),
		searchMem: map[string]cachedSearch{},
		usage:     map[string]*deviceUsage{},
	}
}

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/api/health", s.handleHealth)
	mux.HandleFunc("/api/search", s.handleSearch)
	mux.HandleFunc("/api/link/extract", s.handleLinkExtract)
	mux.HandleFunc("/api/feed/v2-videos", s.handleFeed)
	mux.HandleFunc("/api/llm/chat", s.handleLLMChat)
	return s.cors(mux)
}

func (s *Server) cors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		allowed := "*"
		if !s.originAllowed(origin) {
			allowed = ""
		} else if len(s.cfg.CORSOrigins) > 0 && s.cfg.CORSOrigins[0] != "*" {
			allowed = origin
		}
		if allowed != "" {
			w.Header().Set("Access-Control-Allow-Origin", allowed)
			w.Header().Set("Vary", "Origin")
		}
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, X-Device-Id, Authorization")
		w.Header().Set("Access-Control-Max-Age", "600")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) originAllowed(origin string) bool {
	if len(s.cfg.CORSOrigins) == 0 {
		return false
	}
	for _, item := range s.cfg.CORSOrigins {
		if item == "*" || strings.EqualFold(item, origin) {
			return true
		}
	}
	return false
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func writeError(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, map[string]any{
		"ok":      false,
		"error":   code,
		"message": message,
	})
}

func requestID(prefix string) string {
	buf := make([]byte, 6)
	if _, err := rand.Read(buf); err != nil {
		return prefix + "_" + time.Now().Format("150405")
	}
	return prefix + "_" + hex.EncodeToString(buf)
}

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeError(w, http.StatusMethodNotAllowed, "method_not_allowed", "只支持 GET")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":               true,
		"searchProvider":   s.provider.Name(),
		"llmConfigured":    strings.TrimSpace(s.cfg.LLMAPIKey) != "",
		"searchConfigured": strings.TrimSpace(s.cfg.SearchAPIKey) != "" || s.cfg.SearchProvider == "mock",
		"time":             time.Now().UTC().Format(time.RFC3339),
	})
}

type searchRequest struct {
	SkillID    string `json:"skillId"`
	Purpose    string `json:"purpose"`
	Query      string `json:"query"`
	Freshness  string `json:"freshness"`
	MaxResults int    `json:"maxResults"`
}

func allowedSearchSkill(skillID string) bool {
	return skillID == "climbing_qa" || skillID == "general_qa" || skillID == "training_requirement"
}

func (s *Server) handleSearch(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method_not_allowed", "只支持 POST")
		return
	}
	var req searchRequest
	if err := json.NewDecoder(io.LimitReader(r.Body, 64<<10)).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_request", "请求体不合法")
		return
	}
	req.Query = strings.TrimSpace(req.Query)
	if req.Query == "" {
		writeError(w, http.StatusBadRequest, "invalid_query", "搜索关键词不能为空")
		return
	}
	if utf8.RuneCountInString(req.Query) > 200 {
		writeError(w, http.StatusBadRequest, "invalid_query", "搜索关键词过长")
		return
	}
	if !allowedSearchSkill(req.SkillID) {
		writeError(w, http.StatusForbidden, "search_not_allowed", "当前技能不允许联网搜索")
		return
	}
	if req.MaxResults <= 0 || req.MaxResults > 5 {
		req.MaxResults = 5
	}
	freshness := req.Freshness
	switch freshness {
	case "", "day", "week", "month", "year":
	default:
		freshness = ""
	}

	cacheKey := req.SkillID + "|" + freshness + "|" + req.Query
	now := time.Now()
	s.mu.Lock()
	if cached, ok := s.searchMem[cacheKey]; ok && now.Before(cached.expiresAt) {
		s.mu.Unlock()
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":        true,
			"requestId": requestID("srch"),
			"provider":  cached.provider,
			"cached":    true,
			"costRmb":   0,
			"results":   cached.results,
		})
		return
	}
	device := strings.TrimSpace(r.Header.Get("X-Device-Id"))
	if device == "" {
		device = "anonymous"
	}
	day := now.Format("2006-01-02")
	state := s.usage[device]
	if state == nil || state.day != day {
		state = &deviceUsage{day: day}
		s.usage[device] = state
	}
	if s.cfg.MaxSearchPerDay > 0 && state.count >= s.cfg.MaxSearchPerDay {
		s.mu.Unlock()
		writeError(w, http.StatusTooManyRequests, "rate_limited", "今日搜索次数已达上限")
		return
	}
	if s.cfg.DailySearchBudgetRmb > 0 && state.cost+s.cfg.SearchCostPerCallRmb > s.cfg.DailySearchBudgetRmb {
		s.mu.Unlock()
		writeError(w, http.StatusTooManyRequests, "budget_exceeded", "今日搜索预算已用尽")
		return
	}
	s.mu.Unlock()

	ctx, cancel := context.WithTimeout(r.Context(), s.cfg.SearchTimeout+2*time.Second)
	defer cancel()
	results, err := s.provider.Search(ctx, search.Query{
		Query:      req.Query,
		Freshness:  freshness,
		MaxResults: req.MaxResults,
		Language:   "zh",
	})
	if err != nil {
		if errors.Is(err, search.ErrNotConfigured) {
			writeError(w, http.StatusServiceUnavailable, "search_not_configured", "搜索服务未配置 API Key")
			return
		}
		writeError(w, http.StatusBadGateway, "search_unavailable", "搜索服务暂时不可用")
		return
	}
	normalized := make([]search.Result, 0, len(results))
	seen := map[string]bool{}
	for _, item := range results {
		if item.URL == "" || (!strings.HasPrefix(item.URL, "http://") && !strings.HasPrefix(item.URL, "https://")) {
			continue
		}
		if seen[item.URL] {
			continue
		}
		seen[item.URL] = true
		normalized = append(normalized, item)
		if len(normalized) >= req.MaxResults {
			break
		}
	}
	if normalized == nil {
		normalized = []search.Result{}
	}
	cost := s.cfg.SearchCostPerCallRmb
	ttl := 30 * time.Minute
	if freshness == "month" || freshness == "year" || freshness == "" {
		ttl = 6 * time.Hour
	}

	s.mu.Lock()
	s.searchMem[cacheKey] = cachedSearch{results: normalized, provider: s.provider.Name(), expiresAt: now.Add(ttl)}
	if state != nil {
		state.count++
		state.cost += cost
	}
	s.mu.Unlock()

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":        true,
		"requestId": requestID("srch"),
		"provider":  s.provider.Name(),
		"cached":    false,
		"costRmb":   cost,
		"results":   normalized,
	})
}

func (s *Server) handleLinkExtract(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method_not_allowed", "只支持 POST")
		return
	}
	var req struct {
		URL string `json:"url"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 16<<10)).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_request", "请求体不合法")
		return
	}
	req.URL = strings.TrimSpace(req.URL)
	if req.URL == "" {
		writeError(w, http.StatusBadRequest, "invalid_url", "链接不能为空")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), s.cfg.LinkTimeout+2*time.Second)
	defer cancel()
	result := s.link.Extract(ctx, req.URL)
	writeJSON(w, http.StatusOK, result)
}

func (s *Server) handleFeed(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeError(w, http.StatusMethodNotAllowed, "method_not_allowed", "只支持 GET")
		return
	}
	date := strings.TrimSpace(r.URL.Query().Get("date"))
	if date == "" {
		date = time.Now().Format("2006-01-02")
	}
	if len(date) != 10 {
		writeError(w, http.StatusBadRequest, "invalid_date", "日期格式应为 YYYY-MM-DD")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
	defer cancel()
	writeJSON(w, http.StatusOK, s.feed.Get(ctx, date))
}

func (s *Server) handleLLMChat(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method_not_allowed", "只支持 POST")
		return
	}
	body, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_request", "读取请求失败")
		return
	}
	status, data, err := s.llm.Chat(r.Context(), body)
	if err != nil {
		if errors.Is(err, llm.ErrNotConfigured) {
			writeError(w, http.StatusServiceUnavailable, "llm_not_configured", "模型服务未配置 API Key")
			return
		}
		writeError(w, http.StatusBadGateway, "llm_unavailable", "模型服务请求失败")
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_, _ = w.Write(data)
}

package search

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"
)

var (
	ErrNotConfigured = errors.New("search_not_configured")
	ErrUnavailable   = errors.New("search_unavailable")
)

type Query struct {
	Query      string `json:"query"`
	Freshness  string `json:"freshness,omitempty"`
	MaxResults int    `json:"maxResults,omitempty"`
	Language   string `json:"language,omitempty"`
}

type Result struct {
	Title       string  `json:"title"`
	URL         string  `json:"url"`
	Snippet     string  `json:"snippet"`
	Source      string  `json:"source"`
	PublishedAt string  `json:"publishedAt,omitempty"`
	Score       float64 `json:"score,omitempty"`
}

type Provider interface {
	Name() string
	Search(ctx context.Context, query Query) ([]Result, error)
}

type BochaProvider struct {
	baseURL string
	apiKey  string
	client  *http.Client
}

func NewBochaProvider(baseURL, apiKey string, timeout time.Duration) *BochaProvider {
	return &BochaProvider{
		baseURL: baseURL,
		apiKey:  apiKey,
		client:  &http.Client{Timeout: timeout},
	}
}

func (p *BochaProvider) Name() string { return "bocha" }

func bochaFreshness(value string) string {
	switch value {
	case "day":
		return "oneDay"
	case "week":
		return "oneWeek"
	case "month":
		return "oneMonth"
	case "year":
		return "oneYear"
	default:
		return "noLimit"
	}
}

type bochaRequest struct {
	Query     string `json:"query"`
	Freshness string `json:"freshness"`
	Summary   bool   `json:"summary"`
	Count     int    `json:"count"`
}

type bochaResponse struct {
	Code int    `json:"code"`
	Msg  string `json:"msg"`
	Data struct {
		WebPages struct {
			Value []struct {
				Name          string  `json:"name"`
				URL           string  `json:"url"`
				DisplayURL    string  `json:"displayUrl"`
				Snippet       string  `json:"snippet"`
				Summary       string  `json:"summary"`
				SiteName      string  `json:"siteName"`
				DatePublished string  `json:"datePublished"`
				DateLastCrawl string  `json:"dateLastCrawled"`
				Score         float64 `json:"score"`
			} `json:"value"`
		} `json:"webPages"`
	} `json:"data"`
}

func normalizeURLHost(rawURL string) string {
	rawURL = strings.TrimSpace(rawURL)
	if rawURL == "" {
		return ""
	}
	if idx := strings.Index(rawURL, "://"); idx >= 0 {
		rawURL = rawURL[idx+3:]
	}
	if idx := strings.IndexByte(rawURL, '/'); idx >= 0 {
		rawURL = rawURL[:idx]
	}
	if idx := strings.IndexByte(rawURL, ':'); idx >= 0 {
		rawURL = rawURL[:idx]
	}
	rawURL = strings.TrimPrefix(rawURL, "www.")
	return strings.ToLower(rawURL)
}

func truncateRunes(value string, max int) string {
	value = strings.TrimSpace(value)
	if utf8.RuneCountInString(value) <= max {
		return value
	}
	runes := []rune(value)
	return string(runes[:max]) + "…"
}

func (p *BochaProvider) Search(ctx context.Context, query Query) ([]Result, error) {
	if strings.TrimSpace(p.apiKey) == "" {
		return nil, ErrNotConfigured
	}
	count := query.MaxResults
	if count <= 0 || count > 10 {
		count = 5
	}
	body, err := json.Marshal(bochaRequest{
		Query:     query.Query,
		Freshness: bochaFreshness(query.Freshness),
		Summary:   true,
		Count:     count,
	})
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, p.baseURL, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+strings.TrimSpace(p.apiKey))

	resp, err := p.client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrUnavailable, err)
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrUnavailable, err)
	}
	if resp.StatusCode >= 400 {
		return nil, fmt.Errorf("%w: bocha HTTP %d", ErrUnavailable, resp.StatusCode)
	}
	var parsed bochaResponse
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return nil, fmt.Errorf("%w: invalid bocha response", ErrUnavailable)
	}
	if parsed.Code != 0 && parsed.Code != 200 {
		return nil, fmt.Errorf("%w: bocha %d %s", ErrUnavailable, parsed.Code, parsed.Msg)
	}
	results := make([]Result, 0, len(parsed.Data.WebPages.Value))
	for _, item := range parsed.Data.WebPages.Value {
		url := strings.TrimSpace(item.URL)
		if url == "" {
			continue
		}
		snippet := item.Snippet
		if snippet == "" {
			snippet = item.Summary
		}
		source := item.SiteName
		if source == "" {
			source = normalizeURLHost(url)
		}
		published := item.DatePublished
		if published == "" {
			published = item.DateLastCrawl
		}
		results = append(results, Result{
			Title:       truncateRunes(item.Name, 160),
			URL:         url,
			Snippet:     truncateRunes(snippet, 320),
			Source:      source,
			PublishedAt: published,
			Score:       item.Score,
		})
		if len(results) >= count {
			break
		}
	}
	return results, nil
}

// MockProvider 用于测试和无网络环境。
type MockProvider struct {
	Results []Result
}

func (p *MockProvider) Name() string { return "mock" }

func (p *MockProvider) Search(_ context.Context, query Query) ([]Result, error) {
	if len(p.Results) > 0 {
		limit := query.MaxResults
		if limit <= 0 || limit > len(p.Results) {
			limit = len(p.Results)
		}
		return append([]Result(nil), p.Results[:limit]...), nil
	}
	return []Result{
		{
			Title:       "Mock 搜索：" + query.Query,
			URL:         "https://example.com/search?q=" + query.Query,
			Snippet:     "这是 MockSearchProvider 返回的测试摘要。",
			Source:      "example.com",
			PublishedAt: "2026-12-01",
		},
	}, nil
}

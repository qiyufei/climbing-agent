package feed

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

type Item struct {
	ID           string   `json:"id"`
	Title        string   `json:"title"`
	URL          string   `json:"url"`
	Author       string   `json:"author,omitempty"`
	Cover        string   `json:"cover,omitempty"`
	DurationText string   `json:"durationText,omitempty"`
	PublishedAt  string   `json:"publishedAt,omitempty"`
	Description  string   `json:"description,omitempty"`
	Source       string   `json:"source"`
	Tags         []string `json:"tags"`
	IsFallback   bool     `json:"isFallback"`
}

type Response struct {
	OK         bool   `json:"ok"`
	Date       string `json:"date"`
	Items      []Item `json:"items"`
	FetchedAt  string `json:"fetchedAt"`
	IsFallback bool   `json:"isFallback"`
	Message    string `json:"message,omitempty"`
}

type Service struct {
	client *http.Client
	ttl    time.Duration

	mu    sync.RWMutex
	cache map[string]cachedFeed

	cookieMu      sync.Mutex
	cookie        string
	cookieExpires time.Time
}

type cachedFeed struct {
	response Response
	expires  time.Time
}

func NewService(timeout, ttl time.Duration) *Service {
	if timeout <= 0 {
		timeout = 8 * time.Second
	}
	if ttl <= 0 {
		ttl = 30 * time.Minute
	}
	return &Service{
		client: &http.Client{Timeout: timeout},
		ttl:    ttl,
		cache:  map[string]cachedFeed{},
	}
}

func Fallback(date string, reason string) Response {
	queries := []string{"V2 抱石 攀岩 教学", "V2 攀岩 线路", "攀岩 V2 训练 技巧"}
	items := make([]Item, 0, len(queries))
	for i, query := range queries {
		items = append(items, Item{
			ID:          fmt.Sprintf("fallback_%s_%d", date, i),
			Title:       "Bilibili 搜索：" + query,
			URL:         "https://search.bilibili.com/all?keyword=" + url.QueryEscape(query),
			Description: "每日 V2 视频抓取暂不可用，点击打开 Bilibili 搜索公开视频。",
			Source:      "bilibili-search",
			Tags:        []string{"V2", "攀岩", "搜索入口"},
			IsFallback:  true,
		})
	}
	return Response{
		OK:         true,
		Date:       date,
		Items:      items,
		FetchedAt:  time.Now().UTC().Format(time.RFC3339),
		IsFallback: true,
		Message:    reason,
	}
}

var tagRe = regexp.MustCompile(`<[^>]+>`)

func stripTags(value string) string {
	return strings.TrimSpace(tagRe.ReplaceAllString(value, ""))
}

func formatDuration(seconds int) string {
	if seconds <= 0 {
		return ""
	}
	m := seconds / 60
	s := seconds % 60
	return fmt.Sprintf("%d:%02d", m, s)
}

// biliDuration 兼容 Bilibili 搜索接口返回的字符串时长（如 "25:37"）与数字秒数。
type biliDuration string

func (d *biliDuration) UnmarshalJSON(data []byte) error {
	value := strings.TrimSpace(string(data))
	if value == "null" {
		*d = ""
		return nil
	}
	if strings.HasPrefix(value, `"`) {
		unquoted, err := strconv.Unquote(value)
		if err != nil {
			return err
		}
		*d = biliDuration(unquoted)
		return nil
	}
	*d = biliDuration(value)
	return nil
}

func parseDurationText(raw string) string {
	value := strings.TrimSpace(raw)
	if value == "" || value == "0" {
		return ""
	}
	if strings.Contains(value, ":") {
		return value
	}
	if seconds, err := strconv.Atoi(value); err == nil {
		return formatDuration(seconds)
	}
	return value
}

type biliResponse struct {
	Code int    `json:"code"`
	Msg  string `json:"msg"`
	Data struct {
		Result []struct {
			BVID        string       `json:"bvid"`
			Title       string       `json:"title"`
			Author      string       `json:"author"`
			Description string       `json:"description"`
			Pic         string       `json:"pic"`
			Pubdate     int64        `json:"pubdate"`
			Duration    biliDuration `json:"duration"`
		} `json:"result"`
	} `json:"data"`
}

const (
	biliUserAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
	biliReferer   = "https://search.bilibili.com/"
)

// Bilibili 主站视频页容易对部分网络触发 412 风控，官方嵌入播放器页面可直接播放视频。
func bilibiliVideoURL(bvid string) string {
	return fmt.Sprintf("https://player.bilibili.com/player.html?bvid=%s&page=1&high_quality=1&danmaku=0", url.QueryEscape(bvid))
}

func bilibiliSearchURL(keyword string) string {
	// Bilibili 搜索接口不接受空格编码为 "+"，必须使用 %20，否则返回 HTTP 412。
	encoded := strings.ReplaceAll(url.QueryEscape(keyword), "+", "%20")
	return fmt.Sprintf("https://api.bilibili.com/x/web-interface/search/type?search_type=video&keyword=%s&page=1&page_size=10", encoded)
}

// bilibiliCookie 先通过公开接口获取 buvid3/buvid4，再携带 Cookie 请求搜索，
// 否则 Bilibili 很容易返回 HTTP 412（request was banned）。
func (s *Service) bilibiliCookie(ctx context.Context) string {
	s.cookieMu.Lock()
	defer s.cookieMu.Unlock()
	if s.cookie != "" && time.Now().Before(s.cookieExpires) {
		return s.cookie
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://api.bilibili.com/x/frontend/finger/spi", nil)
	if err != nil {
		return ""
	}
	req.Header.Set("User-Agent", biliUserAgent)
	req.Header.Set("Referer", "https://www.bilibili.com/")
	req.Header.Set("Accept", "application/json")
	resp, err := s.client.Do(req)
	if err != nil {
		return ""
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		return ""
	}
	var payload struct {
		Code int `json:"code"`
		Data struct {
			B3 string `json:"b_3"`
			B4 string `json:"b_4"`
		} `json:"data"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&payload); err != nil || payload.Code != 0 {
		return ""
	}
	parts := make([]string, 0, 2)
	if payload.Data.B3 != "" {
		parts = append(parts, "buvid3="+payload.Data.B3)
	}
	if payload.Data.B4 != "" {
		parts = append(parts, "buvid4="+payload.Data.B4)
	}
	if len(parts) == 0 {
		return ""
	}
	s.cookie = strings.Join(parts, "; ")
	s.cookieExpires = time.Now().Add(12 * time.Hour)
	return s.cookie
}

func (s *Service) invalidateBilibiliCookie() {
	s.cookieMu.Lock()
	s.cookie = ""
	s.cookieExpires = time.Time{}
	s.cookieMu.Unlock()
}

func (s *Service) requestBilibiliSearch(ctx context.Context, endpoint, cookie string) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", biliUserAgent)
	req.Header.Set("Referer", biliReferer)
	req.Header.Set("Origin", "https://search.bilibili.com")
	req.Header.Set("Accept", "application/json")
	if cookie != "" {
		req.Header.Set("Cookie", cookie)
	}
	resp, err := s.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		return nil, fmt.Errorf("bilibili HTTP %d", resp.StatusCode)
	}
	return io.ReadAll(io.LimitReader(resp.Body, 2<<20))
}

func (s *Service) fetchBilibili(ctx context.Context) ([]Item, error) {
	endpoint := bilibiliSearchURL("V2 攀岩")
	var parsed biliResponse
	var lastErr error
	for attempt := 0; attempt < 2; attempt++ {
		cookie := s.bilibiliCookie(ctx)
		raw, err := s.requestBilibiliSearch(ctx, endpoint, cookie)
		if err != nil {
			lastErr = err
			if attempt == 0 && strings.Contains(err.Error(), "HTTP 412") {
				s.invalidateBilibiliCookie()
				continue
			}
			return nil, err
		}
		if err := json.Unmarshal(raw, &parsed); err != nil {
			return nil, err
		}
		if parsed.Code == -412 && attempt == 0 {
			s.invalidateBilibiliCookie()
			lastErr = fmt.Errorf("bilibili code %d %s", parsed.Code, parsed.Msg)
			continue
		}
		break
	}
	if parsed.Code == -412 && lastErr != nil {
		return nil, lastErr
	}
	if parsed.Code != 0 || len(parsed.Data.Result) == 0 {
		return nil, fmt.Errorf("bilibili code %d %s", parsed.Code, parsed.Msg)
	}
	items := make([]Item, 0, 5)
	for _, entry := range parsed.Data.Result {
		if strings.TrimSpace(entry.BVID) == "" {
			continue
		}
		title := stripTags(entry.Title)
		desc := stripTags(entry.Description)
		text := strings.ToLower(title + " " + desc)
		if !strings.Contains(text, "v2") && !strings.Contains(text, "攀岩") && !strings.Contains(text, "抱石") {
			continue
		}
		pic := entry.Pic
		if strings.HasPrefix(pic, "//") {
			pic = "https:" + pic
		}
		items = append(items, Item{
			ID:           entry.BVID,
			Title:        title,
			URL:          bilibiliVideoURL(entry.BVID),
			Author:       entry.Author,
			Cover:        pic,
			DurationText: parseDurationText(string(entry.Duration)),
			PublishedAt:  time.Unix(entry.Pubdate, 0).UTC().Format(time.RFC3339),
			Description:  desc,
			Source:       "bilibili",
			Tags:         []string{"V2", "攀岩"},
			IsFallback:   false,
		})
		if len(items) >= 5 {
			break
		}
	}
	if len(items) == 0 {
		return nil, fmt.Errorf("no matching V2 videos")
	}
	return items, nil
}

func (s *Service) Get(ctx context.Context, date string) Response {
	s.mu.RLock()
	if cached, ok := s.cache[date]; ok && time.Now().Before(cached.expires) {
		s.mu.RUnlock()
		return cached.response
	}
	s.mu.RUnlock()

	items, err := s.fetchBilibili(ctx)
	response := Response{
		OK:         true,
		Date:       date,
		FetchedAt:  time.Now().UTC().Format(time.RFC3339),
		IsFallback: false,
	}
	if err != nil {
		response = Fallback(date, "每日 V2 视频抓取暂不可用："+err.Error())
	} else {
		response.Items = items
	}

	// 抓取失败时只短暂缓存兜底结果，避免网络恢复后仍长时间返回兜底。
	cacheTTL := s.ttl
	if response.IsFallback && cacheTTL > 2*time.Minute {
		cacheTTL = 2 * time.Minute
	}
	s.mu.Lock()
	s.cache[date] = cachedFeed{response: response, expires: time.Now().Add(cacheTTL)}
	s.mu.Unlock()
	return response
}

// FilterItems 导出给测试使用，验证 V2/攀岩关键词过滤。
func FilterItems(items []Item) []Item {
	out := make([]Item, 0, len(items))
	for _, item := range items {
		text := strings.ToLower(item.Title + " " + item.Description)
		if strings.Contains(text, "v2") || strings.Contains(text, "攀岩") || strings.Contains(text, "抱石") {
			out = append(out, item)
		}
	}
	return out
}

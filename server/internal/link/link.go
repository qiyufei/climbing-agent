package link

import (
	"context"
	"errors"
	"fmt"
	"html"
	"io"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"
)

type Response struct {
	OK         bool   `json:"ok"`
	URL        string `json:"url"`
	Platform   string `json:"platform,omitempty"`
	Title      string `json:"title,omitempty"`
	Author     string `json:"author,omitempty"`
	Content    string `json:"content,omitempty"`
	Cover      string `json:"cover,omitempty"`
	NeedsPaste bool   `json:"needsPaste"`
	Reason     string `json:"reason,omitempty"`
	Error      string `json:"error,omitempty"`
}

var ErrUnsafeURL = errors.New("unsafe_url")

type Extractor struct {
	client *http.Client
}

func NewExtractor(timeout time.Duration) *Extractor {
	transport := &http.Transport{
		Proxy:                 http.ProxyFromEnvironment,
		DialContext:           safeDialContext,
		ForceAttemptHTTP2:     true,
		MaxIdleConns:          10,
		IdleConnTimeout:       30 * time.Second,
		TLSHandshakeTimeout:   5 * time.Second,
		ResponseHeaderTimeout: timeout,
	}
	return &Extractor{
		client: &http.Client{
			Timeout:   timeout,
			Transport: transport,
			CheckRedirect: func(req *http.Request, via []*http.Request) error {
				if len(via) >= 3 {
					return errors.New("too many redirects")
				}
				return ValidatePublicURL(req.URL)
			},
		},
	}
}

func isPrivateIP(ip net.IP) bool {
	return ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() ||
		ip.IsLinkLocalMulticast() || ip.IsUnspecified() || ip.IsMulticast()
}

func safeDialContext(ctx context.Context, network, addr string) (net.Conn, error) {
	host, port, err := net.SplitHostPort(addr)
	if err != nil {
		return nil, err
	}
	ips, err := net.DefaultResolver.LookupIP(ctx, "ip", host)
	if err != nil {
		return nil, err
	}
	if len(ips) == 0 {
		return nil, fmt.Errorf("no ip for host %s", host)
	}
	var lastErr error
	for _, ip := range ips {
		if isPrivateIP(ip) {
			lastErr = ErrUnsafeURL
			continue
		}
		conn, err := (&net.Dialer{Timeout: 5 * time.Second}).DialContext(ctx, network, net.JoinHostPort(ip.String(), port))
		if err == nil {
			return conn, nil
		}
		lastErr = err
	}
	if lastErr == nil {
		lastErr = ErrUnsafeURL
	}
	return nil, lastErr
}

func ValidatePublicURL(parsed *url.URL) error {
	if parsed == nil {
		return ErrUnsafeURL
	}
	if parsed.Scheme != "http" && parsed.Scheme != "https" {
		return ErrUnsafeURL
	}
	host := strings.ToLower(parsed.Hostname())
	if host == "" || host == "localhost" || strings.HasSuffix(host, ".localhost") {
		return ErrUnsafeURL
	}
	if ip := net.ParseIP(host); ip != nil {
		if isPrivateIP(ip) {
			return ErrUnsafeURL
		}
		return nil
	}
	ips, err := net.LookupIP(host)
	if err != nil {
		return err
	}
	for _, ip := range ips {
		if isPrivateIP(ip) {
			return ErrUnsafeURL
		}
	}
	return nil
}

func DetectPlatform(host string) string {
	host = strings.ToLower(host)
	switch {
	case strings.Contains(host, "xiaohongshu.com"), strings.Contains(host, "xhslink.com"):
		return "xiaohongshu"
	case strings.Contains(host, "douyin.com"), strings.Contains(host, "iesdouyin.com"):
		return "douyin"
	case strings.Contains(host, "bilibili.com"), strings.Contains(host, "b23.tv"):
		return "bilibili"
	default:
		return "web"
	}
}

var (
	titleRe = regexp.MustCompile(`(?is)<title[^>]*>(.*?)</title>`)
	metaRe  = regexp.MustCompile(`(?is)<meta\s+[^>]*>`)
	attrRe  = regexp.MustCompile(`(?is)([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*["']([^"']*)["']`)
)

func parseHTMLMeta(body []byte) (title, description, image string) {
	htmlText := string(body)
	if match := titleRe.FindStringSubmatch(htmlText); len(match) > 1 {
		title = strings.TrimSpace(html.UnescapeString(match[1]))
	}
	for _, tag := range metaRe.FindAllString(htmlText, -1) {
		attrs := map[string]string{}
		for _, pair := range attrRe.FindAllStringSubmatch(tag, -1) {
			attrs[strings.ToLower(pair[1])] = html.UnescapeString(pair[2])
		}
		key := strings.ToLower(attrs["property"])
		if key == "" {
			key = strings.ToLower(attrs["name"])
		}
		switch key {
		case "og:title":
			if attrs["content"] != "" {
				title = attrs["content"]
			}
		case "og:description", "description":
			if description == "" && attrs["content"] != "" {
				description = attrs["content"]
			}
		case "og:image":
			if image == "" {
				image = attrs["content"]
			}
		}
	}
	return strings.TrimSpace(title), strings.TrimSpace(description), strings.TrimSpace(image)
}

func cleanText(value string) string {
	value = strings.TrimSpace(value)
	if len(value) > 1200 {
		return value[:1200] + "…"
	}
	return value
}

func (e *Extractor) Extract(ctx context.Context, rawURL string) Response {
	rawURL = strings.TrimSpace(rawURL)
	result := Response{URL: rawURL}
	parsed, err := url.Parse(rawURL)
	if err != nil || parsed.Host == "" {
		result.OK = false
		result.NeedsPaste = true
		result.Error = "invalid_url"
		result.Reason = "链接格式不正确，请粘贴分享文案或字幕。"
		return result
	}
	platform := DetectPlatform(parsed.Hostname())
	result.Platform = platform
	if err := ValidatePublicURL(parsed); err != nil {
		result.OK = true
		result.NeedsPaste = true
		result.Reason = "该链接不允许抓取，请粘贴分享文案或字幕。"
		return result
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		result.OK = true
		result.NeedsPaste = true
		result.Reason = "链接无法打开，请粘贴分享文案或字幕。"
		return result
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1")
	req.Header.Set("Accept-Language", "zh-CN,zh;q=0.9")
	resp, err := e.client.Do(req)
	if err != nil {
		result.OK = true
		result.NeedsPaste = true
		result.Reason = "平台页面暂时无法解析（可能需要登录或存在反爬），请粘贴分享文案或字幕。"
		return result
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		result.OK = true
		result.NeedsPaste = true
		result.Reason = fmt.Sprintf("平台返回 %d，无法读取内容，请粘贴分享文案或字幕。", resp.StatusCode)
		return result
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		result.OK = true
		result.NeedsPaste = true
		result.Reason = "读取页面失败，请粘贴分享文案或字幕。"
		return result
	}
	title, description, image := parseHTMLMeta(body)
	result.Title = cleanText(title)
	result.Content = cleanText(description)
	result.Cover = image
	if result.Title == "" && result.Content == "" {
		result.OK = true
		result.NeedsPaste = true
		result.Reason = "未解析到公开文案，请粘贴分享文案或字幕。"
		return result
	}
	if platform == "xiaohongshu" || platform == "douyin" {
		lower := strings.ToLower(title + " " + description)
		if strings.Contains(lower, "登录") || strings.Contains(lower, "验证") || strings.Contains(lower, "login") {
			result.OK = true
			result.NeedsPaste = true
			result.Reason = "需要登录才能查看完整内容，请粘贴分享文案或字幕。"
			return result
		}
	}
	result.OK = true
	result.NeedsPaste = false
	return result
}

// ParseHTMLMeta 导出给单元测试使用。
func ParseHTMLMeta(body []byte) (title, description, image string) {
	return parseHTMLMeta(body)
}

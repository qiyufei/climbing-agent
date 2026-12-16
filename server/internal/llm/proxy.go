package llm

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"
)

var ErrNotConfigured = errors.New("llm_not_configured")

type Proxy struct {
	baseURL string
	apiKey  string
	model   string
	client  *http.Client
}

func NewProxy(baseURL, apiKey, model string, timeout time.Duration) *Proxy {
	if timeout <= 0 {
		timeout = 60 * time.Second
	}
	return &Proxy{
		baseURL: strings.TrimRight(baseURL, "/"),
		apiKey:  strings.TrimSpace(apiKey),
		model:   model,
		client:  &http.Client{Timeout: timeout},
	}
}

func (p *Proxy) Chat(ctx context.Context, body []byte) (int, []byte, error) {
	if p.apiKey == "" {
		return 0, nil, ErrNotConfigured
	}
	var payload map[string]any
	if err := json.Unmarshal(body, &payload); err != nil {
		return http.StatusBadRequest, []byte(`{"error":{"message":"请求体不是合法 JSON"}}`), nil
	}
	// 模型由服务端统一配置，忽略客户端传入的 model，避免绕过模型/计价策略。
	if strings.TrimSpace(p.model) != "" {
		payload["model"] = p.model
	}
	if _, ok := payload["stream"]; !ok {
		payload["stream"] = false
	}
	forward, err := json.Marshal(payload)
	if err != nil {
		return http.StatusBadRequest, []byte(`{"error":{"message":"请求体序列化失败"}}`), nil
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, p.baseURL+"/chat/completions", bytes.NewReader(forward))
	if err != nil {
		return 0, nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+p.apiKey)
	resp, err := p.client.Do(req)
	if err != nil {
		return http.StatusBadGateway, []byte(`{"error":{"message":"模型服务请求失败"}}`), nil
	}
	defer resp.Body.Close()
	data, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return http.StatusBadGateway, []byte(`{"error":{"message":"读取模型响应失败"}}`), nil
	}
	return resp.StatusCode, data, nil
}

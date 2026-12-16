package httpapi

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"climbing-bff/internal/config"
)

func testConfig() config.Config {
	return config.Config{
		CORSOrigins:          []string{"*"},
		SearchProvider:       "mock",
		SearchCostPerCallRmb: 0.03,
		MaxSearchPerDay:      2,
		DailySearchBudgetRmb: 5,
		LLMBaseURL:           "http://127.0.0.1:1/v1",
		LLMAPIKey:            "",
	}
}

func TestHealth(t *testing.T) {
	api := New(testConfig())
	req := httptest.NewRequest(http.MethodGet, "/api/health", nil)
	rec := httptest.NewRecorder()
	api.Handler().ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
	var payload map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
		t.Fatal(err)
	}
	if payload["ok"] != true {
		t.Fatalf("expected ok true, got %v", payload)
	}
}

func TestSearchPolicyAndCache(t *testing.T) {
	api := New(testConfig())
	handler := api.Handler()

	body := bytes.NewBufferString(`{"skillId":"climbing_qa","query":"挂脚 攀岩","maxResults":3}`)
	req := httptest.NewRequest(http.MethodPost, "/api/search", body)
	req.Header.Set("X-Device-Id", "device-1")
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	var first map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &first); err != nil {
		t.Fatal(err)
	}
	if first["ok"] != true || first["cached"] != false {
		t.Fatalf("unexpected first response: %v", first)
	}
	results, _ := first["results"].([]any)
	if len(results) == 0 {
		t.Fatalf("expected mock results")
	}

	body = bytes.NewBufferString(`{"skillId":"climbing_qa","query":"挂脚 攀岩","maxResults":3}`)
	req = httptest.NewRequest(http.MethodPost, "/api/search", body)
	req.Header.Set("X-Device-Id", "device-1")
	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	var second map[string]any
	_ = json.Unmarshal(rec.Body.Bytes(), &second)
	if second["cached"] != true {
		t.Fatalf("expected cached true, got %v", second)
	}
}

func TestSearchAllowsGeneralQA(t *testing.T) {
	api := New(testConfig())
	body := bytes.NewBufferString(`{"skillId":"general_qa","query":"杭州 今天 天气"}`)
	req := httptest.NewRequest(http.MethodPost, "/api/search", body)
	req.Header.Set("X-Device-Id", "device-weather")
	rec := httptest.NewRecorder()
	api.Handler().ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
}

func TestSearchDisallowedSkill(t *testing.T) {
	api := New(testConfig())
	body := bytes.NewBufferString(`{"skillId":"library_import","query":"test"}`)
	req := httptest.NewRequest(http.MethodPost, "/api/search", body)
	rec := httptest.NewRecorder()
	api.Handler().ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403, got %d", rec.Code)
	}
}

func TestSearchRateLimit(t *testing.T) {
	api := New(testConfig())
	handler := api.Handler()
	for i := 0; i < 3; i++ {
		body := bytes.NewBufferString(`{"skillId":"climbing_qa","query":"query-` + string(rune('a'+i)) + `"}`)
		req := httptest.NewRequest(http.MethodPost, "/api/search", body)
		req.Header.Set("X-Device-Id", "device-2")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if i == 2 && rec.Code != http.StatusTooManyRequests {
			t.Fatalf("expected 429 on third call, got %d", rec.Code)
		}
	}
}

func TestLinkExtractRejectsPrivateHost(t *testing.T) {
	api := New(testConfig())
	body := bytes.NewBufferString(`{"url":"http://127.0.0.1:8080/secret"}`)
	req := httptest.NewRequest(http.MethodPost, "/api/link/extract", body)
	rec := httptest.NewRecorder()
	api.Handler().ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
	var payload map[string]any
	_ = json.Unmarshal(rec.Body.Bytes(), &payload)
	if payload["needsPaste"] != true {
		t.Fatalf("expected needsPaste true, got %v", payload)
	}
}

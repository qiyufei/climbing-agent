package feed

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestFallback(t *testing.T) {
	resp := Fallback("2026-12-16", "test")
	if !resp.OK || !resp.IsFallback || len(resp.Items) != 3 {
		t.Fatalf("unexpected fallback response: %+v", resp)
	}
	for _, item := range resp.Items {
		if !item.IsFallback || item.URL == "" {
			t.Fatalf("invalid fallback item: %+v", item)
		}
	}
}

func TestFilterItems(t *testing.T) {
	items := []Item{
		{Title: "V2 抱石线路", Description: "攀岩"},
		{Title: "V5 训练", Description: "力量"},
		{Title: "攀岩基础", Description: "脚法"},
	}
	filtered := FilterItems(items)
	if len(filtered) != 2 {
		t.Fatalf("expected 2 items, got %d", len(filtered))
	}
}

func TestBiliDurationUnmarshalStringAndNumber(t *testing.T) {
	raw := []byte(`{"code":0,"data":{"result":[{"bvid":"BV1","title":"V2 攀岩","duration":"25:37","pubdate":1683884633},{"bvid":"BV2","title":"V2 训练","duration":125,"pubdate":1683884634}]}}`)
	var parsed biliResponse
	if err := json.Unmarshal(raw, &parsed); err != nil {
		t.Fatalf("unexpected unmarshal error: %v", err)
	}
	if len(parsed.Data.Result) != 2 {
		t.Fatalf("expected 2 results, got %d", len(parsed.Data.Result))
	}
	if got := parseDurationText(string(parsed.Data.Result[0].Duration)); got != "25:37" {
		t.Fatalf("expected 25:37, got %q", got)
	}
	if got := parseDurationText(string(parsed.Data.Result[1].Duration)); got != "2:05" {
		t.Fatalf("expected 2:05, got %q", got)
	}
}

func TestBilibiliSearchURLEncodesSpaceAsPercent20(t *testing.T) {
	target := bilibiliSearchURL("V2 攀岩")
	if !strings.Contains(target, "keyword=V2%20%E6%94%80%E5%B2%A9") {
		t.Fatalf("unexpected bilibili url: %s", target)
	}
	if strings.Contains(target, "+") {
		t.Fatalf("bilibili url must not encode spaces as plus: %s", target)
	}
}

func TestBilibiliVideoURLAvoidsMainSite412(t *testing.T) {
	target := bilibiliVideoURL("BV1P6PmzKEKK")
	if !strings.HasPrefix(target, "https://player.bilibili.com/player.html?") {
		t.Fatalf("expected player url, got %s", target)
	}
	if !strings.Contains(target, "bvid=BV1P6PmzKEKK") {
		t.Fatalf("expected bvid in url, got %s", target)
	}
}

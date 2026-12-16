package link

import (
	"net/url"
	"testing"
)

func TestParseHTMLMeta(t *testing.T) {
	html := `<html><head><title>基础标题</title><meta property="og:title" content="挂脚教学"><meta name="description" content="攀岩脚法介绍"><meta property="og:image" content="https://img.example.com/a.jpg"></head></html>`
	title, desc, image := ParseHTMLMeta([]byte(html))
	if title != "挂脚教学" || desc != "攀岩脚法介绍" || image != "https://img.example.com/a.jpg" {
		t.Fatalf("unexpected meta: %q %q %q", title, desc, image)
	}
}

func TestValidatePublicURL(t *testing.T) {
	cases := []struct {
		raw   string
		valid bool
	}{
		{"http://127.0.0.1/x", false},
		{"http://localhost/x", false},
		{"file:///etc/passwd", false},
		{"ftp://example.com/x", false},
		{"https://93.184.216.34/a", true},
	}
	for _, c := range cases {
		parsed, err := url.Parse(c.raw)
		if err != nil {
			t.Fatal(err)
		}
		err = ValidatePublicURL(parsed)
		if (err == nil) != c.valid {
			t.Fatalf("%s valid=%v got err=%v", c.raw, c.valid, err)
		}
	}
}

func TestDetectPlatform(t *testing.T) {
	if DetectPlatform("www.xiaohongshu.com") != "xiaohongshu" {
		t.Fatal("expected xiaohongshu")
	}
	if DetectPlatform("v.douyin.com") != "douyin" {
		t.Fatal("expected douyin")
	}
	if DetectPlatform("example.com") != "web" {
		t.Fatal("expected web")
	}
}

package config

import (
	"bufio"
	"os"
	"strconv"
	"strings"
	"time"
)

// loadDotEnv 读取当前目录或 server/ 目录下的 .env，不覆盖已存在的系统环境变量。
// 这样 `cd server && go run ./cmd/server` 与在仓库根目录启动都能直接使用 server/.env。
func loadDotEnv() {
	for _, path := range []string{".env", "server/.env"} {
		file, err := os.Open(path)
		if err != nil {
			continue
		}
		scanner := bufio.NewScanner(file)
		for scanner.Scan() {
			line := strings.TrimSpace(scanner.Text())
			if line == "" || strings.HasPrefix(line, "#") {
				continue
			}
			line = strings.TrimPrefix(line, "export ")
			parts := strings.SplitN(line, "=", 2)
			if len(parts) != 2 {
				continue
			}
			key := strings.TrimSpace(parts[0])
			value := strings.TrimSpace(parts[1])
			value = strings.Trim(value, `"'`)
			if key != "" && os.Getenv(key) == "" {
				_ = os.Setenv(key, value)
			}
		}
		_ = file.Close()
	}
}

type Config struct {
	Port                 string
	CORSOrigins          []string
	SearchProvider       string
	SearchAPIKey         string
	SearchBaseURL        string
	SearchTimeout        time.Duration
	SearchCostPerCallRmb float64
	MaxSearchPerDay      int
	DailySearchBudgetRmb float64
	LLMBaseURL           string
	LLMAPIKey            string
	LLMModel             string
	LLMTimeout           time.Duration
	LinkTimeout          time.Duration
	FeedCacheTTL         time.Duration
}

func env(key, fallback string) string {
	if value := strings.TrimSpace(os.Getenv(key)); value != "" {
		return value
	}
	return fallback
}

func envInt(key string, fallback int) int {
	value, err := strconv.Atoi(env(key, ""))
	if err != nil {
		return fallback
	}
	return value
}

func envFloat(key string, fallback float64) float64 {
	value, err := strconv.ParseFloat(env(key, ""), 64)
	if err != nil {
		return fallback
	}
	return value
}

func envDurationMs(key string, fallback time.Duration) time.Duration {
	ms := envInt(key, int(fallback/time.Millisecond))
	if ms <= 0 {
		return fallback
	}
	return time.Duration(ms) * time.Millisecond
}

func Load() Config {
	loadDotEnv()
	origins := env("CORS_ORIGINS", "*")
	parts := strings.Split(origins, ",")
	cleaned := make([]string, 0, len(parts))
	for _, part := range parts {
		if trimmed := strings.TrimSpace(part); trimmed != "" {
			cleaned = append(cleaned, trimmed)
		}
	}
	return Config{
		Port:                 env("PORT", "8080"),
		CORSOrigins:          cleaned,
		SearchProvider:       strings.ToLower(env("SEARCH_PROVIDER", "bocha")),
		SearchAPIKey:         env("SEARCH_API_KEY", ""),
		SearchBaseURL:        env("SEARCH_BASE_URL", "https://api.bochaai.com/v1/web-search"),
		SearchTimeout:        envDurationMs("SEARCH_TIMEOUT_MS", 6*time.Second),
		SearchCostPerCallRmb: envFloat("SEARCH_COST_PER_CALL_RMB", 0.03),
		MaxSearchPerDay:      envInt("MAX_SEARCH_PER_DAY", 20),
		DailySearchBudgetRmb: envFloat("DAILY_SEARCH_BUDGET_RMB", 5),
		LLMBaseURL:           strings.TrimRight(env("LLM_BASE_URL", "https://api.deepseek.com/v1"), "/"),
		LLMAPIKey:            env("LLM_API_KEY", ""),
		LLMModel:             env("LLM_MODEL", "deepseek-chat"),
		LLMTimeout:           envDurationMs("LLM_TIMEOUT_MS", 60*time.Second),
		LinkTimeout:          envDurationMs("LINK_TIMEOUT_MS", 8*time.Second),
		FeedCacheTTL:         envDurationMs("FEED_CACHE_TTL_MS", 30*time.Minute),
	}
}

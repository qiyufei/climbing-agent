package main

import (
	"log"
	"net/http"
	"time"

	"climbing-bff/internal/config"
	"climbing-bff/internal/httpapi"
)

func main() {
	cfg := config.Load()
	api := httpapi.New(cfg)
	server := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           api.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      90 * time.Second,
		IdleTimeout:       120 * time.Second,
	}
	log.Printf("climbing-bff listening on :%s (search provider=%s, llm configured=%v)", cfg.Port, cfg.SearchProvider, cfg.LLMAPIKey != "")
	if err := server.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		log.Fatal(err)
	}
}

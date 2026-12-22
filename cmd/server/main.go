package main

import (
	"context"
	"flag"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/francou-ops/dashboard-homelab/internal/auth"
	"github.com/francou-ops/dashboard-homelab/internal/config"
	"github.com/francou-ops/dashboard-homelab/internal/httpapi"
)

func main() {
	healthcheck := flag.Bool("healthcheck", false, "run HTTP healthcheck against local server")
	flag.Parse()

	port := envOr("PORT", "3000")
	if *healthcheck {
		client := &http.Client{Timeout: 3 * time.Second}
		resp, err := client.Get("http://127.0.0.1:" + port + "/api/health")
		if err != nil || resp.StatusCode != http.StatusOK {
			os.Exit(1)
		}
		os.Exit(0)
	}

	dataDir := envOr("DATA_DIR", "./data")
	pin := os.Getenv("DASHBOARD_PIN")
	sessionSecret := os.Getenv("SESSION_SECRET")
	cookieSecure := strings.EqualFold(os.Getenv("COOKIE_SECURE"), "true")
	skipTLS := strings.EqualFold(os.Getenv("INSECURE_SKIP_VERIFY"), "true")

	store, err := config.NewStore(dataDir)
	if err != nil {
		log.Fatalf("config error: %v", err)
	}
	authMgr := auth.NewManager(pin, sessionSecret, cookieSecure)
	handler := httpapi.NewServer(store, authMgr, skipTLS)

	srv := &http.Server{
		Addr:              ":" + port,
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      25 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)

	go func() {
		log.Printf("dashboard-homelab listening on :%s (pin=%v)", port, authMgr.Enabled())
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("server error: %v", err)
		}
	}()

	<-stop
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = srv.Shutdown(ctx)
}

func envOr(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

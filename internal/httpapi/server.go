package httpapi

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"net/url"
	"path"
	"strings"
	"sync"
	"time"

	"github.com/francou-ops/dashboard-homelab/internal/auth"
	"github.com/francou-ops/dashboard-homelab/internal/cache"
	"github.com/francou-ops/dashboard-homelab/internal/config"
	"github.com/francou-ops/dashboard-homelab/internal/integrations/glances"
	"github.com/francou-ops/dashboard-homelab/internal/integrations/ping"
	"github.com/francou-ops/dashboard-homelab/internal/integrations/qbittorrent"
	"github.com/francou-ops/dashboard-homelab/internal/integrations/services"
	"github.com/francou-ops/dashboard-homelab/internal/static"
)

type Server struct {
	store      *config.Store
	auth       *auth.Manager
	cache      *cache.TTLCache
	ring       *cache.RingSeries
	skipTLS    bool
	mux        *http.ServeMux
	swrMu      sync.Mutex
	lastStatus map[string]serviceStatusDTO
	lastAt     map[string]time.Time
	inflight   map[string]bool
}

func NewServer(store *config.Store, authMgr *auth.Manager, skipTLS bool) *Server {
	s := &Server{
		store:      store,
		auth:       authMgr,
		cache:      cache.NewTTLCache(),
		ring:       cache.NewRingSeries(120),
		skipTLS:    skipTLS,
		mux:        http.NewServeMux(),
		lastStatus: make(map[string]serviceStatusDTO),
		lastAt:     make(map[string]time.Time),
		inflight:   make(map[string]bool),
	}
	s.routes()
	return s
}

func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("X-Frame-Options", "DENY")
	w.Header().Set("Referrer-Policy", "no-referrer")
	if strings.HasPrefix(r.URL.Path, "/api/") {
		w.Header().Set("Cache-Control", "no-store")
	}
	s.mux.ServeHTTP(w, r)
}

func (s *Server) routes() {
	// Unauthenticated healthcheck for Docker
	s.mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})

	// Auth endpoints
	s.mux.HandleFunc("GET /api/auth/status", s.handleAuthStatus)
	s.mux.HandleFunc("POST /api/auth/login", auth.RequireActionHeader(s.handleLogin))
	s.mux.HandleFunc("POST /api/auth/logout", auth.RequireActionHeader(s.handleLogout))

	// Config & catalog
	s.mux.HandleFunc("GET /api/catalog", s.auth.RequireAuth(s.handleCatalog))
	s.mux.HandleFunc("GET /api/config", s.auth.RequireAuth(s.handleGetConfig))
	s.mux.HandleFunc("PUT /api/config", s.auth.RequireAuth(auth.RequireActionHeader(s.handlePutConfig)))
	s.mux.HandleFunc("GET /api/config/export", s.auth.RequireAuth(s.handleExportConfig))
	s.mux.HandleFunc("POST /api/config/import", s.auth.RequireAuth(auth.RequireActionHeader(s.handleImportConfig)))

	// Service status, ping, stats, glances, poster proxy, and actions
	s.mux.HandleFunc("GET /api/status", s.auth.RequireAuth(s.handleStatus))
	s.mux.HandleFunc("GET /api/poster", s.auth.RequireAuth(s.handlePoster))
	s.mux.HandleFunc("POST /api/services/{id}/action", s.auth.RequireAuth(auth.RequireActionHeader(s.handleServiceAction)))

	// qBittorrent interactive endpoints (strictly manual actions)
	s.mux.HandleFunc("GET /api/qbittorrent/torrents", s.auth.RequireAuth(s.handleQBitTorrents))
	s.mux.HandleFunc("POST /api/qbittorrent/torrents/stop", s.auth.RequireAuth(auth.RequireActionHeader(s.handleQBitAction("stop"))))
	s.mux.HandleFunc("POST /api/qbittorrent/torrents/start", s.auth.RequireAuth(auth.RequireActionHeader(s.handleQBitAction("start"))))
	s.mux.HandleFunc("POST /api/qbittorrent/torrents/delete", s.auth.RequireAuth(auth.RequireActionHeader(s.handleQBitDelete)))

	// Media cleanup proposals endpoints (strictly manual actions, zero DB)
	s.mux.HandleFunc("GET /api/cleanup/libraries", s.auth.RequireAuth(s.handleCleanupLibraries))
	s.mux.HandleFunc("GET /api/cleanup/proposals", s.auth.RequireAuth(s.handleCleanupProposals))
	s.mux.HandleFunc("POST /api/cleanup/exclusions", s.auth.RequireAuth(auth.RequireActionHeader(s.handleCleanupExclusions)))
	s.mux.HandleFunc("POST /api/cleanup/delete", s.auth.RequireAuth(auth.RequireActionHeader(s.handleCleanupDelete)))

	// Embedded SPA static files
	dist, err := static.Dist()
	if err == nil {
		fileServer := http.FileServer(http.FS(dist))
		s.mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
			if strings.HasPrefix(r.URL.Path, "/api/") {
				writeJSON(w, http.StatusNotFound, map[string]string{"error": "not found"})
				return
			}
			clean := strings.TrimPrefix(path.Clean(r.URL.Path), "/")
			if clean != "" {
				if info, err := fs.Stat(dist, clean); err == nil && !info.IsDir() {
					if strings.HasPrefix(clean, "assets/") {
						w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
					}
					fileServer.ServeHTTP(w, r)
					return
				}
			}
			// SPA fallback to index.html
			data, err := fs.ReadFile(dist, "index.html")
			if err != nil {
				http.Error(w, "frontend not built", http.StatusServiceUnavailable)
				return
			}
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = w.Write(data)
		})
	}
}

func (s *Server) handleAuthStatus(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"pinEnabled":    s.auth.Enabled(),
		"authenticated": s.auth.IsAuthenticated(r),
	})
}

func (s *Server) handleLogin(w http.ResponseWriter, r *http.Request) {
	if !s.auth.Enabled() {
		writeJSON(w, http.StatusOK, map[string]any{"authenticated": true})
		return
	}
	var body struct {
		PIN string `json:"pin"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request"})
		return
	}
	ok, retryAfter := s.auth.CheckPIN(auth.ClientIP(r), body.PIN)
	if !ok {
		if retryAfter > 0 {
			writeJSON(w, http.StatusTooManyRequests, map[string]any{
				"error":         "too many attempts",
				"retryAfterSec": retryAfter,
			})
			return
		}
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "invalid pin"})
		return
	}
	s.auth.SetSessionCookie(w)
	writeJSON(w, http.StatusOK, map[string]any{"authenticated": true})
}

func (s *Server) handleLogout(w http.ResponseWriter, _ *http.Request) {
	s.auth.ClearSessionCookie(w)
	writeJSON(w, http.StatusOK, map[string]any{"authenticated": !s.auth.Enabled()})
}

func (s *Server) handleCatalog(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, config.Catalog())
}

func (s *Server) handleGetConfig(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, s.store.GetMasked(false))
}

func (s *Server) handlePutConfig(w http.ResponseWriter, r *http.Request) {
	var incoming config.Config
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&incoming); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid config payload"})
		return
	}
	if err := s.store.Replace(incoming, false); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to save config"})
		return
	}
	s.cache.Clear()
	s.swrMu.Lock()
	clear(s.lastAt)
	s.swrMu.Unlock()
	writeJSON(w, http.StatusOK, s.store.GetMasked(false))
}

func (s *Server) handleExportConfig(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Disposition", `attachment; filename="luma-config.json"`)
	writeJSON(w, http.StatusOK, s.store.GetMasked(true))
}

func (s *Server) handleImportConfig(w http.ResponseWriter, r *http.Request) {
	var incoming config.Config
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&incoming); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid import json"})
		return
	}
	if err := s.store.Replace(incoming, true); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to import config"})
		return
	}
	s.cache.Clear()
	s.swrMu.Lock()
	clear(s.lastAt)
	s.swrMu.Unlock()
	writeJSON(w, http.StatusOK, s.store.GetMasked(false))
}

type serviceStatusDTO struct {
	ID      string           `json:"id"`
	Ping    ping.Result      `json:"ping"`
	Stats   *services.Stats  `json:"stats,omitempty"`
	Glances *glances.Snapshot `json:"glances,omitempty"`
}

func (s *Server) handleStatus(w http.ResponseWriter, r *http.Request) {
	cfg := s.store.Get()
	force := r.URL.Query().Get("force") == "1"
	baseStatsTTL := time.Duration(cfg.Settings.StatsIntervalSec) * time.Second

	enabled := make([]config.Service, 0, len(cfg.Services))
	for _, svc := range cfg.Services {
		if svc.Enabled {
			enabled = append(enabled, svc)
		}
	}

	if force {
		s.refreshBatch(r.Context(), enabled, cfg.Settings.QBitRules, 4*time.Second)
	} else {
		// Stale-while-revalidate: serve immediately from RAM, refresh stale services asynchronously.
		var stale []config.Service
		var cold []config.Service
		now := time.Now()
		s.swrMu.Lock()
		for _, svc := range enabled {
			ttl := baseStatsTTL
			if svc.Type == "plex" || svc.Type == "tautulli" {
				if ttl > 6*time.Second {
					ttl = 6 * time.Second
				}
			} else if svc.Type == "domainssl" {
				ttl = 6 * time.Hour
			} else if svc.Type == "link" {
				ttl = time.Duration(cfg.Settings.PingIntervalSec) * time.Second
			}
			_, has := s.lastStatus[svc.ID]
			if !has {
				cold = append(cold, svc)
			} else if now.Sub(s.lastAt[svc.ID]) >= ttl && !s.inflight[svc.ID] {
				stale = append(stale, svc)
			}
		}
		s.swrMu.Unlock()

		// On very first boot, do a quick bounded parallel warm-up for media/local nodes only.
		if len(cold) > 0 {
			s.refreshBatch(r.Context(), cold, cfg.Settings.QBitRules, 2200*time.Millisecond)
		}
		if len(stale) > 0 {
			go s.refreshBatch(context.Background(), stale, cfg.Settings.QBitRules, 5*time.Second)
		}
	}

	s.swrMu.Lock()
	results := make(map[string]serviceStatusDTO, len(enabled))
	for _, svc := range enabled {
		if dto, ok := s.lastStatus[svc.ID]; ok {
			results[svc.ID] = dto
		}
	}
	s.swrMu.Unlock()

	writeJSON(w, http.StatusOK, map[string]any{
		"services":  results,
		"timestamp": time.Now().Unix(),
	})
}

func (s *Server) refreshBatch(parent context.Context, list []config.Service, rules config.QBitRulesConfig, perTimeout time.Duration) {
	if len(list) == 0 {
		return
	}
	var wg sync.WaitGroup
	sem := make(chan struct{}, 8)
	for _, svc := range list {
		s.swrMu.Lock()
		if s.inflight[svc.ID] {
			s.swrMu.Unlock()
			continue
		}
		s.inflight[svc.ID] = true
		s.swrMu.Unlock()

		resolved, ok := s.store.FindService(svc.ID)
		if !ok {
			s.swrMu.Lock()
			delete(s.inflight, svc.ID)
			s.swrMu.Unlock()
			continue
		}
		wg.Add(1)
		go func(svc config.Service) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() {
				<-sem
				s.swrMu.Lock()
				delete(s.inflight, svc.ID)
				s.swrMu.Unlock()
			}()

			ctx, cancel := context.WithTimeout(parent, perTimeout)
			defer cancel()

			dto := serviceStatusDTO{ID: svc.ID}
			dto.Ping = ping.Check(ctx, svc.URL, svc.PingHost, s.skipTLS)

			switch svc.Type {
			case "glances":
				apiURL := svc.Options["apiUrl"]
				if apiURL == "" {
					apiURL = svc.URL
				}
				var mounts []string
				if raw := svc.Options["diskMounts"]; raw != "" {
					mounts = strings.Split(raw, ",")
				}
				gs := glances.Fetch(ctx, glances.Options{
					APIURL:         apiURL,
					APIVersion:     svc.Options["apiVersion"],
					DiskMounts:     mounts,
					Sensor:         svc.Options["sensor"],
					NetIface:       svc.Options["netIface"],
					ShowContainers: svc.Options["showContainers"] == "true",
					ServiceID:      svc.ID,
					SkipTLS:        s.skipTLS,
				}, s.ring)
				dto.Glances = &gs
			case "link":
			case "qbittorrent":
				st := s.fetchQBitCardSummary(ctx, svc, rules)
				dto.Stats = &st
			default:
				st := services.FetchStats(ctx, svc, s.skipTLS)
				dto.Stats = &st
			}

			s.swrMu.Lock()
			s.lastStatus[svc.ID] = dto
			s.lastAt[svc.ID] = time.Now()
			s.swrMu.Unlock()
		}(resolved)
	}
	wg.Wait()
}

func (s *Server) fetchQBitCardSummary(ctx context.Context, svc config.Service, rules config.QBitRulesConfig) services.Stats {
	base := svc.Options["apiUrl"]
	if base == "" {
		base = svc.URL
	}
	client := qbittorrent.NewClient(base, svc.Options["username"], svc.Options["password"], s.skipTLS)
	raw, err := client.ListTorrents(ctx)
	if err != nil {
		return services.Stats{Error: err.Error()}
	}
	eval := make([]qbittorrent.EvaluatedTorrent, 0, len(raw))
	for _, t := range raw {
		eval = append(eval, qbittorrent.Evaluate(t, rules))
	}
	sum := qbittorrent.BuildSummary(eval)
	return services.Stats{
		Metrics: []services.Metric{
			{Label: "Total", Value: intStr(sum.Total)},
			{Label: "Ready", Value: intStr(sum.Ready), Accent: accentPos(sum.Ready, "green")},
			{Label: "Reclaimable", Value: formatGB(sum.ReadySizeGB), Accent: accentPos(sum.Ready, "green")},
		},
	}
}

func (s *Server) handlePoster(w http.ResponseWriter, r *http.Request) {
	thumb := strings.TrimSpace(r.URL.Query().Get("thumb"))
	// Strict allowlist to prevent SSRF / path traversal
	if !strings.HasPrefix(thumb, "/library/metadata/") || strings.Contains(thumb, "..") || strings.Contains(thumb, "://") {
		http.Error(w, "invalid thumb path", http.StatusBadRequest)
		return
	}
	var plexSvc config.Service
	found := false
	for _, svc := range s.store.Get().Services {
		if svc.Type == "plex" && svc.Enabled {
			if resolved, ok := s.store.FindService(svc.ID); ok {
				plexSvc = resolved
				found = true
				break
			}
		}
	}
	if !found {
		http.NotFound(w, r)
		return
	}
	base := strings.TrimRight(plexSvc.Options["apiUrl"], "/")
	if base == "" {
		base = strings.TrimRight(plexSvc.URL, "/")
	}
	token := plexSvc.Options["token"]
	if base == "" || token == "" {
		http.NotFound(w, r)
		return
	}
	target := fmt.Sprintf("%s/photo/:/transcode?width=180&height=270&minSize=1&upscale=1&url=%s", base, url.QueryEscape(thumb))
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, target, nil)
	if err != nil {
		http.Error(w, "request error", http.StatusBadGateway)
		return
	}
	req.Header.Set("X-Plex-Token", token)
	client := &http.Client{
		Timeout: 5 * time.Second,
		Transport: &http.Transport{
			TLSClientConfig: &tls.Config{InsecureSkipVerify: s.skipTLS},
		},
	}
	resp, err := client.Do(req)
	if err != nil || resp.StatusCode >= 300 {
		if resp != nil {
			_ = resp.Body.Close()
		}
		http.NotFound(w, r)
		return
	}
	defer func() { _ = resp.Body.Close() }()
	if ct := resp.Header.Get("Content-Type"); ct != "" {
		w.Header().Set("Content-Type", ct)
	} else {
		w.Header().Set("Content-Type", "image/jpeg")
	}
	w.Header().Set("Cache-Control", "public, max-age=86400")
	_, _ = io.Copy(w, io.LimitReader(resp.Body, 2<<20))
}

func (s *Server) handleServiceAction(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	svc, ok := s.store.FindService(id)
	if !ok {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "service not found"})
		return
	}
	var body struct {
		Action string `json:"action"`
		Value  bool   `json:"value"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid body"})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	if err := services.RunAction(ctx, svc, body.Action, body.Value, s.skipTLS); err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
		return
	}
	s.cache.DeletePrefix("stats:" + id)
	s.swrMu.Lock()
	delete(s.lastAt, id)
	s.swrMu.Unlock()
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func (s *Server) qbitClient(id string) (*qbittorrent.Client, config.Service, bool) {
	svc, ok := s.store.FindQBitService(id)
	if !ok {
		return nil, config.Service{}, false
	}
	base := svc.Options["apiUrl"]
	if base == "" {
		base = svc.URL
	}
	return qbittorrent.NewClient(base, svc.Options["username"], svc.Options["password"], s.skipTLS), svc, true
}

func (s *Server) handleQBitTorrents(w http.ResponseWriter, r *http.Request) {
	id := r.URL.Query().Get("serviceId")
	client, svc, ok := s.qbitClient(id)
	if !ok {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "no qBittorrent service configured"})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()

	raw, err := client.ListTorrents(ctx)
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
		return
	}
	cfg := s.store.Get()
	list := make([]qbittorrent.EvaluatedTorrent, 0, len(raw))
	catSet := map[string]bool{}
	trackerSet := map[string]bool{}
	for _, t := range raw {
		ev := qbittorrent.Evaluate(t, cfg.Settings.QBitRules)
		list = append(list, ev)
		if ev.Category != "" {
			catSet[ev.Category] = true
		}
		if ev.TrackerAlias != "" {
			trackerSet[ev.TrackerAlias] = true
		}
	}
	cats := keys(catSet)
	trackers := keys(trackerSet)
	writeJSON(w, http.StatusOK, map[string]any{
		"serviceId":  svc.ID,
		"serviceName": svc.Name,
		"torrents":   list,
		"summary":    qbittorrent.BuildSummary(list),
		"categories": cats,
		"trackers":   trackers,
		"rules":      cfg.Settings.QBitRules,
	})
}

func (s *Server) handleQBitAction(action string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			ServiceID string   `json:"serviceId"`
			Hashes    []string `json:"hashes"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64*1024)).Decode(&body); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid body"})
			return
		}
		client, svc, ok := s.qbitClient(body.ServiceID)
		if !ok {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "no qBittorrent service configured"})
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
		defer cancel()
		var err error
		if action == "stop" {
			err = client.Stop(ctx, body.Hashes)
		} else {
			err = client.Start(ctx, body.Hashes)
		}
		if err != nil {
			writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
			return
		}
		s.cache.DeletePrefix("qbit-summary:" + svc.ID)
		s.swrMu.Lock()
		delete(s.lastAt, svc.ID)
		s.swrMu.Unlock()
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	}
}

func (s *Server) handleQBitDelete(w http.ResponseWriter, r *http.Request) {
	var body struct {
		ServiceID   string   `json:"serviceId"`
		Hashes      []string `json:"hashes"`
		DeleteFiles bool     `json:"deleteFiles"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64*1024)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid body"})
		return
	}
	if len(body.Hashes) == 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "no torrents selected"})
		return
	}
	client, svc, ok := s.qbitClient(body.ServiceID)
	if !ok {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "no qBittorrent service configured"})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	if err := client.Delete(ctx, body.Hashes, body.DeleteFiles); err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
		return
	}
	s.cache.DeletePrefix("qbit-summary:" + svc.ID)
	s.swrMu.Lock()
	delete(s.lastAt, svc.ID)
	s.swrMu.Unlock()
	writeJSON(w, http.StatusOK, map[string]any{
		"status":      "ok",
		"deleted":     len(body.Hashes),
		"deleteFiles": body.DeleteFiles,
	})
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func keys(m map[string]bool) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	// simple insertion sort to avoid extra import
	for i := 1; i < len(out); i++ {
		for j := i; j > 0 && out[j] < out[j-1]; j-- {
			out[j], out[j-1] = out[j-1], out[j]
		}
	}
	return out
}

func intStr(n int) string {
	b, _ := json.Marshal(n)
	return string(b)
}

func accentPos(n int, c string) string {
	if n > 0 {
		return c
	}
	return ""
}

func formatGB(gb float64) string {
	s := fmt.Sprintf("%.2f", gb)
	s = strings.TrimRight(strings.TrimRight(s, "0"), ".")
	return s + " GB"
}

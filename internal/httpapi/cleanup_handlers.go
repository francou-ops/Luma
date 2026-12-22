package httpapi

import (
	"context"
	"encoding/json"
	"net/http"
	"time"

	"github.com/francou-ops/dashboard-homelab/internal/config"
	"github.com/francou-ops/dashboard-homelab/internal/integrations/cleanup"
)

const cleanupCacheKey = "cleanup:proposals"

func (s *Server) handleCleanupLibraries(w http.ResponseWriter, r *http.Request) {
	plexSvc, ok := s.store.FindEnabledByType("plex")
	if !ok {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "no enabled Plex service configured"})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	libs, err := cleanup.FetchPlexLibraries(ctx, plexSvc, s.skipTLS)
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"libraries": libs})
}

func (s *Server) handleCleanupProposals(w http.ResponseWriter, r *http.Request) {
	refresh := r.URL.Query().Get("refresh") == "1"
	cfg := s.store.Get()
	cr := cfg.Settings.CleanupRules

	if !refresh {
		if raw, ok := s.cache.Get(cleanupCacheKey); ok {
			if cachedRes, ok := raw.(cleanup.Result); ok {
				cachedRes.Summary.Cached = true
				cachedRes.Rules = cr.Rules
				writeJSON(w, http.StatusOK, cachedRes)
				return
			}
		}
	}

	plexSvc, ok := s.store.FindEnabledByType("plex")
	if !ok {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "no enabled Plex service configured"})
		return
	}

	var tautulliSvc *config.Service
	if t, ok := s.store.FindEnabledByType("tautulli"); ok {
		tautulliSvc = &t
	}

	arrByID := map[string]config.Service{}
	var defaultRadarr, defaultSonarr *config.Service
	for _, svc := range cfg.Services {
		if !svc.Enabled {
			continue
		}
		if svc.Type == "radarr" || svc.Type == "sonarr" {
			resolved, found := s.store.FindService(svc.ID)
			if !found {
				continue
			}
			arrByID[resolved.ID] = resolved
			if resolved.Type == "radarr" && defaultRadarr == nil {
				cp := resolved
				defaultRadarr = &cp
			}
			if resolved.Type == "sonarr" && defaultSonarr == nil {
				cp := resolved
				defaultSonarr = &cp
			}
		}
	}

	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()

	res, err := cleanup.EvaluateAll(ctx, cr, plexSvc, tautulliSvc, arrByID, defaultRadarr, defaultSonarr, s.skipTLS)
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
		return
	}

	ttlMin := cr.CacheMinutes
	if ttlMin <= 0 {
		ttlMin = 15
	}
	s.cache.Set(cleanupCacheKey, *res, time.Duration(ttlMin)*time.Minute)
	writeJSON(w, http.StatusOK, res)
}

func (s *Server) handleCleanupExclusions(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Action        string `json:"action"` // "add" or "remove"
		MediaServerID string `json:"mediaServerId"`
		MediaType     string `json:"mediaType"`
		Title         string `json:"title"`
		RuleID        string `json:"ruleId"`
		Reason        string `json:"reason"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 32*1024)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid body"})
		return
	}
	if body.MediaServerID == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "mediaServerId is required"})
		return
	}

	err := s.store.Update(func(c *config.Config) {
		ex := c.Settings.CleanupRules.Exclusions
		if body.Action == "remove" {
			filtered := make([]config.CleanupExclusion, 0, len(ex))
			for _, it := range ex {
				if it.MediaServerID == body.MediaServerID && (body.RuleID == "" || it.RuleID == body.RuleID || it.RuleID == "") {
					continue
				}
				filtered = append(filtered, it)
			}
			c.Settings.CleanupRules.Exclusions = filtered
			return
		}
		for _, it := range ex {
			if it.MediaServerID == body.MediaServerID && it.RuleID == body.RuleID {
				return
			}
		}
		mt := body.MediaType
		if mt != "show" {
			mt = "movie"
		}
		c.Settings.CleanupRules.Exclusions = append(ex, config.CleanupExclusion{
			MediaServerID: body.MediaServerID,
			MediaType:     mt,
			Title:         body.Title,
			RuleID:        body.RuleID,
			Reason:        body.Reason,
			AddedAt:       time.Now().UTC().Unix(),
		})
	})
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	s.cache.DeletePrefix(cleanupCacheKey)
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func (s *Server) handleCleanupDelete(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Items []struct {
			MediaServerID string `json:"mediaServerId"`
			MediaType     string `json:"mediaType"`
			ArrServiceID  string `json:"arrServiceId"`
			ArrID         int    `json:"arrId"`
			Title         string `json:"title"`
		} `json:"items"`
		DeleteFiles        bool `json:"deleteFiles"`
		AddImportExclusion bool `json:"addImportExclusion"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64*1024)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid body"})
		return
	}
	if len(body.Items) == 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "no items selected"})
		return
	}

	deleted := 0
	var failed []string
	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()

	for _, it := range body.Items {
		if it.ArrID <= 0 || it.ArrServiceID == "" {
			failed = append(failed, it.Title+": missing Radarr/Sonarr link")
			continue
		}
		svc, ok := s.store.FindService(it.ArrServiceID)
		if !ok || (svc.Type != "radarr" && svc.Type != "sonarr") {
			failed = append(failed, it.Title+": Radarr/Sonarr service not found")
			continue
		}
		if err := cleanup.DeleteFromArr(ctx, svc, it.MediaType, it.ArrID, body.DeleteFiles, body.AddImportExclusion, s.skipTLS); err != nil {
			failed = append(failed, it.Title+": "+err.Error())
			continue
		}
		deleted++
	}

	s.cache.DeletePrefix(cleanupCacheKey)
	writeJSON(w, http.StatusOK, map[string]any{
		"status":             "ok",
		"deleted":            deleted,
		"failed":             failed,
		"deleteFiles":        body.DeleteFiles,
		"addImportExclusion": body.AddImportExclusion,
	})
}

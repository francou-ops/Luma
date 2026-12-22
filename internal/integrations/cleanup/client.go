package cleanup

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/francou-ops/dashboard-homelab/internal/config"
)

// PlexLibrary describes a Plex library section returned for Settings dropdowns.
type PlexLibrary struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	Type  string `json:"type"` // "movie" or "show"
}

type watchAgg struct {
	Count int
	MaxAt int64
}

type arrRecord struct {
	ServiceID string
	ArrType   string // "radarr" or "sonarr"
	ID        int
	TMDBID    int
	TVDBID    int
	SizeBytes int64
	HasFile   bool
	Monitored bool
}

func newHTTPClient(skipTLS bool, timeout time.Duration) *http.Client {
	return &http.Client{
		Timeout: timeout,
		Transport: &http.Transport{
			TLSClientConfig: &tls.Config{InsecureSkipVerify: skipTLS},
		},
	}
}

func apiBase(svc config.Service) string {
	if u := strings.TrimSpace(svc.Options["apiUrl"]); u != "" {
		return strings.TrimRight(u, "/")
	}
	return strings.TrimRight(strings.TrimSpace(svc.URL), "/")
}

func doGetJSON(ctx context.Context, c *http.Client, rawURL string, headers map[string]string, dst any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return err
	}
	for k, v := range headers {
		if v != "" {
			req.Header.Set(k, v)
		}
	}
	resp, err := c.Do(req)
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode >= 300 {
		return fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	return json.NewDecoder(resp.Body).Decode(dst)
}

// FetchPlexLibraries lists movie and show sections from Plex.
func FetchPlexLibraries(ctx context.Context, plexSvc config.Service, skipTLS bool) ([]PlexLibrary, error) {
	base := apiBase(plexSvc)
	token := strings.TrimSpace(plexSvc.Options["token"])
	if base == "" || token == "" {
		return nil, fmt.Errorf("Plex URL or token missing")
	}
	var res struct {
		MediaContainer struct {
			Directory []struct {
				Key   string `json:"key"`
				Title string `json:"title"`
				Type  string `json:"type"`
			} `json:"Directory"`
		} `json:"MediaContainer"`
	}
	hdr := map[string]string{"X-Plex-Token": token, "Accept": "application/json"}
	if err := doGetJSON(ctx, newHTTPClient(skipTLS, 5*time.Second), base+"/library/sections", hdr, &res); err != nil {
		return nil, err
	}
	out := make([]PlexLibrary, 0, len(res.MediaContainer.Directory))
	for _, d := range res.MediaContainer.Directory {
		if d.Type == "movie" || d.Type == "show" {
			out = append(out, PlexLibrary{ID: d.Key, Title: d.Title, Type: d.Type})
		}
	}
	return out, nil
}

// EvaluateAll fetches Plex libraries, multi-user watch history (Plex + optional Tautulli),
// and Radarr/Sonarr metadata, then evaluates all enabled cleanup rules.
func EvaluateAll(
	ctx context.Context,
	cfg config.CleanupRulesConfig,
	plexSvc config.Service,
	tautulliSvc *config.Service,
	arrByID map[string]config.Service,
	defaultRadarr *config.Service,
	defaultSonarr *config.Service,
	skipTLS bool,
) (*Result, error) {
	base := apiBase(plexSvc)
	token := strings.TrimSpace(plexSvc.Options["token"])
	if base == "" || token == "" {
		return nil, fmt.Errorf("Plex service is not configured")
	}

	client := newHTTPClient(skipTLS, 8*time.Second)
	plexHdr := map[string]string{"X-Plex-Token": token, "Accept": "application/json"}

	var warnings []string

	movieHistByTitle := map[string]watchAgg{}
	movieHistByKey := map[string]watchAgg{}
	showHistByTitle := map[string]watchAgg{}
	showHistByKey := map[string]watchAgg{}

	if err := loadPlexHistory(ctx, client, base, plexHdr, movieHistByKey, movieHistByTitle, showHistByTitle); err != nil {
		warnings = append(warnings, "Plex history unavailable: "+err.Error())
	}

	if cfg.UseTautulliHistory && tautulliSvc != nil {
		if err := loadTautulliHistory(ctx, client, *tautulliSvc, movieHistByKey, movieHistByTitle, showHistByKey, showHistByTitle); err != nil {
			warnings = append(warnings, "Tautulli history unavailable: "+err.Error())
		}
	}

	arrCache := map[string]struct {
		byTMDB map[int]arrRecord
		byTVDB map[int]arrRecord
	}{}

	loadArr := func(svc config.Service) (map[int]arrRecord, map[int]arrRecord) {
		if cached, ok := arrCache[svc.ID]; ok {
			return cached.byTMDB, cached.byTVDB
		}
		byTMDB := map[int]arrRecord{}
		byTVDB := map[int]arrRecord{}
		aBase := apiBase(svc)
		key := strings.TrimSpace(svc.Options["apiKey"])
		if aBase != "" && key != "" {
			hdr := map[string]string{"X-Api-Key": key}
			if svc.Type == "radarr" {
				var movies []struct {
					ID         int   `json:"id"`
					TMDBID     int   `json:"tmdbId"`
					SizeOnDisk int64 `json:"sizeOnDisk"`
					HasFile    bool  `json:"hasFile"`
					Monitored  bool  `json:"monitored"`
				}
				if err := doGetJSON(ctx, client, aBase+"/api/v3/movie", hdr, &movies); err != nil {
					warnings = append(warnings, fmt.Sprintf("%s unavailable: %v", svc.Name, err))
				} else {
					for _, m := range movies {
						rec := arrRecord{
							ServiceID: svc.ID, ArrType: "radarr", ID: m.ID,
							TMDBID: m.TMDBID, SizeBytes: m.SizeOnDisk, HasFile: m.HasFile, Monitored: m.Monitored,
						}
						if m.TMDBID > 0 {
							byTMDB[m.TMDBID] = rec
						}
					}
				}
			} else if svc.Type == "sonarr" {
				var series []struct {
					ID         int  `json:"id"`
					TVDBID     int  `json:"tvdbId"`
					TMDBID     int  `json:"tmdbId"`
					Monitored  bool `json:"monitored"`
					Statistics struct {
						SizeOnDisk       int64 `json:"sizeOnDisk"`
						EpisodeFileCount int   `json:"episodeFileCount"`
					} `json:"statistics"`
				}
				if err := doGetJSON(ctx, client, aBase+"/api/v3/series", hdr, &series); err != nil {
					warnings = append(warnings, fmt.Sprintf("%s unavailable: %v", svc.Name, err))
				} else {
					for _, s := range series {
						rec := arrRecord{
							ServiceID: svc.ID, ArrType: "sonarr", ID: s.ID,
							TVDBID: s.TVDBID, TMDBID: s.TMDBID,
							SizeBytes: s.Statistics.SizeOnDisk,
							HasFile:   s.Statistics.EpisodeFileCount > 0,
							Monitored: s.Monitored,
						}
						if s.TVDBID > 0 {
							byTVDB[s.TVDBID] = rec
						}
						if s.TMDBID > 0 {
							byTMDB[s.TMDBID] = rec
						}
					}
				}
			}
		}
		arrCache[svc.ID] = struct {
			byTMDB map[int]arrRecord
			byTVDB map[int]arrRecord
		}{byTMDB: byTMDB, byTVDB: byTVDB}
		return byTMDB, byTVDB
	}

	now := time.Now().UTC()
	var allProposals []ProposalItem

	for _, rule := range cfg.Rules {
		if !rule.Enabled || strings.TrimSpace(rule.LibraryID) == "" {
			continue
		}

		items, err := loadPlexLibraryItems(ctx, client, base, plexHdr, rule.LibraryID, rule.MediaType)
		if err != nil {
			warnings = append(warnings, fmt.Sprintf("Rule '%s' failed: %v", rule.Name, err))
			continue
		}

		var targetArr *config.Service
		if rule.ArrServiceID != "" {
			if svc, ok := arrByID[rule.ArrServiceID]; ok {
				s := svc
				targetArr = &s
			}
		} else if rule.MediaType == "movie" && defaultRadarr != nil {
			targetArr = defaultRadarr
		} else if rule.MediaType == "show" && defaultSonarr != nil {
			targetArr = defaultSonarr
		}

		var byTMDB, byTVDB map[int]arrRecord
		if targetArr != nil {
			byTMDB, byTVDB = loadArr(*targetArr)
		}

		for i := range items {
			it := &items[i]
			nt := NormalizeTitle(it.Title)
			if it.MediaType == "movie" {
				agg := mergeAgg(movieHistByKey[it.MediaServerID], movieHistByTitle[nt])
				it.HistoryViewCount = agg.Count
				it.HistoryLastViewedAt = agg.MaxAt
				if rec, ok := byTMDB[it.TMDBID]; ok && it.TMDBID > 0 {
					it.ArrServiceID = rec.ServiceID
					it.ArrType = rec.ArrType
					it.ArrID = rec.ID
					it.ArrHasFile = rec.HasFile
					it.ArrMonitored = rec.Monitored
					if rec.SizeBytes > 0 {
						it.SizeBytes = rec.SizeBytes
					}
				}
			} else {
				agg := mergeAgg(showHistByKey[it.MediaServerID], showHistByTitle[nt])
				it.HistoryViewCount = agg.Count
				it.HistoryLastViewedAt = agg.MaxAt
				var rec arrRecord
				var ok bool
				if it.TVDBID > 0 {
					rec, ok = byTVDB[it.TVDBID]
				}
				if !ok && it.TMDBID > 0 {
					rec, ok = byTMDB[it.TMDBID]
				}
				if ok {
					it.ArrServiceID = rec.ServiceID
					it.ArrType = rec.ArrType
					it.ArrID = rec.ID
					it.ArrHasFile = rec.HasFile
					it.ArrMonitored = rec.Monitored
					if rec.SizeBytes > 0 {
						it.SizeBytes = rec.SizeBytes
					}
				}
			}
		}

		evaluated := EvaluateRule(items, rule, cfg.Exclusions, now)
		allProposals = append(allProposals, evaluated...)
	}

	if allProposals == nil {
		allProposals = []ProposalItem{}
	}

	return &Result{
		Items:    allProposals,
		Summary:  BuildSummary(allProposals, now.Unix(), false),
		Warnings: warnings,
		Rules:    cfg.Rules,
	}, nil
}

func mergeAgg(a, b watchAgg) watchAgg {
	out := a
	if b.Count > out.Count {
		out.Count = b.Count
	}
	if b.MaxAt > out.MaxAt {
		out.MaxAt = b.MaxAt
	}
	return out
}

func loadPlexHistory(
	ctx context.Context,
	c *http.Client,
	base string,
	hdr map[string]string,
	movieByKey, movieByTitle, showByTitle map[string]watchAgg,
) error {
	var res struct {
		MediaContainer struct {
			Metadata []struct {
				RatingKey        string `json:"ratingKey"`
				Type             string `json:"type"`
				Title            string `json:"title"`
				GrandparentTitle string `json:"grandparentTitle"`
				ViewedAt         int64  `json:"viewedAt"`
			} `json:"Metadata"`
		} `json:"MediaContainer"`
	}
	if err := doGetJSON(ctx, c, base+"/status/sessions/history/all", hdr, &res); err != nil {
		return err
	}
	for _, h := range res.MediaContainer.Metadata {
		if h.Type == "movie" {
			if h.RatingKey != "" {
				a := movieByKey[h.RatingKey]
				a.Count++
				if h.ViewedAt > a.MaxAt {
					a.MaxAt = h.ViewedAt
				}
				movieByKey[h.RatingKey] = a
			}
			if nt := NormalizeTitle(h.Title); nt != "" {
				a := movieByTitle[nt]
				a.Count++
				if h.ViewedAt > a.MaxAt {
					a.MaxAt = h.ViewedAt
				}
				movieByTitle[nt] = a
			}
		} else if h.Type == "episode" {
			if nt := NormalizeTitle(h.GrandparentTitle); nt != "" {
				a := showByTitle[nt]
				a.Count++
				if h.ViewedAt > a.MaxAt {
					a.MaxAt = h.ViewedAt
				}
				showByTitle[nt] = a
			}
		}
	}
	return nil
}

func loadTautulliHistory(
	ctx context.Context,
	c *http.Client,
	svc config.Service,
	movieByKey, movieByTitle, showByKey, showByTitle map[string]watchAgg,
) error {
	base := apiBase(svc)
	key := strings.TrimSpace(svc.Options["apiKey"])
	if base == "" || key == "" {
		return fmt.Errorf("missing apiKey")
	}
	u := fmt.Sprintf("%s/api/v2?apikey=%s&cmd=get_history&length=1000", base, url.QueryEscape(key))
	var res struct {
		Response struct {
			Data struct {
				Data []struct {
					RatingKey            any    `json:"rating_key"`
					GrandparentRatingKey any    `json:"grandparent_rating_key"`
					MediaType            string `json:"media_type"`
					Title                string `json:"title"`
					GrandparentTitle     string `json:"grandparent_title"`
					Date                 int64  `json:"date"`
				} `json:"data"`
			} `json:"data"`
		} `json:"response"`
	}
	if err := doGetJSON(ctx, c, u, nil, &res); err != nil {
		return err
	}
	for _, r := range res.Response.Data.Data {
		if r.MediaType == "movie" {
			rk := anyToString(r.RatingKey)
			if rk != "" {
				a := movieByKey[rk]
				a.Count++
				if r.Date > a.MaxAt {
					a.MaxAt = r.Date
				}
				movieByKey[rk] = a
			}
			if nt := NormalizeTitle(r.Title); nt != "" {
				a := movieByTitle[nt]
				a.Count++
				if r.Date > a.MaxAt {
					a.MaxAt = r.Date
				}
				movieByTitle[nt] = a
			}
		} else if r.MediaType == "episode" {
			gp := anyToString(r.GrandparentRatingKey)
			if gp != "" {
				a := showByKey[gp]
				a.Count++
				if r.Date > a.MaxAt {
					a.MaxAt = r.Date
				}
				showByKey[gp] = a
			}
			if nt := NormalizeTitle(r.GrandparentTitle); nt != "" {
				a := showByTitle[nt]
				a.Count++
				if r.Date > a.MaxAt {
					a.MaxAt = r.Date
				}
				showByTitle[nt] = a
			}
		}
	}
	return nil
}

func loadPlexLibraryItems(ctx context.Context, c *http.Client, base string, hdr map[string]string, libraryID, mediaType string) ([]MediaItem, error) {
	var res struct {
		MediaContainer struct {
			Metadata []struct {
				RatingKey       string `json:"ratingKey"`
				Title           string `json:"title"`
				Type            string `json:"type"`
				Year            int    `json:"year"`
				AddedAt         int64  `json:"addedAt"`
				LastViewedAt    int64  `json:"lastViewedAt"`
				ViewCount       int    `json:"viewCount"`
				LeafCount       int    `json:"leafCount"`
				ViewedLeafCount int    `json:"viewedLeafCount"`
				GUIDString      string `json:"guid"`
				Guid            []struct {
					ID string `json:"id"`
				} `json:"Guid"`
				Media []struct {
					Part []struct {
						Size int64 `json:"size"`
					} `json:"Part"`
				} `json:"Media"`
			} `json:"Metadata"`
		} `json:"MediaContainer"`
	}
	path := fmt.Sprintf("%s/library/sections/%s/all?includeGuids=1", base, url.PathEscape(libraryID))
	if err := doGetJSON(ctx, c, path, hdr, &res); err != nil {
		return nil, err
	}

	items := make([]MediaItem, 0, len(res.MediaContainer.Metadata))
	byKey := make(map[string]int, len(res.MediaContainer.Metadata))
	for _, m := range res.MediaContainer.Metadata {
		var tmdb, tvdb int
		for _, g := range m.Guid {
			if strings.HasPrefix(g.ID, "tmdb://") {
				tmdb, _ = strconv.Atoi(strings.TrimPrefix(g.ID, "tmdb://"))
			} else if strings.HasPrefix(g.ID, "tvdb://") {
				tvdb, _ = strconv.Atoi(strings.TrimPrefix(g.ID, "tvdb://"))
			}
		}
		var size int64
		for _, med := range m.Media {
			for _, p := range med.Part {
				size += p.Size
			}
		}
		mt := mediaType
		if m.Type == "show" || m.Type == "movie" {
			mt = m.Type
		}
		byKey[m.RatingKey] = len(items)
		items = append(items, MediaItem{
			MediaServerID:      m.RatingKey,
			LibraryID:          libraryID,
			MediaType:          mt,
			Title:              m.Title,
			Year:               m.Year,
			TMDBID:             tmdb,
			TVDBID:             tvdb,
			AddedAt:            m.AddedAt,
			OwnerViewCount:     m.ViewCount,
			OwnerLastViewedAt:  m.LastViewedAt,
			EpisodeCount:       m.LeafCount,
			ViewedEpisodeCount: m.ViewedLeafCount,
			SizeBytes:          size,
		})
	}

	if mediaType == "show" {
		var epRes struct {
			MediaContainer struct {
				Metadata []struct {
					GrandparentRatingKey string `json:"grandparentRatingKey"`
					AddedAt              int64  `json:"addedAt"`
					LastViewedAt         int64  `json:"lastViewedAt"`
					ViewCount            int    `json:"viewCount"`
					Media                []struct {
						Part []struct {
							Size int64 `json:"size"`
						} `json:"Part"`
					} `json:"Media"`
				} `json:"Metadata"`
			} `json:"MediaContainer"`
		}
		epPath := fmt.Sprintf("%s/library/sections/%s/all?type=4", base, url.PathEscape(libraryID))
		if err := doGetJSON(ctx, c, epPath, hdr, &epRes); err == nil {
			epViews := make([]int, len(items))
			epSizes := make([]int64, len(items))
			for _, ep := range epRes.MediaContainer.Metadata {
				idx, ok := byKey[ep.GrandparentRatingKey]
				if !ok {
					continue
				}
				if ep.AddedAt > items[idx].LastEpisodeAddedAt {
					items[idx].LastEpisodeAddedAt = ep.AddedAt
				}
				if ep.LastViewedAt > items[idx].OwnerLastViewedAt {
					items[idx].OwnerLastViewedAt = ep.LastViewedAt
				}
				epViews[idx] += ep.ViewCount
				for _, med := range ep.Media {
					for _, p := range med.Part {
						epSizes[idx] += p.Size
					}
				}
			}
			for i := range items {
				if epViews[i] > items[i].OwnerViewCount {
					items[i].OwnerViewCount = epViews[i]
				}
				if items[i].SizeBytes == 0 && epSizes[i] > 0 {
					items[i].SizeBytes = epSizes[i]
				}
			}
		}
	}

	return items, nil
}

// DeleteFromArr manually deletes a movie from Radarr or a series from Sonarr.
// Never called automatically; invoked only from explicit user confirmation in the UI.
func DeleteFromArr(ctx context.Context, arrSvc config.Service, mediaType string, arrID int, deleteFiles, addExclusion, skipTLS bool) error {
	base := apiBase(arrSvc)
	key := strings.TrimSpace(arrSvc.Options["apiKey"])
	if base == "" || key == "" {
		return fmt.Errorf("missing *arr URL or API key")
	}
	if arrID <= 0 {
		return fmt.Errorf("invalid *arr item id")
	}
	var rawURL string
	if arrSvc.Type == "radarr" || mediaType == "movie" {
		rawURL = fmt.Sprintf("%s/api/v3/movie/%d?deleteFiles=%t&addImportExclusion=%t", base, arrID, deleteFiles, addExclusion)
	} else {
		rawURL = fmt.Sprintf("%s/api/v3/series/%d?deleteFiles=%t&addImportListExclusion=%t", base, arrID, deleteFiles, addExclusion)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, rawURL, nil)
	if err != nil {
		return err
	}
	req.Header.Set("X-Api-Key", key)
	resp, err := newHTTPClient(skipTLS, 10*time.Second).Do(req)
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode >= 300 {
		return fmt.Errorf("%s returned HTTP %d", arrSvc.Name, resp.StatusCode)
	}
	return nil
}

func anyToString(v any) string {
	switch x := v.(type) {
	case string:
		return strings.TrimSpace(x)
	case float64:
		if x == 0 {
			return ""
		}
		return strconv.FormatInt(int64(x), 10)
	case int:
		if x == 0 {
			return ""
		}
		return strconv.Itoa(x)
	default:
		return ""
	}
}

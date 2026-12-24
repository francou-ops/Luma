package services

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/json"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/francou-ops/dashboard-homelab/internal/config"
)

type Metric struct {
	Label  string `json:"label"`
	Value  string `json:"value"`
	Accent string `json:"accent,omitempty"` // "green", "amber", "red", "blue"
}

type Stream struct {
	Title         string  `json:"title"`
	Subtitle      string  `json:"subtitle,omitempty"`
	User          string  `json:"user,omitempty"`
	Player        string  `json:"player,omitempty"`
	Thumb         string  `json:"thumb,omitempty"`
	ProgressPct   float64 `json:"progressPct"`
	ElapsedSec    int     `json:"elapsedSec,omitempty"`
	DurationSec   int     `json:"durationSec,omitempty"`
	State         string  `json:"state,omitempty"` // "playing", "paused", "buffering"
	Decision      string  `json:"decision,omitempty"`
	Quality       string  `json:"quality,omitempty"`
	BandwidthMbps float64 `json:"bandwidthMbps,omitempty"`
	MediaType     string  `json:"mediaType,omitempty"`
}

type Toggle struct {
	Key     string `json:"key"`
	Label   string `json:"label"`
	Enabled bool   `json:"enabled"`
}

type Stats struct {
	Metrics []Metric `json:"metrics,omitempty"`
	Streams []Stream `json:"streams,omitempty"`
	Toggles []Toggle `json:"toggles,omitempty"`
	Error   string   `json:"error,omitempty"`
}

func httpClient(skipTLS bool) *http.Client {
	return &http.Client{
		Timeout: 4500 * time.Millisecond,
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

func FetchStats(ctx context.Context, svc config.Service, skipTLS bool) Stats {
	c := httpClient(skipTLS)
	if svc.Type == "domainssl" {
		return fetchDomainSSL(ctx, c, svc)
	}
	base := apiBase(svc)
	if base == "" {
		return Stats{Error: "missing url"}
	}
	switch svc.Type {
	case "radarr":
		return fetchArr(ctx, c, base, svc.Options["apiKey"], "movie", "Movies")
	case "sonarr":
		return fetchArr(ctx, c, base, svc.Options["apiKey"], "series", "Series")
	case "prowlarr":
		return fetchProwlarr(ctx, c, base, svc.Options["apiKey"])
	case "bazarr":
		return fetchBazarr(ctx, c, base, svc.Options["apiKey"])
	case "seerr":
		return fetchSeerr(ctx, c, base, svc.Options["apiKey"])
	case "maintainerr":
		return fetchMaintainerr(ctx, c, base, svc.Options["apiKey"])
	case "tdarr":
		return fetchTdarr(ctx, c, base)
	case "plex":
		return fetchPlex(ctx, c, base, svc.Options["token"])
	case "tautulli":
		return fetchTautulli(ctx, c, base, svc.Options["apiKey"])
	case "adguard":
		return fetchAdGuard(ctx, c, base, svc.Options["username"], svc.Options["password"])
	case "arcane":
		return fetchArcane(ctx, c, base, svc.Options["envId"], svc.Options["apiKey"])
	case "customapi":
		return fetchCustomAPI(ctx, c, base, svc.Options["mappings"], svc.Options["bearerToken"])
	default:
		return Stats{}
	}
}

func doJSON(ctx context.Context, c *http.Client, method, url string, headers map[string]string, body []byte, dst any) error {
	var rdr io.Reader
	if body != nil {
		rdr = bytes.NewReader(body)
	}
	req, err := http.NewRequestWithContext(ctx, method, url, rdr)
	if err != nil {
		return err
	}
	for k, v := range headers {
		if v != "" {
			req.Header.Set(k, v)
		}
	}
	if body != nil && req.Header.Get("Content-Type") == "" {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := c.Do(req)
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode >= 300 {
		return fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	if dst == nil {
		return nil
	}
	return json.NewDecoder(resp.Body).Decode(dst)
}

func fetchArr(ctx context.Context, c *http.Client, base, key, kind, totalLabel string) Stats {
	if key == "" {
		return Stats{Error: "missing apiKey"}
	}
	hdr := map[string]string{"X-Api-Key": key}
	var wanted struct {
		TotalRecords int `json:"totalRecords"`
	}
	var queue struct {
		TotalRecords int `json:"totalRecords"`
	}
	_ = doJSON(ctx, c, http.MethodGet, base+"/api/v3/wanted/missing?pageSize=1", hdr, nil, &wanted)
	_ = doJSON(ctx, c, http.MethodGet, base+"/api/v3/queue?pageSize=1", hdr, nil, &queue)

	var items []json.RawMessage
	if err := doJSON(ctx, c, http.MethodGet, base+"/api/v3/"+kind, hdr, nil, &items); err != nil {
		return Stats{Error: err.Error()}
	}
	return Stats{
		Metrics: []Metric{
			{Label: "Wanted", Value: strconv.Itoa(wanted.TotalRecords)},
			{Label: "Queue", Value: strconv.Itoa(queue.TotalRecords), Accent: accentIfPos(queue.TotalRecords, "blue")},
			{Label: totalLabel, Value: strconv.Itoa(len(items))},
		},
	}
}

func fetchProwlarr(ctx context.Context, c *http.Client, base, key string) Stats {
	if key == "" {
		return Stats{Error: "missing apiKey"}
	}
	hdr := map[string]string{"X-Api-Key": key}
	var stats struct {
		Indexers []struct {
			NumberOfGrabs   int `json:"numberOfGrabs"`
			NumberOfQueries int `json:"numberOfQueries"`
		} `json:"indexers"`
	}
	if err := doJSON(ctx, c, http.MethodGet, base+"/api/v1/indexerstats", hdr, nil, &stats); err != nil {
		return Stats{Error: err.Error()}
	}
	var grabs, queries int
	for _, idx := range stats.Indexers {
		grabs += idx.NumberOfGrabs
		queries += idx.NumberOfQueries
	}
	return Stats{
		Metrics: []Metric{
			{Label: "Grabs", Value: strconv.Itoa(grabs)},
			{Label: "Queries", Value: strconv.Itoa(queries)},
			{Label: "Indexers", Value: strconv.Itoa(len(stats.Indexers))},
		},
	}
}

func fetchBazarr(ctx context.Context, c *http.Client, base, key string) Stats {
	if key == "" {
		return Stats{Error: "missing apiKey"}
	}
	hdr := map[string]string{"X-Api-Key": key}
	var wanted struct {
		MissingEpisodes int `json:"missing_episodes"`
		MissingMovies   int `json:"missing_movies"`
	}
	if err := doJSON(ctx, c, http.MethodGet, base+"/api/badges", hdr, nil, &wanted); err != nil {
		return Stats{Error: err.Error()}
	}
	return Stats{
		Metrics: []Metric{
			{Label: "Episodes", Value: strconv.Itoa(wanted.MissingEpisodes)},
			{Label: "Movies", Value: strconv.Itoa(wanted.MissingMovies)},
		},
	}
}

func fetchSeerr(ctx context.Context, c *http.Client, base, key string) Stats {
	if key == "" {
		return Stats{Error: "missing apiKey"}
	}
	hdr := map[string]string{"X-Api-Key": key}
	var res struct {
		Pending    int `json:"pending"`
		Approved   int `json:"approved"`
		Available  int `json:"available"`
		Processing int `json:"processing"`
	}
	if err := doJSON(ctx, c, http.MethodGet, base+"/api/v1/request/count", hdr, nil, &res); err != nil {
		return Stats{Error: err.Error()}
	}
	return Stats{
		Metrics: []Metric{
			{Label: "Pending", Value: strconv.Itoa(res.Pending), Accent: accentIfPos(res.Pending, "amber")},
			{Label: "Approved", Value: strconv.Itoa(res.Approved)},
			{Label: "Available", Value: strconv.Itoa(res.Available), Accent: "green"},
		},
	}
}

func fetchMaintainerr(ctx context.Context, c *http.Client, base, key string) Stats {
	hdr := map[string]string{}
	if key != "" {
		hdr["X-Api-Key"] = key
	}
	var colls []struct {
		Media []json.RawMessage `json:"media"`
	}
	if err := doJSON(ctx, c, http.MethodGet, base+"/api/collections", hdr, nil, &colls); err != nil {
		return Stats{Error: err.Error()}
	}
	totalItems := 0
	for _, col := range colls {
		totalItems += len(col.Media)
	}
	return Stats{
		Metrics: []Metric{
			{Label: "Collections", Value: strconv.Itoa(len(colls))},
			{Label: "Items", Value: strconv.Itoa(totalItems)},
		},
	}
}

func fetchTdarr(ctx context.Context, c *http.Client, base string) Stats {
	payload := []byte(`{"data":{"collection":"StatisticsJSONDB","mode":"getById","docID":"statistics"}}`)
	var res struct {
		Table1Count    float64 `json:"table1Count"`
		Table2Count    float64 `json:"table2Count"`
		TotalTranscode float64 `json:"totalTranscodeCount"`
		SizeDiffGB     float64 `json:"sizeDiff"`
	}
	if err := doJSON(ctx, c, http.MethodPost, base+"/api/v2/cruddb", nil, payload, &res); err != nil {
		return Stats{Error: err.Error()}
	}
	return Stats{
		Metrics: []Metric{
			{Label: "Queue", Value: strconv.Itoa(int(res.Table1Count))},
			{Label: "Processed", Value: strconv.Itoa(int(res.Table2Count))},
			{Label: "Saved", Value: fmt.Sprintf("%.1f GB", res.SizeDiffGB), Accent: "green"},
		},
	}
}

func fetchPlex(ctx context.Context, c *http.Client, base, token string) Stats {
	if token == "" {
		return Stats{Error: "missing token"}
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, base+"/status/sessions", nil)
	if err != nil {
		return Stats{Error: err.Error()}
	}
	req.Header.Set("X-Plex-Token", token)
	resp, err := c.Do(req)
	if err != nil {
		return Stats{Error: err.Error()}
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode >= 300 {
		return Stats{Error: fmt.Sprintf("HTTP %d", resp.StatusCode)}
	}
	var mc struct {
		Size   int `xml:"size,attr"`
		Videos []struct {
			Title            string `xml:"title,attr"`
			GrandparentTitle string `xml:"grandparentTitle,attr"`
			GrandparentThumb string `xml:"grandparentThumb,attr"`
			Thumb            string `xml:"thumb,attr"`
			ParentIndex      string `xml:"parentIndex,attr"`
			Index            string `xml:"index,attr"`
			Type             string `xml:"type,attr"`
			DurationMs       int    `xml:"duration,attr"`
			ViewOffsetMs     int    `xml:"viewOffset,attr"`
			Year             string `xml:"year,attr"`
			User             struct {
				Title string `xml:"title,attr"`
			} `xml:"User"`
			Player struct {
				State   string `xml:"state,attr"`
				Title   string `xml:"title,attr"`
				Product string `xml:"product,attr"`
			} `xml:"Player"`
			Media struct {
				VideoResolution string `xml:"videoResolution,attr"`
			} `xml:"Media"`
			TranscodeSession struct {
				VideoDecision string `xml:"videoDecision,attr"`
			} `xml:"TranscodeSession"`
		} `xml:"Video"`
	}
	if err := xml.NewDecoder(resp.Body).Decode(&mc); err != nil {
		return Stats{Error: err.Error()}
	}
	out := Stats{
		Metrics: []Metric{
			{Label: "Streams", Value: strconv.Itoa(mc.Size), Accent: accentIfPos(mc.Size, "amber")},
		},
	}
	for _, v := range mc.Videos {
		title := v.Title
		subtitle := v.Year
		if v.GrandparentTitle != "" {
			title = v.GrandparentTitle
			if strings.EqualFold(v.Type, "track") {
				title = v.Title
				subtitle = v.GrandparentTitle
			} else if v.ParentIndex != "" && v.Index != "" {
				subtitle = fmt.Sprintf("S%02sE%02s · %s", pad2(v.ParentIndex), pad2(v.Index), v.Title)
			} else {
				subtitle = v.Title
			}
		}
		var pct float64
		if v.DurationMs > 0 {
			pct = float64(v.ViewOffsetMs) / float64(v.DurationMs) * 100
		}
		player := v.Player.Title
		if player == "" {
			player = v.Player.Product
		}
		decision := "Direct Play"
		if strings.EqualFold(v.TranscodeSession.VideoDecision, "transcode") {
			decision = "Transcode"
		}
		quality := v.Media.VideoResolution
		if quality != "" && !strings.HasSuffix(strings.ToLower(quality), "p") && !strings.EqualFold(quality, "4k") {
			quality = strings.ToUpper(quality)
			if quality != "4K" && quality != "SD" {
				quality += "p"
			}
		}
		thumb := v.GrandparentThumb
		if thumb == "" {
			thumb = v.Thumb
		}
		out.Streams = append(out.Streams, Stream{
			Title:       title,
			Subtitle:    subtitle,
			User:        v.User.Title,
			Player:      player,
			Thumb:       thumb,
			ProgressPct: pct,
			ElapsedSec:  v.ViewOffsetMs / 1000,
			DurationSec: v.DurationMs / 1000,
			State:       strings.ToLower(v.Player.State),
			Decision:    decision,
			Quality:     quality,
			MediaType:   v.Type,
		})
	}
	return out
}

func pad2(s string) string {
	if len(s) == 1 {
		return "0" + s
	}
	return s
}

func fetchTautulli(ctx context.Context, c *http.Client, base, key string) Stats {
	if key == "" {
		return Stats{Error: "missing apiKey"}
	}
	var res struct {
		Response struct {
			Data struct {
				StreamCount    any `json:"stream_count"`
				TotalBandwidth any `json:"total_bandwidth"`
				Sessions       []struct {
					FullTitle                 string `json:"full_title"`
					Title                     string `json:"title"`
					ParentTitle               string `json:"parent_title"`
					ParentThumb               string `json:"parent_thumb"`
					GrandparentTitle          string `json:"grandparent_title"`
					GrandparentThumb          string `json:"grandparent_thumb"`
					Thumb                     string `json:"thumb"`
					ParentMediaIndex          any    `json:"parent_media_index"`
					MediaIndex                any    `json:"media_index"`
					User                      string `json:"user"`
					Player                    string `json:"player"`
					ProgressPercent           any    `json:"progress_percent"`
					ViewOffset                any    `json:"view_offset"`
					Duration                  any    `json:"duration"`
					State                     string `json:"state"`
					TranscodeDecision         string `json:"transcode_decision"`
					StreamVideoFullResolution string `json:"stream_video_full_resolution"`
					Bandwidth                 any    `json:"bandwidth"`
					MediaType                 string `json:"media_type"`
				} `json:"sessions"`
			} `json:"data"`
		} `json:"response"`
	}
	u := fmt.Sprintf("%s/api/v2?apikey=%s&cmd=get_activity", base, key)
	if err := doJSON(ctx, c, http.MethodGet, u, nil, nil, &res); err != nil {
		return Stats{Error: err.Error()}
	}
	data := res.Response.Data
	streamCount := toInt(data.StreamCount)
	if streamCount == 0 && len(data.Sessions) > 0 {
		streamCount = len(data.Sessions)
	}
	metrics := []Metric{
		{Label: "Streams", Value: strconv.Itoa(streamCount), Accent: accentIfPos(streamCount, "amber")},
	}
	if bw := toFloat(data.TotalBandwidth); bw > 0 {
		metrics = append(metrics, Metric{Label: "Bandwidth", Value: fmt.Sprintf("%.1f Mbps", bw/1000.0)})
	}
	out := Stats{Metrics: metrics}
	for _, s := range data.Sessions {
		isTrack := strings.EqualFold(s.MediaType, "track")
		title := s.FullTitle
		subtitle := ""
		if isTrack {
			if s.Title != "" {
				title = s.Title
			}
			var parts []string
			if s.GrandparentTitle != "" {
				parts = append(parts, s.GrandparentTitle)
			}
			if s.ParentTitle != "" {
				parts = append(parts, s.ParentTitle)
			}
			subtitle = strings.Join(parts, " · ")
		} else if s.GrandparentTitle != "" {
			title = s.GrandparentTitle
			ep := fmt.Sprintf("%v", s.MediaIndex)
			se := fmt.Sprintf("%v", s.ParentMediaIndex)
			if se != "" && se != "<nil>" && ep != "" && ep != "<nil>" {
				subtitle = fmt.Sprintf("S%sE%s · %s", pad2(se), pad2(ep), s.Title)
			} else {
				subtitle = s.Title
			}
		}
		decision := s.TranscodeDecision
		if strings.EqualFold(decision, "direct play") {
			decision = "Direct Play"
		} else if strings.EqualFold(decision, "transcode") {
			decision = "Transcode"
		} else if strings.EqualFold(decision, "copy") {
			decision = "Direct Stream"
		}
		bwMbps := 0.0
		if kb := toFloat(s.Bandwidth); kb > 0 {
			bwMbps = float64(int(kb/100.0+0.5)) / 10.0
		}
		thumb := s.GrandparentThumb
		if isTrack {
			if s.ParentThumb != "" {
				thumb = s.ParentThumb
			} else if s.Thumb != "" {
				thumb = s.Thumb
			}
		} else if thumb == "" {
			thumb = s.Thumb
		}
		out.Streams = append(out.Streams, Stream{
			Title:         title,
			Subtitle:      subtitle,
			User:          s.User,
			Player:        s.Player,
			Thumb:         thumb,
			ProgressPct:   toFloat(s.ProgressPercent),
			ElapsedSec:    int(toFloat(s.ViewOffset) / 1000.0),
			DurationSec:   int(toFloat(s.Duration) / 1000.0),
			State:         strings.ToLower(s.State),
			Decision:      decision,
			Quality:       s.StreamVideoFullResolution,
			BandwidthMbps: bwMbps,
			MediaType:     s.MediaType,
		})
	}
	return out
}

func toFloat(v any) float64 {
	switch x := v.(type) {
	case float64:
		return x
	case int:
		return float64(x)
	case string:
		f, _ := strconv.ParseFloat(strings.TrimSpace(x), 64)
		return f
	default:
		return 0
	}
}

func toInt(v any) int {
	return int(toFloat(v))
}

func fetchAdGuard(ctx context.Context, c *http.Client, base, user, pass string) Stats {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, base+"/control/status", nil)
	if err != nil {
		return Stats{Error: err.Error()}
	}
	if user != "" || pass != "" {
		req.SetBasicAuth(user, pass)
	}
	var status struct {
		ProtectionEnabled bool `json:"protection_enabled"`
	}
	resp, err := c.Do(req)
	if err != nil {
		return Stats{Error: err.Error()}
	}
	if resp.StatusCode >= 300 {
		_ = resp.Body.Close()
		return Stats{Error: fmt.Sprintf("HTTP %d", resp.StatusCode)}
	}
	_ = json.NewDecoder(resp.Body).Decode(&status)
	_ = resp.Body.Close()

	req2, _ := http.NewRequestWithContext(ctx, http.MethodGet, base+"/control/stats", nil)
	if user != "" || pass != "" {
		req2.SetBasicAuth(user, pass)
	}
	var st struct {
		NumDNSQueries   int     `json:"num_dns_queries"`
		NumBlocked      int     `json:"num_blocked_filtering"`
		AvgProcessTime  float64 `json:"avg_processing_time"`
	}
	resp2, err := c.Do(req2)
	if err == nil {
		_ = json.NewDecoder(resp2.Body).Decode(&st)
		_ = resp2.Body.Close()
	}
	pct := 0.0
	if st.NumDNSQueries > 0 {
		pct = float64(st.NumBlocked) / float64(st.NumDNSQueries) * 100
	}
	return Stats{
		Metrics: []Metric{
			{Label: "Queries", Value: strconv.Itoa(st.NumDNSQueries)},
			{Label: "Blocked", Value: fmt.Sprintf("%.1f%%", pct), Accent: "green"},
			{Label: "Latency", Value: fmt.Sprintf("%.1f ms", st.AvgProcessTime*1000)},
		},
		Toggles: []Toggle{
			{Key: "protection", Label: "Protection", Enabled: status.ProtectionEnabled},
		},
	}
}

func RunAction(ctx context.Context, svc config.Service, action string, value bool, skipTLS bool) error {
	if svc.Type == "adguard" && action == "protection" {
		c := httpClient(skipTLS)
		base := apiBase(svc)
		body, _ := json.Marshal(map[string]bool{"enabled": value})
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, base+"/control/protection", bytes.NewReader(body))
		if err != nil {
			return err
		}
		req.Header.Set("Content-Type", "application/json")
		if u, p := svc.Options["username"], svc.Options["password"]; u != "" || p != "" {
			req.SetBasicAuth(u, p)
		}
		resp, err := c.Do(req)
		if err != nil {
			return err
		}
		defer func() { _ = resp.Body.Close() }()
		if resp.StatusCode >= 300 {
			return fmt.Errorf("adguard returned HTTP %d", resp.StatusCode)
		}
		return nil
	}
	return errors.New("unsupported action for service")
}

func fetchArcane(ctx context.Context, c *http.Client, base, envID, key string) Stats {
	if envID == "" {
		envID = "0"
	}
	hdr := map[string]string{}
	if key != "" {
		hdr["X-API-Key"] = key
	}

	// Arcane v2+ (/api/agents/{id}/containers/counts + /images/updates/summary)
	var v2Counts struct {
		Data struct {
			Running int `json:"runningContainers"`
			Stopped int `json:"stoppedContainers"`
			Total   int `json:"totalContainers"`
			Updates int `json:"updatesAvailable"`
		} `json:"data"`
	}
	if err := doJSON(ctx, c, http.MethodGet, fmt.Sprintf("%s/api/agents/%s/containers/counts", base, envID), hdr, nil, &v2Counts); err == nil {
		updates := v2Counts.Data.Updates
		var imgSum struct {
			Data struct {
				ImagesWithUpdates int `json:"imagesWithUpdates"`
			} `json:"data"`
		}
		if doJSON(ctx, c, http.MethodGet, fmt.Sprintf("%s/api/agents/%s/images/updates/summary", base, envID), hdr, nil, &imgSum) == nil {
			updates = imgSum.Data.ImagesWithUpdates
		}
		return Stats{
			Metrics: []Metric{
				{Label: "Running", Value: strconv.Itoa(v2Counts.Data.Running), Accent: "green"},
				{Label: "Stopped", Value: strconv.Itoa(v2Counts.Data.Stopped)},
				{Label: "Total", Value: strconv.Itoa(v2Counts.Data.Total)},
				{Label: "Updates", Value: strconv.Itoa(updates), Accent: accentIfPos(updates, "amber")},
			},
		}
	}

	// Legacy Arcane fallback (/api/environments/{id}/containers/counts)
	var res struct {
		RunningContainers int `json:"runningContainers"`
		StoppedContainers int `json:"stoppedContainers"`
		TotalContainers   int `json:"totalContainers"`
		ImageUpdates      int `json:"imageUpdates"`
		Data              struct {
			Running int `json:"running"`
			Stopped int `json:"stopped"`
			Total   int `json:"total"`
			Updates int `json:"image_updates"`
		} `json:"data"`
	}
	path := fmt.Sprintf("%s/api/environments/%s/containers/counts", base, envID)
	if err := doJSON(ctx, c, http.MethodGet, path, hdr, nil, &res); err != nil {
		var health struct {
			Status string `json:"status"`
		}
		if err2 := doJSON(ctx, c, http.MethodGet, base+"/api/health", hdr, nil, &health); err2 != nil {
			return Stats{Error: err.Error()}
		}
		return Stats{Metrics: []Metric{{Label: "Status", Value: health.Status, Accent: "green"}}}
	}
	running := res.RunningContainers
	stopped := res.StoppedContainers
	total := res.TotalContainers
	updates := res.ImageUpdates
	if total == 0 && res.Data.Total > 0 {
		running = res.Data.Running
		stopped = res.Data.Stopped
		total = res.Data.Total
		updates = res.Data.Updates
	}
	return Stats{
		Metrics: []Metric{
			{Label: "Running", Value: strconv.Itoa(running), Accent: "green"},
			{Label: "Stopped", Value: strconv.Itoa(stopped)},
			{Label: "Total", Value: strconv.Itoa(total)},
			{Label: "Updates", Value: strconv.Itoa(updates), Accent: accentIfPos(updates, "amber")},
		},
	}
}

func fetchCustomAPI(ctx context.Context, c *http.Client, url, mappings, token string) Stats {
	hdr := map[string]string{}
	if token != "" {
		hdr["Authorization"] = "Bearer " + token
	}
	var payload any
	if err := doJSON(ctx, c, http.MethodGet, url, hdr, nil, &payload); err != nil {
		return Stats{Error: err.Error()}
	}
	lines := strings.Split(mappings, "\n")
	var metrics []Metric
	for _, raw := range lines {
		line := strings.TrimSpace(raw)
		if line == "" {
			continue
		}
		parts := strings.SplitN(line, ":", 2)
		if len(parts) != 2 {
			continue
		}
		label := strings.TrimSpace(parts[0])
		path := strings.TrimSpace(parts[1])
		val := lookupPath(payload, path)
		if val != "" {
			metrics = append(metrics, Metric{Label: label, Value: val})
		}
	}
	return Stats{Metrics: metrics}
}

func lookupPath(root any, path string) string {
	cur := root
	for _, seg := range strings.Split(path, ".") {
		m, ok := cur.(map[string]any)
		if !ok {
			return ""
		}
		cur, ok = m[seg]
		if !ok {
			return ""
		}
	}
	switch v := cur.(type) {
	case string:
		return v
	case float64:
		if v == float64(int64(v)) {
			return strconv.FormatInt(int64(v), 10)
		}
		return fmt.Sprintf("%.2f", v)
	case bool:
		return strconv.FormatBool(v)
	default:
		b, err := json.Marshal(v)
		if err != nil {
			return ""
		}
		return string(b)
	}
}

func fetchDomainSSL(ctx context.Context, c *http.Client, svc config.Service) Stats {
	domain := strings.TrimSpace(svc.Options["domain"])
	if domain == "" {
		return Stats{Error: "missing domain"}
	}
	var metrics []Metric

	// 1. Domain expiration via RDAP (zero API keys)
	var rdap struct {
		Events []struct {
			EventAction string `json:"eventAction"`
			EventDate   string `json:"eventDate"`
		} `json:"events"`
	}
	if err := doJSON(ctx, c, http.MethodGet, "https://rdap.org/domain/"+domain, nil, nil, &rdap); err == nil {
		for _, ev := range rdap.Events {
			if strings.EqualFold(ev.EventAction, "expiration") {
				if exp, err := time.Parse(time.RFC3339, ev.EventDate); err == nil {
					days := int(time.Until(exp).Hours() / 24)
					metrics = append(metrics, Metric{
						Label:  "Domain",
						Value:  fmt.Sprintf("%dd", days),
						Accent: expiryAccent(days),
					})
					break
				}
			}
		}
	}

	// 2. TLS certificate expiration via direct crypto/tls handshake
	tlsHost := strings.TrimSpace(svc.Options["tlsHost"])
	if tlsHost == "" {
		tlsHost = net.JoinHostPort(domain, "443")
	} else if !strings.Contains(tlsHost, ":") {
		tlsHost = net.JoinHostPort(tlsHost, "443")
	}
	serverName := strings.TrimSpace(svc.Options["tlsServerName"])
	if serverName == "" {
		serverName = domain
	}
	d := &net.Dialer{Timeout: 3500 * time.Millisecond}
	conn, err := tls.DialWithDialer(d, "tcp", tlsHost, &tls.Config{
		ServerName:         serverName,
		InsecureSkipVerify: true,
	})
	if err == nil {
		state := conn.ConnectionState()
		_ = conn.Close()
		if len(state.PeerCertificates) > 0 {
			days := int(time.Until(state.PeerCertificates[0].NotAfter).Hours() / 24)
			metrics = append(metrics, Metric{
				Label:  "SSL",
				Value:  fmt.Sprintf("%dd", days),
				Accent: expiryAccent(days),
			})
		}
	}

	if len(metrics) == 0 {
		return Stats{Error: "could not read domain or SSL expiry"}
	}
	return Stats{Metrics: metrics}
}

func expiryAccent(days int) string {
	switch {
	case days <= 7:
		return "red"
	case days <= 20:
		return "amber"
	default:
		return "green"
	}
}

func accentIfPos(n int, color string) string {
	if n > 0 {
		return color
	}
	return ""
}

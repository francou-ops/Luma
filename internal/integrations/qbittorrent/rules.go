package qbittorrent

import (
	"math"
	"net/url"
	"strings"

	"github.com/francou-ops/dashboard-homelab/internal/config"
)

// EvaluatedTorrent is the sanitized, rule-evaluated torrent payload sent to the frontend.
// Full tracker announce URLs (which may contain passkeys) are NEVER included.
type EvaluatedTorrent struct {
	Hash            string  `json:"hash"`
	Name            string  `json:"name"`
	SizeBytes       int64   `json:"sizeBytes"`
	SizeGB          float64 `json:"sizeGB"`
	Ratio           float64 `json:"ratio"`
	SeedDays        float64 `json:"seedDays"`
	SeedingSeconds  int64   `json:"seedingSeconds"`
	Progress        float64 `json:"progress"`
	State           string  `json:"state"`
	Category        string  `json:"category"`
	TrackerHost     string  `json:"trackerHost"`
	TrackerAlias    string  `json:"trackerAlias"`
	AddedOn         int64   `json:"addedOn"`
	CompletionOn    int64   `json:"completionOn"`
	DlSpeed         int64   `json:"dlSpeed"`
	UpSpeed         int64   `json:"upSpeed"`
	NumSeeds        int     `json:"numSeeds"`
	NumLeechs       int     `json:"numLeechs"`
	StatusGroup     string  `json:"statusGroup"` // "ready", "progress", "early", "downloading", "paused", "error"
	RuleName        string  `json:"ruleName"`
	RuleMode        string  `json:"ruleMode"`
	MinRatio        float64 `json:"minRatio"`
	MinSeedDays     float64 `json:"minSeedDays"`
	RatioMet        bool    `json:"ratioMet"`
	TimeMet         bool    `json:"timeMet"`
	Ready           bool    `json:"ready"`
	RatioProgress   float64 `json:"ratioProgress"`
	TimeProgress    float64 `json:"timeProgress"`
	OverallProgress float64 `json:"overallProgress"`
}

// RawTorrent models the subset of fields returned by qBittorrent /api/v2/torrents/info.
type RawTorrent struct {
	Hash         string  `json:"hash"`
	Name         string  `json:"name"`
	Size         int64   `json:"size"`
	TotalSize    int64   `json:"total_size"`
	Ratio        float64 `json:"ratio"`
	SeedingTime  int64   `json:"seeding_time"`
	Progress     float64 `json:"progress"`
	State        string  `json:"state"`
	Category     string  `json:"category"`
	Tracker      string  `json:"tracker"`
	AddedOn      int64   `json:"added_on"`
	CompletionOn int64   `json:"completion_on"`
	DlSpeed      int64   `json:"dlspeed"`
	UpSpeed      int64   `json:"upspeed"`
	NumSeeds     int     `json:"num_seeds"`
	NumLeechs    int     `json:"num_leechs"`
}

// Summary aggregates counts and reclaimable size across all evaluated torrents.
type Summary struct {
	Total             int     `json:"total"`
	Ready             int     `json:"ready"`
	Progress          int     `json:"progress"`
	Early             int     `json:"early"`
	Downloading       int     `json:"downloading"`
	Paused            int     `json:"paused"`
	Error             int     `json:"error"`
	TotalSizeBytes    int64   `json:"totalSizeBytes"`
	ReadySizeBytes    int64   `json:"readySizeBytes"`
	ReadySizeGB       float64 `json:"readySizeGB"`
	DownloadSpeed     int64   `json:"downloadSpeed"`
	UploadSpeed       int64   `json:"uploadSpeed"`
}

func ExtractTrackerHost(raw string) string {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return ""
	}
	u, err := url.Parse(raw)
	if err != nil {
		return ""
	}
	return strings.ToLower(u.Hostname())
}

func matchRule(host string, cfg config.QBitRulesConfig) (ruleName, mode string, minRatio, minDays float64) {
	mode = cfg.Mode
	if mode != "all" {
		mode = "any"
	}
	minRatio = cfg.MinRatio
	minDays = cfg.MinSeedDays
	ruleName = "Default"
	if host == "" {
		return
	}
	for _, tr := range cfg.TrackerRules {
		for _, h := range tr.Hosts {
			h = strings.ToLower(strings.TrimSpace(h))
			if h == "" {
				continue
			}
			if host == h || strings.HasSuffix(host, "."+h) {
				if tr.Name != "" {
					ruleName = tr.Name
				} else {
					ruleName = h
				}
				if tr.Mode == "all" {
					mode = "all"
				} else {
					mode = "any"
				}
				return ruleName, mode, tr.MinRatio, tr.MinSeedDays
			}
		}
	}
	return
}

func Evaluate(raw RawTorrent, rules config.QBitRulesConfig) EvaluatedTorrent {
	size := raw.TotalSize
	if size <= 0 {
		size = raw.Size
	}
	host := ExtractTrackerHost(raw.Tracker)
	ruleName, mode, minRatio, minDays := matchRule(host, rules)
	alias := host
	if ruleName != "Default" {
		alias = ruleName
	} else if alias == "" {
		alias = "No tracker"
	}

	seedDays := float64(raw.SeedingTime) / 86400.0
	if seedDays < 0 {
		seedDays = 0
	}

	ratioProgress := 100.0
	ratioMet := true
	if minRatio > 0 {
		ratioProgress = clampPct(raw.Ratio / minRatio * 100.0)
		ratioMet = raw.Ratio >= minRatio
	}

	timeProgress := 100.0
	timeMet := true
	if minDays > 0 {
		timeProgress = clampPct(seedDays / minDays * 100.0)
		timeMet = seedDays >= minDays
	}

	var ready bool
	var overall float64
	if mode == "all" {
		ready = ratioMet && timeMet
		overall = math.Min(ratioProgress, timeProgress)
	} else {
		ready = ratioMet || timeMet
		overall = math.Max(ratioProgress, timeProgress)
	}

	warnPct := rules.WarnProgressPct
	if warnPct <= 0 || warnPct >= 100 {
		warnPct = 70
	}

	status := classifyState(raw.State, ready, overall, warnPct)

	return EvaluatedTorrent{
		Hash:            raw.Hash,
		Name:            raw.Name,
		SizeBytes:       size,
		SizeGB:          math.Round((float64(size)/(1024*1024*1024))*100) / 100,
		Ratio:           math.Round(raw.Ratio*100) / 100,
		SeedDays:        math.Round(seedDays*10) / 10,
		SeedingSeconds:  raw.SeedingTime,
		Progress:        clampPct(raw.Progress * 100.0),
		State:           raw.State,
		Category:        raw.Category,
		TrackerHost:     host,
		TrackerAlias:    alias,
		AddedOn:         raw.AddedOn,
		CompletionOn:    raw.CompletionOn,
		DlSpeed:         raw.DlSpeed,
		UpSpeed:         raw.UpSpeed,
		NumSeeds:        raw.NumSeeds,
		NumLeechs:       raw.NumLeechs,
		StatusGroup:     status,
		RuleName:        ruleName,
		RuleMode:        mode,
		MinRatio:        minRatio,
		MinSeedDays:     minDays,
		RatioMet:        ratioMet,
		TimeMet:         timeMet,
		Ready:           ready,
		RatioProgress:   math.Round(ratioProgress*10) / 10,
		TimeProgress:    math.Round(timeProgress*10) / 10,
		OverallProgress: math.Round(overall*10) / 10,
	}
}

func classifyState(state string, ready bool, overallPct, warnPct float64) string {
	switch state {
	case "error", "missingFiles", "unknown":
		return "error"
	case "pausedUP", "pausedDL", "stoppedUP", "stoppedDL":
		return "paused"
	case "downloading", "metaDL", "stalledDL", "queuedDL", "forcedDL", "allocating", "checkingDL", "checkingUP", "checkingResumeData", "moving":
		return "downloading"
	default:
		if ready {
			return "ready"
		}
		if overallPct >= warnPct {
			return "progress"
		}
		return "early"
	}
}

func BuildSummary(list []EvaluatedTorrent) Summary {
	var s Summary
	s.Total = len(list)
	for _, t := range list {
		s.TotalSizeBytes += t.SizeBytes
		s.DownloadSpeed += t.DlSpeed
		s.UploadSpeed += t.UpSpeed
		switch t.StatusGroup {
		case "ready":
			s.Ready++
			s.ReadySizeBytes += t.SizeBytes
		case "progress":
			s.Progress++
		case "early":
			s.Early++
		case "downloading":
			s.Downloading++
		case "paused":
			s.Paused++
		case "error":
			s.Error++
		}
	}
	s.ReadySizeGB = math.Round((float64(s.ReadySizeBytes)/(1024*1024*1024))*100) / 100
	return s
}

func clampPct(v float64) float64 {
	if v < 0 {
		return 0
	}
	if v > 100 {
		return 100
	}
	return v
}

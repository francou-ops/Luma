package cleanup

import (
	"fmt"
	"math"
	"sort"
	"strings"
	"time"

	"github.com/francou-ops/dashboard-homelab/internal/config"
)

// MediaItem represents a normalized Plex movie or show enriched with watch history and *arr metadata.
// Usernames, emails, account IDs, and API secrets are never stored in this struct.
type MediaItem struct {
	MediaServerID       string
	LibraryID           string
	MediaType           string // "movie" or "show"
	Title               string
	Year                int
	TMDBID              int
	TVDBID              int
	AddedAt             int64
	OwnerViewCount      int
	OwnerLastViewedAt   int64
	HistoryViewCount    int
	HistoryLastViewedAt int64
	LastEpisodeAddedAt  int64
	EpisodeCount        int
	ViewedEpisodeCount  int
	SizeBytes           int64
	ArrServiceID        string
	ArrType             string // "radarr" or "sonarr"
	ArrID               int
	ArrHasFile          bool
	ArrMonitored        bool
}

// ProposalItem is the sanitized, rule-evaluated item returned to the frontend.
type ProposalItem struct {
	MediaServerID      string  `json:"mediaServerId"`
	LibraryID          string  `json:"libraryId"`
	RuleID             string  `json:"ruleId"`
	RuleName           string  `json:"ruleName"`
	MediaType          string  `json:"mediaType"`
	Title              string  `json:"title"`
	Year               int     `json:"year,omitempty"`
	TMDBID             int     `json:"tmdbId,omitempty"`
	TVDBID             int     `json:"tvdbId,omitempty"`
	SizeBytes          int64   `json:"sizeBytes"`
	SizeGB             float64 `json:"sizeGB"`
	AddedAt            int64   `json:"addedAt,omitempty"`
	LastViewedAt       int64   `json:"lastViewedAt,omitempty"`
	LastEpisodeAddedAt int64   `json:"lastEpisodeAddedAt,omitempty"`
	DaysSinceAdded     int     `json:"daysSinceAdded"`
	DaysSinceLastView  int     `json:"daysSinceLastView"`  // -1 if never watched
	DaysSinceLastEpAdd int     `json:"daysSinceLastEpAdd"` // -1 if N/A
	EffectiveViews     int     `json:"effectiveViews"`
	EpisodeCount       int     `json:"episodeCount,omitempty"`
	ViewedEpisodeCount int     `json:"viewedEpisodeCount,omitempty"`
	Matched            bool    `json:"matched"`
	Excluded           bool    `json:"excluded"`
	ExclusionRuleID    string  `json:"exclusionRuleId,omitempty"`
	MatchReasonCode    string  `json:"matchReasonCode"` // "never_watched", "stale_view", "both", "excluded", "monitored"
	MatchReason        string  `json:"matchReason"`
	ArrServiceID       string  `json:"arrServiceId,omitempty"`
	ArrType            string  `json:"arrType,omitempty"`
	ArrID              int     `json:"arrId,omitempty"`
	ArrMonitored       bool    `json:"arrMonitored,omitempty"`
	CanDelete          bool    `json:"canDelete"`
}

// Summary aggregates counts and reclaimable size across evaluated proposals.
type Summary struct {
	TotalProposals int     `json:"totalProposals"`
	NeverWatched   int     `json:"neverWatched"`
	StaleView      int     `json:"staleView"`
	Excluded       int     `json:"excluded"`
	TotalSizeBytes int64   `json:"totalSizeBytes"`
	TotalSizeGB    float64 `json:"totalSizeGB"`
	EvaluatedAt    int64   `json:"evaluatedAt"`
	Cached         bool    `json:"cached"`
}

// Result is the full API response payload for GET /api/cleanup/proposals.
type Result struct {
	Items    []ProposalItem       `json:"items"`
	Summary  Summary              `json:"summary"`
	Warnings []string             `json:"warnings,omitempty"`
	Rules    []config.CleanupRule `json:"rules"`
}

func daysSince(ts int64, now int64) int {
	if ts <= 0 || now <= ts {
		return 0
	}
	return int((now - ts) / 86400)
}

func findExclusion(item MediaItem, ruleID string, exclusions []config.CleanupExclusion) (bool, string) {
	for _, ex := range exclusions {
		if ex.MediaServerID != item.MediaServerID {
			continue
		}
		if ex.RuleID == "" || ex.RuleID == ruleID {
			return true, ex.RuleID
		}
	}
	return false, ""
}

// EvaluateRule applies a single CleanupRule against a slice of normalized media items.
// Returned items include matching proposals as well as items excluded from this rule so
// users can inspect and restore ignored items from the UI.
func EvaluateRule(items []MediaItem, rule config.CleanupRule, exclusions []config.CleanupExclusion, now time.Time) []ProposalItem {
	nowUnix := now.Unix()
	out := make([]ProposalItem, 0)

	for _, item := range items {
		sizeGB := round2(float64(item.SizeBytes) / (1024 * 1024 * 1024))
		if rule.MinSizeGB > 0 && sizeGB < rule.MinSizeGB {
			continue
		}
		if rule.MaxSizeGB > 0 && sizeGB > rule.MaxSizeGB {
			continue
		}

		effViews := item.OwnerViewCount
		effLastView := item.OwnerLastViewedAt
		if rule.WatchScope != "owner" {
			if item.HistoryViewCount > effViews {
				effViews = item.HistoryViewCount
			}
			if item.HistoryLastViewedAt > effLastView {
				effLastView = item.HistoryLastViewedAt
			}
		}

		dAdded := daysSince(item.AddedAt, nowUnix)
		dLastView := -1
		if effLastView > 0 {
			dLastView = daysSince(effLastView, nowUnix)
		}

		lastEpRef := item.LastEpisodeAddedAt
		if rule.MediaType == "show" && rule.RespectShowAddedDate && item.AddedAt > lastEpRef {
			lastEpRef = item.AddedAt
		}
		dLastEpAdd := -1
		if rule.MediaType == "show" && lastEpRef > 0 {
			dLastEpAdd = daysSince(lastEpRef, nowUnix)
		}

		// Section 0: Never watched and added long enough ago.
		sec0 := rule.MinUnwatchedAddedDays > 0 &&
			item.AddedAt > 0 &&
			dAdded > rule.MinUnwatchedAddedDays &&
			effViews == 0

		// Section 1: Watched previously, but stale beyond threshold (and for shows, no recent episodes).
		sec1 := false
		if rule.MinDaysSinceLastView > 0 && effLastView > 0 && dLastView > rule.MinDaysSinceLastView {
			if rule.MediaType == "show" && rule.RequireNoNewEpDays > 0 {
				sec1 = lastEpRef > 0 && dLastEpAdd > rule.RequireNoNewEpDays
			} else {
				sec1 = true
			}
		}

		excluded, exRuleID := findExclusion(item, rule.ID, exclusions)
		if !sec0 && !sec1 && !excluded {
			continue
		}

		reasonCode := ""
		reason := ""
		matched := sec0 || sec1

		if excluded {
			matched = false
			reasonCode = "excluded"
			reason = "Excluded (protected)"
		} else if rule.ProtectMonitored && item.ArrMonitored {
			matched = false
			reasonCode = "monitored"
			reason = "Protected (monitored in *arr)"
		} else if sec0 && sec1 {
			reasonCode = "both"
			reason = formatReasonBoth(rule, dAdded, dLastView, dLastEpAdd)
		} else if sec0 {
			reasonCode = "never_watched"
			reason = fmt.Sprintf("Unwatched · added %dd ago (>%dd)", dAdded, rule.MinUnwatchedAddedDays)
		} else if sec1 {
			reasonCode = "stale_view"
			if rule.MediaType == "show" && rule.RequireNoNewEpDays > 0 {
				reason = fmt.Sprintf("Last view %dd ago (>%dd) · no new ep %dd (>%dd)", dLastView, rule.MinDaysSinceLastView, dLastEpAdd, rule.RequireNoNewEpDays)
			} else {
				reason = fmt.Sprintf("Last view %dd ago (>%dd)", dLastView, rule.MinDaysSinceLastView)
			}
		}

		out = append(out, ProposalItem{
			MediaServerID:      item.MediaServerID,
			LibraryID:          item.LibraryID,
			RuleID:             rule.ID,
			RuleName:           rule.Name,
			MediaType:          item.MediaType,
			Title:              item.Title,
			Year:               item.Year,
			TMDBID:             item.TMDBID,
			TVDBID:             item.TVDBID,
			SizeBytes:          item.SizeBytes,
			SizeGB:             sizeGB,
			AddedAt:            item.AddedAt,
			LastViewedAt:       effLastView,
			LastEpisodeAddedAt: item.LastEpisodeAddedAt,
			DaysSinceAdded:     dAdded,
			DaysSinceLastView:  dLastView,
			DaysSinceLastEpAdd: dLastEpAdd,
			EffectiveViews:     effViews,
			EpisodeCount:       item.EpisodeCount,
			ViewedEpisodeCount: item.ViewedEpisodeCount,
			Matched:            matched,
			Excluded:           excluded,
			ExclusionRuleID:    exRuleID,
			MatchReasonCode:    reasonCode,
			MatchReason:        reason,
			ArrServiceID:       item.ArrServiceID,
			ArrType:            item.ArrType,
			ArrID:              item.ArrID,
			ArrMonitored:       item.ArrMonitored,
			CanDelete:          item.ArrID > 0 && item.ArrServiceID != "",
		})
	}

	sort.Slice(out, func(i, j int) bool {
		if out[i].Matched != out[j].Matched {
			return out[i].Matched
		}
		return out[i].SizeBytes > out[j].SizeBytes
	})
	return out
}

func formatReasonBoth(rule config.CleanupRule, dAdded, dLastView, dLastEpAdd int) string {
	if rule.MediaType == "show" && rule.RequireNoNewEpDays > 0 {
		return fmt.Sprintf("Unwatched (%dd) · last view %dd · no new ep %dd", dAdded, dLastView, dLastEpAdd)
	}
	return fmt.Sprintf("Added %dd ago (>%dd) · last view %dd ago (>%dd)", dAdded, rule.MinUnwatchedAddedDays, dLastView, rule.MinDaysSinceLastView)
}

// BuildSummary calculates aggregate KPIs for a slice of ProposalItems.
func BuildSummary(items []ProposalItem, evaluatedAt int64, cached bool) Summary {
	var s Summary
	s.EvaluatedAt = evaluatedAt
	s.Cached = cached
	for _, it := range items {
		if it.Excluded {
			s.Excluded++
			continue
		}
		if !it.Matched {
			continue
		}
		s.TotalProposals++
		s.TotalSizeBytes += it.SizeBytes
		switch it.MatchReasonCode {
		case "never_watched":
			s.NeverWatched++
		case "stale_view", "both":
			s.StaleView++
		}
	}
	s.TotalSizeGB = round2(float64(s.TotalSizeBytes) / (1024 * 1024 * 1024))
	return s
}

func round2(v float64) float64 {
	return math.Round(v*100) / 100
}

// NormalizeTitle prepares a media title for cross-endpoint matching.
func NormalizeTitle(s string) string {
	return strings.ToLower(strings.TrimSpace(s))
}

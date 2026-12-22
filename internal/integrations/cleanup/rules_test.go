package cleanup

import (
	"testing"
	"time"

	"github.com/francou-ops/dashboard-homelab/internal/config"
)

func TestEvaluateMovieRules(t *testing.T) {
	now := time.Unix(1790000000, 0)
	day := int64(86400)
	rule := config.CleanupRule{
		ID:                    "r-movies",
		Name:                  "Movies",
		Enabled:               true,
		LibraryID:             "1",
		MediaType:             "movie",
		MinUnwatchedAddedDays: 60,
		MinDaysSinceLastView:  90,
		WatchScope:            "any_user",
	}

	items := []MediaItem{
		{
			MediaServerID: "1",
			Title:         "Old Unwatched",
			MediaType:     "movie",
			AddedAt:       now.Unix() - 75*day,
			SizeBytes:     10 * 1024 * 1024 * 1024,
			ArrServiceID:  "radarr",
			ArrID:         10,
		},
		{
			MediaServerID:       "2",
			Title:               "Watched Recently By Other User",
			MediaType:           "movie",
			AddedAt:             now.Unix() - 120*day,
			OwnerViewCount:      0,
			HistoryViewCount:    1,
			HistoryLastViewedAt: now.Unix() - 15*day,
			SizeBytes:           5 * 1024 * 1024 * 1024,
		},
		{
			MediaServerID:     "3",
			Title:             "Stale Watch",
			MediaType:         "movie",
			AddedAt:           now.Unix() - 200*day,
			OwnerViewCount:    1,
			OwnerLastViewedAt: now.Unix() - 120*day,
			SizeBytes:         8 * 1024 * 1024 * 1024,
		},
		{
			MediaServerID: "4",
			Title:         "New Unwatched",
			MediaType:     "movie",
			AddedAt:       now.Unix() - 10*day,
			SizeBytes:     4 * 1024 * 1024 * 1024,
		},
	}

	got := EvaluateRule(items, rule, nil, now)
	if len(got) != 2 {
		t.Fatalf("expected 2 proposals, got %d: %+v", len(got), got)
	}
	if got[0].MediaServerID != "1" || got[0].MatchReasonCode != "never_watched" || !got[0].CanDelete {
		t.Fatalf("unexpected first proposal: %+v", got[0])
	}
	if got[1].MediaServerID != "3" || got[1].MatchReasonCode != "stale_view" {
		t.Fatalf("unexpected second proposal: %+v", got[1])
	}
}

func TestEvaluateShowReimportAndExclusion(t *testing.T) {
	now := time.Unix(1790000000, 0)
	day := int64(86400)
	items := []MediaItem{
		{
			MediaServerID:      "100",
			Title:              "Reimported Show",
			MediaType:          "show",
			AddedAt:            now.Unix() - 30*day,
			LastEpisodeAddedAt: now.Unix() - 180*day,
			OwnerViewCount:     3,
			OwnerLastViewedAt:  now.Unix() - 150*day,
			SizeBytes:          12 * 1024 * 1024 * 1024,
		},
		{
			MediaServerID:      "200",
			Title:              "Excluded Show",
			MediaType:          "show",
			AddedAt:            now.Unix() - 200*day,
			LastEpisodeAddedAt: now.Unix() - 200*day,
			SizeBytes:          20 * 1024 * 1024 * 1024,
		},
	}
	exclusions := []config.CleanupExclusion{
		{MediaServerID: "200", MediaType: "show", Title: "Excluded Show", RuleID: "r-shows"},
	}

	rule := config.CleanupRule{
		ID:                    "r-shows",
		Name:                  "Shows",
		Enabled:               true,
		LibraryID:             "2",
		MediaType:             "show",
		MinUnwatchedAddedDays: 90,
		MinDaysSinceLastView:  90,
		RequireNoNewEpDays:    90,
		WatchScope:            "any_user",
		RespectShowAddedDate:  false,
	}
	got := EvaluateRule(items, rule, exclusions, now)
	if len(got) != 2 {
		t.Fatalf("expected 2 items (1 matched + 1 excluded), got %d", len(got))
	}
	sum := BuildSummary(got, now.Unix(), false)
	if sum.TotalProposals != 1 || sum.Excluded != 1 {
		t.Fatalf("unexpected summary: %+v", sum)
	}

	rule.RespectShowAddedDate = true
	got2 := EvaluateRule(items, rule, exclusions, now)
	sum2 := BuildSummary(got2, now.Unix(), false)
	if sum2.TotalProposals != 0 || sum2.Excluded != 1 {
		t.Fatalf("expected 0 proposals when respecting show addedAt, got %+v", sum2)
	}
}

func TestEvaluateMinSizeGB(t *testing.T) {
	now := time.Unix(1790000000, 0)
	day := int64(86400)
	rule := config.CleanupRule{
		ID:                    "r-gb",
		MediaType:             "movie",
		MinUnwatchedAddedDays: 30,
		MinSizeGB:             10,
	}
	items := []MediaItem{
		{MediaServerID: "s1", MediaType: "movie", AddedAt: now.Unix() - 40*day, SizeBytes: 5 * 1024 * 1024 * 1024},
		{MediaServerID: "s2", MediaType: "movie", AddedAt: now.Unix() - 40*day, SizeBytes: 15 * 1024 * 1024 * 1024},
	}
	got := EvaluateRule(items, rule, nil, now)
	if len(got) != 1 || got[0].MediaServerID != "s2" {
		t.Fatalf("expected only large movie, got %+v", got)
	}
}

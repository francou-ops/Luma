package qbittorrent

import (
	"testing"

	"github.com/francou-ops/dashboard-homelab/internal/config"
)

func TestExtractTrackerHostStripsPasskey(t *testing.T) {
	raw := "https://tracker.example.org:443/a/secret-passkey-12345/announce?token=abc"
	got := ExtractTrackerHost(raw)
	if got != "tracker.example.org" {
		t.Fatalf("expected tracker.example.org, got %q", got)
	}
}

func TestEvaluateRulesAnyAndAll(t *testing.T) {
	rules := config.QBitRulesConfig{
		MinRatio:        1.0,
		MinSeedDays:     10,
		Mode:            "any",
		WarnProgressPct: 70,
		TrackerRules: []config.TrackerRule{
			{
				Name:        "PrivateTracker",
				Hosts:       []string{"tracker.one.org", "tracker.two.org"},
				MinRatio:    1.0,
				MinSeedDays: 10,
				Mode:        "any",
			},
			{
				Name:        "StrictTracker",
				Hosts:       []string{"strict.example.org"},
				MinRatio:    2.0,
				MinSeedDays: 14,
				Mode:        "all",
			},
		},
	}

	// Ready by seed days even with low ratio (Mode: any)
	e1 := Evaluate(RawTorrent{
		Hash:        "h1",
		Name:        "Movie 1",
		TotalSize:   5 * 1024 * 1024 * 1024,
		Ratio:       0.12,
		SeedingTime: 12 * 86400,
		State:       "stalledUP",
		Tracker:     "https://tracker.two.org/passkey/announce",
	}, rules)
	if e1.StatusGroup != "ready" || !e1.Ready || e1.TrackerAlias != "PrivateTracker" {
		t.Fatalf("expected ready/PrivateTracker, got group=%s ready=%v alias=%s", e1.StatusGroup, e1.Ready, e1.TrackerAlias)
	}
	if e1.SizeGB != 5 {
		t.Fatalf("expected 5 GB, got %v", e1.SizeGB)
	}

	// In progress (>=70% of 10d = 7d+)
	e2 := Evaluate(RawTorrent{
		Hash:        "h2",
		Ratio:       0.1,
		SeedingTime: 8 * 86400,
		State:       "stalledUP",
		Tracker:     "https://tracker.one.org/announce",
	}, rules)
	if e2.StatusGroup != "progress" {
		t.Fatalf("expected progress, got %s", e2.StatusGroup)
	}

	// Strict tracker (Mode: all) - time met, ratio not met -> early/progress based on min progress
	e3 := Evaluate(RawTorrent{
		Hash:        "h3",
		Ratio:       0.5,
		SeedingTime: 20 * 86400,
		State:       "stalledUP",
		Tracker:     "https://strict.example.org/announce",
	}, rules)
	if e3.Ready || e3.StatusGroup != "early" {
		t.Fatalf("expected not ready & early, got ready=%v group=%s", e3.Ready, e3.StatusGroup)
	}

	// Early (<70%)
	e4 := Evaluate(RawTorrent{
		Hash:        "h4",
		Ratio:       0.05,
		SeedingTime: 3 * 86400,
		State:       "stalledUP",
	}, rules)
	if e4.StatusGroup != "early" {
		t.Fatalf("expected early, got %s", e4.StatusGroup)
	}

	// Paused (qBittorrent v5 stoppedUP)
	e5 := Evaluate(RawTorrent{
		Hash:        "h5",
		Ratio:       1.5,
		SeedingTime: 20 * 86400,
		State:       "stoppedUP",
	}, rules)
	if e5.StatusGroup != "paused" {
		t.Fatalf("expected paused, got %s", e5.StatusGroup)
	}
}

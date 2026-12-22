package config

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
)

const (
	KeepSecretSentinel  = "__KEEP__"
	ClearSecretSentinel = "__CLEAR__"
)

var secretOptionKeys = map[string]bool{
	"password":    true,
	"apiKey":      true,
	"token":       true,
	"secret":      true,
	"bearerToken": true,
}

var envRefRe = regexp.MustCompile(`^\$\{([A-Za-z_][A-Za-z0-9_]*)\}$`)

type Config struct {
	Settings Settings  `json:"settings"`
	Tabs     []Tab     `json:"tabs"`
	Groups   []Group   `json:"groups"`
	Services []Service `json:"services"`
}

type SidebarConfig struct {
	ShowNowPlaying  *bool `json:"showNowPlaying,omitempty"`
	HideEmptyStream *bool `json:"hideEmptyStream,omitempty"`
	ShowDisks       *bool `json:"showDisks,omitempty"`
	ShowActions     *bool `json:"showActions,omitempty"`
}

type CustomTheme struct {
	Bg      string `json:"bg,omitempty"`
	Surface string `json:"surface,omitempty"`
	Accent  string `json:"accent,omitempty"`
	Accent2 string `json:"accent2,omitempty"`
	Text    string `json:"text,omitempty"`
}

type Settings struct {
	Title            string             `json:"title"`
	Locale           string             `json:"locale"`
	Lang             string             `json:"lang,omitempty"` // "en" or "es"
	Theme            string             `json:"theme"`
	Accent           string             `json:"accent,omitempty"`
	CustomTheme      CustomTheme        `json:"customTheme,omitempty"`
	CardStyle        string             `json:"cardStyle,omitempty"`  // "glass", "solid", "minimal", "bento"
	LayoutMode       string             `json:"layoutMode,omitempty"` // "classic", "tiles", "command"
	Sidebar          SidebarConfig      `json:"sidebar,omitempty"`
	Density          string             `json:"density,omitempty"`     // "compact", "comfortable", "spacious"
	Radius           string             `json:"radius,omitempty"`      // "sharp", "rounded", "pill"
	HeaderStyle      string             `json:"headerStyle,omitempty"` // "full", "compact"
	FontScale        string             `json:"fontScale,omitempty"`   // "sm", "md", "lg", "xl"
	IconSize         string             `json:"iconSize,omitempty"`    // "sm", "md", "lg"
	ShowPingMs       *bool              `json:"showPingMs,omitempty"`
	ShowDescriptions *bool              `json:"showDescriptions,omitempty"`
	ShowGlow         *bool              `json:"showGlow,omitempty"`
	PingIntervalSec  int                `json:"pingIntervalSec"`
	StatsIntervalSec int                `json:"statsIntervalSec"`
	QBitRules        QBitRulesConfig    `json:"qbittorrentRules"`
	CleanupRules     CleanupRulesConfig `json:"cleanupRules"`
}

func boolPtr(v bool) *bool { return &v }

type QBitRulesConfig struct {
	MinRatio        float64       `json:"minRatio"`
	MinSeedDays     float64       `json:"minSeedDays"`
	Mode            string        `json:"mode"` // "any" or "all"
	WarnProgressPct float64       `json:"warnProgressPct"`
	TrackerRules    []TrackerRule `json:"trackerRules"`
}

type CleanupRulesConfig struct {
	Enabled            bool               `json:"enabled"`
	UseTautulliHistory bool               `json:"useTautulliHistory"`
	CacheMinutes       int                `json:"cacheMinutes"`
	Rules              []CleanupRule      `json:"rules"`
	Exclusions         []CleanupExclusion `json:"exclusions"`
}

type CleanupRule struct {
	ID                    string  `json:"id"`
	Name                  string  `json:"name"`
	Enabled               bool    `json:"enabled"`
	LibraryID             string  `json:"libraryId"`
	MediaType             string  `json:"mediaType"` // "movie" or "show"
	MinUnwatchedAddedDays int     `json:"minUnwatchedAddedDays"`
	MinDaysSinceLastView  int     `json:"minDaysSinceLastView"`
	RequireNoNewEpDays    int     `json:"requireNoNewEpDays"`
	MinSizeGB             float64 `json:"minSizeGB,omitempty"`
	MaxSizeGB             float64 `json:"maxSizeGB,omitempty"`
	WatchScope            string  `json:"watchScope"`           // "any_user" or "owner"
	RespectShowAddedDate  bool    `json:"respectShowAddedDate"` // false by default so re-imports are evaluated by episode/view dates
	ProtectMonitored      bool    `json:"protectMonitored"`
	ArrServiceID          string  `json:"arrServiceId,omitempty"`
}

type CleanupExclusion struct {
	MediaServerID string `json:"mediaServerId"`
	MediaType     string `json:"mediaType"`
	Title         string `json:"title"`
	RuleID        string `json:"ruleId,omitempty"` // empty = global exclusion
	Reason        string `json:"reason,omitempty"`
	AddedAt       int64  `json:"addedAt"`
}

type TrackerRule struct {
	Name        string   `json:"name"`
	Hosts       []string `json:"hosts"`
	MinRatio    float64  `json:"minRatio"`
	MinSeedDays float64  `json:"minSeedDays"`
	Mode        string   `json:"mode"` // "any" or "all"
}

type Tab struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Icon  string `json:"icon,omitempty"`
	Order int    `json:"order"`
}

type Group struct {
	ID      string `json:"id"`
	TabID   string `json:"tabId"`
	Name    string `json:"name"`
	Columns int    `json:"columns"`
	Order   int    `json:"order"`
}

type Service struct {
	ID           string            `json:"id"`
	Name         string            `json:"name"`
	Description  string            `json:"description,omitempty"`
	URL          string            `json:"url"`
	PingHost     string            `json:"pingHost,omitempty"`
	Icon         string            `json:"icon,omitempty"`
	Color        string            `json:"color,omitempty"`
	TabID        string            `json:"tabId"`
	GroupID      string            `json:"groupId"`
	Order        int               `json:"order"`
	Enabled      bool              `json:"enabled"`
	Type         string            `json:"type"`
	ShowInHeader bool              `json:"showInHeader,omitempty"`
	Highlight    bool              `json:"highlight,omitempty"`
	Options      map[string]string `json:"options,omitempty"`
	HasSecrets   map[string]bool   `json:"hasSecrets,omitempty"`
}

func DefaultConfig() Config {
	return Config{
		Settings: Settings{
			Title:            "Luma",
			Locale:           "es-CL",
			Lang:             "en",
			Theme:            "obsidian",
			Accent:           "",
			CardStyle:        "glass",
			LayoutMode:       "classic",
			Density:          "comfortable",
			Radius:           "rounded",
			HeaderStyle:      "full",
			ShowPingMs:       boolPtr(true),
			ShowDescriptions: boolPtr(true),
			ShowGlow:         boolPtr(true),
			PingIntervalSec:  30,
			StatsIntervalSec: 15,
			QBitRules: QBitRulesConfig{
				MinRatio:        1.0,
				MinSeedDays:     10,
				Mode:            "any",
				WarnProgressPct: 70,
				TrackerRules:    []TrackerRule{},
			},
			CleanupRules: CleanupRulesConfig{
				Enabled:            false,
				UseTautulliHistory: true,
				CacheMinutes:       15,
				Rules:              []CleanupRule{},
				Exclusions:         []CleanupExclusion{},
			},
		},
		Tabs: []Tab{
			{ID: "media", Name: "Media", Icon: "film", Order: 0},
			{ID: "apps", Name: "Apps", Icon: "grid", Order: 1},
			{ID: "system", Name: "System", Icon: "server", Order: 2},
			{ID: "monitor", Name: "Monitor", Icon: "activity", Order: 3},
		},
		Groups: []Group{
			{ID: "media-main", TabID: "media", Name: "Media Management", Columns: 2, Order: 0},
			{ID: "arr", TabID: "media", Name: "Automation", Columns: 3, Order: 1},
			{ID: "files", TabID: "apps", Name: "Files & Downloads", Columns: 2, Order: 0},
			{ID: "home", TabID: "apps", Name: "Home Services", Columns: 3, Order: 1},
			{ID: "infra", TabID: "system", Name: "Infrastructure", Columns: 2, Order: 0},
			{ID: "network", TabID: "system", Name: "Network", Columns: 2, Order: 1},
			{ID: "metrics", TabID: "monitor", Name: "System Metrics", Columns: 3, Order: 0},
		},
		Services: []Service{},
	}
}

func Normalize(c *Config) {
	if c.Settings.Title == "" {
		c.Settings.Title = "Luma"
	}
	if c.Settings.Locale == "" {
		c.Settings.Locale = "en-US"
	}
	if c.Settings.Lang != "es" && c.Settings.Lang != "en" {
		if strings.HasPrefix(strings.ToLower(c.Settings.Locale), "es") {
			c.Settings.Lang = "es"
		} else {
			c.Settings.Lang = "en"
		}
	}
	if c.Settings.Theme == "" {
		c.Settings.Theme = "obsidian"
	}
	switch c.Settings.CardStyle {
	case "glass", "solid", "minimal", "bento":
	default:
		c.Settings.CardStyle = "glass"
	}
	switch c.Settings.LayoutMode {
	case "classic", "tiles", "command":
	default:
		c.Settings.LayoutMode = "classic"
	}
	if c.Settings.Sidebar.ShowNowPlaying == nil {
		c.Settings.Sidebar.ShowNowPlaying = boolPtr(true)
	}
	if c.Settings.Sidebar.HideEmptyStream == nil {
		c.Settings.Sidebar.HideEmptyStream = boolPtr(false)
	}
	if c.Settings.Sidebar.ShowDisks == nil {
		c.Settings.Sidebar.ShowDisks = boolPtr(true)
	}
	if c.Settings.Sidebar.ShowActions == nil {
		c.Settings.Sidebar.ShowActions = boolPtr(true)
	}
	switch c.Settings.Density {
	case "compact", "comfortable", "spacious":
	default:
		c.Settings.Density = "comfortable"
	}
	switch c.Settings.FontScale {
	case "sm", "md", "lg", "xl":
	default:
		c.Settings.FontScale = "md"
	}
	switch c.Settings.IconSize {
	case "sm", "md", "lg":
	default:
		c.Settings.IconSize = "md"
	}
	switch c.Settings.Radius {
	case "sharp", "rounded", "pill":
	default:
		c.Settings.Radius = "rounded"
	}
	switch c.Settings.HeaderStyle {
	case "full", "compact":
	default:
		c.Settings.HeaderStyle = "full"
	}
	if c.Settings.ShowPingMs == nil {
		c.Settings.ShowPingMs = boolPtr(true)
	}
	if c.Settings.ShowDescriptions == nil {
		c.Settings.ShowDescriptions = boolPtr(true)
	}
	if c.Settings.ShowGlow == nil {
		c.Settings.ShowGlow = boolPtr(true)
	}
	if c.Settings.PingIntervalSec < 10 {
		c.Settings.PingIntervalSec = 30
	}
	if c.Settings.StatsIntervalSec < 5 {
		c.Settings.StatsIntervalSec = 15
	}
	r := &c.Settings.QBitRules
	if r.MinRatio < 0 {
		r.MinRatio = 0
	}
	if r.MinSeedDays < 0 {
		r.MinSeedDays = 0
	}
	if r.Mode != "all" {
		r.Mode = "any"
	}
	if r.WarnProgressPct <= 0 || r.WarnProgressPct >= 100 {
		r.WarnProgressPct = 70
	}
	if r.TrackerRules == nil {
		r.TrackerRules = []TrackerRule{}
	}
	for i := range r.TrackerRules {
		if r.TrackerRules[i].Mode != "all" {
			r.TrackerRules[i].Mode = "any"
		}
		if r.TrackerRules[i].Hosts == nil {
			r.TrackerRules[i].Hosts = []string{}
		}
	}
	cr := &c.Settings.CleanupRules
	if cr.CacheMinutes <= 0 {
		cr.CacheMinutes = 15
	}
	if cr.CacheMinutes > 1440 {
		cr.CacheMinutes = 1440
	}
	if cr.Rules == nil {
		cr.Rules = []CleanupRule{}
	}
	for i := range cr.Rules {
		if cr.Rules[i].ID == "" {
			cr.Rules[i].ID = newID()
		}
		if cr.Rules[i].MediaType != "show" {
			cr.Rules[i].MediaType = "movie"
		}
		if cr.Rules[i].WatchScope != "owner" {
			cr.Rules[i].WatchScope = "any_user"
		}
		if cr.Rules[i].MinUnwatchedAddedDays < 0 {
			cr.Rules[i].MinUnwatchedAddedDays = 0
		}
		if cr.Rules[i].MinDaysSinceLastView < 0 {
			cr.Rules[i].MinDaysSinceLastView = 0
		}
		if cr.Rules[i].RequireNoNewEpDays < 0 {
			cr.Rules[i].RequireNoNewEpDays = 0
		}
		if cr.Rules[i].MinSizeGB < 0 {
			cr.Rules[i].MinSizeGB = 0
		}
		if cr.Rules[i].MaxSizeGB < 0 {
			cr.Rules[i].MaxSizeGB = 0
		}
	}
	if cr.Exclusions == nil {
		cr.Exclusions = []CleanupExclusion{}
	}
	for i := range cr.Exclusions {
		if cr.Exclusions[i].MediaType != "show" {
			cr.Exclusions[i].MediaType = "movie"
		}
	}
	if c.Tabs == nil {
		c.Tabs = []Tab{}
	}
	if c.Groups == nil {
		c.Groups = []Group{}
	}
	if c.Services == nil {
		c.Services = []Service{}
	}
	for i := range c.Services {
		if c.Services[i].ID == "" {
			c.Services[i].ID = newID()
		}
		if c.Services[i].Type == "" {
			c.Services[i].Type = "link"
		}
		if c.Services[i].Options == nil {
			c.Services[i].Options = map[string]string{}
		}
		// Never persist transient UI helper map
		c.Services[i].HasSecrets = nil
	}
}

func newID() string {
	b := make([]byte, 6)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func IsSecretKey(k string) bool {
	return secretOptionKeys[k]
}

func IsEnvRef(v string) bool {
	return envRefRe.MatchString(strings.TrimSpace(v))
}

// ResolveEnv resolves a single ${ENV_VAR} reference if present.
func ResolveEnv(v string) string {
	v = strings.TrimSpace(v)
	m := envRefRe.FindStringSubmatch(v)
	if len(m) == 2 {
		return os.Getenv(m[1])
	}
	return v
}

// Store holds the active config in memory and writes atomically only on explicit Save/Update.
type Store struct {
	mu   sync.RWMutex
	path string
	cfg  Config
}

func NewStore(dataDir string) (*Store, error) {
	if dataDir == "" {
		dataDir = "./data"
	}
	path := filepath.Join(dataDir, "config.json")
	s := &Store{
		path: path,
		cfg:  DefaultConfig(),
	}
	data, err := os.ReadFile(path)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return s, nil
		}
		return nil, fmt.Errorf("read config: %w", err)
	}
	var loaded Config
	if err := json.Unmarshal(data, &loaded); err != nil {
		return nil, fmt.Errorf("parse config: %w", err)
	}
	Normalize(&loaded)
	s.cfg = loaded
	return s, nil
}

// Get returns a deep copy of the active config (including internal secrets for backend integrations).
func (s *Store) Get() Config {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return cloneConfig(s.cfg)
}

// GetMasked returns a copy safe to send to the browser (inline secrets removed, env refs preserved).
func (s *Store) GetMasked(stripEnvForExport bool) Config {
	c := s.Get()
	for i := range c.Services {
		svc := &c.Services[i]
		masked := make(map[string]string, len(svc.Options))
		has := make(map[string]bool)
		for k, v := range svc.Options {
			if IsSecretKey(k) {
				if v != "" {
					has[k] = true
				}
				if IsEnvRef(v) {
					masked[k] = v
				} else if !stripEnvForExport {
					masked[k] = ""
				}
				// On export, omit inline secret values completely.
				continue
			}
			masked[k] = v
		}
		svc.Options = masked
		if !stripEnvForExport && len(has) > 0 {
			svc.HasSecrets = has
		}
	}
	return c
}

// FindService returns a single service with resolved environment references for backend use.
func (s *Store) FindService(id string) (Service, bool) {
	c := s.Get()
	for _, svc := range c.Services {
		if svc.ID == id {
			return resolveService(svc), true
		}
	}
	return Service{}, false
}

// FindQBitService returns the first enabled qBittorrent service (or by optional id).
func (s *Store) FindQBitService(id string) (Service, bool) {
	c := s.Get()
	for _, svc := range c.Services {
		if svc.Type == "qbittorrent" && svc.Enabled && (id == "" || svc.ID == id) {
			return resolveService(svc), true
		}
	}
	return Service{}, false
}

func resolveService(svc Service) Service {
	out := svc
	out.URL = ResolveEnv(svc.URL)
	out.PingHost = ResolveEnv(svc.PingHost)
	opts := make(map[string]string, len(svc.Options))
	for k, v := range svc.Options {
		opts[k] = ResolveEnv(v)
	}
	out.Options = opts
	out.HasSecrets = nil
	return out
}

// FindEnabledByType returns the first enabled service matching svcType with resolved env vars.
func (s *Store) FindEnabledByType(svcType string) (Service, bool) {
	c := s.Get()
	for _, svc := range c.Services {
		if svc.Type == svcType && svc.Enabled {
			return resolveService(svc), true
		}
	}
	return Service{}, false
}

// Update mutates the config in place under lock and persists atomically to config.json.
func (s *Store) Update(fn func(*Config)) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	next := cloneConfig(s.cfg)
	fn(&next)
	Normalize(&next)
	if err := s.writeAtomic(next); err != nil {
		return err
	}
	s.cfg = cloneConfig(next)
	return nil
}

// Replace merges preserved secrets (when UI sends empty or __KEEP__ for a secret key)
// and writes config.json atomically ONLY when called.
func (s *Store) Replace(incoming Config, isImport bool) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	existingByID := make(map[string]Service, len(s.cfg.Services))
	for _, svc := range s.cfg.Services {
		existingByID[svc.ID] = svc
	}

	Normalize(&incoming)
	for i := range incoming.Services {
		svc := &incoming.Services[i]
		prev, hadPrev := existingByID[svc.ID]
		for k := range secretOptionKeys {
			val, hasKey := svc.Options[k]
			if !hasKey || val == "" || val == KeepSecretSentinel {
				if !isImport && hadPrev {
					if oldVal, ok := prev.Options[k]; ok && oldVal != "" {
						svc.Options[k] = oldVal
						continue
					}
				}
				delete(svc.Options, k)
			} else if val == ClearSecretSentinel {
				delete(svc.Options, k)
			}
		}
	}

	if err := s.writeAtomic(incoming); err != nil {
		return err
	}
	s.cfg = cloneConfig(incoming)
	return nil
}

func (s *Store) writeAtomic(cfg Config) error {
	dir := filepath.Dir(s.path)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return fmt.Errorf("mkdir data dir: %w", err)
	}
	b, err := json.MarshalIndent(cfg, "", "  ")
	if err != nil {
		return fmt.Errorf("marshal config: %w", err)
	}
	tmp := filepath.Join(dir, ".config.json.tmp")
	f, err := os.OpenFile(tmp, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o600)
	if err != nil {
		return fmt.Errorf("open temp config: %w", err)
	}
	if _, err := f.Write(b); err != nil {
		_ = f.Close()
		_ = os.Remove(tmp)
		return fmt.Errorf("write temp config: %w", err)
	}
	if err := f.Sync(); err != nil {
		_ = f.Close()
		_ = os.Remove(tmp)
		return fmt.Errorf("fsync temp config: %w", err)
	}
	if err := f.Close(); err != nil {
		_ = os.Remove(tmp)
		return fmt.Errorf("close temp config: %w", err)
	}
	if err := os.Rename(tmp, s.path); err != nil {
		_ = os.Remove(tmp)
		return fmt.Errorf("rename temp config: %w", err)
	}
	return nil
}

func cloneConfig(c Config) Config {
	b, _ := json.Marshal(c)
	var out Config
	_ = json.Unmarshal(b, &out)
	Normalize(&out)
	return out
}

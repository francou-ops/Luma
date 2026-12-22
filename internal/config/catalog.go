package config

// FieldDef describes a configurable option field rendered dynamically in the UI.
type FieldDef struct {
	Key         string `json:"key"`
	Label       string `json:"label"`
	Placeholder string `json:"placeholder,omitempty"`
	Kind        string `json:"kind"` // "text", "password", "select", "number"
	Required    bool   `json:"required,omitempty"`
	Secret      bool   `json:"secret,omitempty"`
	Help        string `json:"help,omitempty"`
	Options     []Opt  `json:"options,omitempty"`
}

type Opt struct {
	Value string `json:"value"`
	Label string `json:"label"`
}

// IntegrationMeta describes an integration type for the user-friendly "Add Service" picker.
type IntegrationMeta struct {
	Type        string     `json:"type"`
	Label       string     `json:"label"`
	Category    string     `json:"category"`
	Description string     `json:"description"`
	DefaultIcon string     `json:"defaultIcon"`
	DefaultColor string    `json:"defaultColor"`
	HasActions  bool       `json:"hasActions,omitempty"`
	Fields      []FieldDef `json:"fields"`
}

// Catalog returns the built-in integration definitions used by the Settings UI.
func Catalog() []IntegrationMeta {
	apiKeyField := FieldDef{
		Key:         "apiKey",
		Label:       "API Key",
		Placeholder: "Paste key or ${ENV_VAR}",
		Kind:        "password",
		Secret:      true,
		Help:        "Stored only in local config.json (0600) or resolved from .env via ${VAR}.",
	}

	return []IntegrationMeta{
		{
			Type: "link", Label: "Link / Ping", Category: "General",
			Description: "Simple bookmark card with optional TCP/HTTP status ping.",
			DefaultIcon: "link", DefaultColor: "slate",
			Fields: []FieldDef{},
		},
		{
			Type: "qbittorrent", Label: "qBittorrent", Category: "Downloads",
			Description: "Interactive manager with ratio/days rules, GB filters, pause/resume & safe delete.",
			DefaultIcon: "qbittorrent", DefaultColor: "blue", HasActions: true,
			Fields: []FieldDef{
				{Key: "apiUrl", Label: "API URL (optional)", Placeholder: "Defaults to service URL", Kind: "text"},
				{Key: "username", Label: "Username", Placeholder: "admin or ${QBIT_USER}", Kind: "text"},
				{Key: "password", Label: "Password", Placeholder: "Password or ${QBIT_PASS}", Kind: "password", Secret: true},
			},
		},
		{
			Type: "plex", Label: "Plex", Category: "Media",
			Description: "Media server card with active streams count and library info.",
			DefaultIcon: "plex", DefaultColor: "amber",
			Fields: []FieldDef{
				{Key: "apiUrl", Label: "API URL (optional)", Placeholder: "http://host:32400", Kind: "text"},
				{Key: "token", Label: "X-Plex-Token", Placeholder: "Token or ${PLEX_TOKEN}", Kind: "password", Secret: true},
			},
		},
		{
			Type: "tautulli", Label: "Tautulli", Category: "Media",
			Description: "Live Plex streams with progress bars, user, and transcode info.",
			DefaultIcon: "tautulli", DefaultColor: "orange",
			Fields: []FieldDef{
				{Key: "apiUrl", Label: "API URL (optional)", Placeholder: "Defaults to service URL", Kind: "text"},
				apiKeyField,
			},
		},
		{
			Type: "tdarr", Label: "Tdarr", Category: "Media",
			Description: "Transcode queue, processed items, and disk space saved.",
			DefaultIcon: "tdarr", DefaultColor: "cyan",
			Fields: []FieldDef{
				{Key: "apiUrl", Label: "API URL (optional)", Placeholder: "http://host:8265", Kind: "text"},
			},
		},
		{
			Type: "radarr", Label: "Radarr", Category: "Automation",
			Description: "Movie automation: wanted count, active queue, and library total.",
			DefaultIcon: "radarr", DefaultColor: "yellow",
			Fields: []FieldDef{
				{Key: "apiUrl", Label: "API URL (optional)", Placeholder: "http://host:7878", Kind: "text"},
				apiKeyField,
			},
		},
		{
			Type: "sonarr", Label: "Sonarr", Category: "Automation",
			Description: "TV series automation: missing episodes, queue, and series count.",
			DefaultIcon: "sonarr", DefaultColor: "cyan",
			Fields: []FieldDef{
				{Key: "apiUrl", Label: "API URL (optional)", Placeholder: "http://host:8989", Kind: "text"},
				apiKeyField,
			},
		},
		{
			Type: "prowlarr", Label: "Prowlarr", Category: "Automation",
			Description: "Indexer manager stats: grabs, queries, and enabled indexers.",
			DefaultIcon: "prowlarr", DefaultColor: "amber",
			Fields: []FieldDef{
				{Key: "apiUrl", Label: "API URL (optional)", Placeholder: "http://host:9696", Kind: "text"},
				apiKeyField,
			},
		},
		{
			Type: "bazarr", Label: "Bazarr", Category: "Automation",
			Description: "Subtitle automation: missing series and movie subtitles.",
			DefaultIcon: "bazarr", DefaultColor: "pink",
			Fields: []FieldDef{
				{Key: "apiUrl", Label: "API URL (optional)", Placeholder: "http://host:6767", Kind: "text"},
				apiKeyField,
			},
		},
		{
			Type: "seerr", Label: "Seerr / Overseerr", Category: "Automation",
			Description: "Media request counts (pending, approved, available).",
			DefaultIcon: "seerr", DefaultColor: "indigo",
			Fields: []FieldDef{
				{Key: "apiUrl", Label: "API URL (optional)", Placeholder: "http://host:5055", Kind: "text"},
				apiKeyField,
			},
		},
		{
			Type: "maintainerr", Label: "Maintainerr", Category: "Automation",
			Description: "Automated media cleanup collections and rule counts.",
			DefaultIcon: "maintainerr", DefaultColor: "orange",
			Fields: []FieldDef{
				{Key: "apiUrl", Label: "API URL (optional)", Placeholder: "http://host:6246", Kind: "text"},
				apiKeyField,
			},
		},
		{
			Type: "adguard", Label: "AdGuard Home", Category: "Network",
			Description: "DNS queries, blocked percentage, and quick protection toggle.",
			DefaultIcon: "adguard", DefaultColor: "green", HasActions: true,
			Fields: []FieldDef{
				{Key: "apiUrl", Label: "API URL (optional)", Placeholder: "Defaults to service URL", Kind: "text"},
				{Key: "username", Label: "Username", Placeholder: "admin or ${ADGUARD_USER}", Kind: "text"},
				{Key: "password", Label: "Password", Placeholder: "Password or ${ADGUARD_PASS}", Kind: "password", Secret: true},
			},
		},
		{
			Type: "arcane", Label: "Arcane", Category: "System",
			Description: "Docker management stats per environment (running, stopped, updates).",
			DefaultIcon: "arcane", DefaultColor: "violet",
			Fields: []FieldDef{
				{Key: "apiUrl", Label: "API URL (optional)", Placeholder: "http://host:3552", Kind: "text"},
				{Key: "envId", Label: "Environment ID", Placeholder: "0 or environment UUID", Kind: "text"},
				apiKeyField,
			},
		},
		{
			Type: "glances", Label: "Glances (v4 & v5)", Category: "System",
			Description: "Live CPU, RAM, temperature, disk, network, and containers with sparklines.",
			DefaultIcon: "glances", DefaultColor: "teal",
			Fields: []FieldDef{
				{Key: "apiUrl", Label: "API URL", Placeholder: "http://host:61208", Kind: "text"},
				{
					Key: "apiVersion", Label: "API Version", Kind: "select",
					Options: []Opt{
						{Value: "auto", Label: "Auto-detect (v5 / v4)"},
						{Value: "5", Label: "Glances v5"},
						{Value: "4", Label: "Glances v4"},
					},
				},
				{Key: "diskMounts", Label: "Disk mounts (comma-separated)", Placeholder: "/,/mnt/media,/downloads", Kind: "text"},
				{Key: "sensor", Label: "Temp sensor label (optional)", Placeholder: "Package id 0 or cpu_thermal 0", Kind: "text"},
				{Key: "netIface", Label: "Network interface", Placeholder: "eth0", Kind: "text"},
				{
					Key: "showContainers", Label: "Show containers list", Kind: "select",
					Options: []Opt{
						{Value: "false", Label: "No"},
						{Value: "true", Label: "Yes"},
					},
				},
			},
		},
		{
			Type: "domainssl", Label: "Domain / SSL", Category: "Network",
			Description: "Shows domain expiry (via RDAP) and TLS certificate expiry days.",
			DefaultIcon: "globe", DefaultColor: "green",
			Fields: []FieldDef{
				{Key: "domain", Label: "Domain name", Placeholder: "example.org", Kind: "text", Required: true},
				{Key: "tlsHost", Label: "TLS endpoint (optional)", Placeholder: "192.168.1.10:443 (defaults to domain:443)", Kind: "text"},
				{Key: "tlsServerName", Label: "TLS SNI hostname (optional)", Placeholder: "sub.example.org (defaults to domain)", Kind: "text"},
			},
		},
		{
			Type: "customapi", Label: "Custom JSON API", Category: "General",
			Description: "Poll any JSON endpoint and map fields (e.g. SubManager, MediaShare).",
			DefaultIcon: "api", DefaultColor: "sky",
			Fields: []FieldDef{
				{Key: "apiUrl", Label: "JSON Endpoint URL", Placeholder: "http://host:port/api/status", Kind: "text", Required: true},
				{
					Key: "mappings", Label: "Field Mappings (Label:json.path, one per line)",
					Placeholder: "Active:active\nPeers:peers\nUpload:upload_speed",
					Kind: "text",
					Help: "Example: Pending:pending_total, Today:translated_today, State:state",
				},
				{Key: "bearerToken", Label: "Bearer Token (optional)", Placeholder: "Token or ${MY_TOKEN}", Kind: "password", Secret: true},
			},
		},
	}
}

package glances

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/francou-ops/dashboard-homelab/internal/cache"
)

type DiskMetric struct {
	Mount   string  `json:"mount"`
	Percent float64 `json:"percent"`
	UsedGB  float64 `json:"usedGB"`
	SizeGB  float64 `json:"sizeGB"`
}

type ContainerInfo struct {
	Name     string  `json:"name"`
	Status   string  `json:"status"`
	Image    string  `json:"image,omitempty"`
	MemoryMB float64 `json:"memoryMB,omitempty"`
}

type Snapshot struct {
	Version      string          `json:"version"`
	CPUPercent   float64         `json:"cpuPercent"`
	CPUHistory   []float64       `json:"cpuHistory,omitempty"`
	MemPercent   float64         `json:"memPercent"`
	MemUsedGB    float64         `json:"memUsedGB"`
	MemTotalGB   float64         `json:"memTotalGB"`
	MemHistory   []float64       `json:"memHistory,omitempty"`
	TempC        float64         `json:"tempC"`
	TempLabel    string          `json:"tempLabel,omitempty"`
	TempHistory  []float64       `json:"tempHistory,omitempty"`
	Uptime       string          `json:"uptime,omitempty"`
	NetRxBps     float64         `json:"netRxBps"`
	NetTxBps     float64         `json:"netTxBps"`
	NetIface     string          `json:"netIface,omitempty"`
	NetRxHistory []float64       `json:"netRxHistory,omitempty"`
	NetTxHistory []float64       `json:"netTxHistory,omitempty"`
	Disks        []DiskMetric    `json:"disks,omitempty"`
	Containers   []ContainerInfo `json:"containers,omitempty"`
	Error        string          `json:"error,omitempty"`
}

type Options struct {
	APIURL         string
	APIVersion     string // "auto", "4", "5"
	DiskMounts     []string
	Sensor         string
	NetIface       string
	ShowContainers bool
	ServiceID      string
	SkipTLS        bool
}

func Fetch(ctx context.Context, opt Options, ring *cache.RingSeries) Snapshot {
	base := strings.TrimRight(strings.TrimSpace(opt.APIURL), "/")
	if base == "" {
		return Snapshot{Error: "glances url not configured"}
	}
	client := &http.Client{
		Timeout: 4 * time.Second,
		Transport: &http.Transport{
			TLSClientConfig: &tls.Config{InsecureSkipVerify: opt.SkipTLS},
		},
	}

	ver := strings.TrimSpace(opt.APIVersion)
	if ver == "" || ver == "auto" {
		if getJSON(ctx, client, base+"/api/5/quicklook", &map[string]any{}) == nil {
			ver = "5"
		} else {
			ver = "4"
		}
	}

	snap := Snapshot{Version: ver}
	prefix := fmt.Sprintf("%s/api/%s", base, ver)

	var ql struct {
		CPU float64 `json:"cpu"`
	}
	if err := getJSON(ctx, client, prefix+"/quicklook", &ql); err != nil {
		return Snapshot{Version: ver, Error: err.Error()}
	}
	snap.CPUPercent = round1(ql.CPU)

	var mem struct {
		Percent float64 `json:"percent"`
		Used    float64 `json:"used"`
		Total   float64 `json:"total"`
	}
	if getJSON(ctx, client, prefix+"/mem", &mem) == nil {
		snap.MemPercent = round1(mem.Percent)
		snap.MemUsedGB = round1(mem.Used / (1024 * 1024 * 1024))
		snap.MemTotalGB = round1(mem.Total / (1024 * 1024 * 1024))
	}

	var uptime string
	if getJSON(ctx, client, prefix+"/uptime", &uptime) == nil {
		snap.Uptime = strings.Trim(uptime, `"`)
	} else {
		var upObj struct {
			Seconds float64 `json:"seconds"`
		}
		if getJSON(ctx, client, prefix+"/uptime", &upObj) == nil && upObj.Seconds > 0 {
			snap.Uptime = formatDuration(time.Duration(upObj.Seconds) * time.Second)
		}
	}

	// Temperature sensor (supports both Glances v4 [...] and v5 {"data":[...]})
	var sensors []struct {
		Label string  `json:"label"`
		Value float64 `json:"value"`
		Type  string  `json:"type"`
	}
	if getJSONList(ctx, client, prefix+"/sensors", &sensors) == nil && len(sensors) > 0 {
		target := strings.ToLower(strings.TrimSpace(opt.Sensor))
		picked := false
		for _, s := range sensors {
			if target != "" && strings.Contains(strings.ToLower(s.Label), target) {
				snap.TempC = round1(s.Value)
				snap.TempLabel = s.Label
				picked = true
				break
			}
		}
		if !picked {
			for _, s := range sensors {
				if s.Type == "temperature_core" || strings.Contains(strings.ToLower(s.Label), "temp") || strings.Contains(strings.ToLower(s.Label), "package") || strings.Contains(strings.ToLower(s.Label), "cpu") {
					snap.TempC = round1(s.Value)
					snap.TempLabel = s.Label
					picked = true
					break
				}
			}
		}
		if !picked {
			snap.TempC = round1(sensors[0].Value)
			snap.TempLabel = sensors[0].Label
		}
	}

	// Filesystems (v4 array or v5 {"data":[...]})
	var fsList []struct {
		MntPoint string  `json:"mnt_point"`
		Percent  float64 `json:"percent"`
		Used     float64 `json:"used"`
		Size     float64 `json:"size"`
	}
	if getJSONList(ctx, client, prefix+"/fs", &fsList) == nil {
		if len(opt.DiskMounts) > 0 {
			want := make(map[string]bool, len(opt.DiskMounts))
			for _, m := range opt.DiskMounts {
				m = strings.TrimSpace(m)
				if m != "" {
					want[m] = true
				}
			}
			for _, f := range fsList {
				if want[f.MntPoint] {
					snap.Disks = append(snap.Disks, DiskMetric{
						Mount:   f.MntPoint,
						Percent: round1(f.Percent),
						UsedGB:  round1(f.Used / (1024 * 1024 * 1024)),
						SizeGB:  round1(f.Size / (1024 * 1024 * 1024)),
					})
				}
			}
		} else {
			for _, f := range fsList {
				if f.MntPoint == "/" || f.MntPoint == "/rootfs" {
					snap.Disks = append(snap.Disks, DiskMetric{
						Mount:   f.MntPoint,
						Percent: round1(f.Percent),
						UsedGB:  round1(f.Used / (1024 * 1024 * 1024)),
						SizeGB:  round1(f.Size / (1024 * 1024 * 1024)),
					})
				}
			}
		}
	}

	// Network (v4 bytes_recv_rate_per_sec / rx, v5 bytes_recv / bytes_sent)
	var nets []struct {
		InterfaceName string  `json:"interface_name"`
		BytesRecvRate float64 `json:"bytes_recv_rate_per_sec"`
		BytesSentRate float64 `json:"bytes_sent_rate_per_sec"`
		BytesRecv     float64 `json:"bytes_recv"`
		BytesSent     float64 `json:"bytes_sent"`
		Rx            float64 `json:"rx"`
		Tx            float64 `json:"tx"`
		TimeSinceUpd  float64 `json:"time_since_update"`
	}
	if getJSONList(ctx, client, prefix+"/network", &nets) == nil && len(nets) > 0 {
		target := strings.TrimSpace(opt.NetIface)
		for _, n := range nets {
			if (target != "" && n.InterfaceName == target) || (target == "" && n.InterfaceName != "lo") {
				snap.NetIface = n.InterfaceName
				switch {
				case n.BytesRecvRate > 0 || n.BytesSentRate > 0:
					snap.NetRxBps = n.BytesRecvRate
					snap.NetTxBps = n.BytesSentRate
				case n.BytesRecv > 0 || n.BytesSent > 0:
					snap.NetRxBps = n.BytesRecv
					snap.NetTxBps = n.BytesSent
				case n.TimeSinceUpd > 0:
					snap.NetRxBps = n.Rx / n.TimeSinceUpd
					snap.NetTxBps = n.Tx / n.TimeSinceUpd
				}
				break
			}
		}
	}

	// Containers (optional, v4 array or v5 {"data":[...]})
	if opt.ShowContainers {
		var cList []struct {
			Name        string   `json:"name"`
			Status      string   `json:"status"`
			Image       []string `json:"image"`
			MemoryUsage float64  `json:"memory_usage"`
		}
		if getJSONList(ctx, client, prefix+"/containers", &cList) == nil {
			for _, c := range cList {
				img := ""
				if len(c.Image) > 0 {
					img = c.Image[0]
				}
				memMB := 0.0
				if c.MemoryUsage > 0 {
					memMB = round1(c.MemoryUsage / (1024 * 1024))
				}
				snap.Containers = append(snap.Containers, ContainerInfo{
					Name:     c.Name,
					Status:   c.Status,
					Image:    img,
					MemoryMB: memMB,
				})
			}
		}
	}

	// Record in RAM ring buffers (zero disk writes)
	if ring != nil && opt.ServiceID != "" {
		ring.Push(opt.ServiceID+":cpu", snap.CPUPercent)
		ring.Push(opt.ServiceID+":mem", snap.MemPercent)
		if snap.TempC > 0 {
			ring.Push(opt.ServiceID+":temp", snap.TempC)
		}
		ring.Push(opt.ServiceID+":rx", snap.NetRxBps)
		ring.Push(opt.ServiceID+":tx", snap.NetTxBps)
		snap.NetRxHistory = ring.Values(opt.ServiceID + ":rx")
		snap.NetTxHistory = ring.Values(opt.ServiceID + ":tx")
		snap.CPUHistory = ring.Values(opt.ServiceID + ":cpu")
		snap.MemHistory = ring.Values(opt.ServiceID + ":mem")
		snap.TempHistory = ring.Values(opt.ServiceID + ":temp")
	}
	return snap
}

func getJSON(ctx context.Context, client *http.Client, url string, dst any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return err
	}
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	return json.NewDecoder(resp.Body).Decode(dst)
}

// getJSONList decodes either a bare JSON array (Glances v4) or {"data": [...]} (Glances v5).
func getJSONList(ctx context.Context, client *http.Client, url string, dst any) error {
	var raw json.RawMessage
	if err := getJSON(ctx, client, url, &raw); err != nil {
		return err
	}
	trimmed := strings.TrimSpace(string(raw))
	if strings.HasPrefix(trimmed, "[") {
		return json.Unmarshal(raw, dst)
	}
	var wrap struct {
		Data json.RawMessage `json:"data"`
	}
	if err := json.Unmarshal(raw, &wrap); err != nil {
		return err
	}
	if len(wrap.Data) == 0 {
		return nil
	}
	return json.Unmarshal(wrap.Data, dst)
}

func round1(v float64) float64 {
	return float64(int(v*10+0.5)) / 10
}

func formatDuration(d time.Duration) string {
	days := int(d.Hours()) / 24
	hours := int(d.Hours()) % 24
	mins := int(d.Minutes()) % 60
	if days > 0 {
		return fmt.Sprintf("%dd %dh", days, hours)
	}
	if hours > 0 {
		return fmt.Sprintf("%dh %dm", hours, mins)
	}
	return fmt.Sprintf("%dm", mins)
}

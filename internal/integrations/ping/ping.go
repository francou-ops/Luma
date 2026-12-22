package ping

import (
	"context"
	"crypto/tls"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"
)

type Result struct {
	Online    bool  `json:"online"`
	LatencyMs int64 `json:"latencyMs"`
}

func Check(ctx context.Context, rawURL, pingHost string, skipTLS bool) Result {
	target := strings.TrimSpace(pingHost)
	if target == "" {
		target = strings.TrimSpace(rawURL)
	}
	if target == "" {
		return Result{}
	}

	// If it looks like an HTTP(S) URL, prefer HTTP check (handles reverse proxies nicely),
	// falling back to TCP dial on host:port.
	if strings.HasPrefix(target, "http://") || strings.HasPrefix(target, "https://") {
		start := time.Now()
		client := &http.Client{
			Timeout: 2500 * time.Millisecond,
			Transport: &http.Transport{
				TLSClientConfig: &tls.Config{InsecureSkipVerify: skipTLS},
			},
			CheckRedirect: func(_ *http.Request, _ []*http.Request) error {
				return http.ErrUseLastResponse
			},
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, target, nil)
		if err == nil {
			resp, err := client.Do(req)
			if err == nil {
				_ = resp.Body.Close()
				return Result{
					Online:    resp.StatusCode < 500,
					LatencyMs: time.Since(start).Milliseconds(),
				}
			}
		}
		// Fallback to TCP dial on parsed host:port
		if u, err := url.Parse(target); err == nil && u.Host != "" {
			host := u.Host
			if !strings.Contains(host, ":") {
				if u.Scheme == "https" {
					host += ":443"
				} else {
					host += ":80"
				}
			}
			return tcpDial(ctx, host)
		}
		return Result{Online: false}
	}

	// Bare host:port or host
	if !strings.Contains(target, ":") {
		if u, err := url.Parse(rawURL); err == nil && u.Port() != "" {
			target = net.JoinHostPort(target, u.Port())
		} else if u, err := url.Parse(rawURL); err == nil && u.Scheme == "https" {
			target = net.JoinHostPort(target, "443")
		} else {
			target = net.JoinHostPort(target, "80")
		}
	}
	return tcpDial(ctx, target)
}

func tcpDial(ctx context.Context, addr string) Result {
	start := time.Now()
	d := net.Dialer{Timeout: 2 * time.Second}
	conn, err := d.DialContext(ctx, "tcp", addr)
	if err != nil {
		return Result{Online: false}
	}
	_ = conn.Close()
	return Result{
		Online:    true,
		LatencyMs: time.Since(start).Milliseconds(),
	}
}

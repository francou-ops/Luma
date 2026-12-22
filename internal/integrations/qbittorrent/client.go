package qbittorrent

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/url"
	"strings"
	"time"
)

type Client struct {
	baseURL  string
	username string
	password string
	http     *http.Client
}

func NewClient(baseURL, username, password string, skipTLS bool) *Client {
	jar, _ := cookiejar.New(nil)
	return &Client{
		baseURL:  strings.TrimRight(strings.TrimSpace(baseURL), "/"),
		username: username,
		password: password,
		http: &http.Client{
			Timeout: 6 * time.Second,
			Jar:     jar,
			Transport: &http.Transport{
				TLSClientConfig: &tls.Config{InsecureSkipVerify: skipTLS},
			},
		},
	}
}

func (c *Client) login(ctx context.Context) error {
	if c.baseURL == "" {
		return errors.New("qbittorrent url not configured")
	}
	form := url.Values{}
	form.Set("username", c.username)
	form.Set("password", c.password)

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+"/api/v2/auth/login", strings.NewReader(form.Encode()))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Referer", c.baseURL)

	resp, err := c.http.Do(req)
	if err != nil {
		return fmt.Errorf("qbittorrent login failed: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 512))

	// qBittorrent v4 returns 200 "Ok."; v5 may return 204 No Content.
	if resp.StatusCode == http.StatusNoContent {
		return nil
	}
	if resp.StatusCode == http.StatusOK {
		trimmed := strings.TrimSpace(string(body))
		if trimmed == "Ok." || trimmed == "" {
			return nil
		}
		return errors.New("qbittorrent login rejected (check credentials)")
	}
	return fmt.Errorf("qbittorrent login returned HTTP %d", resp.StatusCode)
}

func (c *Client) doWithAuth(ctx context.Context, method, path string, form url.Values) (*http.Response, error) {
	makeReq := func() (*http.Request, error) {
		var rdr io.Reader
		if form != nil {
			rdr = strings.NewReader(form.Encode())
		}
		req, err := http.NewRequestWithContext(ctx, method, c.baseURL+path, rdr)
		if err != nil {
			return nil, err
		}
		if form != nil {
			req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		}
		req.Header.Set("Referer", c.baseURL)
		return req, nil
	}

	req, err := makeReq()
	if err != nil {
		return nil, err
	}
	resp, err := c.http.Do(req)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode == http.StatusForbidden {
		_ = resp.Body.Close()
		if err := c.login(ctx); err != nil {
			return nil, err
		}
		req2, err := makeReq()
		if err != nil {
			return nil, err
		}
		return c.http.Do(req2)
	}
	return resp, nil
}

func (c *Client) ListTorrents(ctx context.Context) ([]RawTorrent, error) {
	resp, err := c.doWithAuth(ctx, http.MethodGet, "/api/v2/torrents/info", nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("qbittorrent info returned HTTP %d", resp.StatusCode)
	}
	var out []RawTorrent
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return nil, fmt.Errorf("decode torrents: %w", err)
	}
	return out, nil
}

// Stop pauses/stops the given torrents (supports qBittorrent v5 /stop and v4 /pause).
func (c *Client) Stop(ctx context.Context, hashes []string) error {
	return c.postHashesWithFallback(ctx, "/api/v2/torrents/stop", "/api/v2/torrents/pause", hashes)
}

// Start resumes/starts the given torrents (supports qBittorrent v5 /start and v4 /resume).
func (c *Client) Start(ctx context.Context, hashes []string) error {
	return c.postHashesWithFallback(ctx, "/api/v2/torrents/start", "/api/v2/torrents/resume", hashes)
}

func (c *Client) postHashesWithFallback(ctx context.Context, primary, fallback string, hashes []string) error {
	if len(hashes) == 0 {
		return errors.New("no torrent hashes provided")
	}
	form := url.Values{}
	form.Set("hashes", strings.Join(hashes, "|"))

	resp, err := c.doWithAuth(ctx, http.MethodPost, primary, form)
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode == http.StatusNotFound {
		_ = resp.Body.Close()
		resp2, err := c.doWithAuth(ctx, http.MethodPost, fallback, form)
		if err != nil {
			return err
		}
		defer func() { _ = resp2.Body.Close() }()
		if resp2.StatusCode != http.StatusOK && resp2.StatusCode != http.StatusNoContent {
			return fmt.Errorf("qbittorrent action returned HTTP %d", resp2.StatusCode)
		}
		return nil
	}
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusNoContent {
		return fmt.Errorf("qbittorrent action returned HTTP %d", resp.StatusCode)
	}
	return nil
}

// Delete removes torrents manually. Never called automatically by the server.
func (c *Client) Delete(ctx context.Context, hashes []string, deleteFiles bool) error {
	if len(hashes) == 0 {
		return errors.New("no torrent hashes provided")
	}
	form := url.Values{}
	form.Set("hashes", strings.Join(hashes, "|"))
	if deleteFiles {
		form.Set("deleteFiles", "true")
	} else {
		form.Set("deleteFiles", "false")
	}
	resp, err := c.doWithAuth(ctx, http.MethodPost, "/api/v2/torrents/delete", form)
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusNoContent {
		return fmt.Errorf("qbittorrent delete returned HTTP %d", resp.StatusCode)
	}
	return nil
}

package auth

import (
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	CookieName  = "dh_session"
	SessionTTL  = 30 * 24 * time.Hour // 30 days
	ActionHdr   = "X-Dashboard-Action"
	maxFailures = 6
	lockWindow  = 5 * time.Minute
)

type failureEntry struct {
	count int
	until time.Time
}

// Manager provides optional PIN protection with 30-day signed HttpOnly cookies.
type Manager struct {
	pinHash      [32]byte
	enabled      bool
	secret       []byte
	cookieSecure bool

	mu       sync.Mutex
	failures map[string]failureEntry
}

func NewManager(pin, sessionSecret string, cookieSecure bool) *Manager {
	m := &Manager{
		cookieSecure: cookieSecure,
		failures:     make(map[string]failureEntry),
	}
	if pin != "" {
		m.enabled = true
		m.pinHash = sha256.Sum256([]byte("dh-pin-v1:" + pin))
		if sessionSecret != "" {
			s := sha256.Sum256([]byte("dh-secret-v1:" + sessionSecret))
			m.secret = s[:]
		} else {
			// Deterministic key derived from PIN so restarts keep mobile cookies valid.
			s := sha256.Sum256([]byte("dh-derived-secret-v1:" + pin))
			m.secret = s[:]
		}
	}
	return m
}

func (m *Manager) Enabled() bool {
	return m.enabled
}

func (m *Manager) CheckPIN(ip, candidate string) (ok bool, retryAfterSec int) {
	if !m.enabled {
		return true, 0
	}
	now := time.Now()
	m.mu.Lock()
	if fe, exists := m.failures[ip]; exists {
		if now.Before(fe.until) && fe.count >= maxFailures {
			secs := int(time.Until(fe.until).Seconds()) + 1
			m.mu.Unlock()
			return false, secs
		}
		if now.After(fe.until) {
			delete(m.failures, ip)
		}
	}
	m.mu.Unlock()

	got := sha256.Sum256([]byte("dh-pin-v1:" + candidate))
	if subtle.ConstantTimeCompare(got[:], m.pinHash[:]) == 1 {
		m.mu.Lock()
		delete(m.failures, ip)
		m.mu.Unlock()
		return true, 0
	}

	m.mu.Lock()
	// Bound map size in memory
	if len(m.failures) > 256 {
		clear(m.failures)
	}
	fe := m.failures[ip]
	fe.count++
	fe.until = now.Add(lockWindow)
	m.failures[ip] = fe
	secs := 0
	if fe.count >= maxFailures {
		secs = int(lockWindow.Seconds())
	}
	m.mu.Unlock()
	return false, secs
}

func (m *Manager) sign(payload string) string {
	mac := hmac.New(sha256.New, m.secret)
	mac.Write([]byte(payload))
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

func (m *Manager) SetSessionCookie(w http.ResponseWriter) {
	exp := time.Now().Add(SessionTTL).Unix()
	payload := "v1:" + strconv.FormatInt(exp, 10)
	token := payload + "." + m.sign(payload)
	http.SetCookie(w, &http.Cookie{
		Name:     CookieName,
		Value:    token,
		Path:     "/",
		MaxAge:   int(SessionTTL.Seconds()),
		HttpOnly: true,
		SameSite: http.SameSiteLaxMode,
		Secure:   m.cookieSecure,
	})
}

func (m *Manager) ClearSessionCookie(w http.ResponseWriter) {
	http.SetCookie(w, &http.Cookie{
		Name:     CookieName,
		Value:    "",
		Path:     "/",
		MaxAge:   -1,
		HttpOnly: true,
		SameSite: http.SameSiteLaxMode,
		Secure:   m.cookieSecure,
	})
}

func (m *Manager) IsAuthenticated(r *http.Request) bool {
	if !m.enabled {
		return true
	}
	c, err := r.Cookie(CookieName)
	if err != nil || c.Value == "" {
		return false
	}
	parts := strings.SplitN(c.Value, ".", 2)
	if len(parts) != 2 {
		return false
	}
	payload, sig := parts[0], parts[1]
	expected := m.sign(payload)
	if subtle.ConstantTimeCompare([]byte(sig), []byte(expected)) != 1 {
		return false
	}
	fields := strings.SplitN(payload, ":", 2)
	if len(fields) != 2 || fields[0] != "v1" {
		return false
	}
	exp, err := strconv.ParseInt(fields[1], 10, 64)
	if err != nil {
		return false
	}
	return time.Now().Unix() < exp
}

func (m *Manager) RequireAuth(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !m.IsAuthenticated(r) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusUnauthorized)
			_ = json.NewEncoder(w).Encode(map[string]any{"error": "authentication required"})
			return
		}
		next(w, r)
	}
}

func RequireActionHeader(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get(ActionHdr) != "1" {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusForbidden)
			_ = json.NewEncoder(w).Encode(map[string]any{"error": "missing action header"})
			return
		}
		next(w, r)
	}
}

func isTrustedProxy(remoteAddr string) bool {
	host, _, err := net.SplitHostPort(remoteAddr)
	if err != nil {
		host = remoteAddr
	}
	ip := net.ParseIP(strings.TrimSpace(host))
	if ip == nil {
		return false
	}
	return ip.IsLoopback() || ip.IsPrivate()
}

func ClientIP(r *http.Request) string {
	if isTrustedProxy(r.RemoteAddr) {
		if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
			first := strings.TrimSpace(strings.Split(xff, ",")[0])
			if first != "" {
				return first
			}
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

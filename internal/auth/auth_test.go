package auth

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestPinAuthCookieFlow(t *testing.T) {
	mgr := NewManager("1234", "", false)
	if !mgr.Enabled() {
		t.Fatal("expected PIN auth to be enabled")
	}

	if ok, _ := mgr.CheckPIN("127.0.0.1", "0000"); ok {
		t.Fatal("wrong PIN should fail")
	}
	if ok, _ := mgr.CheckPIN("127.0.0.1", "1234"); !ok {
		t.Fatal("correct PIN should pass")
	}

	rr := httptest.NewRecorder()
	mgr.SetSessionCookie(rr)
	cookies := rr.Result().Cookies()
	if len(cookies) != 1 || cookies[0].Name != CookieName {
		t.Fatalf("expected session cookie, got %v", cookies)
	}
	if !cookies[0].HttpOnly || cookies[0].MaxAge != int(SessionTTL.Seconds()) {
		t.Fatalf("unexpected cookie attrs: HttpOnly=%v MaxAge=%d", cookies[0].HttpOnly, cookies[0].MaxAge)
	}

	req := httptest.NewRequest(http.MethodGet, "/api/config", nil)
	req.AddCookie(cookies[0])
	if !mgr.IsAuthenticated(req) {
		t.Fatal("valid signed cookie should authenticate")
	}

	// Different manager instance with same PIN should still validate cookie (restart survival)
	mgr2 := NewManager("1234", "", false)
	if !mgr2.IsAuthenticated(req) {
		t.Fatal("cookie should remain valid across restarts with same PIN")
	}
}

func TestClientIPTrustedProxy(t *testing.T) {
	reqPublic := httptest.NewRequest(http.MethodPost, "/api/auth/login", nil)
	reqPublic.RemoteAddr = "203.0.113.10:12345"
	reqPublic.Header.Set("X-Forwarded-For", "198.51.100.7")
	if got := ClientIP(reqPublic); got != "203.0.113.10" {
		t.Fatalf("expected direct public IP, got %s", got)
	}

	reqProxy := httptest.NewRequest(http.MethodPost, "/api/auth/login", nil)
	reqProxy.RemoteAddr = "127.0.0.1:45678"
	reqProxy.Header.Set("X-Forwarded-For", "198.51.100.7, 127.0.0.1")
	if got := ClientIP(reqProxy); got != "198.51.100.7" {
		t.Fatalf("expected forwarded IP from loopback proxy, got %s", got)
	}
}

func TestRequireActionHeader(t *testing.T) {
	h := RequireActionHeader(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	})

	rr := httptest.NewRecorder()
	h(rr, httptest.NewRequest(http.MethodPost, "/api/config", nil))
	if rr.Code != http.StatusForbidden {
		t.Fatalf("expected 403 without action header, got %d", rr.Code)
	}

	rr2 := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/api/config", nil)
	req.Header.Set(ActionHdr, "1")
	h(rr2, req)
	if rr2.Code != http.StatusOK {
		t.Fatalf("expected 200 with action header, got %d", rr2.Code)
	}
}

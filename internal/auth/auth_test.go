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

package localmode

import "testing"

func TestIsLoopbackRemoteAddr(t *testing.T) {
	tests := []struct {
		addr string
		want bool
	}{
		{"127.0.0.1:54321", true},
		{"127.0.0.2:80", true},
		{"[::1]:54321", true},
		{"::1", true},
		{"[::ffff:127.0.0.1]:12345", true},
		{"192.168.1.10:54321", false},
		{"10.0.0.1:8080", false},
		{"0.0.0.0:25774", false},
		{"[2001:db8::1]:443", false},
		{"localhost:25774", false},
		{"", false},
	}

	for _, tt := range tests {
		if got := IsLoopbackRemoteAddr(tt.addr); got != tt.want {
			t.Errorf("IsLoopbackRemoteAddr(%q) = %v, want %v", tt.addr, got, tt.want)
		}
	}
}

func TestEnabledAndDefaultListenAddr(t *testing.T) {
	prev := Enabled()
	t.Cleanup(func() { SetEnabled(prev) })

	SetEnabled(false)
	if got := DefaultListenAddr(); got != DefaultServerListenAddr {
		t.Fatalf("server mode listen addr = %q, want %q", got, DefaultServerListenAddr)
	}

	SetEnabled(true)
	if got := DefaultListenAddr(); got != DefaultLocalListenAddr {
		t.Fatalf("local mode listen addr = %q, want %q", got, DefaultLocalListenAddr)
	}
}

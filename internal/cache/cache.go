package cache

import (
	"sync"
	"time"
)

type entry struct {
	value     any
	expiresAt time.Time
}

// TTLCache is a small, thread-safe in-memory cache with zero disk writes.
type TTLCache struct {
	mu    sync.RWMutex
	items map[string]entry
}

func NewTTLCache() *TTLCache {
	return &TTLCache{
		items: make(map[string]entry),
	}
}

func (c *TTLCache) Get(key string) (any, bool) {
	c.mu.RLock()
	e, ok := c.items[key]
	c.mu.RUnlock()
	if !ok {
		return nil, false
	}
	if time.Now().After(e.expiresAt) {
		c.mu.Lock()
		// Re-check under write lock
		if cur, exists := c.items[key]; exists && time.Now().After(cur.expiresAt) {
			delete(c.items, key)
		}
		c.mu.Unlock()
		return nil, false
	}
	return e.value, true
}

func (c *TTLCache) Set(key string, val any, ttl time.Duration) {
	if ttl <= 0 {
		return
	}
	c.mu.Lock()
	c.items[key] = entry{
		value:     val,
		expiresAt: time.Now().Add(ttl),
	}
	c.mu.Unlock()
}

func (c *TTLCache) DeletePrefix(prefix string) {
	c.mu.Lock()
	for k := range c.items {
		if len(k) >= len(prefix) && k[:len(prefix)] == prefix {
			delete(c.items, k)
		}
	}
	c.mu.Unlock()
}

func (c *TTLCache) Clear() {
	c.mu.Lock()
	clear(c.items)
	c.mu.Unlock()
}

// RingSeries stores a fixed-size circular history of floats in memory for sparklines.
type RingSeries struct {
	mu   sync.RWMutex
	size int
	data map[string]*floatRing
}

type floatRing struct {
	buf   []float64
	start int
	count int
}

func NewRingSeries(size int) *RingSeries {
	if size < 4 {
		size = 4
	}
	return &RingSeries{
		size: size,
		data: make(map[string]*floatRing),
	}
}

func (r *RingSeries) Push(key string, v float64) {
	r.mu.Lock()
	defer r.mu.Unlock()
	fr, ok := r.data[key]
	if !ok {
		fr = &floatRing{buf: make([]float64, r.size)}
		r.data[key] = fr
	}
	if fr.count < r.size {
		fr.buf[(fr.start+fr.count)%r.size] = v
		fr.count++
	} else {
		fr.buf[fr.start] = v
		fr.start = (fr.start + 1) % r.size
	}
}

func (r *RingSeries) Values(key string) []float64 {
	r.mu.RLock()
	defer r.mu.RUnlock()
	fr, ok := r.data[key]
	if !ok || fr.count == 0 {
		return nil
	}
	out := make([]float64, fr.count)
	for i := 0; i < fr.count; i++ {
		out[i] = fr.buf[(fr.start+i)%r.size]
	}
	return out
}

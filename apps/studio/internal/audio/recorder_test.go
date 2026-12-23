package audio

import (
	"bytes"
	"encoding/binary"
	"testing"
)

func TestComputeRMS(t *testing.T) {
	if got := computeRMS(nil); got != 0 {
		t.Fatalf("expected 0 for empty PCM, got %v", got)
	}

	// Silence -> 0
	silence := make([]byte, 160)
	if got := computeRMS(silence); got != 0 {
		t.Fatalf("expected 0 for silence, got %v", got)
	}

	// Full-scale signal -> clamped to 1.0
	loud := make([]byte, 16)
	for i := 0; i < len(loud); i += 2 {
		binary.LittleEndian.PutUint16(loud[i:i+2], uint16(32000))
	}
	if got := computeRMS(loud); got != 1.0 {
		t.Fatalf("expected 1.0 for loud signal, got %v", got)
	}
}

func TestWriteWAVHeaderAndPayload(t *testing.T) {
	pcm := []byte{1, 2, 3, 4, 5, 6, 7, 8}
	var out bytes.Buffer
	if err := writeWAV(&out, pcm); err != nil {
		t.Fatalf("writeWAV failed: %v", err)
	}

	raw := out.Bytes()
	if len(raw) != 44+len(pcm) {
		t.Fatalf("expected %d bytes, got %d", 44+len(pcm), len(raw))
	}
	if string(raw[0:4]) != "RIFF" {
		t.Fatalf("expected RIFF header, got %q", string(raw[0:4]))
	}
	if string(raw[8:12]) != "WAVE" {
		t.Fatalf("expected WAVE header, got %q", string(raw[8:12]))
	}
	if gotRate := binary.LittleEndian.Uint32(raw[24:28]); gotRate != SampleRate {
		t.Fatalf("expected sample rate %d, got %d", SampleRate, gotRate)
	}
	if gotDataSize := binary.LittleEndian.Uint32(raw[40:44]); gotDataSize != uint32(len(pcm)) {
		t.Fatalf("expected data size %d, got %d", len(pcm), gotDataSize)
	}
	if !bytes.Equal(raw[44:], pcm) {
		t.Fatalf("PCM payload mismatch")
	}
}

func TestRecorderStopWhenIdle(t *testing.T) {
	rec := NewRecorder()
	if rec.IsRecording() {
		t.Fatalf("new recorder should not be recording")
	}
	if _, _, err := rec.StopToWAV(); err == nil {
		t.Fatalf("expected error stopping idle recorder")
	}
	// Cancel on idle recorder should be a safe no-op
	rec.Cancel()
}

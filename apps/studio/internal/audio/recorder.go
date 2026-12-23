package audio

import (
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"math"
	"os"
	"sync"
	"time"

	"github.com/gen2brain/malgo"
)

const (
	SampleRate    = 16000
	Channels      = 1
	BitsPerSample = 16
	BytesPerFrame = Channels * (BitsPerSample / 8)
)

// Recorder captures 16kHz 16-bit mono PCM audio from the default microphone.
type Recorder struct {
	mu        sync.Mutex
	recording bool
	ctx       *malgo.AllocatedContext
	device    *malgo.Device
	buf       bytes.Buffer
}

// NewRecorder creates a new audio Recorder.
func NewRecorder() *Recorder {
	return &Recorder{}
}

// IsRecording returns whether capture is currently active.
func (r *Recorder) IsRecording() bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.recording
}

// Start begins capturing audio from the default input device.
// onLevel, if non-nil, is called periodically with a normalized audio level in [0, 1].
func (r *Recorder) Start(onLevel func(float64)) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	if r.recording {
		return errors.New("already recording")
	}

	ctx, err := malgo.InitContext(nil, malgo.ContextConfig{}, nil)
	if err != nil {
		return fmt.Errorf("init audio context: %w", err)
	}

	deviceConfig := malgo.DefaultDeviceConfig(malgo.Capture)
	deviceConfig.Capture.Format = malgo.FormatS16
	deviceConfig.Capture.Channels = Channels
	deviceConfig.SampleRate = SampleRate
	deviceConfig.Alsa.NoMMap = 1

	r.buf.Reset()
	lastEmit := time.Time{}

	callbacks := malgo.DeviceCallbacks{
		Data: func(_ []byte, inputSamples []byte, frameCount uint32) {
			if len(inputSamples) == 0 {
				return
			}

			r.mu.Lock()
			if !r.recording {
				r.mu.Unlock()
				return
			}
			r.buf.Write(inputSamples)
			r.mu.Unlock()

			if onLevel != nil && time.Since(lastEmit) >= 60*time.Millisecond {
				lastEmit = time.Now()
				onLevel(computeRMS(inputSamples))
			}
		},
	}

	device, err := malgo.InitDevice(ctx.Context, deviceConfig, callbacks)
	if err != nil {
		_ = ctx.Uninit()
		ctx.Free()
		return fmt.Errorf("init capture device: %w", err)
	}

	r.ctx = ctx
	r.device = device
	r.recording = true

	if err := device.Start(); err != nil {
		r.recording = false
		device.Uninit()
		_ = ctx.Uninit()
		ctx.Free()
		r.device = nil
		r.ctx = nil
		return fmt.Errorf("start capture device: %w", err)
	}

	return nil
}

// StopToWAV stops recording and writes the captured audio to a temporary WAV file.
// Returns the WAV path and audio duration in seconds.
func (r *Recorder) StopToWAV() (string, float64, error) {
	pcm, err := r.stopAndTakePCM()
	if err != nil {
		return "", 0, err
	}

	if len(pcm) == 0 {
		return "", 0, errors.New("no audio was captured")
	}

	durationSec := float64(len(pcm)) / float64(SampleRate*BytesPerFrame)

	tmpFile, err := os.CreateTemp("", "qst-stt-recording-*.wav")
	if err != nil {
		return "", 0, fmt.Errorf("create temp wav: %w", err)
	}
	wavPath := tmpFile.Name()

	if err := writeWAV(tmpFile, pcm); err != nil {
		_ = tmpFile.Close()
		_ = os.Remove(wavPath)
		return "", 0, fmt.Errorf("write wav: %w", err)
	}

	if err := tmpFile.Close(); err != nil {
		_ = os.Remove(wavPath)
		return "", 0, fmt.Errorf("close wav: %w", err)
	}

	return wavPath, durationSec, nil
}

// Cancel stops recording and discards any captured audio.
func (r *Recorder) Cancel() {
	_, _ = r.stopAndTakePCM()
}

func (r *Recorder) stopAndTakePCM() ([]byte, error) {
	r.mu.Lock()
	if !r.recording {
		r.mu.Unlock()
		return nil, errors.New("not currently recording")
	}
	r.recording = false
	device := r.device
	ctx := r.ctx
	r.device = nil
	r.ctx = nil
	r.mu.Unlock()

	if device != nil {
		_ = device.Stop()
		device.Uninit()
	}
	if ctx != nil {
		_ = ctx.Uninit()
		ctx.Free()
	}

	r.mu.Lock()
	defer r.mu.Unlock()
	pcm := make([]byte, r.buf.Len())
	copy(pcm, r.buf.Bytes())
	r.buf.Reset()
	return pcm, nil
}

func computeRMS(pcm []byte) float64 {
	numSamples := len(pcm) / 2
	if numSamples == 0 {
		return 0
	}
	var sumSquares float64
	for i := 0; i+1 < len(pcm); i += 2 {
		sample := int16(binary.LittleEndian.Uint16(pcm[i : i+2]))
		norm := float64(sample) / 32768.0
		sumSquares += norm * norm
	}
	rms := math.Sqrt(sumSquares / float64(numSamples))
	// Boost gently so normal speech is visually responsive.
	return math.Min(1.0, rms*4.0)
}

func writeWAV(w io.Writer, pcm []byte) error {
	dataSize := uint32(len(pcm))
	chunkSize := uint32(36) + dataSize
	byteRate := uint32(SampleRate * BytesPerFrame)
	blockAlign := uint16(BytesPerFrame)

	var header bytes.Buffer
	header.WriteString("RIFF")
	_ = binary.Write(&header, binary.LittleEndian, chunkSize)
	header.WriteString("WAVE")

	header.WriteString("fmt ")
	_ = binary.Write(&header, binary.LittleEndian, uint32(16)) // PCM subchunk size
	_ = binary.Write(&header, binary.LittleEndian, uint16(1))  // PCM format
	_ = binary.Write(&header, binary.LittleEndian, uint16(Channels))
	_ = binary.Write(&header, binary.LittleEndian, uint32(SampleRate))
	_ = binary.Write(&header, binary.LittleEndian, byteRate)
	_ = binary.Write(&header, binary.LittleEndian, blockAlign)
	_ = binary.Write(&header, binary.LittleEndian, uint16(BitsPerSample))

	header.WriteString("data")
	_ = binary.Write(&header, binary.LittleEndian, dataSize)

	if _, err := w.Write(header.Bytes()); err != nil {
		return err
	}
	_, err := w.Write(pcm)
	return err
}

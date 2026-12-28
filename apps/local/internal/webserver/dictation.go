package webserver

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"

	"github.com/Carter907/quest/packages/whisper"
)

// An hour of the 16 kHz, 16-bit, single-channel sound that the page sends, with room for the header.
const maxRecordingBytes = 60*60*16000*2 + 4<<10

type transcriptDTO struct {
	Text string `json:"text"`
}

func (s *server) getDictation(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, s.whisper.Status())
}

// transcribe turns the WAV file in the request into text. It stops if the page gives up, and never keeps the recording.
func (s *server) transcribe(w http.ResponseWriter, r *http.Request) {
	path, err := saveRecording(http.MaxBytesReader(w, r.Body, maxRecordingBytes))
	if path != "" {
		defer os.Remove(path)
	}
	var tooLarge *http.MaxBytesError
	switch {
	case errors.As(err, &tooLarge):
		writeError(w, http.StatusRequestEntityTooLarge, "The recording is longer than an hour.")
		return
	case errors.Is(err, errNotWAV):
		writeError(w, http.StatusBadRequest, err.Error())
		return
	case err != nil:
		writeError(w, http.StatusInternalServerError, "can't save the recording: "+err.Error())
		return
	}

	text, err := s.whisper.Transcribe(r.Context(), path)
	switch {
	case errors.Is(err, whisper.ErrNoSpeech):
		writeError(w, http.StatusUnprocessableEntity, "No speech was heard. Check that the right microphone is on.")
	case err != nil:
		writeError(w, http.StatusInternalServerError, err.Error())
	default:
		writeJSON(w, http.StatusOK, transcriptDTO{text})
	}
}

var errNotWAV = errors.New("the recording isn't a WAV file")

// saveRecording writes a recording to a temporary file that only the user can read. The caller deletes it, if there is
// a path, even after an error.
func saveRecording(in io.Reader) (path string, err error) {
	header := make([]byte, 12)
	if _, err := io.ReadFull(in, header); errors.Is(err, io.EOF) || errors.Is(err, io.ErrUnexpectedEOF) {
		return "", errNotWAV
	} else if err != nil {
		return "", err
	}
	if !bytes.HasPrefix(header, []byte("RIFF")) || !bytes.HasSuffix(header, []byte("WAVE")) {
		return "", errNotWAV
	}

	file, err := os.CreateTemp("", "quest-dictation-*.wav")
	if err != nil {
		return "", err
	}
	defer func() { err = errors.Join(err, file.Close()) }()
	if _, err := io.Copy(file, io.MultiReader(bytes.NewReader(header), in)); err != nil {
		return file.Name(), fmt.Errorf("copy: %w", err)
	}
	return file.Name(), nil
}

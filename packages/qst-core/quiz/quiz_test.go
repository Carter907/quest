package quiz

import (
	"math"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func floatPtr(v float64) *float64 {
	return &v
}

func TestNormalizeChoiceKey(t *testing.T) {
	tests := []struct {
		input string
		want  string
	}{
		{"  Hello World  ", "hello world"},
		{"`variable_name`", "variable_name"},
		{"$O(n \\log n)$", "o(n \\log n)"},
		{"'quoted'", "quoted"},
		{"multiple   spaces   between", "multiple spaces between"},
	}

	for _, tt := range tests {
		got := NormalizeChoiceKey(tt.input)
		if got != tt.want {
			t.Errorf("NormalizeChoiceKey(%q) = %q, want %q", tt.input, got, tt.want)
		}
	}
}

func TestNumericalItemValidationAndPersistence(t *testing.T) {
	tmpDir := t.TempDir()

	// 1. Valid exact zero value with alias "numeric" -> normalized to "numerical"
	zeroItem := QuizItemDTO{
		ID:      "Q_NUM_ZERO",
		GuideID: "calc",
		Type:    "numeric",
		Prompt:  "What is $\\sin(0)$?",
		Numeric: &NumericSpecDTO{
			Value:         floatPtr(0),
			Unit:          " rad ",
			DisplayAnswer: " $0$ ",
		},
		Solution: "$\\sin(0) = 0$",
	}
	if err := SaveItem(tmpDir, zeroItem); err != nil {
		t.Fatalf("SaveItem numerical zero failed: %v", err)
	}

	// 2. Valid value + percent tolerance
	pctItem := QuizItemDTO{
		ID:      "Q_NUM_PCT",
		GuideID: "calc",
		Type:    "numerical",
		Prompt:  "Approximate $g$ in $\\text{m/s}^2$.",
		Numeric: &NumericSpecDTO{
			Value:         floatPtr(9.81),
			Tolerance:     floatPtr(2),
			ToleranceType: "PERCENT",
			Unit:          "$\\text{m/s}^2$",
		},
	}
	if err := SaveItem(tmpDir, pctItem); err != nil {
		t.Fatalf("SaveItem numerical percent failed: %v", err)
	}

	// 3. Valid range mode
	rangeItem := QuizItemDTO{
		ID:      "Q_NUM_RANGE",
		GuideID: "calc",
		Type:    "numerical",
		Prompt:  "Enter a value between 1 and 2.",
		Numeric: &NumericSpecDTO{
			Min: floatPtr(1),
			Max: floatPtr(2),
		},
	}
	if err := SaveItem(tmpDir, rangeItem); err != nil {
		t.Fatalf("SaveItem numerical range failed: %v", err)
	}

	// 4. Fill in the blank mixing numeric, text, and dropdown
	mixedBlank := QuizItemDTO{
		ID:      "Q_FIB_NUM",
		GuideID: "calc",
		Type:    "fill_in_the_blank",
		Prompt:  "Slope is [m], intercept is [b], direction is [dir].",
		Blanks: map[string]BlankDTO{
			"m": {
				Type:          "numeric",
				Value:         floatPtr(2.5),
				Tolerance:     floatPtr(0.01),
				ToleranceType: "absolute",
				DisplayAnswer: "$\\frac{5}{2}$",
			},
			"b": {
				Type: "numerical",
				Min:  floatPtr(-1),
				Max:  floatPtr(0),
				Unit: "m",
			},
			"dir": {
				Type:    "dropdown",
				Options: []string{"increasing", "decreasing"},
				Correct: "increasing",
			},
		},
	}
	if err := SaveItem(tmpDir, mixedBlank); err != nil {
		t.Fatalf("SaveItem mixed numeric fill_in_the_blank failed: %v", err)
	}

	loaded, err := GetItems(tmpDir, "calc")
	if err != nil {
		t.Fatalf("GetItems failed: %v", err)
	}
	if len(loaded) != 4 {
		t.Fatalf("expected 4 saved items, got %d", len(loaded))
	}

	if loaded[0].Type != "numerical" {
		t.Errorf("expected alias 'numeric' normalized to 'numerical', got %q", loaded[0].Type)
	}
	if loaded[0].Numeric == nil || loaded[0].Numeric.Value == nil || *loaded[0].Numeric.Value != 0 {
		t.Errorf("expected zero value preserved after YAML round-trip, got %+v", loaded[0].Numeric)
	}
	if loaded[0].Numeric.Unit != "rad" || loaded[0].Numeric.DisplayAnswer != "$0$" {
		t.Errorf("expected trimmed unit and display_answer, got unit=%q display=%q", loaded[0].Numeric.Unit, loaded[0].Numeric.DisplayAnswer)
	}
	if loaded[1].Numeric.ToleranceType != "percent" {
		t.Errorf("expected lowercased tolerance_type 'percent', got %q", loaded[1].Numeric.ToleranceType)
	}
	if loaded[3].Blanks["b"].Type != "numeric" {
		t.Errorf("expected blank alias 'numerical' normalized to 'numeric', got %q", loaded[3].Blanks["b"].Type)
	}
	if loaded[3].Blanks["b"].Max == nil || *loaded[3].Blanks["b"].Max != 0 {
		t.Errorf("expected range max=0 preserved on blank, got %+v", loaded[3].Blanks["b"])
	}
}

func TestNumericalValidationErrors(t *testing.T) {
	cases := []struct {
		name    string
		item    QuizItemDTO
		wantErr string
	}{
		{
			name:    "missing numeric spec",
			item:    QuizItemDTO{Type: "numerical", Prompt: "Find x"},
			wantErr: "requires a numeric specification",
		},
		{
			name:    "empty numeric spec",
			item:    QuizItemDTO{Type: "numerical", Prompt: "Find x", Numeric: &NumericSpecDTO{}},
			wantErr: "requires either a numeric value or a min/max range",
		},
		{
			name:    "combined value and range",
			item:    QuizItemDTO{Type: "numerical", Prompt: "Find x", Numeric: &NumericSpecDTO{Value: floatPtr(1), Min: floatPtr(0), Max: floatPtr(2)}},
			wantErr: "cannot combine value with min/max range",
		},
		{
			name:    "only min without max",
			item:    QuizItemDTO{Type: "numerical", Prompt: "Find x", Numeric: &NumericSpecDTO{Min: floatPtr(0)}},
			wantErr: "must specify both min and max",
		},
		{
			name:    "min greater than max",
			item:    QuizItemDTO{Type: "numerical", Prompt: "Find x", Numeric: &NumericSpecDTO{Min: floatPtr(5), Max: floatPtr(2)}},
			wantErr: "cannot be greater than max",
		},
		{
			name:    "negative tolerance",
			item:    QuizItemDTO{Type: "numerical", Prompt: "Find x", Numeric: &NumericSpecDTO{Value: floatPtr(5), Tolerance: floatPtr(-0.1)}},
			wantErr: "tolerance cannot be negative",
		},
		{
			name:    "invalid tolerance type",
			item:    QuizItemDTO{Type: "numerical", Prompt: "Find x", Numeric: &NumericSpecDTO{Value: floatPtr(5), Tolerance: floatPtr(0.1), ToleranceType: "sigfigs"}},
			wantErr: "unsupported tolerance_type",
		},
		{
			name:    "percent without tolerance",
			item:    QuizItemDTO{Type: "numerical", Prompt: "Find x", Numeric: &NumericSpecDTO{Value: floatPtr(5), ToleranceType: "percent"}},
			wantErr: "requires a tolerance value",
		},
		{
			name:    "NaN value",
			item:    QuizItemDTO{Type: "numerical", Prompt: "Find x", Numeric: &NumericSpecDTO{Value: floatPtr(math.NaN())}},
			wantErr: "finite numbers",
		},
		{
			name: "invalid numeric blank",
			item: QuizItemDTO{
				Type:   "fill_in_the_blank",
				Prompt: "x = [b1]",
				Blanks: map[string]BlankDTO{
					"b1": {Type: "numeric", Min: floatPtr(10), Max: floatPtr(2)},
				},
			},
			wantErr: "numeric blank [b1]",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			it := tc.item
			err := ValidateAndNormalizeItem(&it)
			if err == nil {
				t.Fatalf("expected error containing %q, got nil", tc.wantErr)
			}
			if !strings.Contains(err.Error(), tc.wantErr) {
				t.Fatalf("expected error containing %q, got %q", tc.wantErr, err.Error())
			}
		})
	}
}

func TestMathExpressionValidationAndPersistence(t *testing.T) {
	tmpDir := t.TempDir()

	// 1. Alias "symbolic" -> "math_expression" with single answer + variables
	deriv := QuizItemDTO{
		ID:      "Q_MATH_DERIV",
		GuideID: "calculus",
		Type:    "symbolic",
		Prompt:  "Differentiate $f(x) = x^3 + 2x$.",
		Math: &MathSpecDTO{
			Answer:      " 3x^2 + 2 ",
			GradingMode: "EQUIVALENT",
			Variables:   []string{" x ", "x", ""},
		},
		Solution: "$$f'(x) = 3x^2 + 2$$",
	}
	if err := SaveItem(tmpDir, deriv); err != nil {
		t.Fatalf("SaveItem math_expression failed: %v", err)
	}

	// 2. Multiple accepted answers + exact mode
	factor := QuizItemDTO{
		ID:      "Q_MATH_FACTOR",
		GuideID: "calculus",
		Type:    "math",
		Prompt:  "Factor $x^2 - 9$.",
		Math: &MathSpecDTO{
			Answers:     []string{"(x-3)(x+3)", "(x+3)(x-3)"},
			GradingMode: "exact",
		},
	}
	if err := SaveItem(tmpDir, factor); err != nil {
		t.Fatalf("SaveItem math exact failed: %v", err)
	}

	// 3. Fill in the blank with math blank (using "symbolic" alias)
	fibMath := QuizItemDTO{
		ID:      "Q_FIB_MATH",
		GuideID: "calculus",
		Type:    "fill_in_the_blank",
		Prompt:  "Derivative is [d1] and integral is [i1].",
		Blanks: map[string]BlankDTO{
			"d1": {
				Type:        "math",
				Answer:      "2x",
				GradingMode: "equivalent",
			},
			"i1": {
				Type:        "symbolic",
				Answers:     []string{"\\frac{x^3}{3} + C", "\\frac{1}{3}x^3 + C"},
				GradingMode: "equivalent",
				Variables:   []string{"x", "C"},
			},
		},
	}
	if err := SaveItem(tmpDir, fibMath); err != nil {
		t.Fatalf("SaveItem fill_in_the_blank math failed: %v", err)
	}

	loaded, err := GetItems(tmpDir, "calculus")
	if err != nil {
		t.Fatalf("GetItems failed: %v", err)
	}
	if len(loaded) != 3 {
		t.Fatalf("expected 3 items, got %d", len(loaded))
	}
	if loaded[0].Type != "math_expression" || loaded[1].Type != "math_expression" {
		t.Errorf("expected aliases normalized to math_expression, got %q and %q", loaded[0].Type, loaded[1].Type)
	}
	if loaded[0].Math == nil || loaded[0].Math.Answer != "3x^2 + 2" || loaded[0].Math.GradingMode != "equivalent" {
		t.Errorf("unexpected math spec: %+v", loaded[0].Math)
	}
	if len(loaded[0].Math.Variables) != 1 || loaded[0].Math.Variables[0] != "x" {
		t.Errorf("expected deduplicated variables [x], got %+v", loaded[0].Math.Variables)
	}
	if loaded[2].Blanks["i1"].Type != "math" {
		t.Errorf("expected blank alias normalized to 'math', got %q", loaded[2].Blanks["i1"].Type)
	}
}

func TestMathExpressionValidationErrors(t *testing.T) {
	cases := []struct {
		name    string
		item    QuizItemDTO
		wantErr string
	}{
		{
			name:    "missing math spec",
			item:    QuizItemDTO{Type: "math_expression", Prompt: "Simplify"},
			wantErr: "requires a math specification",
		},
		{
			name:    "empty answers",
			item:    QuizItemDTO{Type: "math_expression", Prompt: "Simplify", Math: &MathSpecDTO{}},
			wantErr: "requires an expected math answer",
		},
		{
			name:    "invalid grading mode",
			item:    QuizItemDTO{Type: "math_expression", Prompt: "Simplify", Math: &MathSpecDTO{Answer: "x", GradingMode: "fuzzy"}},
			wantErr: "unsupported grading_mode",
		},
		{
			name: "invalid math blank",
			item: QuizItemDTO{
				Type:   "fill_in_the_blank",
				Prompt: "Factor: [f1]",
				Blanks: map[string]BlankDTO{
					"f1": {Type: "math", GradingMode: "exact"},
				},
			},
			wantErr: "math blank [f1]",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			it := tc.item
			err := ValidateAndNormalizeItem(&it)
			if err == nil {
				t.Fatalf("expected error containing %q, got nil", tc.wantErr)
			}
			if !strings.Contains(err.Error(), tc.wantErr) {
				t.Fatalf("expected error containing %q, got %q", tc.wantErr, err.Error())
			}
		})
	}
}

func TestSpellingItemValidationAndPersistence(t *testing.T) {
	tmpDir := t.TempDir()

	// 1. Alias "vocab" -> "spelling" with explicit mask and accepted_answers deduplication
	item1 := QuizItemDTO{
		ID:      "Q_SP_1",
		GuideID: "bio",
		Type:    "vocab",
		Prompt:  "The powerhouse of the cell.",
		Spelling: &SpellingSpecDTO{
			Answer:          " mitochondria ",
			AcceptedAnswers: []string{"Mitochondria", "mitochondrion", "  ", "mitochondrion"},
			Mask:            " m_t_ch_ndr_a ",
		},
		Solution: "Plural of mitochondrion.",
	}
	if err := SaveItem(tmpDir, item1); err != nil {
		t.Fatalf("SaveItem spelling failed: %v", err)
	}

	// 2. Auto-mask with custom reveal_ratio and case_sensitive
	item2 := QuizItemDTO{
		ID:      "Q_SP_2",
		GuideID: "bio",
		Type:    "spelling",
		Prompt:  "Abbreviation for deoxyribonucleic acid.",
		Spelling: &SpellingSpecDTO{
			Answer:        "DNA",
			RevealRatio:   floatPtr(0.5),
			CaseSensitive: true,
		},
	}
	if err := SaveItem(tmpDir, item2); err != nil {
		t.Fatalf("SaveItem spelling auto-mask failed: %v", err)
	}

	loaded, err := GetItems(tmpDir, "bio")
	if err != nil {
		t.Fatalf("GetItems failed: %v", err)
	}
	if len(loaded) != 2 {
		t.Fatalf("expected 2 items, got %d", len(loaded))
	}
	if loaded[0].Type != "spelling" {
		t.Errorf("expected alias 'vocab' normalized to 'spelling', got %q", loaded[0].Type)
	}
	if loaded[0].Spelling == nil || loaded[0].Spelling.Answer != "mitochondria" || loaded[0].Spelling.Mask != "m_t_ch_ndr_a" {
		t.Errorf("unexpected spelling spec: %+v", loaded[0].Spelling)
	}
	if len(loaded[0].Spelling.AcceptedAnswers) != 1 || loaded[0].Spelling.AcceptedAnswers[0] != "mitochondrion" {
		t.Errorf("expected deduplicated accepted_answers [mitochondrion], got %+v", loaded[0].Spelling.AcceptedAnswers)
	}
	if loaded[1].Spelling == nil || !loaded[1].Spelling.CaseSensitive || loaded[1].Spelling.RevealRatio == nil || *loaded[1].Spelling.RevealRatio != 0.5 {
		t.Errorf("unexpected second spelling spec: %+v", loaded[1].Spelling)
	}
}

func TestSpellingValidationErrors(t *testing.T) {
	cases := []struct {
		name    string
		item    QuizItemDTO
		wantErr string
	}{
		{
			name:    "missing spelling spec",
			item:    QuizItemDTO{Type: "spelling", Prompt: "Spell it"},
			wantErr: "requires a spelling specification",
		},
		{
			name:    "empty answer",
			item:    QuizItemDTO{Type: "spelling", Prompt: "Spell it", Spelling: &SpellingSpecDTO{Answer: "   "}},
			wantErr: "requires a non-empty answer",
		},
		{
			name: "mask length mismatch",
			item: QuizItemDTO{
				Type:     "spelling",
				Prompt:   "Spell it",
				Spelling: &SpellingSpecDTO{Answer: "cell", Mask: "c_l"},
			},
			wantErr: "mask length",
		},
		{
			name: "mask character mismatch",
			item: QuizItemDTO{
				Type:     "spelling",
				Prompt:   "Spell it",
				Spelling: &SpellingSpecDTO{Answer: "cell", Mask: "x_ll"},
			},
			wantErr: "does not match answer character",
		},
		{
			name: "mask hides nothing",
			item: QuizItemDTO{
				Type:     "spelling",
				Prompt:   "Spell it",
				Spelling: &SpellingSpecDTO{Answer: "cell", Mask: "cell"},
			},
			wantErr: "must hide at least one character",
		},
		{
			name: "reveal ratio out of bounds",
			item: QuizItemDTO{
				Type:     "spelling",
				Prompt:   "Spell it",
				Spelling: &SpellingSpecDTO{Answer: "cell", RevealRatio: floatPtr(1.0)},
			},
			wantErr: "strictly between 0 and 1",
		},
		{
			name: "reveal ratio NaN",
			item: QuizItemDTO{
				Type:     "spelling",
				Prompt:   "Spell it",
				Spelling: &SpellingSpecDTO{Answer: "cell", RevealRatio: floatPtr(math.NaN())},
			},
			wantErr: "must be a finite number",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			it := tc.item
			err := ValidateAndNormalizeItem(&it)
			if err == nil {
				t.Fatalf("expected error containing %q, got nil", tc.wantErr)
			}
			if !strings.Contains(err.Error(), tc.wantErr) {
				t.Fatalf("expected error containing %q, got %q", tc.wantErr, err.Error())
			}
		})
	}
}

func TestSaveItemKeepsUnreadableItemsFile(t *testing.T) {
	question := QuizItemDTO{ID: "new", GuideID: "Limit", Type: "essay", Prompt: "Why?"}
	path := func(dir string) string { return filepath.Join(dir, "items.yaml") }

	for name, content := range map[string]string{
		"syntax error":     "items:\n  - id: q1\n    prompt: What is this: a mistake\n",
		"wrong field type": "items:\n  - id: q1\n    prompt: One\n  - id: q2\n    choices: not a list\n",
	} {
		t.Run(name, func(t *testing.T) {
			dir := t.TempDir()
			if err := os.WriteFile(path(dir), []byte(content), 0o644); err != nil {
				t.Fatal(err)
			}
			if err := SaveItem(dir, question); err == nil || !strings.Contains(err.Error(), "items.yaml") {
				t.Errorf("got error %v, want one that names items.yaml", err)
			}
			got, err := os.ReadFile(path(dir))
			if err != nil {
				t.Fatal(err)
			}
			if string(got) != content {
				t.Errorf("items.yaml was changed to:\n%s", got)
			}
		})
	}

	t.Run("can't be read", func(t *testing.T) {
		dir := t.TempDir()
		if err := os.Mkdir(path(dir), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := SaveItem(dir, question); err == nil {
			t.Error("expected an error")
		}
	})
}

func TestSaveItemStartsMissingOrEmptyItemsFile(t *testing.T) {
	for _, exists := range []bool{false, true} {
		dir := t.TempDir()
		if exists {
			if err := os.WriteFile(filepath.Join(dir, "items.yaml"), nil, 0o644); err != nil {
				t.Fatal(err)
			}
		}
		if err := SaveItem(dir, QuizItemDTO{ID: "new", GuideID: "Limit", Type: "essay", Prompt: "Why?"}); err != nil {
			t.Fatalf("exists=%v: %v", exists, err)
		}
		if items, err := GetItems(dir, ""); err != nil || len(items) != 1 {
			t.Errorf("exists=%v: items = %+v, err = %v", exists, items, err)
		}
	}
}

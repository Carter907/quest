package quiz

import (
	"encoding/json"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
	"unicode"

	"github.com/Carter907/quest/packages/qst-core/internal/atomicfile"
	"github.com/Carter907/quest/packages/qst-core/internal/graphlock"
	"github.com/Carter907/quest/packages/qst-core/revision"

	"gopkg.in/yaml.v3"
)

// NormalizeChoiceKey returns a canonical key for detecting duplicate answer choices.
func NormalizeChoiceKey(text string) string {
	s := strings.TrimSpace(text)
	s = strings.Trim(s, "`'\"$")
	s = strings.ToLower(strings.TrimSpace(s))

	var b strings.Builder
	prevSpace := false
	for _, r := range s {
		if unicode.IsSpace(r) {
			if !prevSpace {
				b.WriteRune(' ')
				prevSpace = true
			}
		} else {
			b.WriteRune(r)
			prevSpace = false
		}
	}
	return b.String()
}

type QuizChoiceDTO struct {
	ID       string `json:"id" yaml:"id"`
	Text     string `json:"text" yaml:"text"`
	Correct  bool   `json:"correct" yaml:"correct"`
	Feedback string `json:"feedback,omitempty" yaml:"feedback,omitempty"`
}

type NumericSpecDTO struct {
	Value         *float64 `json:"value,omitempty" yaml:"value,omitempty"`
	Tolerance     *float64 `json:"tolerance,omitempty" yaml:"tolerance,omitempty"`
	ToleranceType string   `json:"tolerance_type,omitempty" yaml:"tolerance_type,omitempty"` // "absolute" (default) or "percent"
	Min           *float64 `json:"min,omitempty" yaml:"min,omitempty"`
	Max           *float64 `json:"max,omitempty" yaml:"max,omitempty"`
	Unit          string   `json:"unit,omitempty" yaml:"unit,omitempty"`
	DisplayAnswer string   `json:"display_answer,omitempty" yaml:"display_answer,omitempty"`
}

type MathSpecDTO struct {
	Answer      string   `json:"answer,omitempty" yaml:"answer,omitempty"`
	Answers     []string `json:"answers,omitempty" yaml:"answers,omitempty"`
	GradingMode string   `json:"grading_mode,omitempty" yaml:"grading_mode,omitempty"` // "equivalent" (default) or "exact"
	Variables   []string `json:"variables,omitempty" yaml:"variables,omitempty"`
}

type SpellingSpecDTO struct {
	Answer          string   `json:"answer" yaml:"answer"`
	AcceptedAnswers []string `json:"accepted_answers,omitempty" yaml:"accepted_answers,omitempty"`
	Mask            string   `json:"mask,omitempty" yaml:"mask,omitempty"`
	RevealRatio     *float64 `json:"reveal_ratio,omitempty" yaml:"reveal_ratio,omitempty"`
	CaseSensitive   bool     `json:"case_sensitive,omitempty" yaml:"case_sensitive,omitempty"`
	Hint            string   `json:"hint,omitempty" yaml:"hint,omitempty"`
}

type BlankDTO struct {
	Type          string   `json:"type" yaml:"type"`                           // "text", "dropdown", "numeric", or "math"
	Answers       []string `json:"answers,omitempty" yaml:"answers,omitempty"` // for text or math blanks
	Options       []string `json:"options,omitempty" yaml:"options,omitempty"` // for dropdowns
	Correct       string   `json:"correct,omitempty" yaml:"correct,omitempty"` // correct dropdown option
	Value         *float64 `json:"value,omitempty" yaml:"value,omitempty"`
	Tolerance     *float64 `json:"tolerance,omitempty" yaml:"tolerance,omitempty"`
	ToleranceType string   `json:"tolerance_type,omitempty" yaml:"tolerance_type,omitempty"`
	Min           *float64 `json:"min,omitempty" yaml:"min,omitempty"`
	Max           *float64 `json:"max,omitempty" yaml:"max,omitempty"`
	Unit          string   `json:"unit,omitempty" yaml:"unit,omitempty"`
	DisplayAnswer string   `json:"display_answer,omitempty" yaml:"display_answer,omitempty"`
	Answer        string   `json:"answer,omitempty" yaml:"answer,omitempty"`
	GradingMode   string   `json:"grading_mode,omitempty" yaml:"grading_mode,omitempty"`
	Variables     []string `json:"variables,omitempty" yaml:"variables,omitempty"`
}

type MatchingPairDTO struct {
	Prompt string `json:"prompt" yaml:"prompt"` // Left prompt
	Target string `json:"target" yaml:"target"` // Right matching target
}

type QuizItemDTO struct {
	ID          string              `json:"id" yaml:"id"`
	Title       string              `json:"title,omitempty" yaml:"title,omitempty"`
	GuideID     string              `json:"guide_id" yaml:"guide_id"`
	Segment     string              `json:"segment" yaml:"segment"`
	Scope       string              `json:"scope" yaml:"scope"`
	Type        string              `json:"type" yaml:"type"`
	Points      float64             `json:"points,omitempty" yaml:"points,omitempty"`
	Prompt      string              `json:"prompt" yaml:"prompt"`
	Feedback    string              `json:"feedback,omitempty" yaml:"feedback,omitempty"`
	Choices     []QuizChoiceDTO     `json:"choices,omitempty" yaml:"choices,omitempty"`
	Blanks      map[string]BlankDTO `json:"blanks,omitempty" yaml:"blanks,omitempty"`
	Numeric     *NumericSpecDTO     `json:"numeric,omitempty" yaml:"numeric,omitempty"`
	Math        *MathSpecDTO        `json:"math,omitempty" yaml:"math,omitempty"`
	Spelling    *SpellingSpecDTO    `json:"spelling,omitempty" yaml:"spelling,omitempty"`
	Pairs       []MatchingPairDTO   `json:"pairs,omitempty" yaml:"pairs,omitempty"`
	Distractors []string            `json:"distractors,omitempty" yaml:"distractors,omitempty"`
	Items       []string            `json:"items,omitempty" yaml:"items,omitempty"`
	TopLabel    string              `json:"top_label,omitempty" yaml:"top_label,omitempty"`
	BottomLabel string              `json:"bottom_label,omitempty" yaml:"bottom_label,omitempty"`
	Solution    string              `json:"solution,omitempty" yaml:"solution,omitempty"`
	CreatedAt   string              `json:"created_at,omitempty" yaml:"created_at,omitempty"`
}

type QuizBankFile struct {
	PackageID string        `yaml:"package_id"`
	Title     string        `yaml:"title"`
	Items     []QuizItemDTO `yaml:"items"`
}

type PracticeDeckOptions struct {
	Scope         string   `json:"scope"`
	AnchorGuideID string   `json:"anchor_guide_id"`
	TourName      string   `json:"tour_name"`
	FilterScopes  []string `json:"filter_scopes"`
}

func getItemsFilePath(dirPath string) string {
	return filepath.Join(dirPath, "items.yaml")
}

// GetItems returns all saved quiz items, optionally filtered by guideID.
func GetItems(dirPath string, guideID string) ([]QuizItemDTO, error) {
	data, err := os.ReadFile(getItemsFilePath(dirPath))
	if os.IsNotExist(err) {
		return []QuizItemDTO{}, nil
	} else if err != nil {
		return nil, err
	}

	var bank QuizBankFile
	if err := yaml.Unmarshal(data, &bank); err != nil {
		return nil, fmt.Errorf("failed to parse items.yaml: %w", err)
	}

	if bank.Items == nil {
		bank.Items = []QuizItemDTO{}
	}

	NormalizeLoadedItems(bank.Items)

	if guideID == "" {
		return bank.Items, nil
	}

	filtered := make([]QuizItemDTO, 0)
	for _, item := range bank.Items {
		if item.GuideID == guideID {
			filtered = append(filtered, item)
		}
	}
	return filtered, nil
}

// NormalizeLoadedItems populates default item types and choice IDs for loaded quiz items.
func NormalizeLoadedItems(items []QuizItemDTO) {
	for i := range items {
		if items[i].Type == "" || items[i].Type == "choice" {
			items[i].Type = "multiple_choice"
		} else if items[i].Type == "numeric" {
			items[i].Type = "numerical"
		} else if items[i].Type == "math" || items[i].Type == "symbolic" {
			items[i].Type = "math_expression"
		} else if items[i].Type == "vocab" {
			items[i].Type = "spelling"
		}
		for j := range items[i].Choices {
			if strings.TrimSpace(items[i].Choices[j].ID) == "" {
				items[i].Choices[j].ID = fmt.Sprintf("c%d", j+1)
			}
		}
		for tok, blk := range items[i].Blanks {
			if blk.Type == "numerical" {
				blk.Type = "numeric"
				items[i].Blanks[tok] = blk
			} else if blk.Type == "math_expression" || blk.Type == "symbolic" {
				blk.Type = "math"
				items[i].Blanks[tok] = blk
			}
		}
	}
}

// GetItemsForGuides returns saved quiz items matching guideIDs, ordered by guideIDs then items.yaml order.
func GetItemsForGuides(dirPath string, guideIDs []string) ([]QuizItemDTO, error) {
	if len(guideIDs) == 0 {
		return []QuizItemDTO{}, nil
	}

	allItems, err := GetItems(dirPath, "")
	if err != nil {
		return nil, err
	}

	byGuide := make(map[string][]QuizItemDTO)
	for _, item := range allItems {
		byGuide[item.GuideID] = append(byGuide[item.GuideID], item)
	}

	result := make([]QuizItemDTO, 0)
	seen := make(map[string]bool, len(guideIDs))
	for _, gid := range guideIDs {
		if seen[gid] {
			continue
		}
		seen[gid] = true
		result = append(result, byGuide[gid]...)
	}
	return result, nil
}

// FilterItemsByScopes filters quiz items by allowed manifest scopes, falling back to guideScopes when item.Scope is empty.
func FilterItemsByScopes(items []QuizItemDTO, allowedScopes []string, guideScopes map[string]string) []QuizItemDTO {
	if len(allowedScopes) == 0 {
		return items
	}

	allowed := make(map[string]bool, len(allowedScopes))
	for _, sc := range allowedScopes {
		trimmed := strings.TrimSpace(sc)
		if trimmed != "" {
			allowed[trimmed] = true
		}
	}
	if len(allowed) == 0 {
		return items
	}

	filtered := make([]QuizItemDTO, 0, len(items))
	for _, item := range items {
		effScope := strings.TrimSpace(item.Scope)
		if effScope == "" && guideScopes != nil {
			effScope = strings.TrimSpace(guideScopes[item.GuideID])
		}
		if allowed[effScope] {
			filtered = append(filtered, item)
		}
	}
	return filtered
}

// SaveItem validates and saves or updates a quiz item in items.yaml, replacing any version already there.
func SaveItem(dirPath string, item QuizItemDTO) error {
	return saveItems(dirPath, []QuizItemDTO{item}, func(int, *QuizItemDTO) error { return nil })
}

// CreateItem saves a new quiz item, and refuses an ID that is already used.
func CreateItem(dirPath string, item QuizItemDTO) error {
	return saveItems(dirPath, []QuizItemDTO{item}, func(_ int, existing *QuizItemDTO) error { return checkNew(item.ID, existing) })
}

// UpdateItem saves a quiz item that was read earlier, where baseRevision is its ItemRevision at that time. It returns
// revision.ErrChanged if that item has been changed or deleted since. Changes to other items don't matter.
func UpdateItem(dirPath string, item QuizItemDTO, baseRevision string) error {
	return saveItems(dirPath, []QuizItemDTO{item}, func(_ int, existing *QuizItemDTO) error {
		return checkUnchanged(item.ID, existing, baseRevision)
	})
}

// ItemRevision identifies the content of an item returned by GetItems. It isn't a field of QuizItemDTO, because those
// are published to the web.
func ItemRevision(item QuizItemDTO) (string, error) {
	data, err := json.Marshal(item)
	if err != nil {
		return "", err
	}
	return revision.Of(data), nil
}

// EditableItem is a question with the revision to pass back when saving it.
type EditableItem struct {
	QuizItemDTO
	Revision string `json:"revision"`
}

// GetEditableItems returns the same items as GetItems, each with its revision.
func GetEditableItems(dirPath string, guideID string) ([]EditableItem, error) {
	items, err := GetItems(dirPath, guideID)
	if err != nil {
		return nil, err
	}
	out := make([]EditableItem, len(items))
	for i, item := range items {
		rev, err := ItemRevision(item)
		if err != nil {
			return nil, err
		}
		out[i] = EditableItem{item, rev}
	}
	return out, nil
}

// SaveEditableItem saves one question with the same rules as SaveItems, and returns its new revision.
func SaveEditableItem(dirPath string, edit ItemEdit) (string, error) {
	unlock, err := graphlock.Lock(dirPath)
	if err != nil {
		return "", err
	}
	defer unlock()

	if err := saveItemsLocked(dirPath, []QuizItemDTO{edit.Item}, checkEdits([]ItemEdit{edit})); err != nil {
		return "", err
	}
	// Read it back, because saving fills in defaults.
	items, err := GetItems(dirPath, "")
	if err != nil {
		return "", err
	}
	index := slices.IndexFunc(items, func(it QuizItemDTO) bool { return it.ID == edit.Item.ID })
	if index < 0 {
		return "", fmt.Errorf("question %q wasn't saved", edit.Item.ID)
	}
	return ItemRevision(items[index])
}

// ItemEdit is a question to save. BaseRevision is its ItemRevision when it was read, or empty to create it.
type ItemEdit struct {
	Item         QuizItemDTO
	BaseRevision string
}

// SaveItems creates and updates several quiz items at once, with the same rules as CreateItem and UpdateItem. If one
// can't be saved, none are.
func SaveItems(dirPath string, edits []ItemEdit) error {
	items := make([]QuizItemDTO, len(edits))
	for i, edit := range edits {
		items[i] = edit.Item
	}
	return saveItems(dirPath, items, checkEdits(edits))
}

func checkEdits(edits []ItemEdit) func(i int, existing *QuizItemDTO) error {
	return func(i int, existing *QuizItemDTO) error {
		if edits[i].BaseRevision == "" {
			return checkNew(edits[i].Item.ID, existing)
		}
		return checkUnchanged(edits[i].Item.ID, existing, edits[i].BaseRevision)
	}
}

func checkNew(id string, existing *QuizItemDTO) error {
	if existing != nil {
		return fmt.Errorf("question %q already exists", id)
	}
	return nil
}

func checkUnchanged(id string, existing *QuizItemDTO, baseRevision string) error {
	if existing != nil {
		current, err := ItemRevision(*existing)
		if err != nil {
			return err
		}
		if current == baseRevision {
			return nil
		}
	}
	return fmt.Errorf("question %q %w", id, revision.ErrChanged)
}

// saveItems calls check for each item with the saved one that has the same ID, or nil, and saves only if none of the
// calls returns an error.
func saveItems(dirPath string, items []QuizItemDTO, check func(i int, existing *QuizItemDTO) error) error {
	unlock, err := graphlock.Lock(dirPath)
	if err != nil {
		return err
	}
	defer unlock()
	return saveItemsLocked(dirPath, items, check)
}

// saveItemsLocked is saveItems for a caller that holds the graph's lock.
func saveItemsLocked(dirPath string, items []QuizItemDTO, check func(i int, existing *QuizItemDTO) error) error {
	filePath := getItemsFilePath(dirPath)
	var bank QuizBankFile

	// Stop if the file can't be read, because saving would replace its questions with only these.
	data, err := os.ReadFile(filePath)
	if err != nil && !os.IsNotExist(err) {
		return err
	}
	if err := yaml.Unmarshal(data, &bank); err != nil {
		return fmt.Errorf("failed to parse items.yaml: %w", err)
	}

	if bank.PackageID == "" {
		base := filepath.Base(dirPath)
		bank.PackageID = base + "-assessments"
		bank.Title = base + " Question Bank"
	}

	for i, item := range items {
		if err := ValidateAndNormalizeItem(&item); err != nil {
			return err
		}
		index := slices.IndexFunc(bank.Items, func(it QuizItemDTO) bool { return it.ID == item.ID })
		var existing *QuizItemDTO
		if index >= 0 {
			// Fill in the same defaults as GetItems, so that both see the same revision.
			NormalizeLoadedItems(bank.Items[index : index+1])
			existing = &bank.Items[index]
		}
		if err := check(i, existing); err != nil {
			return err
		}
		if item.CreatedAt == "" {
			if existing != nil {
				item.CreatedAt = existing.CreatedAt // may be unknown
			} else {
				item.CreatedAt = time.Now().UTC().Format(time.RFC3339)
			}
		}
		if existing != nil {
			*existing = item
		} else {
			bank.Items = append(bank.Items, item)
		}
	}

	out, err := yaml.Marshal(&bank)
	if err != nil {
		return err
	}
	return atomicfile.Write(filePath, out)
}

// ValidateAndNormalizeItem validates a quiz item's prompt, type, and type-specific fields, normalizing defaults.
func ValidateAndNormalizeItem(item *QuizItemDTO) error {
	if strings.TrimSpace(item.Prompt) == "" {
		return fmt.Errorf("question prompt cannot be empty")
	}
	if item.Type == "" || item.Type == "choice" {
		item.Type = "multiple_choice"
	} else if item.Type == "numeric" {
		item.Type = "numerical"
	} else if item.Type == "math" || item.Type == "symbolic" {
		item.Type = "math_expression"
	} else if item.Type == "vocab" {
		item.Type = "spelling"
	}
	switch item.Type {
	case "multiple_choice", "true_false":
		validChoices, err := validateChoices(item.Choices, true)
		if err != nil {
			return err
		}
		item.Choices = validChoices

	case "multiple_answers":
		validChoices, err := validateChoices(item.Choices, false)
		if err != nil {
			return err
		}
		item.Choices = validChoices

	case "fill_in_the_blank":
		return validateBlanks(item.Blanks)

	case "numerical":
		return validateNumericSpec(item.Numeric, "numerical question")

	case "math_expression":
		return validateMathSpec(item.Math, "math_expression question")

	case "spelling":
		return validateSpellingSpec(item.Spelling, "spelling question")

	case "matching":
		cleanPairs, err := validatePairs(item.Pairs)
		if err != nil {
			return err
		}
		item.Pairs = cleanPairs

	case "ordering":
		cleanItems, err := validateOrdering(item.Items)
		if err != nil {
			return err
		}
		item.Items = cleanItems

	case "essay":
		// Only requires non-empty prompt (checked by caller)

	default:
		return fmt.Errorf("unsupported question type: %q", item.Type)
	}
	return nil
}

func isFiniteFloat(v *float64) bool {
	if v == nil {
		return true
	}
	return !math.IsNaN(*v) && !math.IsInf(*v, 0)
}

func validateNumericSpec(spec *NumericSpecDTO, contextLabel string) error {
	if spec == nil {
		return fmt.Errorf("%s requires a numeric specification", contextLabel)
	}
	if !isFiniteFloat(spec.Value) || !isFiniteFloat(spec.Tolerance) || !isFiniteFloat(spec.Min) || !isFiniteFloat(spec.Max) {
		return fmt.Errorf("%s numeric fields must be finite numbers", contextLabel)
	}

	spec.Unit = strings.TrimSpace(spec.Unit)
	spec.DisplayAnswer = strings.TrimSpace(spec.DisplayAnswer)
	spec.ToleranceType = strings.ToLower(strings.TrimSpace(spec.ToleranceType))

	hasValue := spec.Value != nil
	hasRange := spec.Min != nil || spec.Max != nil

	if hasValue && hasRange {
		return fmt.Errorf("%s cannot combine value with min/max range", contextLabel)
	}
	if !hasValue && !hasRange {
		return fmt.Errorf("%s requires either a numeric value or a min/max range", contextLabel)
	}

	if hasRange {
		if spec.Min == nil || spec.Max == nil {
			return fmt.Errorf("%s must specify both min and max for range matching", contextLabel)
		}
		if *spec.Min > *spec.Max {
			return fmt.Errorf("%s min (%g) cannot be greater than max (%g)", contextLabel, *spec.Min, *spec.Max)
		}
		spec.Tolerance = nil
		spec.ToleranceType = ""
		return nil
	}

	if spec.Tolerance != nil && *spec.Tolerance < 0 {
		return fmt.Errorf("%s tolerance cannot be negative", contextLabel)
	}
	if spec.ToleranceType != "" && spec.ToleranceType != "absolute" && spec.ToleranceType != "percent" {
		return fmt.Errorf("%s unsupported tolerance_type %q (must be \"absolute\" or \"percent\")", contextLabel, spec.ToleranceType)
	}
	if spec.ToleranceType == "percent" && spec.Tolerance == nil {
		return fmt.Errorf("%s percent tolerance_type requires a tolerance value", contextLabel)
	}
	return nil
}

func validateMathSpec(spec *MathSpecDTO, contextLabel string) error {
	if spec == nil {
		return fmt.Errorf("%s requires a math specification", contextLabel)
	}

	spec.Answer = strings.TrimSpace(spec.Answer)
	cleanAnswers := make([]string, 0, len(spec.Answers))
	for _, ans := range spec.Answers {
		if t := strings.TrimSpace(ans); t != "" {
			cleanAnswers = append(cleanAnswers, t)
		}
	}
	spec.Answers = cleanAnswers

	if spec.Answer == "" && len(spec.Answers) == 0 {
		return fmt.Errorf("%s requires an expected math answer (answer or answers)", contextLabel)
	}

	spec.GradingMode = strings.ToLower(strings.TrimSpace(spec.GradingMode))
	if spec.GradingMode != "" && spec.GradingMode != "equivalent" && spec.GradingMode != "exact" {
		return fmt.Errorf("%s unsupported grading_mode %q (must be \"equivalent\" or \"exact\")", contextLabel, spec.GradingMode)
	}

	if len(spec.Variables) > 0 {
		seen := make(map[string]bool, len(spec.Variables))
		cleanVars := make([]string, 0, len(spec.Variables))
		for _, v := range spec.Variables {
			if t := strings.TrimSpace(v); t != "" && !seen[t] {
				seen[t] = true
				cleanVars = append(cleanVars, t)
			}
		}
		spec.Variables = cleanVars
	}
	return nil
}

func validateSpellingSpec(spec *SpellingSpecDTO, contextLabel string) error {
	if spec == nil {
		return fmt.Errorf("%s requires a spelling specification", contextLabel)
	}

	spec.Answer = strings.TrimSpace(spec.Answer)
	if spec.Answer == "" {
		return fmt.Errorf("%s requires a non-empty answer", contextLabel)
	}

	normKey := func(s string) string {
		if spec.CaseSensitive {
			return s
		}
		return strings.ToLower(s)
	}

	seen := map[string]bool{normKey(spec.Answer): true}
	cleanAccepted := make([]string, 0, len(spec.AcceptedAnswers))
	for _, alt := range spec.AcceptedAnswers {
		t := strings.TrimSpace(alt)
		if t == "" {
			continue
		}
		k := normKey(t)
		if seen[k] {
			continue
		}
		seen[k] = true
		cleanAccepted = append(cleanAccepted, t)
	}
	spec.AcceptedAnswers = cleanAccepted

	spec.Mask = strings.TrimSpace(spec.Mask)
	if spec.Mask != "" {
		answerRunes := []rune(spec.Answer)
		maskRunes := []rune(spec.Mask)
		if len(maskRunes) != len(answerRunes) {
			return fmt.Errorf("%s mask length (%d) must match answer length (%d)", contextLabel, len(maskRunes), len(answerRunes))
		}
		hiddenCount := 0
		for i, mr := range maskRunes {
			if mr == '_' {
				hiddenCount++
				continue
			}
			if unicode.ToLower(mr) != unicode.ToLower(answerRunes[i]) {
				return fmt.Errorf("%s mask character %q at position %d does not match answer character %q", contextLabel, string(mr), i+1, string(answerRunes[i]))
			}
		}
		if hiddenCount == 0 {
			return fmt.Errorf("%s mask must hide at least one character with '_'", contextLabel)
		}
	}

	if spec.RevealRatio != nil {
		if !isFiniteFloat(spec.RevealRatio) {
			return fmt.Errorf("%s reveal_ratio must be a finite number", contextLabel)
		}
		if *spec.RevealRatio <= 0 || *spec.RevealRatio >= 1 {
			return fmt.Errorf("%s reveal_ratio must be strictly between 0 and 1", contextLabel)
		}
	}

	return nil
}

func validateBlanks(blanks map[string]BlankDTO) error {
	if len(blanks) == 0 {
		return fmt.Errorf("fill_in_the_blank questions require at least one blank token (e.g. [b1] or [d1])")
	}
	for tok, blk := range blanks {
		if strings.TrimSpace(tok) == "" {
			return fmt.Errorf("blank token cannot be empty")
		}
		if blk.Type == "numerical" {
			blk.Type = "numeric"
		} else if blk.Type == "math_expression" || blk.Type == "symbolic" {
			blk.Type = "math"
		}
		if blk.Type == "dropdown" {
			if len(blk.Options) < 2 {
				return fmt.Errorf("dropdown [%s] requires at least 2 options", tok)
			}
			if strings.TrimSpace(blk.Correct) == "" {
				return fmt.Errorf("dropdown [%s] requires a correct option selected", tok)
			}
			continue
		}
		if blk.Type == "numeric" {
			spec := NumericSpecDTO{
				Value:         blk.Value,
				Tolerance:     blk.Tolerance,
				ToleranceType: blk.ToleranceType,
				Min:           blk.Min,
				Max:           blk.Max,
				Unit:          blk.Unit,
				DisplayAnswer: blk.DisplayAnswer,
			}
			if err := validateNumericSpec(&spec, fmt.Sprintf("numeric blank [%s]", tok)); err != nil {
				return err
			}
			blk.Answers = nil
			blk.Options = nil
			blk.Correct = ""
			blk.Answer = ""
			blk.GradingMode = ""
			blk.Variables = nil
			blk.Value = spec.Value
			blk.Tolerance = spec.Tolerance
			blk.ToleranceType = spec.ToleranceType
			blk.Min = spec.Min
			blk.Max = spec.Max
			blk.Unit = spec.Unit
			blk.DisplayAnswer = spec.DisplayAnswer
			blanks[tok] = blk
			continue
		}
		if blk.Type == "math" {
			spec := MathSpecDTO{
				Answer:      blk.Answer,
				Answers:     blk.Answers,
				GradingMode: blk.GradingMode,
				Variables:   blk.Variables,
			}
			if err := validateMathSpec(&spec, fmt.Sprintf("math blank [%s]", tok)); err != nil {
				return err
			}
			blk.Options = nil
			blk.Correct = ""
			blk.Value = nil
			blk.Tolerance = nil
			blk.ToleranceType = ""
			blk.Min = nil
			blk.Max = nil
			blk.Unit = ""
			blk.DisplayAnswer = ""
			blk.Answer = spec.Answer
			blk.Answers = spec.Answers
			blk.GradingMode = spec.GradingMode
			blk.Variables = spec.Variables
			blanks[tok] = blk
			continue
		}
		cleanAnswers := make([]string, 0)
		for _, ans := range blk.Answers {
			if t := strings.TrimSpace(ans); t != "" {
				cleanAnswers = append(cleanAnswers, t)
			}
		}
		if len(cleanAnswers) == 0 {
			return fmt.Errorf("blank [%s] requires at least one acceptable answer string", tok)
		}
		blk.Answers = cleanAnswers
		blanks[tok] = blk
	}
	return nil
}

func validatePairs(pairs []MatchingPairDTO) ([]MatchingPairDTO, error) {
	if len(pairs) < 2 {
		return nil, fmt.Errorf("matching questions require at least 2 pairs")
	}
	cleanPairs := make([]MatchingPairDTO, 0, len(pairs))
	for _, p := range pairs {
		prompt := strings.TrimSpace(p.Prompt)
		target := strings.TrimSpace(p.Target)
		if prompt == "" || target == "" {
			continue
		}
		cleanPairs = append(cleanPairs, MatchingPairDTO{Prompt: prompt, Target: target})
	}
	if len(cleanPairs) < 2 {
		return nil, fmt.Errorf("matching questions require at least 2 complete pairs with non-empty prompt and target")
	}
	return cleanPairs, nil
}

func validateOrdering(items []string) ([]string, error) {
	cleanItems := make([]string, 0, len(items))
	for _, it := range items {
		if t := strings.TrimSpace(it); t != "" {
			cleanItems = append(cleanItems, t)
		}
	}
	if len(cleanItems) < 2 {
		return nil, fmt.Errorf("ordering questions require at least 2 items to sequence")
	}
	return cleanItems, nil
}

func validateChoices(choices []QuizChoiceDTO, singleCorrect bool) ([]QuizChoiceDTO, error) {
	validChoices := make([]QuizChoiceDTO, 0, len(choices))
	seenKeys := make(map[string]bool)
	correctCount := 0

	for _, c := range choices {
		text := strings.TrimSpace(c.Text)
		if text == "" {
			continue
		}
		key := NormalizeChoiceKey(text)
		if seenKeys[key] {
			return nil, fmt.Errorf("duplicate answer choice text %q: all choices must have distinct text", text)
		}
		seenKeys[key] = true

		isCorrect := c.Correct
		if singleCorrect && isCorrect && correctCount >= 1 {
			isCorrect = false
		}
		if isCorrect {
			correctCount++
		}

		validChoices = append(validChoices, QuizChoiceDTO{
			ID:       fmt.Sprintf("c%d", len(validChoices)+1),
			Text:     text,
			Correct:  isCorrect,
			Feedback: strings.TrimSpace(c.Feedback),
		})
	}

	if len(validChoices) < 2 {
		return nil, fmt.Errorf("question must have at least 2 non-empty choices")
	}
	if correctCount == 0 {
		return nil, fmt.Errorf("question must have at least one choice marked as correct")
	}
	return validChoices, nil
}

// DeleteItem removes a saved quiz item by ID from items.yaml, whichever version is there.
func DeleteItem(dirPath string, itemID string) error {
	return deleteItem(dirPath, itemID, func(*QuizItemDTO) error { return nil })
}

// DeleteUnchangedItem removes a quiz item that was read earlier, where baseRevision is its ItemRevision at that time. It
// returns revision.ErrChanged if that item has been changed or deleted since.
func DeleteUnchangedItem(dirPath string, itemID string, baseRevision string) error {
	return deleteItem(dirPath, itemID, func(existing *QuizItemDTO) error { return checkUnchanged(itemID, existing, baseRevision) })
}

// deleteItem calls check with the saved item, or nil if there is none, and deletes it only if that returns no error.
func deleteItem(dirPath string, itemID string, check func(existing *QuizItemDTO) error) error {
	unlock, err := graphlock.Lock(dirPath)
	if err != nil {
		return err
	}
	defer unlock()

	filePath := getItemsFilePath(dirPath)
	data, err := os.ReadFile(filePath)
	if os.IsNotExist(err) {
		return check(nil)
	} else if err != nil {
		return err
	}

	var bank QuizBankFile
	if err := yaml.Unmarshal(data, &bank); err != nil {
		return fmt.Errorf("failed to parse items.yaml: %w", err)
	}

	var existing *QuizItemDTO
	filtered := make([]QuizItemDTO, 0, len(bank.Items))
	for i, it := range bank.Items {
		if it.ID != itemID {
			filtered = append(filtered, it)
		} else if existing == nil {
			// Fill in the same defaults as GetItems, so that both see the same revision.
			NormalizeLoadedItems(bank.Items[i : i+1])
			existing = &bank.Items[i]
		}
	}
	if err := check(existing); err != nil {
		return err
	}
	bank.Items = filtered

	out, err := yaml.Marshal(&bank)
	if err != nil {
		return err
	}
	return atomicfile.Write(filePath, out)
}

// CountItemsForGuide returns how many items in items.yaml are anchored to guideID.
func CountItemsForGuide(dirPath string, guideID string) (int, error) {
	items, err := GetItems(dirPath, guideID)
	if err != nil {
		return 0, err
	}
	return len(items), nil
}

// RenameGuideRefs rewrites guide_id from oldID to newID across items.yaml.
// The caller must hold the graph's lock.
func RenameGuideRefs(dirPath string, oldID string, newID string) (int, error) {
	filePath := getItemsFilePath(dirPath)
	data, err := os.ReadFile(filePath)
	if os.IsNotExist(err) {
		return 0, nil
	} else if err != nil {
		return 0, err
	}

	var bank QuizBankFile
	if err := yaml.Unmarshal(data, &bank); err != nil {
		return 0, fmt.Errorf("failed to parse items.yaml: %w", err)
	}

	updated := 0
	for i := range bank.Items {
		if bank.Items[i].GuideID == oldID {
			bank.Items[i].GuideID = newID
			updated++
		}
	}
	if updated == 0 {
		return 0, nil
	}

	out, err := yaml.Marshal(&bank)
	if err != nil {
		return 0, err
	}
	if err := atomicfile.Write(filePath, out); err != nil {
		return 0, err
	}
	return updated, nil
}

// DeleteItemsForGuide removes all items in items.yaml anchored to guideID.
// The caller must hold the graph's lock.
func DeleteItemsForGuide(dirPath string, guideID string) (int, error) {
	filePath := getItemsFilePath(dirPath)
	data, err := os.ReadFile(filePath)
	if os.IsNotExist(err) {
		return 0, nil
	} else if err != nil {
		return 0, err
	}

	var bank QuizBankFile
	if err := yaml.Unmarshal(data, &bank); err != nil {
		return 0, fmt.Errorf("failed to parse items.yaml: %w", err)
	}

	filtered := make([]QuizItemDTO, 0, len(bank.Items))
	removed := 0
	for _, it := range bank.Items {
		if it.GuideID == guideID {
			removed++
			continue
		}
		filtered = append(filtered, it)
	}
	if removed == 0 {
		return 0, nil
	}

	bank.Items = filtered
	out, err := yaml.Marshal(&bank)
	if err != nil {
		return 0, err
	}
	if err := atomicfile.Write(filePath, out); err != nil {
		return 0, err
	}
	return removed, nil
}

package quiz

import (
	"fmt"
	"maps"
	"slices"
	"strings"
)

var blankTypes = []string{"", "text", "dropdown", "numeric", "numerical", "math", "math_expression", "symbolic"}

// Check returns everything wrong with a question's prompt and answers, and warnings about what it should have. It also
// finds mistakes that ValidateAndNormalizeItem corrects without saying so, such as a second correct choice.
func Check(item QuizItemDTO) (problems []string, warnings []string) {
	prompt := item.Prompt
	if strings.TrimSpace(prompt) == "" {
		problems = append(problems, "question prompt cannot be empty")
		item.Prompt = "?" // so that the answers are checked too
	}

	// Validating a spec also normalizes it, so work on copies.
	item.Numeric = clonePointer(item.Numeric)
	item.Math = clonePointer(item.Math)
	item.Spelling = clonePointer(item.Spelling)

	if item.Type == "fill_in_the_blank" && len(item.Blanks) > 0 {
		for _, token := range slices.Sorted(maps.Keys(item.Blanks)) {
			if problem := checkBlank(token, item.Blanks[token]); problem != "" {
				problems = append(problems, problem)
			}
			if !strings.Contains(prompt, "["+token+"]") {
				problems = append(problems, fmt.Sprintf("blank [%s] is not in the prompt", token))
			}
		}
		return problems, nil
	}

	choices, pairs := item.Choices, item.Pairs
	if err := ValidateAndNormalizeItem(&item); err != nil {
		problems = append(problems, err.Error())
	} else {
		switch item.Type {
		case "multiple_choice", "true_false":
			correct := 0
			for _, c := range choices {
				if c.Correct && strings.TrimSpace(c.Text) != "" {
					correct++
				}
			}
			// Only the first one counts, so learners who pick another would be marked wrong.
			if correct > 1 {
				problems = append(problems, fmt.Sprintf("%d choices are marked correct, but only one is allowed", correct))
			}
		case "matching":
			if len(item.Pairs) != len(pairs) {
				problems = append(problems, "every pair needs a prompt and a target")
			}
		}
	}

	switch item.Type {
	case "numerical", "math_expression", "essay":
		if strings.TrimSpace(item.Solution) == "" && strings.TrimSpace(item.Feedback) == "" {
			warnings = append(warnings, fmt.Sprintf("%s question has no solution or feedback", item.Type))
		}
	}
	return problems, warnings
}

func checkBlank(token string, blank BlankDTO) string {
	if !slices.Contains(blankTypes, blank.Type) {
		return fmt.Sprintf("blank [%s] has unknown type %q", token, blank.Type)
	}
	if err := validateBlanks(map[string]BlankDTO{token: blank}); err != nil {
		return err.Error()
	}
	if blank.Type == "dropdown" {
		options := make([]string, 0, len(blank.Options))
		for _, o := range blank.Options {
			if o = strings.TrimSpace(o); o != "" {
				options = append(options, o)
			}
		}
		if len(options) < 2 {
			return fmt.Sprintf("dropdown [%s] requires at least 2 non-empty options", token)
		}
		if !slices.Contains(options, strings.TrimSpace(blank.Correct)) {
			return fmt.Sprintf("dropdown [%s] has a correct answer that isn't one of its options", token)
		}
	}
	return ""
}

func clonePointer[T any](p *T) *T {
	if p == nil {
		return nil
	}
	c := *p
	return &c
}

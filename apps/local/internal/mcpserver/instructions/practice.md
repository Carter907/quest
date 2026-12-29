# Questions and quizzes

Add these when the user asks for practice. Read the `graphs` topic first.

## Guide questions

`items.yaml`, at the top of the graph, holds every question about a guide.

```yaml
items:
  - id: limit-01
    guide_id: Limit
    segment: "## Meaning"
    type: multiple_choice
    prompt: What does $\lim_{x \to a} f(x) = L$ say?
    choices:
      - text: "$f(x)$ gets as close to $L$ as you like when $x$ is near $a$"
        correct: true
        feedback: The limit describes nearby values.
      - text: "$f(a)$ is equal to $L$, whatever the values nearby are"
        correct: false
        feedback: The function doesn't need a value at $a$.
    solution: A limit describes behavior near a point, not at it.
```

- **`id`** is where a learner's progress is saved. Never change or reuse one, even after deleting its question.
- **`segment`** is the part of the guide that answers the question, written like a sub-guide's segment. `ALL` means the whole guide. A marker can be used only if a sub-guide uses it too.
- **`solution`** is optional. Learners see it after they answer, whether they were right or wrong.
- **`scope`** is optional, and must match the guide's.

## Question types

| `type` | Needs |
|---|---|
| `multiple_choice`, `true_false` | `choices`: at least 2, with exactly one `correct: true` |
| `multiple_answers` | `choices`: at least 2, with one or more correct |
| `fill_in_the_blank` | Tokens such as `[b1]` in `prompt`, and `blanks` with an entry for each |
| `numerical` | `numeric` with a `value`, or a `min` and `max`. Optional: `unit`, `tolerance`, and `tolerance_type` of `absolute` or `percent` |
| `math_expression` | `math` with an `answer`. Optional: `variables`, and `grading_mode` of `equivalent` or `exact` |
| `spelling` | `spelling` with an `answer`. Optional: `hint`, `accepted_answers` |
| `matching` | `pairs`: at least 2, each with a `prompt` and `target`. Optional: `distractors` |
| `ordering` | `items`: at least 2, in the correct order |
| `essay` | Only a `prompt`. Put a model answer in `solution` |

A blank's `type` is `text` with `answers`, `dropdown` with `options` and `correct`, or `numeric` or `math` with the same fields as those questions.

```yaml
items:
  - id: slope-01
    guide_id: Limit
    type: fill_in_the_blank
    prompt: The slope of $y = 3x + 1$ is [b1], so the line [b2].
    blanks:
      b1: {type: numeric, value: 3}
      b2: {type: dropdown, options: [rises, falls], correct: rises}
  - id: slope-02
    guide_id: Limit
    type: numerical
    prompt: What is the average speed, in km/h, of a 90 km trip that takes 2 hours?
    numeric: {value: 45, unit: km/h, tolerance: 0.5}
    solution: Divide the distance by the time, so $90 / 2 = 45$.
```

## Writing good questions

- Confirm that the segment really answers the question. No tool can check this.
- Say in the feedback for a wrong choice what the learner has misunderstood.
- In `multiple_answers`, learners see feedback only on the choices they got wrong. For a correct choice, say why it belongs.
- Keep choices similar in length and detail, so that the longest isn't a clue.
- Give `numerical`, `math_expression` and `essay` questions a `solution` or `feedback`.
- Put quotes around text that holds ` #` or `: `, or YAML will cut it off or fail to read it.

## Standalone quizzes

Each file in `quizzes/` is one quiz. Its questions have the same form, but don't need `guide_id` or `segment`. In `save_quiz`, the list is called `questions` instead of `items`.

```yaml
id: limits-drill
title: Limits Drill
description: Five quick questions on limits.
tags: [calculus]
related_guides: [Limit]
items:
  - id: drill-01
    type: true_false
    prompt: A function must be defined at $a$ to have a limit there.
    choices:
      - {text: "True", correct: false, feedback: Only the values near $a$ matter.}
      - {text: "False", correct: true}
```

Keep a quiz's `id` as well, because progress is saved under both.

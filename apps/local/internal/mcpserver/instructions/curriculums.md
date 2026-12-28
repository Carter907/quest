# Curriculums

A curriculum is a course plan built on a graph's guides and quizzes. Add one when the user asks for a course or study plan. Read the `graphs` topic first.

Each file in `curriculums/` is one curriculum:

```yaml
id: calculus-sprint
title: Two-Week Calculus Sprint
target_outcome: Differentiate polynomials and explain why the rules work.
timeline: 2 weeks
units:
  - id: limits
    title: Limits
    goal: Build intuition for limits.
    time_budget: 5 hrs
    guides: [Limit]
    quizzes:
      - {id: limits-drill, mastery_threshold: 0.8}
    readings:
      - {id: notes, title: Course notes, url: "https://example.com/limits", optional: true}
    done_criteria:
      - {id: explain-limit, text: Can explain a limit without notation}
signoff_checklist:
  - {id: final-set, text: Finished the final problem set}
```

- **Guides and quizzes:** a file can list just an ID, as above. In `save_curriculum`, write each one as an object, such as `{"id": "Limit"}`.
- **IDs:** give every unit, reading, project and criterion its own. Progress is saved under them, so don't change them later.
- **Order:** a guide's prerequisites belong in the same unit or an earlier one.
- **Planned material:** a guide or quiz that doesn't exist shows as planned, not as an error. Check for typos.
- **`mastery_threshold`:** above 0 and at most 1.
- **`materials`:** files that belong to the user, each with a `path` in `.materials/` or `.references/`. Don't add them to Git unless the user asks.

## Tailoring one to a learner

Use the learner's background, goals, time and preferences to choose the guides, order, pace and practice. Then write a curriculum that anyone could follow:

- Leave out names, contact details, and anything else about the learner's life or history. The graph may be shared.
- Describe the course, not the person. Write "Assumes algebra, 5 hours a week", not "For someone who failed calculus last year".
- Tell the user in chat why it suits this learner. Don't write the reasons in the file.

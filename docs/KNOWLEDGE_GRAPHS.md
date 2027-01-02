# What is a knowledge graph?

A knowledge graph is a set of short guides, linked by what you need to know first. A textbook puts everything in one long line. A graph shows which ideas depend on each other, so you can skip what you know and trace what you don't.

## An example

Here is a small graph about baking bread:

```mermaid
flowchart LR
  subgraph dough["Making dough"]
    flour["Flour and gluten"] --> kneading["Kneading"]
    yeast["Yeast"] --> rising["Rising"]
    kneading --> rising
  end
  dough --> loaf["Baking a loaf"]
```

*Rising* makes sense once you know about *Yeast* and *Kneading*. *Making dough* is a larger guide that brings all four together, and *Baking a loaf* builds on that.

## The parts

- **Guide:** one page that teaches one thing. *Yeast* is a guide.
- **Prerequisite:** a guide to read before another. *Yeast* is a prerequisite of *Rising*. On the map, prerequisites are arrows.
- **Sub-guide:** a smaller guide inside a larger one. The larger guide covers its main points and connects them to the others. *Kneading* is a sub-guide of *Making dough*.
- **Scope:** how much a guide covers. Each graph names its own sizes, such as *concept* for one idea and *topic* for a group of them. A guide's prerequisites are always the same size as the guide.
- **Tour:** one suggested way through the graph. You don't have to follow it, and a graph can have several, or none.

Many guides also have **practice questions**, each tied to the lines that answer it. A graph can add **quizzes**, which cover several guides, and **curriculums**, which are study plans.

## How to study with one

- **New to the subject?** Open the map and start with a guide that has no prerequisites. From there, follow any arrow that interests you.
- **Here for one idea?** Open its guide. If something is unfamiliar, go back to a prerequisite.
- **Want the big picture?** Read the larger guides, and open a sub-guide wherever you need more detail.
- **Checking what you know?** Practice first, then read the guides behind the questions you missed.
- **Prefer a set route?** Pick a tour, if the graph has any. They are listed on its welcome page.

You can't get stuck in a circle: prerequisites never loop back, so every path leads to a guide you can start with.

Next, see [Using the viewer](./USING_THE_VIEWER.md).

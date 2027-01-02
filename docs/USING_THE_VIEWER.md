# Using the viewer

The viewer is where you read a graph and practice what it teaches. You don't need an account. If words like *guide* and *prerequisite* are new to you, read [What is a knowledge graph?](./KNOWLEDGE_GRAPHS.md) first.

## Find your way around

A graph opens on its welcome page, which shows the graph's subjects if its author chose any, and lists every guide, one tour at a time if it has tours, then the books and sites the graph is based on if its author named them. The main button opens the first guide, or the last one you read. **View map** shows them all, and you can start with any of them. To come back later, open the menu under the graph's title and choose **About this graph**.

The tabs beside the title switch between the parts of a graph:

- **Graph** has the guides and the map.
- **Quizzes** has longer tests, if the graph has any.
- **Curriculums** has study plans, if the graph has any.

On a narrow screen, the tabs move into the menu under the title.

To jump anywhere, press **Ctrl+P** (**Cmd+P** on a Mac) or the search button, then type part of a name. Search finds guides, quizzes, curriculums and commands by name. It doesn't look inside a guide's text.

## Read a guide

The two panel buttons in the top bar open what you need beside the text:

- **Guide list**, on the left, shows every guide. You can filter it by name or by size. **Ctrl+B** opens and closes it.
- **Details, notes and practice**, on the right, has three tabs. **Details** lists the guide's sections and marks the one you're reading. It also shows the larger guides it's part of, and what to read first. **Full guide** beside a section opens the guide that covers it in more depth. The other tabs have your notes and the guide's questions.

**Choose where to go next.** A graph has no fixed order. **Open map**, at the end of every guide, shows the guide among its neighbors, so you can pick one that builds on it.

**Point someone to a passage.** Move the mouse over a paragraph and click the line number that appears on its left. Shift+click another number to extend the highlight. The **Copy link** button beside the highlight then gives you a link that opens the guide at those lines, and **Esc** clears the highlight.

**Copy code.** Move the mouse over a code block and click **Copy** in its corner. On a touch screen, the button is always there.

**Change how it looks.** The **⋯** menu has light and dark themes and zoom. Its **Copy link** copies a link to what you're reading.

**Get help.** The **?** button links to this page.

## Take notes

To write a note about a passage, highlight it and click **Add note**, the pencil beside the highlight. For a note about the whole guide, open the **Notes** tab on the right with nothing highlighted and click **New note**. You can use Markdown and LaTeX math.

**Ctrl+Enter** (**Cmd+Enter** on a Mac) saves a note, and **Esc** cancels it. A note you haven't saved stays open while you visit other guides, but closing the page loses it.

A bar on the left marks each passage that has notes. Click it to see them. In the **Notes** tab, **This guide** lists the open guide's notes, and **All notes** lists and searches every note in the graph. Click the line numbers or **Whole guide** at the top of a note to go to what it's about.

Your notes follow their passages when the author edits other parts of a guide. If a passage itself changes, its note is marked **Detached** and shows the old text. To give it a new place, highlight a passage and click **Attach to highlight**. If a whole guide is gone, its notes are at the end of **All notes**.

## Use the map

The button beside search switches between the guide and the map.

The map shows how guides connect. An arrow runs from a guide to the ones that build on it. A guide with a number beside a small arrow has smaller guides inside it.

- Click a guide to select it, and double-click to read it.
- Click the small arrow to show or hide the guides inside.
- Drag to move around, and scroll to zoom. **Fit** brings the whole map back into view.

With the keyboard, the arrow keys move between guides, **Enter** opens the selected one, **E** shows or hides what's inside, and **F** fits the map to the screen.

## Practice

Most guides end with a **Practice** button. You can also choose a wider set of questions at the top of the practice panel:

| Choice | Questions from |
|---|---|
| **Guide** | This guide |
| **Subtree** | This guide and all the smaller guides inside it |
| **Path** | This guide and everything it builds on |
| **Tour** | One of the graph's tours |
| **Graph** | Every guide |

**Unseen** keeps only questions you haven't tried, and **Review** keeps the ones you last got wrong.

After you check an answer, the viewer highlights the lines it came from. **Peek Source** shows them earlier if you're stuck. You also see the author's explanation, if there is one. An answer with a part missing isn't checked, so it never counts against you. If you can't answer, **I don't know** shows the answer and keeps the question for **Review**. For essay questions, you write an answer, compare it with the solution, and grade yourself.

On a keyboard, **1** to **9** pick a choice, **Enter** checks your answer and moves on, and the left and right arrows go between questions.

## Take a quiz

A quiz covers several guides at once. Its first page shows your score so far and usually links to the guides it draws on. If the author replaces a question, your answer to the old one no longer counts. If you can't answer a question, **I don't know** shows the answer and counts as incorrect. Quiz answers are saved separately from practice answers, so they don't change the counts on the welcome page.

## Follow a curriculum

A curriculum is a study plan split into units, each with a goal and a checklist. Tick off guides and other items yourself as you finish them. A quiz ticks itself off once you've got enough of its questions right, usually 80%.

## Keep your progress and notes

Your answers, ticks and notes are saved in this browser, on this device. They aren't sent anywhere, so another browser won't have them, and clearing this site's data deletes them.

To move or back up your progress and notes, open the menu under the graph's title:

- **Export Progress JSON** saves a file.
- **Import Progress JSON** adds a saved file to what's already here. If a note is in both, the newer copy stays. Notes you deleted after saving the file come back.
- **Reset Local Progress** clears your answers and ticks, but keeps your notes. You can't undo it, so export first if you might want your progress back.

The local app is different. It saves progress and notes in the graph's own folder, so it can export them but not import or reset them. If you share that folder, leave out `.practice_history.json` and `.notes.json` to keep them private. The Share button and `quest build` already leave them out. The local app also shows edits to the graph's files within a couple of seconds, without a reload.

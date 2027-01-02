# Writing with Claude

Claude can plan and write graphs in your library, and you approve what it adds. It needs Claude Code or Claude Desktop, and [`quest` on your computer](./USING_QUEST.md#set-it-up). The Quest app doesn't have to be open. If it is, it shows Claude's changes as they happen.

## Connect it

Use full paths for both the `quest` program and your library, which is the folder that holds your graphs.

### Claude Code

```bash
claude mcp add --scope user quest -- /path/to/quest mcp /path/to/graphs
```

`--scope user` connects it in every folder. Without it, Claude Code only connects it in the folder where you run the command. To check the connection, run `claude mcp list`.

### Claude Desktop

1. In Settings, open **Developer** and click **Edit Config**.
2. Add `quest` to the file it opens, `claude_desktop_config.json`:

   ```json
   {
     "mcpServers": {
       "quest": {
         "command": "/path/to/quest",
         "args": ["mcp", "/path/to/graphs"]
       }
     }
   }
   ```

   If the file already has other servers, add only the `quest` part beside them. On Windows, write each backslash twice, such as `C:\\Users\\Ada\\quest.exe`.
3. Quit Claude Desktop completely, and open it again.

To work in another library, change the path. To use two at once, add each under its own name.

## Make a graph

1. **Ask for it.** Say what it should teach, who it's for and which sources to use.
2. **Read the plan.** Claude lists the guides it wants to write, and how they connect. Ask for changes until it suits you.
3. **Approve it.** Claude can't create a guide that isn't in an approved plan.
4. **Claude writes the guides.** Mistakes in the format are refused, so it has to fix them.
5. **Ask for practice** if you want it: questions, quizzes or a curriculum.
6. **Read the result.** `quest check` finds broken links and mistakes in the format, but nothing can check whether an explanation or an answer is right.

You might say:

- "Make a graph that teaches SQL joins to someone who knows basic queries. Show me a plan first."
- "Add three practice questions to the guide on inner joins."
- "Make a two-week curriculum from this graph, at five hours a week."
- "Rename Left Join to Outer Joins, and show me what would change."
- "Check the graph, and fix what you find."

Editing a guide that already exists doesn't need a plan. Renaming or deleting something does need your yes, after Claude shows you what it would change.

## Teaching styles and learners

Both are optional. You can write them in tabs of the library page, or ask Claude to.

- **A teaching style** says how to teach: tone, how guides are built, and the mix of questions. Every graph in the library can use it. A graph can also have its own rules in `.plans/style-guide.md`, which win where they differ.
- **A learner** says who is studying: background, goals, time and preferences. Claude uses it to plan. It's saved in your private settings folder, and Claude is told never to copy it into a graph.

Only you can delete one, in the app.

## What Claude can and can't do

- **Quest's tools reach only your library and your learners.** Claude may have other tools of its own, such as Claude Code's, which can reach more.
- **It can't read your notes** with these tools. When it renames or deletes a guide, it's only told how many notes the guide has.
- **It can't publish.** These tools don't commit, push or upload anything.
- **It records your approval itself.** Quest can't see your chat, so it relies on Claude to do that honestly.
- **Your text goes to Claude.** The guides, questions and learners it reads become part of your conversation.

To keep a history you can go back to, put your library in Git and commit before a big change.

# Sharing a graph

A shared graph is a website that anyone with the link can read and practice with, with no account.

## Choose a way

| You want to | Use |
|---|---|
| Share one graph with a few clicks | [**Share** in the app](#share-from-the-app) |
| Make the same website in a terminal or a script | [`quest build`](#build-it-in-a-terminal) |
| Put several graphs on your own website | [`quest build --library`](#put-several-graphs-on-one-website) |
| Publish it for everyone, with no host of your own | [The public archive](#add-it-to-the-public-archive) |

Except for the archive, you put the website online yourself. `quest` never uploads anything.

## Share from the app

1. Open the graph in `quest`, and click **Share** beside its title. In a narrow window, the button is only in Read.
2. Tick the course files to include. Only share files you have the right to. The others show as unavailable. Images in your guides are always included.
3. Click **Download website**.
4. Create a free [Netlify](https://app.netlify.com) account, add a project, and drop in the ZIP file. When Netlify asks, publish it publicly.
5. If you want a different name in the link, change it before you send the link to anyone.

Any other host for static websites works too, in any folder of the site. Some need you to unzip the file first. The website needs a host, so opening its `index.html` on your computer shows nothing.

## Build it in a terminal

```bash
cd my-graph
quest build
```

This writes the website to a folder named `public`, or to the one you give with `--out`. Upload that folder to your host.

It lists the course files it left out. `--include` adds one by its path in the graph, such as `--include .materials/week-1.pdf`.

## Put several graphs on one website

```bash
quest build --library ./graphs --out site
```

Every folder directly inside `graphs` must be a graph. Each one gets the address of its folder, such as `/linear-algebra/`. Course files are always left out, HTML in guides and questions shows as typed, and there is no home page.

## Add it to the public archive

The archive is free, and lists your graph at [graphs.qstweb.org](https://graphs.qstweb.org). You send the graph to [`quest-graphs`](https://github.com/Carter907/quest-graphs) as a pull request on GitHub, and a maintainer reviews it. It needs an open license, and everything you send becomes public for good.

Before you send it, check it against the archive's rules:

```bash
quest check --publish my-graph
```

[How to add a graph](https://github.com/Carter907/quest-graphs/blob/main/CONTRIBUTING.md) has the steps.

## Update a website

Share the graph again, or run `quest build` again, and upload the result to the same site. On Netlify, drop it on the project's Deploys page.

- **Keep the same address.** A new one breaks the old link, and readers lose their progress.
- **Fixes to Quest reach your readers the same way.** A website keeps the version of Quest it was made with, so update `quest` first.

## Good to know

- **Anyone with the link can open it.** Search engines are asked not to list it, unless you allow them when you share, or with `--allow-search`.
- **Your own progress and notes are never included.** Your readers' progress stays in their own browsers, and you can't see it.
- **Large course files can be a problem.** [Netlify suggests](https://docs.netlify.com/start/quickstarts/netlify-drop-quickstart/) staying under 50 MB in total and 10 MB for each file. The website itself takes about 15 MB, before your images and course files.
- **Free Netlify sites show a [Powered by Netlify badge](https://docs.netlify.com/manage/projects/powered-by-netlify-badge/).** Newer free accounts can't turn it off, but each reader can close it.

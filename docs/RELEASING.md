# Releasing and deploying

Merging a pull request here doesn't change anything for readers. This page says what does, and is for the maintainer of Quest.

## How a change reaches readers

| You changed | Then do this |
|---|---|
| The viewer, the local app, or a command | [Release `quest`](#release-quest), then [update the archive](#update-the-archive) |
| The engine, in `qst` | [Bring it into `quest`](../AGENTS.md#changing-the-engine), then release `quest` |
| The landing page | [Deploy it](#deploy-the-landing-page-and-the-hub) with `make site-deploy` |
| The catalog | [Refresh it](./WEB_PLATFORM.md#catalog), then `make site-deploy` |
| The hub | [Deploy it](#deploy-the-landing-page-and-the-hub) with `make hub-deploy` |
| `packages/qst-ui/src/styles/landing.css` | Deploy both the landing page and the hub |
| A graph in the archive | Merge its pull request in `quest-graphs`. This is the only change that deploys by itself. |
| A page in `docs/` | Nothing. The links go to `main`. |

Websites that people made with Share or `quest build` keep the viewer they were made with. Only their authors can update them.

## Release `quest`

1. Choose the number from [the versioning rules](https://github.com/Carter907/qst/blob/main/docs/versioning.md). The tag is the only place that holds it, so no file needs to change.
2. Write the release notes. Start with "Before you update" if anything needs care, such as a command that changed.
3. Optional: test the downloads without publishing. Run the [Release quest](https://github.com/Carter907/quest/actions/workflows/release-quest.yml) workflow by hand.
4. Tag the commit on `main`, and push the tag:

   ```bash
   git switch main && git pull
   git tag -a v0.8.0 -m v0.8.0
   git push origin v0.8.0
   ```

   GitHub Actions builds the downloads, starts them on Linux, Windows and macOS, then publishes the release.
5. When the workflow finishes, edit the release on GitHub and replace its generated text with your notes.
6. [Update the archive](#update-the-archive).

**Never move or reuse a tag.** If a release is broken, fix it in a new patch version.

## Update the archive

`study.qstweb.org` runs a fixed release of `quest`, so its readers don't get a new viewer until you update `QUEST_VERSION` in `quest-graphs`. [MAINTAINING.md](https://github.com/Carter907/quest-graphs/blob/main/MAINTAINING.md#update-quest) there has the steps.

## Deploy the landing page and the hub

Deploys run from your computer, with [the setup for developers](../CONTRIBUTING.md#set-up) and access to the Cloudflare account. Sign in once with `pnpm --filter @qst/site exec wrangler login`.

```bash
git switch main && git pull
pnpm install
make site-preview     # try the landing page and catalog on your computer
make site-deploy      # qstweb.org

make hub-preview
make hub-deploy       # graphs.qstweb.org
```

Then open the page and check that the change is there. The hub needs `study.qstweb.org` to be online, because it reads the list of graphs from it.

## Names that have to stay

- **The repository's old address.** GitHub redirects `Carter907/quest` to `Carter907/quest-kgls`. Websites that are already online, the downloads in `quest-graphs` and the Go module use the old address. Never create another repository named `quest`, because that ends the redirect.
- **`docs/USING_THE_VIEWER.md` and `docs/KNOWLEDGE_GRAPHS.md`.** Those websites link to them.
- **The README's headings "Use Quest" and "Share a graph".** The landing page and `quest-graphs` link to them.

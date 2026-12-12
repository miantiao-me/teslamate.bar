# TeslaMate

- Run `pnpm install`, `pnpm check`, `pnpm test`, and `pnpm build` here with the Node.js and pnpm versions declared by this project.
- The build writes the importable bundle to `dist/teslamate.bar`. Validate it in Metrix.Bar before publishing and track the rebuilt `.bar` in this project's Git repository with its source.
- Use English for default documentation and UI text. Keep `README.zh-CN.md` and Simplified Chinese UI text current.
- Keep `README.md` and `README.zh-CN.md` focused on end users (what the dashboard can do, previews, installation and setup, settings, privacy and permissions, and license). Keep development commands and internal implementation details in `AGENTS.md` and `DESIGN.md`.
- Set `homepage` in both the `.bar` manifest and `package.json` to the dashboard's GitHub repository URL, and set the GitHub repository Website URL to `https://metrix.bar`.
- For README preview screenshots in `docs/`, prioritize supported visible UI surfaces (panel, notch, large widget, and other visible UI such as `tray.content`), ordered by rendered area (`width × height`) descending. Render 2x lossless WebP images from isolated mock fixtures in both English and Simplified Chinese, using `<picture>` light/dark sources for theme-aware surfaces and a single dark image for `notch`.
- Keep the dashboard ID, settings keys, and stored data compatible with existing installs. See [DESIGN.md](DESIGN.md) for expected behavior.
- Keep development and runtime dependencies local to this project. Keep credentials and development output out of Git.
- License project code under Apache-2.0 and retain third-party notices.

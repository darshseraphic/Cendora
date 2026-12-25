# Cendora website

This folder contains the static Cendora project website. It is designed for GitHub Pages and can be published directly from the repository's `docs/` directory.

## Publish with GitHub Pages

1. Push the repository to `https://github.com/darshseraphic/Cendora`.
2. Open the repository's **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**.
4. Select the default branch (usually `main`) and the `/docs` folder.
5. Save. GitHub Pages will publish the site at the URL shown in the Pages settings.

## Preview locally

No build step is required. Open `index.html` in a browser or serve the repository root using a local static server. Relative links from the site point to the project documentation and privacy policy in the repository root.

## Files

- `index.html` — website content and page structure.
- `styles.css` — responsive monochrome layout, themes, and components.
- `script.js` — theme toggle, mobile navigation, clone-command copy button, and illustrative preview controls.
- `config.js` — repository URL and clone command.
- `icons/` — Cendora extension artwork used for the website identity.
- `DESIGN_CREDITS.md` — visual-design and asset attribution.

## Updating repository links

The current repository URL is configured in `config.js`. Update both `repositoryUrl` and `cloneCommand` there if the canonical repository address changes. Keep the clone command exactly aligned with the installation instructions in the root `README.md`.

## Content accuracy

The site describes Cendora v0.8.3. Provider capabilities, API terms, track eligibility, licensing, Chrome permissions and data practices may change. Update the website whenever the extension or its root documentation changes. The current extension supports Audius and Jamendo music search/playback and an Internet Archive Osho metadata catalogue; it does not include Apple Music or MassiveMusic gateway clients, nor does it stream Osho recordings.

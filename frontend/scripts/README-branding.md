# Default Studio branding

`../public/branding/studio-v1/mark.svg` is the geometry and brand-color source for the default Flussio mark. Its three rounded white strokes reproduce the approved abstract F. Keep it separate from Phosphor interface icons and from company uploads.

From the repository root:

```sh
node frontend/scripts/generate-branding.mjs
node frontend/scripts/generate-branding.mjs --check
node --test backend/tests/public-branding.test.js frontend/test/branding-assets.test.js
```

The generator uses only Node built-ins, reads the four SVG rounded rectangles, and writes deterministic PNG/ICO files, a static manifest, and shared metadata copies for frontend/backend. The Apple Touch PNG is opaque. Other PNGs preserve the tile silhouette. It does not read or modify uploaded company branding.

When changing the shipped mark, increment the versioned directory and `BRANDING_VERSION`, and update the static references in `frontend/index.html`. This lets browser caches distinguish releases. Run `--check` after regeneration; commit the SVG source and all generated files together. The frontend Docker build must copy `public` so the assets exist in production.

Public branding chooses each available custom variant independently. Missing metadata, a missing variant, or a removed file falls back to the corresponding default. The public icon endpoint also redirects to the default if a file disappears after metadata was read. Custom files and metadata are never rewritten by this fallback. URLs under `/branding/` are served by the frontend, including the default manifest used before React or when the branding API fails.

The runtime appearance selector does not recolor the installed app icon. Safari/iOS Home Screen behavior and stale installed-icon caches still require device verification.

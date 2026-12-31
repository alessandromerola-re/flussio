# Studio icons

The SVG sources are unmodified Phosphor Duotone assets at the commit recorded in provenance.json. Keep LICENSE.txt with distributions.

The same notice is also included in public/licenses/phosphor-icons-MIT.txt so Vite copies it into the production distribution.

The original design kit contains 67 icons. Three additional assets from the same commit preserve existing menu, logout and roadmap meanings. Sun and moon from that commit identify the two Studio themes. The generated JSX in icons.jsx requires no network requests, runtime SVG parsing, HTML injection or additional icon package.

Regenerate after changing verified SVG sources by running: node frontend/scripts/generate-studio-icons.mjs

Keep the original viewBox, shapes, opacity and currentColor. Not every duotone symbol has a translucent path. AppIcon provides compatibility aliases and accepts the official asset names for future migrations.

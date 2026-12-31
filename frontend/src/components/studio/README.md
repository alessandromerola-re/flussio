# Studio components and appearance

These components are opt-in. Import styles/studio-components.css and place migrated UI inside a studio-surface container. Tokens use the studio prefix; light/dark overrides use data-studio-theme. Importing the theme utility or components does not change legacy screens.

The development gallery is served by Vite at /dev/studio.html. It is not referenced by index.html or the production build input and adds no application route or API. It intentionally includes legacy CSS to verify coexistence. Theme preference is applied in the gallery head before content paints, then React uses the same value.

Components:

- StudioButton: native button attributes/ref, safe type=button default, primary/secondary/quiet/danger, optional decorative icon, disabled/loading. Icon-only use requires an accessible label supplied by the caller.
- StudioField: input/select/textarea, label, hint and error associations, native form properties/ref. It does not own validation or business rules. Callers must supply a label or accessible name.
- StudioBadge: textual status with optional decorative icon; color is never the only signal. Live announcements remain caller-controlled.
- StudioCard: semantic section/article/aside/div with optional title, description and actions.
- StudioModal: presentation around the existing Modal. Focus stack, nested dialogs, Escape, overlay dismissal and scroll lock remain owned by that component.
- StudioMovementAttachments / StudioAttachmentPreview: presentation wrappers around existing request, download and preview components. No new backend, query or authorization behavior.
- StudioAttachmentList: optional presentational list for future page migration. Callback availability reflects permissions; it never fetches or deletes files and retains existing files on a refresh error.

Theme helpers read/write only flussio_studio_theme_v1 and tolerate blocked or full browser storage. bootstrapStudioTheme is synchronous and takes an explicit target. The production entry point and the development gallery both apply the same pre-paint script. A test checks them against studioThemeHeadScript. StudioAppearance synchronizes tabs and keeps routes mounted. StudioShell renders navigation using company capabilities. See [STU-2](../../../../docs/studio-shell.md).

Do not replace real page state, API calls, permissions, receipt semantics or upload retry logic with the gallery examples.

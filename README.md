# Beholding Jesus Church

## Offline Bible

While connected, open [the guest reader](https://beholding-jesus.vercel.app/#offline-bible) or the member Bible tab. Open the translation menu and download one edition or all eight. Keep the page open until it says the editions are ready offline. Downloads are per browser and device. Clearing site data removes them. The reader still opens without an active sign-in.

The production build checks every chapter and emits a versioned JSON file per edition. The reader checks the SHA-256 digest before saving it. A failed download can be resumed without retrieving completed editions. The service worker caches the app shell separately. Use a production build over HTTPS or localhost to test offline startup.

To add a complete FSV or MBB edition, place source files approved for distribution in `public/bible/fsv/` or `public/bible/mbb/`. Use the 66 uppercase book IDs in `src/features/bible/bibleBooks.ts` as filenames, such as `GEN.json`. Each file maps chapter numbers to verse numbers to text, as in the existing editions. Run the build again. The build rejects missing chapters but does not verify the wording or provenance of a translation.

## Website and staff tools

The default schedule and replay are in `src/services/publication.ts`. The public site works without the optional staff database. Visitors can copy a draft and send it privately through Facebook until direct delivery is enabled.

1. Review and run `supabase/website.sql` once in the church Supabase project. It creates four new tables and associated policies. It leaves existing member and chat tables unchanged.
2. Create or verify staff accounts in Supabase Auth. Grant only the necessary flags in `bjc_staff` using each verified Auth UUID. The SQL file includes an example. Member admin status alone does not grant these permissions.
3. Sign into the admin app and open **Website & Care**. Verify the separate staff account. Test publishing, attendance and inbox access with non-sensitive sample data before enabling direct requests. Confirm a pastoral staff member can receive messages before turning that option on.
4. Enter live video links only after confirming the broadcast. Set the end in Manila time. To show a replay, add it to the sermon list. The first item is featured. Export downloads the website form content only, excluding member, attendance and inbox data.

## Checks

Run `npm run build`, then `npm test`, `node tests/offline.mjs`, `node tests/public-ui.mjs` and `node tests/member-ui.mjs`. Set `CHROME_PATH` when Chrome is installed outside its default Windows location. The browser tests use local builds with simulated cloud responses.

# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `oxlint-tsgolint` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.

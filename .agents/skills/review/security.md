# Security checklist (lens L3)

Open when the diff touches auth, sync, tokens, environment generation, file import, `innerHTML`,
deep links, `postMessage`, native config (`android/`, `ios/`, `capacitor.config.ts`) or adds a
dependency. Moneta has no backend, so the surface is the client.

1. **OAuth:** PKCE stays; the redirect is validated (`postMessage` checks both origin and source
   window; native checks the redirect prefix). Scope stays `drive.appdata`.
2. **Secrets:** everything in `environment.ts` ships inside the bundle and APK. No new secret is
   added there, none is committed or logged.
3. **Tokens:** only to Google hosts. Never in URLs that get logged, error toasts or exports.
4. **Untrusted input:** CSV, PDF, backup JSON and the Drive file are parsed as data. Bad input
   fails with a message and leaves stored data intact.
5. **XSS:** no `innerHTML` or `bypassSecurityTrust*` with user or file content.
6. **Export:** CSV cells that start with `=`, `+`, `-` or `@` can run as formulas.
7. **Privacy:** no financial data sent anywhere other than the user's own Drive; `PRIVACY.md`
   stays true.
8. **Dependencies:** new ones are justified and pinned.

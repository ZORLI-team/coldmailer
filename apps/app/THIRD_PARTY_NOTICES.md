# Third-party notices

The app shell started from BuildBase's Vite admin-dashboard example (`github.com/buildbase-app/examples` at commit `b851297866eb8d26a4df2a3a8471309d52c187e9`, folder `admin-dashboard/`, docs/SOURCES.md), itself based on satnaing/shadcn-admin. Its demo pages (apps, chats, tasks), `vercel.json` and `api/` were removed; the parts kept were rebuilt on `@ce/ui`: the BuildBase provider and workspace loader (`src/components/app/`), the hosted sign-in card and its kept redirect (`src/routes/sign-in/`, `src/lib/pending-redirect.ts`), the authenticated route guard (`src/lib/guard.ts`), the team switcher and user menu (`src/components/layout/`), the command menu, confirm dialog, import dialog, error pages, theme switch, skip link and the account settings that open BuildBase's screens. The data-table pieces live in `@ce/ui` (packages/ui/THIRD_PARTY_NOTICES.md).

## admin-dashboard (MIT)

```text
MIT License

Copyright (c) 2024 Sat Naing

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

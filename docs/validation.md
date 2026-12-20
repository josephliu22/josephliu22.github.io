# Website validation workflow

Do not push website changes directly to `main`.

1. Create a branch for the change.
2. Run `npm ci` once, then `npx playwright install chromium`.
3. Run `npm test`. This checks page structure, local links and assets, image alt text, duplicate IDs, common secret patterns, photography image completeness, browser console/network errors, horizontal overflow, broken images, navigation, and the main ceramics and photography interactions at laptop and phone widths.
4. Review the laptop and phone screenshots attached to the Playwright report before opening or merging a pull request.
5. Open a pull request. GitHub Actions reruns the same checks and uploads the browser report and screenshots.
6. Merge only after checks pass and intentional visual changes have been reviewed.
7. After GitHub Pages deploys, smoke-test the home, ceramics, photography, and graphic-design URLs.

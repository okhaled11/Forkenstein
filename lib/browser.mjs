import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { browserModule } from "./diagnostics.mjs";
import { check, save, safe } from "./io.mjs";
import { folder } from "./project-report.mjs";
import { esc, page } from "./brief.mjs";
import { redact } from "./privacy.mjs";

export async function browserCheck(file, plan) {
  check(
    /\.html?$/i.test(file) &&
      fs.lstatSync(file).isFile() &&
      fs.statSync(file).size <= 5000000,
    "Choose a standalone HTML file under 5 MB",
  );
  check(
    Array.isArray(plan.tests) &&
      plan.tests.length > 0 &&
      plan.tests.length <= 30,
    "Supply 1 to 30 browser tests",
  );
  check(
    fs.existsSync(browserModule),
    "Install playwright-core in the Forkenstein Browser directory",
  );
  const { chromium } = await import(pathToFileURL(browserModule).href);
  const browser = await chromium.launch({
    channel: plan.channel === "msedge" ? "msedge" : "chrome",
    chromiumSandbox: true,
  });
  const id =
    "browser-" +
    new Date().toISOString().replace(/[:.]/g, "-") +
    "-" +
    crypto.randomUUID().slice(0, 6);
  const results = [];
  const html = fs.readFileSync(file, "utf8");
  const cards = [];
  try {
    for (const width of [390, 1280]) {
      const context = await browser.newContext({
        viewport: { width, height: 850 },
        offline: true,
        serviceWorkers: "block",
        acceptDownloads: false,
      });
      await context.route("**/*", (route) => route.abort());
      const tab = await context.newPage();
      tab.setDefaultTimeout(3000);
      if (plan.date) {
        check(/^\d{4}-\d\d-\d\d$/.test(plan.date), "Use YYYY-MM-DD");
        await tab.clock.setFixedTime(new Date(plan.date + "T12:00:00"));
      }
      const faults = [];
      tab.on("pageerror", (e) => faults.push(e.message));
      await tab.setContent(html, { waitUntil: "domcontentloaded" });
      const shot = async () =>
        '<img style="width:100%;height:auto" alt="Browser capture" src="data:image/png;base64,' +
        (await tab.screenshot({ animations: "disabled" })).toString("base64") +
        '">';
      const before = await shot();
      let after = "";
      const rows = [];
      for (const test of plan.tests) {
        let error;
        try {
          check(
            test.name && test.expect && Object.keys(test.expect).length,
            "A named test and expected text are required",
          );
          for (const [selector, value] of Object.entries(test.fill || {}))
            await tab.locator(selector).fill(String(value));
          if (test.click) await tab.locator(test.click).click();
          for (const [selector, value] of Object.entries(test.expect)) {
            const loc = tab.locator(selector);
            const actual = (await loc.textContent()).trim();
            check(
              actual === String(value),
              selector + " expected " + value + ", observed " + actual,
            );
          }
          check(
            await tab.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
            "Horizontal overflow",
          );
          check(!faults.length, faults.join(" | "));
        } catch (e) {
          error = redact(e.message).slice(0, 500);
        }
        faults.length = 0;
        if (!after || test.capture) after = await shot();
        const result = { width, name: test.name, pass: !error, error };
        results.push(result);
        rows.push(
          '<p class="' +
            (error ? "failed" : "verified") +
            '">' +
            (error ? "FAIL" : "PASS") +
            " · " +
            esc(test.name) +
            (error ? " — " + esc(error) : "") +
            "</p>",
        );
      }
      cards.push(
        "<article><h3>" +
          width +
          " px</h3>" +
          rows.join("") +
          "<details open><summary>Initial view and selected interaction</summary>" +
          before +
          after +
          "</details></article>",
      );
      await context.close();
    }
  } finally {
    await browser.close();
  }
  const pass = results.every((r) => r.pass);
  const report = safe(folder(id), "report.html");
  save(
    report,
    page(
      id,
      path.basename(file),
      "OFFLINE BROWSER TEST",
      "<section><h2>" +
        results.filter((r) => r.pass).length +
        " of " +
        results.length +
        " checks passed</h2><p>Trusted standalone HTML in Chromium · " +
        esc(plan.date || "system date") +
        "</p></section>" +
        cards.join(""),
      true,
    ),
    true,
  );
  return { pass, results, report };
}

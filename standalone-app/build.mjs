import fs from "node:fs";
import path from "node:path";
import * as esbuild from "esbuild";

const rootDir = process.cwd();
const outDirs = [
  path.join(rootDir, "capacitor-web"),
  path.join(rootDir, "ios-xtool", "Sources", "CashierApp", "Resources", "WebAssets"),
];

const indexHtml = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
  <title>كاشير</title>
  <link rel="stylesheet" href="./theme.css" />
  <style>
    body { margin: 0; background: var(--ck-bg); color: var(--ck-text); font-family: -apple-system, "Segoe UI", Tahoma, Arial, sans-serif; }
  </style>
</head>
<body class="cashier-app">
  <div id="root"></div>
  <script src="./app.js"></script>
</body>
</html>
`;

for (const dir of outDirs) {
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(dir, "banks"), { recursive: true });

  await esbuild.build({
    entryPoints: [path.join(rootDir, "standalone-app", "main.tsx")],
    bundle: true,
    minify: true,
    format: "iife",
    target: ["es2020", "safari15", "chrome95"],
    outfile: path.join(dir, "app.js"),
    define: { "process.env.NODE_ENV": '"production"' },
  });

  const themeCss = fs.readFileSync(path.join(rootDir, "src", "styles", "cashier-theme.css"), "utf8");
  const sharedCss = fs.readFileSync(path.join(rootDir, "src", "styles", "app-shared.css"), "utf8");
  const responsiveCss = fs.readFileSync(path.join(rootDir, "standalone-app", "responsive.css"), "utf8");
  fs.writeFileSync(path.join(dir, "theme.css"), themeCss + "\n" + sharedCss + responsiveCss, "utf8");
  fs.copyFileSync(path.join(rootDir, "public", "logo.png"), path.join(dir, "logo.png"));
  fs.copyFileSync(path.join(rootDir, "public", "logo-dark.png"), path.join(dir, "logo-dark.png"));

  for (const bankFile of ["bank-of-palestine.png", "palpay.png", "jawwal-pay.jpg"]) {
    fs.copyFileSync(path.join(rootDir, "public", "banks", bankFile), path.join(dir, "banks", bankFile));
  }

  fs.writeFileSync(path.join(dir, "index.html"), indexHtml, "utf8");
}

console.log("Standalone offline mobile bundle built successfully for Android & iOS.");

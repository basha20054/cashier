import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const rootDir = process.cwd();
const webSrc = path.join(rootDir, "capacitor-web");
const winDir = path.join(rootDir, "windows-app");
const distDir = path.join(winDir, "dist");
const zipPath = path.join(winDir, "web.zip");
const icoPath = path.join(winDir, "app.ico");
const exePath = path.join(distDir, "Cashier.exe");

fs.mkdirSync(distDir, { recursive: true });

if (!fs.existsSync(path.join(webSrc, "index.html"))) {
  throw new Error("capacitor-web/index.html missing — run npm run build:mobile first.");
}

// 1. Pack capacitor-web into windows-app/web.zip using PowerShell Compress-Archive
if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
execFileSync(
  "powershell.exe",
  [
    "-NoProfile",
    "-Command",
    `Compress-Archive -Path '${webSrc}\\*' -DestinationPath '${zipPath}' -Force`,
  ],
  { stdio: "inherit" },
);

// 2. Generate a real 256x256 PNG-in-ICO icon from public/logo.png
const tmpPng = path.join(winDir, "icon256.png");
execFileSync(
  "powershell.exe",
  [
    "-NoProfile",
    "-Command",
    `Add-Type -AssemblyName System.Drawing; $src = [System.Drawing.Image]::FromFile('${path.join(rootDir, "public", "logo.png")}'); $bmp = New-Object System.Drawing.Bitmap(256, 256); $g = [System.Drawing.Graphics]::FromImage($bmp); $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic; $g.DrawImage($src, 0, 0, 256, 256); $bmp.Save('${tmpPng}', [System.Drawing.Imaging.ImageFormat]::Png); $g.Dispose(); $bmp.Dispose(); $src.Dispose()`,
  ],
  { stdio: "inherit" },
);
const logoPng = fs.readFileSync(tmpPng);
fs.unlinkSync(tmpPng);
const icoHeader = Buffer.alloc(6);
icoHeader.writeUInt16LE(0, 0); // reserved
icoHeader.writeUInt16LE(1, 2); // type = icon
icoHeader.writeUInt16LE(1, 4); // count = 1

const icoEntry = Buffer.alloc(16);
icoEntry.writeUInt8(0, 0); // width (0 = 256)
icoEntry.writeUInt8(0, 1); // height (0 = 256)
icoEntry.writeUInt8(0, 2); // palette
icoEntry.writeUInt8(0, 3); // reserved
icoEntry.writeUInt16LE(1, 4); // color planes
icoEntry.writeUInt16LE(32, 6); // bpp
icoEntry.writeUInt32LE(logoPng.length, 8); // size
icoEntry.writeUInt32LE(22, 12); // offset

fs.writeFileSync(icoPath, Buffer.concat([icoHeader, icoEntry, logoPng]));

// 3. Compile standalone single-file Cashier.exe with .NET Framework csc.exe
const csc = "C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe";
const refDir = "C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319";

execFileSync(
  csc,
  [
    "/nologo",
    "/target:winexe",
    "/optimize+",
    `/out:${exePath}`,
    `/win32icon:${icoPath}`,
    `/resource:${zipPath},web.zip`,
    `/r:${path.join(refDir, "System.Windows.Forms.dll")}`,
    `/r:${path.join(refDir, "System.IO.Compression.dll")}`,
    `/r:${path.join(refDir, "System.IO.Compression.FileSystem.dll")}`,
    path.join(winDir, "Program.cs"),
  ],
  { stdio: "inherit" },
);

// Clean temporary intermediates
if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);

const sizeKb = Math.round(fs.statSync(exePath).size / 1024);
console.log(`Built Windows standalone EXE: ${exePath} (${sizeKb} KB)`);

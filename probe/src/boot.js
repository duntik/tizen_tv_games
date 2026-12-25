/* Black box: the very first lines of the service. Writes "hubprobe-boot.txt" to every folder that
 * allows it, so the screen can read it even if the service dies right after starting. ES5. */
var BOOT_PKG = "{{PKG}}";
var bootDirs = null;
function bootNote(line) {
  try {
    var bfs = require("fs");
    if (!bootDirs) {
      bootDirs = ["/opt/usr/home/owner/apps_rw/" + BOOT_PKG + "/data", "/opt/usr/home/owner/share/tmp"];
      try { bootDirs.push(require("os").tmpdir()); } catch (e) {}
      try { if (typeof __dirname !== "undefined") bootDirs.push(__dirname); } catch (e) {}
    }
    var text = new Date().toISOString() + " " + line + "\n";
    for (var i = 0; i < bootDirs.length; i++) {
      try { bfs.appendFileSync(bootDirs[i] + "/hubprobe-boot.txt", text); } catch (e) {}
    }
  } catch (e) {}
}
bootNote("=== файл службы загружен, Node " + (typeof process !== "undefined" ? process.version : "?") +
         ", tizen: " + (typeof tizen !== "undefined") + ", папка " + (typeof __dirname !== "undefined" ? __dirname : "?"));
try {
  process.on("uncaughtException", function (e) { bootNote("НЕПОЙМАННАЯ ОШИБКА: " + (e && e.stack || e)); });
} catch (e) { bootNote("process.on: " + e.message); }

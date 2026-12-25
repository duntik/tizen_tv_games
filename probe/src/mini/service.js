/* HubProbe03: the smallest possible service — one HTTP port, nothing else. */
"use strict";
var miniServer = null;
module.exports.onStart = function () {
  bootNote("onStart вызван");
  try {
    var http = require("http");
    miniServer = http.createServer(function (req, res) {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Access-Control-Allow-Origin": "*" });
      res.end("<h1 style='font-family:sans-serif'>✅ Привет от HubProbe03</h1><p>Node " + process.version + "</p>");
    });
    miniServer.on("error", function (e) { bootNote("ошибка порта 8790: " + e.code + " " + e.message); });
    miniServer.listen(8790, "0.0.0.0", function () { bootNote("слушаю 0.0.0.0:8790"); });
  } catch (e) {
    bootNote("onStart упал: " + (e && e.stack || e));
  }
  setInterval(function () { bootNote("жив"); }, 30000);
};
module.exports.onRequest = function () { bootNote("onRequest вызван"); };
module.exports.onExit = function () { bootNote("onExit: система закрывает службу"); };

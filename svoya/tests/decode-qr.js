// dev-only: decode a PNG screenshot of a QR code and print the text
var fs = require('fs'), PNG = require('pngjs').PNG, jsQR = require('jsqr');
var png = PNG.sync.read(fs.readFileSync(process.argv[2]));
var res = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
if (!res) { console.error('QR not decoded'); process.exit(1); }
console.log(res.data);

/*!
 * party.js - TV-side client of the Party Hub (phones as game controllers).
 *
 * One file, one global: window.Party. Plain ES5, no build step.
 *
 *   Party.configure({url, lang})      hub address, room language (default TV.lang)
 *   Party.available(cb)               is the hub reachable?
 *   Party.host({game, title}, cbs)    create (or resume) a room
 *   Party.qr(text, sizePx)            <svg> QR code, generated locally
 *   Party.pack(name, fallback, cb)    content pack: hub -> cache -> bundled
 *   Party.ink                         helpers for drawings from the "draw" view
 *
 * Full documentation: README.md
 *
 * Contains a verbatim copy of "QR Code Generator for JavaScript" by
 * Kazuhiko Arase (qrcode-generator 2.0.4, MIT licence). Its licence header is
 * kept below; the same file is in vendor/qrcode.js.
 */
(function () {
  'use strict';

  // Shadow the loader globals so the encoder's UMD tail registers nothing.
  var define, exports, module;

/* ---- BEGIN vendored: qrcode-generator 2.0.4 (vendor/qrcode.js), unmodified ---- */
//---------------------------------------------------------------------
//
// QR Code Generator for JavaScript
//
// Copyright (c) 2009 Kazuhiko Arase
//
// URL: http://www.d-project.com/
//
// Licensed under the MIT license:
//  http://www.opensource.org/licenses/mit-license.php
//
// The word 'QR Code' is registered trademark of
// DENSO WAVE INCORPORATED
//  http://www.denso-wave.com/qrcode/faqpatent-e.html
//
//---------------------------------------------------------------------

var qrcode = function() {

  //---------------------------------------------------------------------
  // qrcode
  //---------------------------------------------------------------------

  /**
   * qrcode
   * @param typeNumber 1 to 40
   * @param errorCorrectionLevel 'L','M','Q','H'
   */
  var qrcode = function(typeNumber, errorCorrectionLevel) {

    var PAD0 = 0xEC;
    var PAD1 = 0x11;

    var _typeNumber = typeNumber;
    var _errorCorrectionLevel = QRErrorCorrectionLevel[errorCorrectionLevel];
    var _modules = null;
    var _moduleCount = 0;
    var _dataCache = null;
    var _dataList = [];

    var _this = {};

    var makeImpl = function(test, maskPattern) {

      _moduleCount = _typeNumber * 4 + 17;
      _modules = function(moduleCount) {
        var modules = new Array(moduleCount);
        for (var row = 0; row < moduleCount; row += 1) {
          modules[row] = new Array(moduleCount);
          for (var col = 0; col < moduleCount; col += 1) {
            modules[row][col] = null;
          }
        }
        return modules;
      }(_moduleCount);

      setupPositionProbePattern(0, 0);
      setupPositionProbePattern(_moduleCount - 7, 0);
      setupPositionProbePattern(0, _moduleCount - 7);
      setupPositionAdjustPattern();
      setupTimingPattern();
      setupTypeInfo(test, maskPattern);

      if (_typeNumber >= 7) {
        setupTypeNumber(test);
      }

      if (_dataCache == null) {
        _dataCache = createData(_typeNumber, _errorCorrectionLevel, _dataList);
      }

      mapData(_dataCache, maskPattern);
    };

    var setupPositionProbePattern = function(row, col) {

      for (var r = -1; r <= 7; r += 1) {

        if (row + r <= -1 || _moduleCount <= row + r) continue;

        for (var c = -1; c <= 7; c += 1) {

          if (col + c <= -1 || _moduleCount <= col + c) continue;

          if ( (0 <= r && r <= 6 && (c == 0 || c == 6) )
              || (0 <= c && c <= 6 && (r == 0 || r == 6) )
              || (2 <= r && r <= 4 && 2 <= c && c <= 4) ) {
            _modules[row + r][col + c] = true;
          } else {
            _modules[row + r][col + c] = false;
          }
        }
      }
    };

    var getBestMaskPattern = function() {

      var minLostPoint = 0;
      var pattern = 0;

      for (var i = 0; i < 8; i += 1) {

        makeImpl(true, i);

        var lostPoint = QRUtil.getLostPoint(_this);

        if (i == 0 || minLostPoint > lostPoint) {
          minLostPoint = lostPoint;
          pattern = i;
        }
      }

      return pattern;
    };

    var setupTimingPattern = function() {

      for (var r = 8; r < _moduleCount - 8; r += 1) {
        if (_modules[r][6] != null) {
          continue;
        }
        _modules[r][6] = (r % 2 == 0);
      }

      for (var c = 8; c < _moduleCount - 8; c += 1) {
        if (_modules[6][c] != null) {
          continue;
        }
        _modules[6][c] = (c % 2 == 0);
      }
    };

    var setupPositionAdjustPattern = function() {

      var pos = QRUtil.getPatternPosition(_typeNumber);

      for (var i = 0; i < pos.length; i += 1) {

        for (var j = 0; j < pos.length; j += 1) {

          var row = pos[i];
          var col = pos[j];

          if (_modules[row][col] != null) {
            continue;
          }

          for (var r = -2; r <= 2; r += 1) {

            for (var c = -2; c <= 2; c += 1) {

              if (r == -2 || r == 2 || c == -2 || c == 2
                  || (r == 0 && c == 0) ) {
                _modules[row + r][col + c] = true;
              } else {
                _modules[row + r][col + c] = false;
              }
            }
          }
        }
      }
    };

    var setupTypeNumber = function(test) {

      var bits = QRUtil.getBCHTypeNumber(_typeNumber);

      for (var i = 0; i < 18; i += 1) {
        var mod = (!test && ( (bits >> i) & 1) == 1);
        _modules[Math.floor(i / 3)][i % 3 + _moduleCount - 8 - 3] = mod;
      }

      for (var i = 0; i < 18; i += 1) {
        var mod = (!test && ( (bits >> i) & 1) == 1);
        _modules[i % 3 + _moduleCount - 8 - 3][Math.floor(i / 3)] = mod;
      }
    };

    var setupTypeInfo = function(test, maskPattern) {

      var data = (_errorCorrectionLevel << 3) | maskPattern;
      var bits = QRUtil.getBCHTypeInfo(data);

      // vertical
      for (var i = 0; i < 15; i += 1) {

        var mod = (!test && ( (bits >> i) & 1) == 1);

        if (i < 6) {
          _modules[i][8] = mod;
        } else if (i < 8) {
          _modules[i + 1][8] = mod;
        } else {
          _modules[_moduleCount - 15 + i][8] = mod;
        }
      }

      // horizontal
      for (var i = 0; i < 15; i += 1) {

        var mod = (!test && ( (bits >> i) & 1) == 1);

        if (i < 8) {
          _modules[8][_moduleCount - i - 1] = mod;
        } else if (i < 9) {
          _modules[8][15 - i - 1 + 1] = mod;
        } else {
          _modules[8][15 - i - 1] = mod;
        }
      }

      // fixed module
      _modules[_moduleCount - 8][8] = (!test);
    };

    var mapData = function(data, maskPattern) {

      var inc = -1;
      var row = _moduleCount - 1;
      var bitIndex = 7;
      var byteIndex = 0;
      var maskFunc = QRUtil.getMaskFunction(maskPattern);

      for (var col = _moduleCount - 1; col > 0; col -= 2) {

        if (col == 6) col -= 1;

        while (true) {

          for (var c = 0; c < 2; c += 1) {

            if (_modules[row][col - c] == null) {

              var dark = false;

              if (byteIndex < data.length) {
                dark = ( ( (data[byteIndex] >>> bitIndex) & 1) == 1);
              }

              var mask = maskFunc(row, col - c);

              if (mask) {
                dark = !dark;
              }

              _modules[row][col - c] = dark;
              bitIndex -= 1;

              if (bitIndex == -1) {
                byteIndex += 1;
                bitIndex = 7;
              }
            }
          }

          row += inc;

          if (row < 0 || _moduleCount <= row) {
            row -= inc;
            inc = -inc;
            break;
          }
        }
      }
    };

    var createBytes = function(buffer, rsBlocks) {

      var offset = 0;

      var maxDcCount = 0;
      var maxEcCount = 0;

      var dcdata = new Array(rsBlocks.length);
      var ecdata = new Array(rsBlocks.length);

      for (var r = 0; r < rsBlocks.length; r += 1) {

        var dcCount = rsBlocks[r].dataCount;
        var ecCount = rsBlocks[r].totalCount - dcCount;

        maxDcCount = Math.max(maxDcCount, dcCount);
        maxEcCount = Math.max(maxEcCount, ecCount);

        dcdata[r] = new Array(dcCount);

        for (var i = 0; i < dcdata[r].length; i += 1) {
          dcdata[r][i] = 0xff & buffer.getBuffer()[i + offset];
        }
        offset += dcCount;

        var rsPoly = QRUtil.getErrorCorrectPolynomial(ecCount);
        var rawPoly = qrPolynomial(dcdata[r], rsPoly.getLength() - 1);

        var modPoly = rawPoly.mod(rsPoly);
        ecdata[r] = new Array(rsPoly.getLength() - 1);
        for (var i = 0; i < ecdata[r].length; i += 1) {
          var modIndex = i + modPoly.getLength() - ecdata[r].length;
          ecdata[r][i] = (modIndex >= 0)? modPoly.getAt(modIndex) : 0;
        }
      }

      var totalCodeCount = 0;
      for (var i = 0; i < rsBlocks.length; i += 1) {
        totalCodeCount += rsBlocks[i].totalCount;
      }

      var data = new Array(totalCodeCount);
      var index = 0;

      for (var i = 0; i < maxDcCount; i += 1) {
        for (var r = 0; r < rsBlocks.length; r += 1) {
          if (i < dcdata[r].length) {
            data[index] = dcdata[r][i];
            index += 1;
          }
        }
      }

      for (var i = 0; i < maxEcCount; i += 1) {
        for (var r = 0; r < rsBlocks.length; r += 1) {
          if (i < ecdata[r].length) {
            data[index] = ecdata[r][i];
            index += 1;
          }
        }
      }

      return data;
    };

    var createData = function(typeNumber, errorCorrectionLevel, dataList) {

      var rsBlocks = QRRSBlock.getRSBlocks(typeNumber, errorCorrectionLevel);

      var buffer = qrBitBuffer();

      for (var i = 0; i < dataList.length; i += 1) {
        var data = dataList[i];
        buffer.put(data.getMode(), 4);
        buffer.put(data.getLength(), QRUtil.getLengthInBits(data.getMode(), typeNumber) );
        data.write(buffer);
      }

      // calc num max data.
      var totalDataCount = 0;
      for (var i = 0; i < rsBlocks.length; i += 1) {
        totalDataCount += rsBlocks[i].dataCount;
      }

      if (buffer.getLengthInBits() > totalDataCount * 8) {
        throw 'code length overflow. ('
          + buffer.getLengthInBits()
          + '>'
          + totalDataCount * 8
          + ')';
      }

      // end code
      if (buffer.getLengthInBits() + 4 <= totalDataCount * 8) {
        buffer.put(0, 4);
      }

      // padding
      while (buffer.getLengthInBits() % 8 != 0) {
        buffer.putBit(false);
      }

      // padding
      while (true) {

        if (buffer.getLengthInBits() >= totalDataCount * 8) {
          break;
        }
        buffer.put(PAD0, 8);

        if (buffer.getLengthInBits() >= totalDataCount * 8) {
          break;
        }
        buffer.put(PAD1, 8);
      }

      return createBytes(buffer, rsBlocks);
    };

    _this.addData = function(data, mode) {

      mode = mode || 'Byte';

      var newData = null;

      switch(mode) {
      case 'Numeric' :
        newData = qrNumber(data);
        break;
      case 'Alphanumeric' :
        newData = qrAlphaNum(data);
        break;
      case 'Byte' :
        newData = qr8BitByte(data);
        break;
      case 'Kanji' :
        newData = qrKanji(data);
        break;
      default :
        throw 'mode:' + mode;
      }

      _dataList.push(newData);
      _dataCache = null;
    };

    _this.isDark = function(row, col) {
      if (row < 0 || _moduleCount <= row || col < 0 || _moduleCount <= col) {
        throw row + ',' + col;
      }
      return _modules[row][col];
    };

    _this.getModuleCount = function() {
      return _moduleCount;
    };

    _this.make = function() {
      if (_typeNumber < 1) {
        var typeNumber = 1;

        for (; typeNumber < 40; typeNumber++) {
          var rsBlocks = QRRSBlock.getRSBlocks(typeNumber, _errorCorrectionLevel);
          var buffer = qrBitBuffer();

          for (var i = 0; i < _dataList.length; i++) {
            var data = _dataList[i];
            buffer.put(data.getMode(), 4);
            buffer.put(data.getLength(), QRUtil.getLengthInBits(data.getMode(), typeNumber) );
            data.write(buffer);
          }

          var totalDataCount = 0;
          for (var i = 0; i < rsBlocks.length; i++) {
            totalDataCount += rsBlocks[i].dataCount;
          }

          if (buffer.getLengthInBits() <= totalDataCount * 8) {
            break;
          }
        }

        _typeNumber = typeNumber;
      }

      makeImpl(false, getBestMaskPattern() );
    };

    _this.createTableTag = function(cellSize, margin) {

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      var qrHtml = '';

      qrHtml += '<table style="';
      qrHtml += ' border-width: 0px; border-style: none;';
      qrHtml += ' border-collapse: collapse;';
      qrHtml += ' padding: 0px; margin: ' + margin + 'px;';
      qrHtml += '">';
      qrHtml += '<tbody>';

      for (var r = 0; r < _this.getModuleCount(); r += 1) {

        qrHtml += '<tr>';

        for (var c = 0; c < _this.getModuleCount(); c += 1) {
          qrHtml += '<td style="';
          qrHtml += ' border-width: 0px; border-style: none;';
          qrHtml += ' border-collapse: collapse;';
          qrHtml += ' padding: 0px; margin: 0px;';
          qrHtml += ' width: ' + cellSize + 'px;';
          qrHtml += ' height: ' + cellSize + 'px;';
          qrHtml += ' background-color: ';
          qrHtml += _this.isDark(r, c)? '#000000' : '#ffffff';
          qrHtml += ';';
          qrHtml += '"/>';
        }

        qrHtml += '</tr>';
      }

      qrHtml += '</tbody>';
      qrHtml += '</table>';

      return qrHtml;
    };

    _this.createSvgTag = function(cellSize, margin, alt, title) {

      var opts = {};
      if (typeof arguments[0] == 'object') {
        // Called by options.
        opts = arguments[0];
        // overwrite cellSize and margin.
        cellSize = opts.cellSize;
        margin = opts.margin;
        alt = opts.alt;
        title = opts.title;
      }

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      // Compose alt property surrogate
      alt = (typeof alt === 'string') ? {text: alt} : alt || {};
      alt.text = alt.text || null;
      alt.id = (alt.text) ? alt.id || 'qrcode-description' : null;

      // Compose title property surrogate
      title = (typeof title === 'string') ? {text: title} : title || {};
      title.text = title.text || null;
      title.id = (title.text) ? title.id || 'qrcode-title' : null;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var c, mc, r, mr, qrSvg='', rect;

      rect = 'l' + cellSize + ',0 0,' + cellSize +
        ' -' + cellSize + ',0 0,-' + cellSize + 'z ';

      qrSvg += '<svg version="1.1" xmlns="http://www.w3.org/2000/svg"';
      qrSvg += !opts.scalable ? ' width="' + size + 'px" height="' + size + 'px"' : '';
      qrSvg += ' viewBox="0 0 ' + size + ' ' + size + '" ';
      qrSvg += ' preserveAspectRatio="xMinYMin meet"';
      qrSvg += (title.text || alt.text) ? ' role="img" aria-labelledby="' +
          escapeXml([title.id, alt.id].join(' ').trim() ) + '"' : '';
      qrSvg += '>';
      qrSvg += (title.text) ? '<title id="' + escapeXml(title.id) + '">' +
          escapeXml(title.text) + '</title>' : '';
      qrSvg += (alt.text) ? '<description id="' + escapeXml(alt.id) + '">' +
          escapeXml(alt.text) + '</description>' : '';
      qrSvg += '<rect width="100%" height="100%" fill="white" cx="0" cy="0"/>';
      qrSvg += '<path d="';

      for (r = 0; r < _this.getModuleCount(); r += 1) {
        mr = r * cellSize + margin;
        for (c = 0; c < _this.getModuleCount(); c += 1) {
          if (_this.isDark(r, c) ) {
            mc = c*cellSize+margin;
            qrSvg += 'M' + mc + ',' + mr + rect;
          }
        }
      }

      qrSvg += '" stroke="transparent" fill="black"/>';
      qrSvg += '</svg>';

      return qrSvg;
    };

    _this.createDataURL = function(cellSize, margin) {

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var min = margin;
      var max = size - margin;

      return createDataURL(size, size, function(x, y) {
        if (min <= x && x < max && min <= y && y < max) {
          var c = Math.floor( (x - min) / cellSize);
          var r = Math.floor( (y - min) / cellSize);
          return _this.isDark(r, c)? 0 : 1;
        } else {
          return 1;
        }
      } );
    };

    _this.createImgTag = function(cellSize, margin, alt) {

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;

      var img = '';
      img += '<img';
      img += '\u0020src="';
      img += _this.createDataURL(cellSize, margin);
      img += '"';
      img += '\u0020width="';
      img += size;
      img += '"';
      img += '\u0020height="';
      img += size;
      img += '"';
      if (alt) {
        img += '\u0020alt="';
        img += escapeXml(alt);
        img += '"';
      }
      img += '/>';

      return img;
    };

    var escapeXml = function(s) {
      var escaped = '';
      for (var i = 0; i < s.length; i += 1) {
        var c = s.charAt(i);
        switch(c) {
        case '<': escaped += '&lt;'; break;
        case '>': escaped += '&gt;'; break;
        case '&': escaped += '&amp;'; break;
        case '"': escaped += '&quot;'; break;
        default : escaped += c; break;
        }
      }
      return escaped;
    };

    var _createHalfASCII = function(margin) {
      var cellSize = 1;
      margin = (typeof margin == 'undefined')? cellSize * 2 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var min = margin;
      var max = size - margin;

      var y, x, r1, r2, p;

      var blocks = {
        '██': '█',
        '█ ': '▀',
        ' █': '▄',
        '  ': ' '
      };

      var blocksLastLineNoMargin = {
        '██': '▀',
        '█ ': '▀',
        ' █': ' ',
        '  ': ' '
      };

      var ascii = '';
      for (y = 0; y < size; y += 2) {
        r1 = Math.floor((y - min) / cellSize);
        r2 = Math.floor((y + 1 - min) / cellSize);
        for (x = 0; x < size; x += 1) {
          p = '█';

          if (min <= x && x < max && min <= y && y < max && _this.isDark(r1, Math.floor((x - min) / cellSize))) {
            p = ' ';
          }

          if (min <= x && x < max && min <= y+1 && y+1 < max && _this.isDark(r2, Math.floor((x - min) / cellSize))) {
            p += ' ';
          }
          else {
            p += '█';
          }

          // Output 2 characters per pixel, to create full square. 1 character per pixels gives only half width of square.
          ascii += (margin < 1 && y+1 >= max) ? blocksLastLineNoMargin[p] : blocks[p];
        }

        ascii += '\n';
      }

      if (size % 2 && margin > 0) {
        return ascii.substring(0, ascii.length - size - 1) + Array(size+1).join('▀');
      }

      return ascii.substring(0, ascii.length-1);
    };

    _this.createASCII = function(cellSize, margin) {
      cellSize = cellSize || 1;

      if (cellSize < 2) {
        return _createHalfASCII(margin);
      }

      cellSize -= 1;
      margin = (typeof margin == 'undefined')? cellSize * 2 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var min = margin;
      var max = size - margin;

      var y, x, r, p;

      var white = Array(cellSize+1).join('██');
      var black = Array(cellSize+1).join('  ');

      var ascii = '';
      var line = '';
      for (y = 0; y < size; y += 1) {
        r = Math.floor( (y - min) / cellSize);
        line = '';
        for (x = 0; x < size; x += 1) {
          p = 1;

          if (min <= x && x < max && min <= y && y < max && _this.isDark(r, Math.floor((x - min) / cellSize))) {
            p = 0;
          }

          // Output 2 characters per pixel, to create full square. 1 character per pixels gives only half width of square.
          line += p ? white : black;
        }

        for (r = 0; r < cellSize; r += 1) {
          ascii += line + '\n';
        }
      }

      return ascii.substring(0, ascii.length-1);
    };

    _this.renderTo2dContext = function(context, cellSize) {
      cellSize = cellSize || 2;
      var length = _this.getModuleCount();
      for (var row = 0; row < length; row++) {
        for (var col = 0; col < length; col++) {
          context.fillStyle = _this.isDark(row, col) ? 'black' : 'white';
          context.fillRect(col * cellSize, row * cellSize, cellSize, cellSize);
        }
      }
    }

    return _this;
  };

  //---------------------------------------------------------------------
  // qrcode.stringToBytes
  //---------------------------------------------------------------------

  qrcode.stringToBytesFuncs = {
    'default' : function(s) {
      var bytes = [];
      for (var i = 0; i < s.length; i += 1) {
        var c = s.charCodeAt(i);
        bytes.push(c & 0xff);
      }
      return bytes;
    }
  };

  qrcode.stringToBytes = qrcode.stringToBytesFuncs['default'];

  //---------------------------------------------------------------------
  // qrcode.createStringToBytes
  //---------------------------------------------------------------------

  /**
   * @param unicodeData base64 string of byte array.
   * [16bit Unicode],[16bit Bytes], ...
   * @param numChars
   */
  qrcode.createStringToBytes = function(unicodeData, numChars) {

    // create conversion map.

    var unicodeMap = function() {

      var bin = base64DecodeInputStream(unicodeData);
      var read = function() {
        var b = bin.read();
        if (b == -1) throw 'eof';
        return b;
      };

      var count = 0;
      var unicodeMap = {};
      while (true) {
        var b0 = bin.read();
        if (b0 == -1) break;
        var b1 = read();
        var b2 = read();
        var b3 = read();
        var k = String.fromCharCode( (b0 << 8) | b1);
        var v = (b2 << 8) | b3;
        unicodeMap[k] = v;
        count += 1;
      }
      if (count != numChars) {
        throw count + ' != ' + numChars;
      }

      return unicodeMap;
    }();

    var unknownChar = '?'.charCodeAt(0);

    return function(s) {
      var bytes = [];
      for (var i = 0; i < s.length; i += 1) {
        var c = s.charCodeAt(i);
        if (c < 128) {
          bytes.push(c);
        } else {
          var b = unicodeMap[s.charAt(i)];
          if (typeof b == 'number') {
            if ( (b & 0xff) == b) {
              // 1byte
              bytes.push(b);
            } else {
              // 2bytes
              bytes.push(b >>> 8);
              bytes.push(b & 0xff);
            }
          } else {
            bytes.push(unknownChar);
          }
        }
      }
      return bytes;
    };
  };

  //---------------------------------------------------------------------
  // QRMode
  //---------------------------------------------------------------------

  var QRMode = {
    MODE_NUMBER :    1 << 0,
    MODE_ALPHA_NUM : 1 << 1,
    MODE_8BIT_BYTE : 1 << 2,
    MODE_KANJI :     1 << 3
  };

  //---------------------------------------------------------------------
  // QRErrorCorrectionLevel
  //---------------------------------------------------------------------

  var QRErrorCorrectionLevel = {
    L : 1,
    M : 0,
    Q : 3,
    H : 2
  };

  //---------------------------------------------------------------------
  // QRMaskPattern
  //---------------------------------------------------------------------

  var QRMaskPattern = {
    PATTERN000 : 0,
    PATTERN001 : 1,
    PATTERN010 : 2,
    PATTERN011 : 3,
    PATTERN100 : 4,
    PATTERN101 : 5,
    PATTERN110 : 6,
    PATTERN111 : 7
  };

  //---------------------------------------------------------------------
  // QRUtil
  //---------------------------------------------------------------------

  var QRUtil = function() {

    var PATTERN_POSITION_TABLE = [
      [],
      [6, 18],
      [6, 22],
      [6, 26],
      [6, 30],
      [6, 34],
      [6, 22, 38],
      [6, 24, 42],
      [6, 26, 46],
      [6, 28, 50],
      [6, 30, 54],
      [6, 32, 58],
      [6, 34, 62],
      [6, 26, 46, 66],
      [6, 26, 48, 70],
      [6, 26, 50, 74],
      [6, 30, 54, 78],
      [6, 30, 56, 82],
      [6, 30, 58, 86],
      [6, 34, 62, 90],
      [6, 28, 50, 72, 94],
      [6, 26, 50, 74, 98],
      [6, 30, 54, 78, 102],
      [6, 28, 54, 80, 106],
      [6, 32, 58, 84, 110],
      [6, 30, 58, 86, 114],
      [6, 34, 62, 90, 118],
      [6, 26, 50, 74, 98, 122],
      [6, 30, 54, 78, 102, 126],
      [6, 26, 52, 78, 104, 130],
      [6, 30, 56, 82, 108, 134],
      [6, 34, 60, 86, 112, 138],
      [6, 30, 58, 86, 114, 142],
      [6, 34, 62, 90, 118, 146],
      [6, 30, 54, 78, 102, 126, 150],
      [6, 24, 50, 76, 102, 128, 154],
      [6, 28, 54, 80, 106, 132, 158],
      [6, 32, 58, 84, 110, 136, 162],
      [6, 26, 54, 82, 110, 138, 166],
      [6, 30, 58, 86, 114, 142, 170]
    ];
    var G15 = (1 << 10) | (1 << 8) | (1 << 5) | (1 << 4) | (1 << 2) | (1 << 1) | (1 << 0);
    var G18 = (1 << 12) | (1 << 11) | (1 << 10) | (1 << 9) | (1 << 8) | (1 << 5) | (1 << 2) | (1 << 0);
    var G15_MASK = (1 << 14) | (1 << 12) | (1 << 10) | (1 << 4) | (1 << 1);

    var _this = {};

    var getBCHDigit = function(data) {
      var digit = 0;
      while (data != 0) {
        digit += 1;
        data >>>= 1;
      }
      return digit;
    };

    _this.getBCHTypeInfo = function(data) {
      var d = data << 10;
      while (getBCHDigit(d) - getBCHDigit(G15) >= 0) {
        d ^= (G15 << (getBCHDigit(d) - getBCHDigit(G15) ) );
      }
      return ( (data << 10) | d) ^ G15_MASK;
    };

    _this.getBCHTypeNumber = function(data) {
      var d = data << 12;
      while (getBCHDigit(d) - getBCHDigit(G18) >= 0) {
        d ^= (G18 << (getBCHDigit(d) - getBCHDigit(G18) ) );
      }
      return (data << 12) | d;
    };

    _this.getPatternPosition = function(typeNumber) {
      return PATTERN_POSITION_TABLE[typeNumber - 1];
    };

    _this.getMaskFunction = function(maskPattern) {

      switch (maskPattern) {

      case QRMaskPattern.PATTERN000 :
        return function(i, j) { return (i + j) % 2 == 0; };
      case QRMaskPattern.PATTERN001 :
        return function(i, j) { return i % 2 == 0; };
      case QRMaskPattern.PATTERN010 :
        return function(i, j) { return j % 3 == 0; };
      case QRMaskPattern.PATTERN011 :
        return function(i, j) { return (i + j) % 3 == 0; };
      case QRMaskPattern.PATTERN100 :
        return function(i, j) { return (Math.floor(i / 2) + Math.floor(j / 3) ) % 2 == 0; };
      case QRMaskPattern.PATTERN101 :
        return function(i, j) { return (i * j) % 2 + (i * j) % 3 == 0; };
      case QRMaskPattern.PATTERN110 :
        return function(i, j) { return ( (i * j) % 2 + (i * j) % 3) % 2 == 0; };
      case QRMaskPattern.PATTERN111 :
        return function(i, j) { return ( (i * j) % 3 + (i + j) % 2) % 2 == 0; };

      default :
        throw 'bad maskPattern:' + maskPattern;
      }
    };

    _this.getErrorCorrectPolynomial = function(errorCorrectLength) {
      var a = qrPolynomial([1], 0);
      for (var i = 0; i < errorCorrectLength; i += 1) {
        a = a.multiply(qrPolynomial([1, QRMath.gexp(i)], 0) );
      }
      return a;
    };

    _this.getLengthInBits = function(mode, type) {

      if (1 <= type && type < 10) {

        // 1 - 9

        switch(mode) {
        case QRMode.MODE_NUMBER    : return 10;
        case QRMode.MODE_ALPHA_NUM : return 9;
        case QRMode.MODE_8BIT_BYTE : return 8;
        case QRMode.MODE_KANJI     : return 8;
        default :
          throw 'mode:' + mode;
        }

      } else if (type < 27) {

        // 10 - 26

        switch(mode) {
        case QRMode.MODE_NUMBER    : return 12;
        case QRMode.MODE_ALPHA_NUM : return 11;
        case QRMode.MODE_8BIT_BYTE : return 16;
        case QRMode.MODE_KANJI     : return 10;
        default :
          throw 'mode:' + mode;
        }

      } else if (type < 41) {

        // 27 - 40

        switch(mode) {
        case QRMode.MODE_NUMBER    : return 14;
        case QRMode.MODE_ALPHA_NUM : return 13;
        case QRMode.MODE_8BIT_BYTE : return 16;
        case QRMode.MODE_KANJI     : return 12;
        default :
          throw 'mode:' + mode;
        }

      } else {
        throw 'type:' + type;
      }
    };

    _this.getLostPoint = function(qrcode) {

      var moduleCount = qrcode.getModuleCount();

      var lostPoint = 0;

      // LEVEL1

      for (var row = 0; row < moduleCount; row += 1) {
        for (var col = 0; col < moduleCount; col += 1) {

          var sameCount = 0;
          var dark = qrcode.isDark(row, col);

          for (var r = -1; r <= 1; r += 1) {

            if (row + r < 0 || moduleCount <= row + r) {
              continue;
            }

            for (var c = -1; c <= 1; c += 1) {

              if (col + c < 0 || moduleCount <= col + c) {
                continue;
              }

              if (r == 0 && c == 0) {
                continue;
              }

              if (dark == qrcode.isDark(row + r, col + c) ) {
                sameCount += 1;
              }
            }
          }

          if (sameCount > 5) {
            lostPoint += (3 + sameCount - 5);
          }
        }
      };

      // LEVEL2

      for (var row = 0; row < moduleCount - 1; row += 1) {
        for (var col = 0; col < moduleCount - 1; col += 1) {
          var count = 0;
          if (qrcode.isDark(row, col) ) count += 1;
          if (qrcode.isDark(row + 1, col) ) count += 1;
          if (qrcode.isDark(row, col + 1) ) count += 1;
          if (qrcode.isDark(row + 1, col + 1) ) count += 1;
          if (count == 0 || count == 4) {
            lostPoint += 3;
          }
        }
      }

      // LEVEL3

      for (var row = 0; row < moduleCount; row += 1) {
        for (var col = 0; col < moduleCount - 6; col += 1) {
          if (qrcode.isDark(row, col)
              && !qrcode.isDark(row, col + 1)
              &&  qrcode.isDark(row, col + 2)
              &&  qrcode.isDark(row, col + 3)
              &&  qrcode.isDark(row, col + 4)
              && !qrcode.isDark(row, col + 5)
              &&  qrcode.isDark(row, col + 6) ) {
            lostPoint += 40;
          }
        }
      }

      for (var col = 0; col < moduleCount; col += 1) {
        for (var row = 0; row < moduleCount - 6; row += 1) {
          if (qrcode.isDark(row, col)
              && !qrcode.isDark(row + 1, col)
              &&  qrcode.isDark(row + 2, col)
              &&  qrcode.isDark(row + 3, col)
              &&  qrcode.isDark(row + 4, col)
              && !qrcode.isDark(row + 5, col)
              &&  qrcode.isDark(row + 6, col) ) {
            lostPoint += 40;
          }
        }
      }

      // LEVEL4

      var darkCount = 0;

      for (var col = 0; col < moduleCount; col += 1) {
        for (var row = 0; row < moduleCount; row += 1) {
          if (qrcode.isDark(row, col) ) {
            darkCount += 1;
          }
        }
      }

      var ratio = Math.abs(100 * darkCount / moduleCount / moduleCount - 50) / 5;
      lostPoint += ratio * 10;

      return lostPoint;
    };

    return _this;
  }();

  //---------------------------------------------------------------------
  // QRMath
  //---------------------------------------------------------------------

  var QRMath = function() {

    var EXP_TABLE = new Array(256);
    var LOG_TABLE = new Array(256);

    // initialize tables
    for (var i = 0; i < 8; i += 1) {
      EXP_TABLE[i] = 1 << i;
    }
    for (var i = 8; i < 256; i += 1) {
      EXP_TABLE[i] = EXP_TABLE[i - 4]
        ^ EXP_TABLE[i - 5]
        ^ EXP_TABLE[i - 6]
        ^ EXP_TABLE[i - 8];
    }
    for (var i = 0; i < 255; i += 1) {
      LOG_TABLE[EXP_TABLE[i] ] = i;
    }

    var _this = {};

    _this.glog = function(n) {

      if (n < 1) {
        throw 'glog(' + n + ')';
      }

      return LOG_TABLE[n];
    };

    _this.gexp = function(n) {

      while (n < 0) {
        n += 255;
      }

      while (n >= 256) {
        n -= 255;
      }

      return EXP_TABLE[n];
    };

    return _this;
  }();

  //---------------------------------------------------------------------
  // qrPolynomial
  //---------------------------------------------------------------------

  function qrPolynomial(num, shift) {

    if (typeof num.length == 'undefined') {
      throw num.length + '/' + shift;
    }

    var _num = function() {
      var offset = 0;
      while (offset < num.length && num[offset] == 0) {
        offset += 1;
      }
      var _num = new Array(num.length - offset + shift);
      for (var i = 0; i < num.length - offset; i += 1) {
        _num[i] = num[i + offset];
      }
      return _num;
    }();

    var _this = {};

    _this.getAt = function(index) {
      return _num[index];
    };

    _this.getLength = function() {
      return _num.length;
    };

    _this.multiply = function(e) {

      var num = new Array(_this.getLength() + e.getLength() - 1);

      for (var i = 0; i < _this.getLength(); i += 1) {
        for (var j = 0; j < e.getLength(); j += 1) {
          num[i + j] ^= QRMath.gexp(QRMath.glog(_this.getAt(i) ) + QRMath.glog(e.getAt(j) ) );
        }
      }

      return qrPolynomial(num, 0);
    };

    _this.mod = function(e) {

      if (_this.getLength() - e.getLength() < 0) {
        return _this;
      }

      var ratio = QRMath.glog(_this.getAt(0) ) - QRMath.glog(e.getAt(0) );

      var num = new Array(_this.getLength() );
      for (var i = 0; i < _this.getLength(); i += 1) {
        num[i] = _this.getAt(i);
      }

      for (var i = 0; i < e.getLength(); i += 1) {
        num[i] ^= QRMath.gexp(QRMath.glog(e.getAt(i) ) + ratio);
      }

      // recursive call
      return qrPolynomial(num, 0).mod(e);
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // QRRSBlock
  //---------------------------------------------------------------------

  var QRRSBlock = function() {

    var RS_BLOCK_TABLE = [

      // L
      // M
      // Q
      // H

      // 1
      [1, 26, 19],
      [1, 26, 16],
      [1, 26, 13],
      [1, 26, 9],

      // 2
      [1, 44, 34],
      [1, 44, 28],
      [1, 44, 22],
      [1, 44, 16],

      // 3
      [1, 70, 55],
      [1, 70, 44],
      [2, 35, 17],
      [2, 35, 13],

      // 4
      [1, 100, 80],
      [2, 50, 32],
      [2, 50, 24],
      [4, 25, 9],

      // 5
      [1, 134, 108],
      [2, 67, 43],
      [2, 33, 15, 2, 34, 16],
      [2, 33, 11, 2, 34, 12],

      // 6
      [2, 86, 68],
      [4, 43, 27],
      [4, 43, 19],
      [4, 43, 15],

      // 7
      [2, 98, 78],
      [4, 49, 31],
      [2, 32, 14, 4, 33, 15],
      [4, 39, 13, 1, 40, 14],

      // 8
      [2, 121, 97],
      [2, 60, 38, 2, 61, 39],
      [4, 40, 18, 2, 41, 19],
      [4, 40, 14, 2, 41, 15],

      // 9
      [2, 146, 116],
      [3, 58, 36, 2, 59, 37],
      [4, 36, 16, 4, 37, 17],
      [4, 36, 12, 4, 37, 13],

      // 10
      [2, 86, 68, 2, 87, 69],
      [4, 69, 43, 1, 70, 44],
      [6, 43, 19, 2, 44, 20],
      [6, 43, 15, 2, 44, 16],

      // 11
      [4, 101, 81],
      [1, 80, 50, 4, 81, 51],
      [4, 50, 22, 4, 51, 23],
      [3, 36, 12, 8, 37, 13],

      // 12
      [2, 116, 92, 2, 117, 93],
      [6, 58, 36, 2, 59, 37],
      [4, 46, 20, 6, 47, 21],
      [7, 42, 14, 4, 43, 15],

      // 13
      [4, 133, 107],
      [8, 59, 37, 1, 60, 38],
      [8, 44, 20, 4, 45, 21],
      [12, 33, 11, 4, 34, 12],

      // 14
      [3, 145, 115, 1, 146, 116],
      [4, 64, 40, 5, 65, 41],
      [11, 36, 16, 5, 37, 17],
      [11, 36, 12, 5, 37, 13],

      // 15
      [5, 109, 87, 1, 110, 88],
      [5, 65, 41, 5, 66, 42],
      [5, 54, 24, 7, 55, 25],
      [11, 36, 12, 7, 37, 13],

      // 16
      [5, 122, 98, 1, 123, 99],
      [7, 73, 45, 3, 74, 46],
      [15, 43, 19, 2, 44, 20],
      [3, 45, 15, 13, 46, 16],

      // 17
      [1, 135, 107, 5, 136, 108],
      [10, 74, 46, 1, 75, 47],
      [1, 50, 22, 15, 51, 23],
      [2, 42, 14, 17, 43, 15],

      // 18
      [5, 150, 120, 1, 151, 121],
      [9, 69, 43, 4, 70, 44],
      [17, 50, 22, 1, 51, 23],
      [2, 42, 14, 19, 43, 15],

      // 19
      [3, 141, 113, 4, 142, 114],
      [3, 70, 44, 11, 71, 45],
      [17, 47, 21, 4, 48, 22],
      [9, 39, 13, 16, 40, 14],

      // 20
      [3, 135, 107, 5, 136, 108],
      [3, 67, 41, 13, 68, 42],
      [15, 54, 24, 5, 55, 25],
      [15, 43, 15, 10, 44, 16],

      // 21
      [4, 144, 116, 4, 145, 117],
      [17, 68, 42],
      [17, 50, 22, 6, 51, 23],
      [19, 46, 16, 6, 47, 17],

      // 22
      [2, 139, 111, 7, 140, 112],
      [17, 74, 46],
      [7, 54, 24, 16, 55, 25],
      [34, 37, 13],

      // 23
      [4, 151, 121, 5, 152, 122],
      [4, 75, 47, 14, 76, 48],
      [11, 54, 24, 14, 55, 25],
      [16, 45, 15, 14, 46, 16],

      // 24
      [6, 147, 117, 4, 148, 118],
      [6, 73, 45, 14, 74, 46],
      [11, 54, 24, 16, 55, 25],
      [30, 46, 16, 2, 47, 17],

      // 25
      [8, 132, 106, 4, 133, 107],
      [8, 75, 47, 13, 76, 48],
      [7, 54, 24, 22, 55, 25],
      [22, 45, 15, 13, 46, 16],

      // 26
      [10, 142, 114, 2, 143, 115],
      [19, 74, 46, 4, 75, 47],
      [28, 50, 22, 6, 51, 23],
      [33, 46, 16, 4, 47, 17],

      // 27
      [8, 152, 122, 4, 153, 123],
      [22, 73, 45, 3, 74, 46],
      [8, 53, 23, 26, 54, 24],
      [12, 45, 15, 28, 46, 16],

      // 28
      [3, 147, 117, 10, 148, 118],
      [3, 73, 45, 23, 74, 46],
      [4, 54, 24, 31, 55, 25],
      [11, 45, 15, 31, 46, 16],

      // 29
      [7, 146, 116, 7, 147, 117],
      [21, 73, 45, 7, 74, 46],
      [1, 53, 23, 37, 54, 24],
      [19, 45, 15, 26, 46, 16],

      // 30
      [5, 145, 115, 10, 146, 116],
      [19, 75, 47, 10, 76, 48],
      [15, 54, 24, 25, 55, 25],
      [23, 45, 15, 25, 46, 16],

      // 31
      [13, 145, 115, 3, 146, 116],
      [2, 74, 46, 29, 75, 47],
      [42, 54, 24, 1, 55, 25],
      [23, 45, 15, 28, 46, 16],

      // 32
      [17, 145, 115],
      [10, 74, 46, 23, 75, 47],
      [10, 54, 24, 35, 55, 25],
      [19, 45, 15, 35, 46, 16],

      // 33
      [17, 145, 115, 1, 146, 116],
      [14, 74, 46, 21, 75, 47],
      [29, 54, 24, 19, 55, 25],
      [11, 45, 15, 46, 46, 16],

      // 34
      [13, 145, 115, 6, 146, 116],
      [14, 74, 46, 23, 75, 47],
      [44, 54, 24, 7, 55, 25],
      [59, 46, 16, 1, 47, 17],

      // 35
      [12, 151, 121, 7, 152, 122],
      [12, 75, 47, 26, 76, 48],
      [39, 54, 24, 14, 55, 25],
      [22, 45, 15, 41, 46, 16],

      // 36
      [6, 151, 121, 14, 152, 122],
      [6, 75, 47, 34, 76, 48],
      [46, 54, 24, 10, 55, 25],
      [2, 45, 15, 64, 46, 16],

      // 37
      [17, 152, 122, 4, 153, 123],
      [29, 74, 46, 14, 75, 47],
      [49, 54, 24, 10, 55, 25],
      [24, 45, 15, 46, 46, 16],

      // 38
      [4, 152, 122, 18, 153, 123],
      [13, 74, 46, 32, 75, 47],
      [48, 54, 24, 14, 55, 25],
      [42, 45, 15, 32, 46, 16],

      // 39
      [20, 147, 117, 4, 148, 118],
      [40, 75, 47, 7, 76, 48],
      [43, 54, 24, 22, 55, 25],
      [10, 45, 15, 67, 46, 16],

      // 40
      [19, 148, 118, 6, 149, 119],
      [18, 75, 47, 31, 76, 48],
      [34, 54, 24, 34, 55, 25],
      [20, 45, 15, 61, 46, 16]
    ];

    var qrRSBlock = function(totalCount, dataCount) {
      var _this = {};
      _this.totalCount = totalCount;
      _this.dataCount = dataCount;
      return _this;
    };

    var _this = {};

    var getRsBlockTable = function(typeNumber, errorCorrectionLevel) {

      switch(errorCorrectionLevel) {
      case QRErrorCorrectionLevel.L :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 0];
      case QRErrorCorrectionLevel.M :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 1];
      case QRErrorCorrectionLevel.Q :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 2];
      case QRErrorCorrectionLevel.H :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 3];
      default :
        return undefined;
      }
    };

    _this.getRSBlocks = function(typeNumber, errorCorrectionLevel) {

      var rsBlock = getRsBlockTable(typeNumber, errorCorrectionLevel);

      if (typeof rsBlock == 'undefined') {
        throw 'bad rs block @ typeNumber:' + typeNumber +
            '/errorCorrectionLevel:' + errorCorrectionLevel;
      }

      var length = rsBlock.length / 3;

      var list = [];

      for (var i = 0; i < length; i += 1) {

        var count = rsBlock[i * 3 + 0];
        var totalCount = rsBlock[i * 3 + 1];
        var dataCount = rsBlock[i * 3 + 2];

        for (var j = 0; j < count; j += 1) {
          list.push(qrRSBlock(totalCount, dataCount) );
        }
      }

      return list;
    };

    return _this;
  }();

  //---------------------------------------------------------------------
  // qrBitBuffer
  //---------------------------------------------------------------------

  var qrBitBuffer = function() {

    var _buffer = [];
    var _length = 0;

    var _this = {};

    _this.getBuffer = function() {
      return _buffer;
    };

    _this.getAt = function(index) {
      var bufIndex = Math.floor(index / 8);
      return ( (_buffer[bufIndex] >>> (7 - index % 8) ) & 1) == 1;
    };

    _this.put = function(num, length) {
      for (var i = 0; i < length; i += 1) {
        _this.putBit( ( (num >>> (length - i - 1) ) & 1) == 1);
      }
    };

    _this.getLengthInBits = function() {
      return _length;
    };

    _this.putBit = function(bit) {

      var bufIndex = Math.floor(_length / 8);
      if (_buffer.length <= bufIndex) {
        _buffer.push(0);
      }

      if (bit) {
        _buffer[bufIndex] |= (0x80 >>> (_length % 8) );
      }

      _length += 1;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qrNumber
  //---------------------------------------------------------------------

  var qrNumber = function(data) {

    var _mode = QRMode.MODE_NUMBER;
    var _data = data;

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return _data.length;
    };

    _this.write = function(buffer) {

      var data = _data;

      var i = 0;

      while (i + 2 < data.length) {
        buffer.put(strToNum(data.substring(i, i + 3) ), 10);
        i += 3;
      }

      if (i < data.length) {
        if (data.length - i == 1) {
          buffer.put(strToNum(data.substring(i, i + 1) ), 4);
        } else if (data.length - i == 2) {
          buffer.put(strToNum(data.substring(i, i + 2) ), 7);
        }
      }
    };

    var strToNum = function(s) {
      var num = 0;
      for (var i = 0; i < s.length; i += 1) {
        num = num * 10 + chatToNum(s.charAt(i) );
      }
      return num;
    };

    var chatToNum = function(c) {
      if ('0' <= c && c <= '9') {
        return c.charCodeAt(0) - '0'.charCodeAt(0);
      }
      throw 'illegal char :' + c;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qrAlphaNum
  //---------------------------------------------------------------------

  var qrAlphaNum = function(data) {

    var _mode = QRMode.MODE_ALPHA_NUM;
    var _data = data;

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return _data.length;
    };

    _this.write = function(buffer) {

      var s = _data;

      var i = 0;

      while (i + 1 < s.length) {
        buffer.put(
          getCode(s.charAt(i) ) * 45 +
          getCode(s.charAt(i + 1) ), 11);
        i += 2;
      }

      if (i < s.length) {
        buffer.put(getCode(s.charAt(i) ), 6);
      }
    };

    var getCode = function(c) {

      if ('0' <= c && c <= '9') {
        return c.charCodeAt(0) - '0'.charCodeAt(0);
      } else if ('A' <= c && c <= 'Z') {
        return c.charCodeAt(0) - 'A'.charCodeAt(0) + 10;
      } else {
        switch (c) {
        case ' ' : return 36;
        case '$' : return 37;
        case '%' : return 38;
        case '*' : return 39;
        case '+' : return 40;
        case '-' : return 41;
        case '.' : return 42;
        case '/' : return 43;
        case ':' : return 44;
        default :
          throw 'illegal char :' + c;
        }
      }
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qr8BitByte
  //---------------------------------------------------------------------

  var qr8BitByte = function(data) {

    var _mode = QRMode.MODE_8BIT_BYTE;
    var _data = data;
    var _bytes = qrcode.stringToBytes(data);

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return _bytes.length;
    };

    _this.write = function(buffer) {
      for (var i = 0; i < _bytes.length; i += 1) {
        buffer.put(_bytes[i], 8);
      }
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qrKanji
  //---------------------------------------------------------------------

  var qrKanji = function(data) {

    var _mode = QRMode.MODE_KANJI;
    var _data = data;

    var stringToBytes = qrcode.stringToBytesFuncs['SJIS'];
    if (!stringToBytes) {
      throw 'sjis not supported.';
    }
    !function(c, code) {
      // self test for sjis support.
      var test = stringToBytes(c);
      if (test.length != 2 || ( (test[0] << 8) | test[1]) != code) {
        throw 'sjis not supported.';
      }
    }('\u53cb', 0x9746);

    var _bytes = stringToBytes(data);

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return ~~(_bytes.length / 2);
    };

    _this.write = function(buffer) {

      var data = _bytes;

      var i = 0;

      while (i + 1 < data.length) {

        var c = ( (0xff & data[i]) << 8) | (0xff & data[i + 1]);

        if (0x8140 <= c && c <= 0x9FFC) {
          c -= 0x8140;
        } else if (0xE040 <= c && c <= 0xEBBF) {
          c -= 0xC140;
        } else {
          throw 'illegal char at ' + (i + 1) + '/' + c;
        }

        c = ( (c >>> 8) & 0xff) * 0xC0 + (c & 0xff);

        buffer.put(c, 13);

        i += 2;
      }

      if (i < data.length) {
        throw 'illegal char at ' + (i + 1);
      }
    };

    return _this;
  };

  //=====================================================================
  // GIF Support etc.
  //

  //---------------------------------------------------------------------
  // byteArrayOutputStream
  //---------------------------------------------------------------------

  var byteArrayOutputStream = function() {

    var _bytes = [];

    var _this = {};

    _this.writeByte = function(b) {
      _bytes.push(b & 0xff);
    };

    _this.writeShort = function(i) {
      _this.writeByte(i);
      _this.writeByte(i >>> 8);
    };

    _this.writeBytes = function(b, off, len) {
      off = off || 0;
      len = len || b.length;
      for (var i = 0; i < len; i += 1) {
        _this.writeByte(b[i + off]);
      }
    };

    _this.writeString = function(s) {
      for (var i = 0; i < s.length; i += 1) {
        _this.writeByte(s.charCodeAt(i) );
      }
    };

    _this.toByteArray = function() {
      return _bytes;
    };

    _this.toString = function() {
      var s = '';
      s += '[';
      for (var i = 0; i < _bytes.length; i += 1) {
        if (i > 0) {
          s += ',';
        }
        s += _bytes[i];
      }
      s += ']';
      return s;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // base64EncodeOutputStream
  //---------------------------------------------------------------------

  var base64EncodeOutputStream = function() {

    var _buffer = 0;
    var _buflen = 0;
    var _length = 0;
    var _base64 = '';

    var _this = {};

    var writeEncoded = function(b) {
      _base64 += String.fromCharCode(encode(b & 0x3f) );
    };

    var encode = function(n) {
      if (n < 0) {
        // error.
      } else if (n < 26) {
        return 0x41 + n;
      } else if (n < 52) {
        return 0x61 + (n - 26);
      } else if (n < 62) {
        return 0x30 + (n - 52);
      } else if (n == 62) {
        return 0x2b;
      } else if (n == 63) {
        return 0x2f;
      }
      throw 'n:' + n;
    };

    _this.writeByte = function(n) {

      _buffer = (_buffer << 8) | (n & 0xff);
      _buflen += 8;
      _length += 1;

      while (_buflen >= 6) {
        writeEncoded(_buffer >>> (_buflen - 6) );
        _buflen -= 6;
      }
    };

    _this.flush = function() {

      if (_buflen > 0) {
        writeEncoded(_buffer << (6 - _buflen) );
        _buffer = 0;
        _buflen = 0;
      }

      if (_length % 3 != 0) {
        // padding
        var padlen = 3 - _length % 3;
        for (var i = 0; i < padlen; i += 1) {
          _base64 += '=';
        }
      }
    };

    _this.toString = function() {
      return _base64;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // base64DecodeInputStream
  //---------------------------------------------------------------------

  var base64DecodeInputStream = function(str) {

    var _str = str;
    var _pos = 0;
    var _buffer = 0;
    var _buflen = 0;

    var _this = {};

    _this.read = function() {

      while (_buflen < 8) {

        if (_pos >= _str.length) {
          if (_buflen == 0) {
            return -1;
          }
          throw 'unexpected end of file./' + _buflen;
        }

        var c = _str.charAt(_pos);
        _pos += 1;

        if (c == '=') {
          _buflen = 0;
          return -1;
        } else if (c.match(/^\s$/) ) {
          // ignore if whitespace.
          continue;
        }

        _buffer = (_buffer << 6) | decode(c.charCodeAt(0) );
        _buflen += 6;
      }

      var n = (_buffer >>> (_buflen - 8) ) & 0xff;
      _buflen -= 8;
      return n;
    };

    var decode = function(c) {
      if (0x41 <= c && c <= 0x5a) {
        return c - 0x41;
      } else if (0x61 <= c && c <= 0x7a) {
        return c - 0x61 + 26;
      } else if (0x30 <= c && c <= 0x39) {
        return c - 0x30 + 52;
      } else if (c == 0x2b) {
        return 62;
      } else if (c == 0x2f) {
        return 63;
      } else {
        throw 'c:' + c;
      }
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // gifImage (B/W)
  //---------------------------------------------------------------------

  var gifImage = function(width, height) {

    var _width = width;
    var _height = height;
    var _data = new Array(width * height);

    var _this = {};

    _this.setPixel = function(x, y, pixel) {
      _data[y * _width + x] = pixel;
    };

    _this.write = function(out) {

      //---------------------------------
      // GIF Signature

      out.writeString('GIF87a');

      //---------------------------------
      // Screen Descriptor

      out.writeShort(_width);
      out.writeShort(_height);

      out.writeByte(0x80); // 2bit
      out.writeByte(0);
      out.writeByte(0);

      //---------------------------------
      // Global Color Map

      // black
      out.writeByte(0x00);
      out.writeByte(0x00);
      out.writeByte(0x00);

      // white
      out.writeByte(0xff);
      out.writeByte(0xff);
      out.writeByte(0xff);

      //---------------------------------
      // Image Descriptor

      out.writeString(',');
      out.writeShort(0);
      out.writeShort(0);
      out.writeShort(_width);
      out.writeShort(_height);
      out.writeByte(0);

      //---------------------------------
      // Local Color Map

      //---------------------------------
      // Raster Data

      var lzwMinCodeSize = 2;
      var raster = getLZWRaster(lzwMinCodeSize);

      out.writeByte(lzwMinCodeSize);

      var offset = 0;

      while (raster.length - offset > 255) {
        out.writeByte(255);
        out.writeBytes(raster, offset, 255);
        offset += 255;
      }

      out.writeByte(raster.length - offset);
      out.writeBytes(raster, offset, raster.length - offset);
      out.writeByte(0x00);

      //---------------------------------
      // GIF Terminator
      out.writeString(';');
    };

    var bitOutputStream = function(out) {

      var _out = out;
      var _bitLength = 0;
      var _bitBuffer = 0;

      var _this = {};

      _this.write = function(data, length) {

        if ( (data >>> length) != 0) {
          throw 'length over';
        }

        while (_bitLength + length >= 8) {
          _out.writeByte(0xff & ( (data << _bitLength) | _bitBuffer) );
          length -= (8 - _bitLength);
          data >>>= (8 - _bitLength);
          _bitBuffer = 0;
          _bitLength = 0;
        }

        _bitBuffer = (data << _bitLength) | _bitBuffer;
        _bitLength = _bitLength + length;
      };

      _this.flush = function() {
        if (_bitLength > 0) {
          _out.writeByte(_bitBuffer);
        }
      };

      return _this;
    };

    var getLZWRaster = function(lzwMinCodeSize) {

      var clearCode = 1 << lzwMinCodeSize;
      var endCode = (1 << lzwMinCodeSize) + 1;
      var bitLength = lzwMinCodeSize + 1;

      // Setup LZWTable
      var table = lzwTable();

      for (var i = 0; i < clearCode; i += 1) {
        table.add(String.fromCharCode(i) );
      }
      table.add(String.fromCharCode(clearCode) );
      table.add(String.fromCharCode(endCode) );

      var byteOut = byteArrayOutputStream();
      var bitOut = bitOutputStream(byteOut);

      // clear code
      bitOut.write(clearCode, bitLength);

      var dataIndex = 0;

      var s = String.fromCharCode(_data[dataIndex]);
      dataIndex += 1;

      while (dataIndex < _data.length) {

        var c = String.fromCharCode(_data[dataIndex]);
        dataIndex += 1;

        if (table.contains(s + c) ) {

          s = s + c;

        } else {

          bitOut.write(table.indexOf(s), bitLength);

          if (table.size() < 0xfff) {

            if (table.size() == (1 << bitLength) ) {
              bitLength += 1;
            }

            table.add(s + c);
          }

          s = c;
        }
      }

      bitOut.write(table.indexOf(s), bitLength);

      // end code
      bitOut.write(endCode, bitLength);

      bitOut.flush();

      return byteOut.toByteArray();
    };

    var lzwTable = function() {

      var _map = {};
      var _size = 0;

      var _this = {};

      _this.add = function(key) {
        if (_this.contains(key) ) {
          throw 'dup key:' + key;
        }
        _map[key] = _size;
        _size += 1;
      };

      _this.size = function() {
        return _size;
      };

      _this.indexOf = function(key) {
        return _map[key];
      };

      _this.contains = function(key) {
        return typeof _map[key] != 'undefined';
      };

      return _this;
    };

    return _this;
  };

  var createDataURL = function(width, height, getPixel) {
    var gif = gifImage(width, height);
    for (var y = 0; y < height; y += 1) {
      for (var x = 0; x < width; x += 1) {
        gif.setPixel(x, y, getPixel(x, y) );
      }
    }

    var b = byteArrayOutputStream();
    gif.write(b);

    var base64 = base64EncodeOutputStream();
    var bytes = b.toByteArray();
    for (var i = 0; i < bytes.length; i += 1) {
      base64.writeByte(bytes[i]);
    }
    base64.flush();

    return 'data:image/gif;base64,' + base64;
  };

  //---------------------------------------------------------------------
  // returns qrcode function.

  return qrcode;
}();

// multibyte support
!function() {

  qrcode.stringToBytesFuncs['UTF-8'] = function(s) {
    // http://stackoverflow.com/questions/18729405/how-to-convert-utf8-string-to-byte-array
    function toUTF8Array(str) {
      var utf8 = [];
      for (var i=0; i < str.length; i++) {
        var charcode = str.charCodeAt(i);
        if (charcode < 0x80) utf8.push(charcode);
        else if (charcode < 0x800) {
          utf8.push(0xc0 | (charcode >> 6),
              0x80 | (charcode & 0x3f));
        }
        else if (charcode < 0xd800 || charcode >= 0xe000) {
          utf8.push(0xe0 | (charcode >> 12),
              0x80 | ((charcode>>6) & 0x3f),
              0x80 | (charcode & 0x3f));
        }
        // surrogate pair
        else {
          i++;
          // UTF-16 encodes 0x10000-0x10FFFF by
          // subtracting 0x10000 and splitting the
          // 20 bits of 0x0-0xFFFFF into two halves
          charcode = 0x10000 + (((charcode & 0x3ff)<<10)
            | (str.charCodeAt(i) & 0x3ff));
          utf8.push(0xf0 | (charcode >>18),
              0x80 | ((charcode>>12) & 0x3f),
              0x80 | ((charcode>>6) & 0x3f),
              0x80 | (charcode & 0x3f));
        }
      }
      return utf8;
    }
    return toUTF8Array(s);
  };

}();

(function (factory) {
  if (typeof define === 'function' && define.amd) {
      define([], factory);
  } else if (typeof exports === 'object') {
      module.exports = factory();
  }
}(function () {
    return qrcode;
}));
/* ---- END vendored: qrcode-generator ---- */

  /* ====================================================================
   * Party - TV-side client of the Party Hub.
   * Plain ES5: no modules, no build step, no dependencies. One global.
   * ==================================================================== */

  var DEFAULT_URL = 'http://192.168.55.78:8787';
  var cfg = { url: null, lang: null };

  /* Room language (1.3.0): Party.host({lang}) > Party.configure({lang}) > TV.lang (tvkit 1.3) > 'ru'.
     The hub stores it on the room (room.lang); phones show their own text in it. */
  function validLang(l) { l = String(l || '').toLowerCase(); return l === 'en' || l === 'ru' ? l : null; }
  function curLang(o) {
    return validLang(o) || cfg.lang || (window.TV && validLang(window.TV.lang)) || 'ru';
  }
  /* TV-side texts of the library (onError messages) */
  var MSG = {
    ru: { network: 'Нет связи с хабом', closed: 'Комната закрыта', hub: 'Ошибка хаба', busy: 'Хаб перегружен',
          create: 'Не удалось создать комнату', unreachable: 'Хаб недоступен: ', room_lost: 'Комната пропала на хабе (перезапуск или простой)',
          replaced: 'Комнату ведёт другой экран', game: 'Игра', qr: 'QR-код', next_tv: 'Дальше с телефонов: {n} из {need}',
          next_tv_l: 'С телефонов: {n} из {need}', next_tv_m: 'С телефонов, нужно {need}: {list}', next_tv_o: '{n} из {need}',
          host_is: '★ Ведущий: {name}', host_off: 'нет связи', host_none: 'Ведущего нет', host_nobody: 'Без ведущего',
          host_req: '{name} просит роль ({n} из {need})', host_req_no: '{name} просит роль, {host} против ({n} из {need})',
          host_offer: 'предлагаем: {name}…', host_pick: 'Кто ведущий?', cancel: 'Отмена' },
    en: { network: 'No connection to the hub', closed: 'The room is closed', hub: 'Hub error', busy: 'The hub is busy',
          create: 'Could not create a room', unreachable: 'Hub unreachable: ', room_lost: 'The room is gone from the hub (restart or idle)',
          replaced: 'Another screen took over the room', game: 'Game', qr: 'QR code', next_tv: 'Next from phones: {n} of {need}',
          next_tv_l: 'From phones: {n} of {need}', next_tv_m: 'From phones, {need} needed: {list}', next_tv_o: '{n} of {need}',
          host_is: '★ Host: {name}', host_off: 'offline', host_none: 'No host', host_nobody: 'No host',
          host_req: '{name} asks to host ({n} of {need})', host_req_no: '{name} asks to host, {host} says no ({n} of {need})',
          host_offer: 'offered to {name}…', host_pick: 'Who is the host?', cancel: 'Cancel' }
  };
  function msgFor(lang, key) { return (MSG[lang] || MSG.ru)[key]; }
  /* a hub error message: the hub's own text is Russian, so in English the library's text wins */
  function hubMsg(lang, json, key) {
    if (lang === 'ru' && json && json.message) return json.message;
    return msgFor(lang, key);
  }

  function noop() {}

  /* the event a phone sends for its «Next» button (1.4.0): {type: 'action', value: NEXT_VALUE}, or
     NEXT_VALUE + ':' + id for one of several choices */
  var NEXT_VALUE = '_next';
  /* the host box (1.5.0): {type: 'action', value: '_host:<act>[:<arg>]'} */
  var HOST_VALUE = '_host';

  function lsGet(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }
  function lsSet(key, value) {
    try {
      if (value === null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, value);
      return true;
    } catch (e) { return false; }
  }
  function parse(text) {
    try { return JSON.parse(text); } catch (e) { return null; }
  }
  function trimUrl(u) {
    return String(u || '').replace(/^\s+|\s+$/g, '').replace(/\/+$/, '');
  }

  /* Order: Party.configure > window.PARTY_URL > localStorage.PARTY_URL >
     window.PARTY_DEFAULT_HUB (baked in by `kit/build.py --hub URL`) > the LAN default. */
  function baseUrl() {
    return trimUrl(cfg.url || window.PARTY_URL || lsGet('PARTY_URL') || window.PARTY_DEFAULT_HUB || DEFAULT_URL);
  }

  /* One XHR. cb(status, json). status 0 = the hub could not be reached. */
  function request(method, url, body, timeout, cb) {
    var x, finished = false;
    function fin(status, json) {
      if (finished) return;
      finished = true;
      cb(status, json);
    }
    try {
      x = new XMLHttpRequest();
      x.open(method, url, true);
      x.timeout = timeout;
      // text/plain keeps this a CORS "simple request": no preflight round trip
      if (body !== null && body !== undefined) x.setRequestHeader('Content-Type', 'text/plain;charset=UTF-8');
      x.onreadystatechange = function () {
        if (x.readyState !== 4) return;
        fin(x.status || 0, x.status ? parse(x.responseText) : null);
      };
      x.onerror = function () { fin(0, null); };
      x.ontimeout = function () { fin(0, null); };
      x.send(body !== null && body !== undefined ? JSON.stringify(body) : null);
    } catch (e) {
      fin(0, null);
    }
    return x;
  }

  function isArray(a) { return Object.prototype.toString.call(a) === '[object Array]'; }

  /* -------------------------------------------------------------- host */

  function host(opts, cb) {
    opts = opts || {};
    cb = cb || {};
    var base = baseUrl();
    var game = String(opts.game || 'game');
    var storeKey = 'party:host:' + game;
    var lang = curLang(opts.lang);
    function M(key) { return msgFor(lang, key); }
    var token = null, boot = null, seq = null;
    var es = null, closed = false, status = null;
    var players = {}, order = [];
    var fails = 0, downSince = 0, retryTimer = null, watchdog = null, lastMsg = 0;
    var outbox = [], sending = false;
    var readyFired = false;

    var room = {
      code: null,
      joinUrl: null,
      game: game,
      title: String(opts.title || msgFor(lang, 'game')),
      lang: lang,
      url: base,
      resumed: false,
      status: function () { return status; },
      players: function () {
        var list = [], i;
        for (i = 0; i < order.length; i++) if (players[order[i]]) list.push(players[order[i]]);
        return list;
      },
      player: function (id) { return players[id] || null; },
      send: function (target, view, done) {
        if (hostR && hostR.open) view = hostR.decorate(target, view);   // the host box rides along (1.5.0)
        if (vote) { vote.send(target, view, done); return; }   // a «Next» vote is open: its button rides along
        post('send', { to: target, view: view }, done);
      },
      update: function (target, patch, done) { post('send', { to: target, patch: patch }, done); },
      kick: function (id, done) {
        post('kick', { player: id }, function (err, res) {
          if (!err) {
            var kp = players[id];
            forget(id);
            if (kp && hostR) { kp.gone = true; kp.online = false; hostR.presence('onLeave', kp); }   // a kicked host leaves the role
          }
          if (done) done(err, res);
        });
      },
      close: function (done) {
        if (closed) { if (done) done(null); return; }
        var code = room.code, t = token;
        shutdown();
        lsSet(storeKey, null);
        if (!code) { if (done) done(null); return; }
        request('POST', base + '/api/rooms/' + code + '/close', { token: t }, 4000, function (st) {
          if (done) done(st === 200 || st === 404 ? null : { code: 'network', message: M('network') });
        });
      },
      /* Stop talking to the hub but leave the room alive (the page is going away
         and will resume it later with the stored code + token). */
      detach: function () { shutdown(); },
      /* The drawing the hub keeps for a player's draw view (since 1.2.0).
         cb(err, {sketch: {view_id, strokes, rev, points} | null, view_id, done}).
         Not queued: answers straight away, or with {code:'network'}. */
      sketch: function (id, done) {
        if (!room.code || closed) { if (done) done({ code: 'closed', message: M('closed') }); return; }
        request('GET', base + '/api/rooms/' + room.code + '/sketch?token=' + encodeURIComponent(token) +
          '&player=' + encodeURIComponent(id), null, 6000, function (st, json) {
          if (!done) return;
          if (st === 200 && json && json.ok) done(null, json);
          else done({ code: (json && json.error) || (st ? 'http_' + st : 'network'), message: hubMsg(lang, json, st ? 'hub' : 'network') });
        });
      },
      /* Keep a finished story on the hub (1.9.0; needs hub 1.5.0), so the players can open it later on their phones
         at url (the page /story/<id>). story: a JSON object, at most 24 KB (format «story 1»: README §4 «Stories»).
         opts.id: the id of a story this room kept before — it is replaced. cb(err, {id, path, url}); an older hub
         answers {code: 'not_found'}. Not queued: answers straight away, or with {code: 'network'}. */
      story: function (story, opts, done) {
        if (typeof opts === 'function') { done = opts; opts = null; }
        opts = opts || {};
        if (!room.code || closed) { if (done) done({ code: 'closed', message: M('closed') }); return; }
        var body = { token: token, story: story };
        if (opts.id) body.id = String(opts.id);
        request('POST', base + '/api/rooms/' + room.code + '/story', body, 8000, function (st, json) {
          if (!done) return;
          if (st === 200 && json && json.ok && json.id) done(null, { id: json.id, path: json.path, url: base + '/story/' + json.id });
          else done({ code: (json && json.error) || (st ? 'http_' + st : 'network'), message: hubMsg(lang, json, st ? 'hub' : 'network') });
        });
      },
      /* «Next» from the phones (1.4.0): every phone gets a «Next» button (or the TV's own choices) under what it
         shows; when a majority of the players (ceil(n/2) of those online) has pressed one, opts.onPass(id) runs.
         opts: {onPass(id, state), onChange(state), players: [ids] (default: everyone online now), key,
                text: label of the single button (default «Дальше» / “Next” in the phone's language),
                options: [{id, text}] — several choices; each player votes for one (and may change it),
                the first to reach the majority wins}.
         The same key while that vote is open -> the same vote. room.nextVote(null) closes it. */
      nextVote: function (opts) { return openVote(opts); },
      /* The TV's own buttons on the phones (1.4.0): voteButtons([btn, …], {key, players, labels, onChange}).
         One button -> one labelled «Next»; several -> a choice. The winner is clicked exactly like the remote's OK
         (btn.click()); the vote ends by itself once those buttons are gone from the screen. */
      voteButtons: function (buttons, o) {
        o = o || {};
        var list = [], k;
        for (k = 0; buttons && k < buttons.length; k++) if (buttons[k] && buttons[k].nodeType === 1) list.push(buttons[k]);
        if (!list.length) { if (vote && o.key !== undefined && vote.key === o.key) vote.close(); return null; }
        function label(b, i) {
          if (o.labels && o.labels[i]) return String(o.labels[i]);
          return String(b.textContent || '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
        }
        function alive() {
          for (var i = 0; i < list.length; i++) {
            var b = list[i];
            if (!document.documentElement.contains(b) || !b.getClientRects().length) return false;
          }
          return true;
        }
        var v = { key: o.key !== undefined ? o.key : 'btn:' + list.map(label).join('|'), players: o.players, onChange: o.onChange, alive: alive };
        if (list.length === 1) v.text = label(list[0], 0);
        else { v.options = []; for (k = 0; k < list.length; k++) v.options.push({ id: String(k), text: label(list[k], k) }); }
        v.onPass = function (id) {
          var b = list.length === 1 ? list[0] : list[parseInt(id, 10)];
          if (b && alive() && !b.hasAttribute('data-disabled')) b.click();
        };
        var api = openVote(v);
        if (vote) vote.buttons = list;
        if (!clickHook && document.addEventListener) {
          /* the remote's OK (or a click) on one of those buttons ends the vote before the game's own handler
             runs, so the views it sends next never carry the old buttons */
          clickHook = function (e) {
            var bs = vote && vote.buttons, t = e.target;
            if (!bs) return;
            for (var i = 0; i < bs.length; i++) if (bs[i] === t || (bs[i].contains && bs[i].contains(t))) { vote.close(); return; }
          };
          document.addEventListener('click', clickHook, true);
        }
        return api;
      },
      vote: function () { return vote ? vote.api : null; },
      /* The host role (1.5.0), for games where one player judges or reads out: room.hostRole(opts) -> the role
         (one per room; a second call updates its options). Picked on the TV (role.set / role.dialog) or on the
         phones («Become the host», a request the host agrees to or a majority passes, a hand-over the other
         player accepts); when the host leaves for good the role is offered to the next player. See README §3. */
      hostRole: function (opts) { return openHost(opts); }
    };

    /* ---- «Next» vote (1.4.0) ---- */
    var vote = null, voteSeq = 0, clickHook = null;
    function openVote(opts) {
      if (!opts) { if (vote) vote.close(); return null; }
      if (vote && opts.key !== undefined && opts.key !== null && vote.key === opts.key) {
        if (opts.onPass) vote.onPass = opts.onPass;
        if (opts.onChange) vote.onChange = opts.onChange;
        if (opts.alive) vote.alive = opts.alive;
        return vote.api;
      }
      if (vote) vote.close();
      vote = makeVote(opts);
      vote.start();
      return vote.api;
    }
    function makeVote(opts) {
      var V = { key: opts.key, onPass: opts.onPass, onChange: opts.onChange, alive: opts.alive, ids: [], voted: {}, since: null,
                open: true, passing: false, badgeEl: null, optEls: {}, last: '', opts: [],
                text: typeof opts.text === 'string' && opts.text ? opts.text : '',
                serial: (++voteSeq).toString(36) + Math.floor(Math.random() * 1e6).toString(36) };
      var list = opts.players, i, id;
      if (isArray(opts.options)) {
        for (i = 0; i < opts.options.length && V.opts.length < 4; i++) {
          var o = opts.options[i];
          if (o === null || o === undefined) continue;
          if (typeof o !== 'object') o = { id: String(o), text: String(o) };
          if (o.id === undefined || o.id === null) continue;
          V.opts.push({ id: String(o.id), text: String(o.text || o.id) });
        }
        if (V.opts.length === 1) { V.text = V.text || V.opts[0].text; V.single = V.opts[0].id; V.opts = []; }
      }
      if (!isArray(list)) {
        list = [];
        for (i = 0; i < order.length; i++) { id = order[i]; if (players[id] && players[id].online && !players[id].gone) list.push(id); }
      }
      for (i = 0; i < list.length; i++) {
        id = list[i] && typeof list[i] === 'object' ? list[i].id : list[i];
        if (id && players[id] && V.ids.indexOf(id) < 0) V.ids.push(id);
      }
      var multi = V.opts.length > 1;
      function live() {
        var out = [];
        for (var k = 0; k < V.ids.length; k++) { var p = players[V.ids[k]]; if (p && p.online && !p.gone) out.push(V.ids[k]); }
        return out;
      }
      V.state = function () {
        var on = live(), n = 0, counts = {}, k, best = null;
        for (k = 0; k < V.opts.length; k++) counts[V.opts[k].id] = 0;
        for (k = 0; k < on.length; k++) {
          var c = V.voted[on[k]];
          if (!c) continue;
          n++;
          if (multi) counts[c] = (counts[c] || 0) + 1;
        }
        if (multi) { for (k = 0; k < V.opts.length; k++) if (best === null || counts[V.opts[k].id] > counts[best]) best = V.opts[k].id; }
        return { open: V.open, votes: multi ? (best === null ? 0 : counts[best]) : n, voters: n, need: Party.nextNeed(on.length),
                 total: on.length, counts: counts, lead: best };
      };
      /* what a phone gets in its view */
      function nextField(st) {
        var f = { v: V.serial, votes: st.votes, need: st.need }, k;
        if (V.text) f.text = V.text;
        if (multi) {
          f.options = [];
          for (k = 0; k < V.opts.length; k++) f.options.push({ id: V.opts[k].id, text: V.opts[k].text, votes: st.counts[V.opts[k].id] || 0 });
        }
        return f;
      }
      function doneOf(pid) { var c = V.voted[pid]; return !c ? null : (multi ? c : true); }
      V.start = function () {
        var st = V.state();
        if (V.ids.length) {
          post('send', { to: V.ids.slice(0), patch: { next: nextField(st), next_done: null, repeat: true, locked: null, timer: null } }, function (err, res) {
            if (!err && res && res.at && V.since === null) V.since = res.at;
          });
        }
        V.paint(st);
      };
      /* a view sent while the vote is open: voters get it with the button(s) */
      /* opts.alive (e.g. the TV buttons are still on screen): when it says no, the vote is over */
      V.dead = function () {
        var a = true;
        if (typeof V.alive === 'function') { try { a = !!V.alive(); } catch (e) { a = false; } }
        if (!a) V.close();
        return !a;
      };
      if (typeof V.alive === 'function') V.poll = setInterval(function () { if (!V.open) clearInterval(V.poll); else V.dead(); }, 400);
      V.send = function (target, view, done) {
        if (V.dead()) { post('send', { to: target, view: view }, done); return; }
        var to = target === 'all' ? order.slice(0) : (isArray(target) ? target.slice(0) : [target]);
        var plain = [], groups = {}, keys = [], k, st = V.state();
        for (k = 0; k < to.length; k++) {
          if (V.ids.indexOf(to[k]) < 0) { plain.push(to[k]); continue; }
          var g = String(doneOf(to[k]));
          if (!groups[g]) { groups[g] = []; keys.push(g); }
          groups[g].push(to[k]);
        }
        if (!keys.length) { post('send', { to: target, view: view }, done); return; }
        var id = view.id || ('nv' + new Date().getTime().toString(36) + Math.floor(Math.random() * 1e6).toString(36));
        function copy() { var v = {}, key; for (key in view) if (Object.prototype.hasOwnProperty.call(view, key)) v[key] = view[key]; v.id = id; return v; }
        var parts = [];
        if (plain.length) parts.push({ to: plain, view: copy() });
        for (k = 0; k < keys.length; k++) {
          var v = copy(), d = doneOf(groups[keys[k]][0]);
          v.next = nextField(st); v.repeat = true;
          delete v.locked; delete v.timer;
          if (d) v.next_done = d; else delete v.next_done;
          parts.push({ to: groups[keys[k]], view: v });
        }
        var left = parts.length, got = [], firstErr = null, firstRes = null;
        for (k = 0; k < parts.length; k++) (function (part) {
          post('send', part, function (err, res) {
            if (err && !firstErr) firstErr = err;
            if (res) { firstRes = firstRes || res; if (res.delivered) got = got.concat(res.delivered); }
            if (--left === 0 && done) done(firstErr, firstErr ? undefined : { at: firstRes.at, view_id: firstRes.view_id, delivered: got });
          });
        })(parts[k]);
      };
      V.press = function (p, ev, choice) {
        if (!V.open || V.passing || V.ids.indexOf(p.id) < 0 || V.dead()) return;
        if (V.since !== null && ev && typeof ev.at === 'number' && ev.at < V.since) return;   // a replayed press of an older vote
        var c = true, k;
        if (multi) {
          c = null;
          for (k = 0; k < V.opts.length; k++) if (V.opts[k].id === choice) c = choice;
          if (c === null) return;                                                          // not one of the choices
        }
        if (V.voted[p.id] === c) return;                                                   // idempotent
        V.voted[p.id] = c;                                                                 // (a choice may be changed)
        post('send', { to: [p.id], patch: { next_done: doneOf(p.id) } });
        V.recount(true);
      };
      V.recount = function (force) {
        if (!V.open) return;
        var st = V.state(), sig = JSON.stringify([st.votes, st.need, st.counts]);
        if (force || sig !== V.last) {
          if (V.ids.length) post('send', { to: V.ids.slice(0), patch: { next: nextField(st) } });
          V.paint(st);
          if (typeof V.onChange === 'function') { try { V.onChange(st); } catch (e) { if (window.console) console.error(e); } }
        }
        if (st.need > 0 && st.votes >= st.need && !V.passing) { V.passing = true; V.fire(multi ? st.lead : (V.single || 'next')); }
      };
      /* the majority is there: run onPass (held while a tvkit dialog — the pause menu — is open) */
      V.fire = function (winner) {
        if (!V.open || V.dead()) return;
        if (window.TV && typeof window.TV.dialogOpen === 'function' && window.TV.dialogOpen()) { setTimeout(function () { V.fire(winner); }, 400); return; }
        var fn = V.onPass, st = V.state();
        V.close();
        if (typeof fn === 'function') { try { fn(winner, st); } catch (e) { if (window.console) console.error('Party nextVote onPass failed', e); } }
      };
      V.close = function () {
        if (!V.open) return;
        V.open = false;
        if (V.poll) clearInterval(V.poll);
        if (vote === V) vote = null;
        var all = [V.badgeEl], k;
        for (k in V.optEls) if (Object.prototype.hasOwnProperty.call(V.optEls, k)) all.push(V.optEls[k]);
        for (k = 0; k < all.length; k++) if (all[k] && all[k].parentNode) all[k].parentNode.removeChild(all[k]);
      };
      function fill(s, a) { return s.replace(/\{(\w+)\}/g, function (x, k) { return a[k] !== undefined ? String(a[k]) : x; }); }
      V.paint = function (st) {
        V.last = JSON.stringify([st.votes, st.need, st.counts]);
        var k, show = st.need > 0;
        if (V.badgeEl) {
          var txt;
          if (multi) {
            var parts = [];
            for (k = 0; k < V.opts.length; k++) parts.push(V.opts[k].text + ' ' + (st.counts[V.opts[k].id] || 0));
            txt = fill(M('next_tv_m'), { need: st.need, list: parts.join(' · ') });
          } else txt = fill(M(V.text ? 'next_tv_l' : 'next_tv'), { n: st.votes, need: st.need });
          V.badgeEl.textContent = txt;
          if (multi) { V.badgeEl.style.whiteSpace = 'normal'; V.badgeEl.style.maxWidth = '100%'; V.badgeEl.style.boxSizing = 'border-box'; }
          V.badgeEl.style.display = show ? '' : 'none';
        }
        for (k in V.optEls) if (Object.prototype.hasOwnProperty.call(V.optEls, k)) {
          V.optEls[k].textContent = fill(M('next_tv_o'), { n: multi ? (st.counts[k] || 0) : st.votes, need: st.need });
          V.optEls[k].style.display = show ? '' : 'none';
        }
      };
      function pill() {
        var b = document.createElement('span');
        b.className = 'party-next';
        b.style.cssText = 'display:inline-block;padding:6px 16px;border-radius:999px;background:rgba(255,255,255,.14);' +
          'color:inherit;font-size:28px;line-height:1.3;font-weight:600;white-space:nowrap;opacity:.9;vertical-align:middle';
        return b;
      }
      V.api = {
        key: V.key,
        state: function () { return V.state(); },
        close: function () { V.close(); },
        isOpen: function () { return V.open; },
        /* badge(): a small «Next from phones: 1 of 2» pill for the TV (with several choices: every choice and its
           count); badge(id): just «1 of 2» for one choice, to put beside that TV button */
        badge: function (optId) {
          if (typeof document === 'undefined') return null;
          if (optId !== undefined && optId !== null) {
            optId = String(optId);
            if (!V.optEls[optId]) { V.optEls[optId] = pill(); V.optEls[optId].className = 'party-next party-next--opt'; V.paint(V.state()); }
            return V.optEls[optId];
          }
          if (!V.badgeEl) { V.badgeEl = pill(); V.paint(V.state()); }
          return V.badgeEl;
        },
        mount: function (parent, optId) { var b = V.api.badge(optId); if (parent && b && V.open) parent.appendChild(b); return b; }
      };
      return V;
    }

    /* ---- the host role (1.5.0) ----
       One player who judges / reads out. Phones show a host box under the views sent while the role is open (the
       lobby): `host: {v, id, name, on, about, players, req?, offer?}` + `repeat: true`; a phone acts with an event
       {type: 'action', value: '_host:<act>[:<arg>]'} that never reaches onEvent:
         claim          no host -> I am the host now; a host -> a request (the host agrees, or a majority of the
                        others online — ceil(n/2) of everyone online but the one asking — passes it)
         yes:<by>       agree to <by>'s request (from the host: hand over at once)
         keep:<by>      the host says no (shown to everyone; the others can still pass it)
         cancel         withdraw my request / my offer
         give:<id>      the host hands over: <id> is asked and becomes the host when they accept
         accept|decline answer to an offer
         drop           the host steps down (no host: the TV / remote does the job)
       The host leaving for good (Leave, kicked) while the role is open offers it to the next player in join order;
       while it is closed (a game is on) the role is simply empty (onChange(null, 'left')). */
    var hostR = null;
    function openHost(opts) {
      opts = opts || {};
      if (hostR) { hostR.config(opts); return hostR.api; }
      hostR = makeHost(opts);
      return hostR.api;
    }
    function makeHost(opts) {
      var H = { id: null, open: false, req: null, offer: null, declined: {}, about: '', none: '', onChange: null, onState: null,
                rev: 0, sent: '', since: null, badges: [], checked: false };
      H.config = function (o) {
        if (o.about !== undefined) H.about = String(o.about || '');
        if (o.none !== undefined) H.none = String(o.none || '');
        if (typeof o.onChange === 'function') H.onChange = o.onChange;
        if (typeof o.onState === 'function') H.onState = o.onState;
        H.paint();
        if (H.open) H.push();
      };
      function nameOf(id) { var p = players[id]; return p ? p.name : ''; }
      function isOn(id) { var p = id && players[id]; return !!(p && p.online && !p.gone); }
      function here(id) { var p = id && players[id]; return !!(p && !p.gone); }
      function alive() { var out = []; for (var i = 0; i < order.length; i++) if (here(order[i])) out.push(order[i]); return out; }
      /* who decides a request: everyone online except the one asking (the host's «yes» hands over at once) */
      function voters() {
        var out = [], l = alive();
        for (var i = 0; i < l.length; i++) if (isOn(l[i]) && (!H.req || l[i] !== H.req.by) && l[i] !== H.id) out.push(l[i]);
        return out;
      }
      function reqState() {
        if (!H.req) return null;
        var v = voters(), n = 0, yes = [], i;
        for (i = 0; i < v.length; i++) if (H.req.yes[v[i]]) { n++; yes.push(v[i]); }
        /* the host counts towards the majority (as a «no» until they agree) when online */
        var total = v.length + (isOn(H.id) ? 1 : 0);
        return { by: H.req.by, name: nameOf(H.req.by), votes: n, need: Party.nextNeed(total), voters: total, yes: yes, no: !!H.req.no };
      }
      H.state = function () {
        var o = H.offer;
        return { open: H.open, host: H.id, name: H.id ? nameOf(H.id) : null, online: isOn(H.id), req: reqState(),
                 offer: o ? { to: o.to, name: nameOf(o.to), from: o.from, left: o.left || null } : null };
      };
      function field() {
        var st = H.state(), f = { v: (H.serial + '.' + H.rev), id: H.id, name: st.name, on: st.online, players: [] }, l = alive(), i;
        if (H.about) f.about = H.about;
        for (i = 0; i < l.length; i++) f.players.push({ id: l[i], name: nameOf(l[i]) });
        if (st.req) f.req = { by: st.req.by, name: st.req.name, votes: st.req.votes, need: st.req.need, yes: st.req.yes, no: st.req.no };
        if (st.offer) f.offer = { to: st.offer.to, name: st.offer.name, from: st.offer.from, left: st.offer.left };
        return f;
      }
      H.serial = (++voteSeq).toString(36) + Math.floor(Math.random() * 1e6).toString(36);
      /* a view sent to the players while the role is open carries the box */
      H.decorate = function (target, view) {
        if (!H.open || !view || typeof view !== 'object') return view;
        var v = {}, k;
        for (k in view) if (Object.prototype.hasOwnProperty.call(view, k)) v[k] = view[k];
        v.host = field(); v.repeat = true;
        return v;
      };
      H.push = function (force) {
        if (!H.open) return;
        var f = field(), sig = JSON.stringify([f.id, f.name, f.on, f.about, f.players, f.req || null, f.offer || null]);
        if (!force && sig === H.sent) return;
        H.sent = sig;
        H.rev++;
        f.v = H.serial + '.' + H.rev;
        var ids = alive();
        if (ids.length) post('send', { to: ids, patch: { host: f, repeat: true } }, function (err, res) {
          if (!err && res && res.at && H.since === null) H.since = res.at;
        });
      };
      H.changed = function (how, prev) {
        H.push();
        H.paint();
        if (how && prev !== H.id && H.onChange) { try { H.onChange(H.id, how); } catch (e) { if (window.console) console.error('Party hostRole onChange failed', e); } }
        if (H.onState) { try { H.onState(H.state()); } catch (e2) { if (window.console) console.error(e2); } }
      };
      function take(id, how) {
        var prev = H.id;
        H.id = id || null; H.req = null; H.offer = null; H.declined = {};
        H.changed(how, prev);
      }
      /* the host left: offer the role to the next player (join order) who has not said no */
      function offerNext(left) {
        var l = alive(), i;
        for (i = 0; i < l.length; i++) if (isOn(l[i]) && !H.declined[l[i]] && l[i] !== H.id) { H.offer = { to: l[i], from: 'left', left: left || null }; return; }
        for (i = 0; i < l.length; i++) if (!H.declined[l[i]] && l[i] !== H.id) { H.offer = { to: l[i], from: 'left', left: left || null }; return; }
        H.offer = null;
      }
      function check() {
        if (!H.req) return false;
        if (!here(H.req.by)) { H.req = null; return false; }
        if (!here(H.id)) { take(H.req.by, 'claim'); return true; }
        var st = reqState();
        if ((st.voters === 0 && !isOn(H.id)) || (st.need > 0 && st.votes >= st.need)) { take(H.req.by, 'vote'); return true; }
        return false;
      }
      H.set = function (id, how) {
        if (id && !here(id)) id = null;
        take(id, how || 'tv');
      };
      H.press = function (p, ev, value) {
        if (!H.open || !p || p.gone) return;
        if (H.since !== null && ev && typeof ev.at === 'number' && ev.at < H.since) return;   // replayed from an older lobby
        var parts = value.split(':'), act = parts[1] || '', arg = parts[2] || '', me = p.id;
        if (act === 'claim') {
          if (!here(H.id)) { take(me, 'claim'); return; }
          if (H.id === me) return;
          if (H.offer && H.offer.to === me) { take(me, 'offer'); return; }
          if (H.req && H.req.by !== me) { H.req.yes[me] = true; if (!check()) H.changed(); return; }
          if (!H.req) H.req = { by: me, yes: {}, no: false };
          if (!check()) H.changed();
        } else if (act === 'yes') {
          if (!H.req || H.req.by !== arg || me === arg) return;
          if (me === H.id) { take(arg, 'agree'); return; }
          H.req.yes[me] = true;
          if (!check()) H.changed();
        } else if (act === 'keep') {
          if (me === H.id && H.req && H.req.by === arg) { H.req.no = true; H.changed(); }
        } else if (act === 'cancel') {
          if (H.req && H.req.by === me) { H.req = null; H.changed(); }
          else if (H.offer && H.offer.from === 'host' && H.id === me) { H.offer = null; H.changed(); }
        } else if (act === 'give') {
          if (me !== H.id || !arg || arg === me || !here(arg)) return;
          if (H.req && H.req.by === arg) { take(arg, 'agree'); return; }
          H.offer = { to: arg, from: 'host' };
          H.changed();
        } else if (act === 'accept') {
          if (H.offer && H.offer.to === me) take(me, 'offer');
        } else if (act === 'decline') {
          if (!H.offer || H.offer.to !== me) return;
          H.declined[me] = true;
          if (H.offer.from === 'left' && !here(H.id)) offerNext(H.offer.left); else H.offer = null;
          H.changed();
        } else if (act === 'drop') {
          if (me === H.id) { var prev = H.id; H.id = null; H.req = null; H.offer = null; H.changed('drop', prev); }
        }
      };
      /* players coming and going */
      H.presence = function (name, p) {
        var prev = H.id;
        if (name === 'onPlayers') {
          H.checked = true;
          if (H.id && !here(H.id)) { H.id = null; H.req = null; H.offer = null; if (H.open) offerNext(null); H.changed('left', prev); return; }
        }
        if (p && p.gone) {
          if (H.req) { delete H.req.yes[p.id]; if (H.req.by === p.id) H.req = null; }
          if (p.id === H.id) {
            H.id = null; H.req = null; H.declined = {};
            if (H.open) offerNext(p.name); else H.offer = null;
            H.changed('left', prev);
            return;
          }
          if (H.offer && H.offer.to === p.id) {
            H.declined[p.id] = true;
            if (H.offer.from === 'left') offerNext(H.offer.left); else H.offer = null;
          }
        }
        if (!check()) H.changed();
      };
      H.setOpen = function (on) {
        on = !!on;
        if (H.open === on) return;
        H.open = on;
        if (on) { H.since = null; H.sent = ''; H.push(true); }
        else {
          H.req = null; H.offer = null; H.declined = {};
          var ids = alive();
          if (ids.length) post('send', { to: ids, patch: { host: null } });
        }
        H.paint();
      };
      function fill(s, a) { return s.replace(/\{(\w+)\}/g, function (x, k) { return a[k] !== undefined ? String(a[k]) : x; }); }
      H.text = function () {
        var st = H.state(), t;
        if (st.host) t = fill(M('host_is'), { name: st.name }) + (st.online ? '' : ' · ' + M('host_off'));
        else t = H.none || M('host_none');
        if (H.open && st.req) t += ' · ' + fill(M(st.req.no ? 'host_req_no' : 'host_req'), { name: st.req.name, n: st.req.votes, need: st.req.need, host: st.name || '' });
        else if (H.open && st.offer) t += ' · ' + fill(M('host_offer'), { name: st.offer.name });
        return t;
      };
      H.paint = function () {
        var keep = [], t = H.text(), on = !!H.id;
        for (var i = 0; i < H.badges.length; i++) {
          var b = H.badges[i];
          if (b.parentNode === null && b._partyShown) continue;     // thrown away with its screen
          if (b.parentNode) b._partyShown = true;
          b.textContent = t;
          b.className = ((' ' + b.className + ' ').replace(/ (party-host|is-on|is-none)(?= )/g, ' ') + ' party-host ' + (on ? 'is-on' : 'is-none')).replace(/\s+/g, ' ').replace(/^ | $/g, '');
          keep.push(b);
        }
        H.badges = keep;
      };
      H.dialog = function (o) {
        o = o || {};
        var TVk = window.TV;
        if (!TVk || typeof TVk.dialog !== 'function') return null;
        var l = alive(), buttons = [], i;
        if (o.exclude) l = l.filter ? l.filter(function (id) { return o.exclude.indexOf(id) < 0; }) : l;
        for (i = 0; i < l.length; i++) (function (id) {
          buttons.push({ label: (id === H.id ? '★ ' : '') + nameOf(id) + (isOn(id) ? '' : ' · ' + M('host_off')), primary: id === H.id,
                         onPick: function () { H.set(id, 'tv'); if (o.onPick) o.onPick(id); } });
        })(l[i]);
        buttons.push({ label: o.noneLabel || M('host_nobody'), primary: !H.id, onPick: function () { H.set(null, 'tv'); if (o.onPick) o.onPick(null); } });
        buttons.push({ label: M('cancel') });
        return TVk.dialog({ title: o.title || M('host_pick'), text: o.text !== undefined ? o.text : H.about, buttons: buttons, column: true, onClose: o.onClose });
      };
      H.api = {
        id: function () { return H.id; },
        get: function () { return H.id; },
        name: function () { return H.id ? nameOf(H.id) : null; },
        online: function () { return isOn(H.id); },
        set: function (id) { H.set(id, 'tv'); },
        open: function () { H.setOpen(true); return H.api; },
        close: function () { H.setOpen(false); return H.api; },
        isOpen: function () { return H.open; },
        state: function () { return H.state(); },
        text: function () { return H.text(); },
        badge: function () {
          if (typeof document === 'undefined') return null;
          var b = document.createElement('span');
          b.style.cssText = 'display:inline-block;padding:6px 18px;border-radius:999px;background:rgba(255,204,51,.16);color:inherit;' +
            'font-size:28px;line-height:1.3;font-weight:700;vertical-align:middle;max-width:100%;box-sizing:border-box';
          H.badges.push(b);
          H.paint();
          return b;
        },
        dialog: function (o) { return H.dialog(o); }
      };
      if (opts.host) H.id = String(opts.host);          // checked against the room's players once they are known
      H.config(opts);
      if (opts.open) H.setOpen(true);
      return H;
    }

    function call(name, a, b) {
      if (typeof cb[name] === 'function') {
        try { cb[name](a, b); } catch (e) {
          if (window.console && console.error) console.error('Party callback ' + name + ' failed', e);
        }
      }
      // players coming and going change the majority of an open «Next» vote
      if (vote && (name === 'onLeave' || name === 'onJoin' || name === 'onRejoin' || name === 'onPlayers')) vote.recount(false);
      if (hostR && (name === 'onLeave' || name === 'onJoin' || name === 'onRejoin' || name === 'onPlayers')) hostR.presence(name, name === 'onPlayers' ? null : a);
    }
    function setStatus(s) {
      if (status === s) return;
      status = s;
      call('onStatus', s);
    }
    function fail(code, message) { call('onError', { code: code, message: message }); }

    function shutdown() {
      closed = true;
      clearTimeout(retryTimer);
      clearInterval(watchdog);
      stopStream();
      outbox = [];
    }
    function stopStream() {
      if (!es) return;
      try { es.onmessage = null; es.onerror = null; es.close(); } catch (e) {}
      es = null;
    }
    function forget(id) {
      var i;
      if (!players[id]) return;
      delete players[id];
      for (i = order.length - 1; i >= 0; i--) if (order[i] === id) order.splice(i, 1);
    }

    /* ---- outgoing: strictly ordered, retried until the hub takes it ---- */

    function post(action, body, done) {
      if (closed) { if (done) done({ code: 'closed', message: M('closed') }); return; }
      outbox.push({ action: action, body: body, done: done, tries: 0 });
      flush();
    }
    function flush() {
      if (sending || closed || !outbox.length || !room.code) return;
      var item = outbox[0], code = room.code;
      sending = true;
      item.body.token = token;
      request('POST', base + '/api/rooms/' + code + '/' + item.action, item.body, 6000, function (st, json) {
        sending = false;
        if (closed) return;
        if (code !== room.code) { flush(); return; }          // the room was recreated meanwhile
        if (st === 0 || st >= 500) {                          // hub unreachable: keep the order, retry
          item.tries++;
          setTimeout(flush, Math.min(3000, 300 * item.tries));
          return;
        }
        outbox.shift();
        if (st === 200 && json && json.ok) {
          if (item.done) item.done(null, json);
        } else {
          var err = { code: (json && json.error) || 'http_' + st, message: hubMsg(lang, json, 'hub') };
          if (item.done) item.done(err); else if (st !== 410) fail(err.code, err.message);
          if (st === 404) roomLost();
        }
        flush();
      });
    }

    /* ---- room lifecycle ---- */

    function begin() {
      var saved = opts.resume === false ? null : parse(lsGet(storeKey) || 'null');
      if (saved && saved.code && saved.token && saved.url === base) {
        request('GET', base + '/api/rooms/' + saved.code + '/host?token=' + encodeURIComponent(saved.token) + '&lang=' + lang, null, 4000,
          function (st, json) {
            if (closed) return;
            if (st === 200 && json && json.ok) {
              room.resumed = true;
              adopt(saved.code, saved.token, json);
            } else if (st === 0) {
              hubDown(begin);
            } else {
              lsSet(storeKey, null);
              create();
            }
          });
      } else {
        create();
      }
    }

    function create() {
      request('POST', base + '/api/rooms', { game: game, title: room.title, lang: lang }, 5000, function (st, json) {
        if (closed) return;
        if (st === 200 && json && json.ok) {
          room.resumed = false;
          adopt(json.code, json.token, json);
        } else if (st === 0 || st >= 500) {
          if (st >= 500) fail((json && json.error) || 'busy', hubMsg(lang, json, 'busy'));
          hubDown(create);
        } else {
          fail((json && json.error) || 'http_' + st, hubMsg(lang, json, 'create'));
        }
      });
    }

    function adopt(code, tok, json) {
      token = tok;
      boot = null; seq = null;
      players = {}; order = [];
      room.code = code;
      room.joinUrl = base + '/?r=' + code + '&l=' + lang;
      if (json.room && json.room.title) room.title = json.room.title;
      /* the hub's word on the room language (a 1.2 hub has none: then it is ours) */
      room.lang = (json.room && validLang(json.room.lang)) || lang;
      lsSet(storeKey, JSON.stringify({ code: code, token: tok, url: base, at: new Date().getTime() }));
      fails = 0; downSince = 0;
      readyFired = false;
      connect();
      flush();
    }

    function hubDown(retry) {
      if (closed) return;
      fails++;
      if (!downSince) downSince = new Date().getTime();
      if (fails === 1 && !readyFired && status === null) fail('unreachable', M('unreachable') + base);
      setStatus(fails >= 4 || new Date().getTime() - downSince > 10000 ? 'offline' : 'reconnecting');
      clearTimeout(retryTimer);
      retryTimer = setTimeout(retry, Math.min(5000, 400 * Math.pow(2, Math.min(fails - 1, 4))));
    }

    function roomLost() {
      if (closed) return;
      stopStream();
      clearTimeout(retryTimer);
      lsSet(storeKey, null);
      var list = room.players(), i;
      players = {}; order = [];
      outbox = [];
      for (i = 0; i < list.length; i++) { list[i].online = false; call('onLeave', list[i]); }
      room.code = null; room.joinUrl = null;
      fail('room_lost', M('room_lost'));
      if (opts.recreate === false) { setStatus('offline'); return; }
      create();
    }

    /* ---- incoming stream ---- */

    function connect() {
      if (closed || !room.code) return;
      stopStream();
      clearTimeout(retryTimer);
      var url = base + '/api/rooms/' + room.code + '/host/stream?token=' + encodeURIComponent(token) + '&lang=' + lang;
      if (seq !== null && boot) url += '&since=' + seq + '&boot=' + encodeURIComponent(boot);
      var mine;
      try { mine = new window.EventSource(url); } catch (e) { hubDown(recheck); return; }
      es = mine;
      lastMsg = new Date().getTime();
      mine.onmessage = function (m) {
        if (es !== mine) return;
        var msg = parse(m.data);
        if (msg) onMessage(msg);
      };
      mine.onerror = function () {
        if (es !== mine) return;
        stopStream();
        hubDown(recheck);
      };
      clearInterval(watchdog);
      watchdog = setInterval(function () {
        // the hub pings every 10 s; 25 s of silence means the stream is dead
        if (es && new Date().getTime() - lastMsg > 25000) { stopStream(); hubDown(recheck); }
      }, 3000);
    }

    /* EventSource cannot tell "hub is down" from "room is gone", so ask first. */
    function recheck() {
      if (closed || !room.code) return;
      request('GET', base + '/api/rooms/' + room.code + '/host?token=' + encodeURIComponent(token), null, 4000,
        function (st) {
          if (closed) return;
          if (st === 200) connect();
          else if (st === 404 || st === 403) roomLost();
          else hubDown(recheck);
        });
    }

    function copyPlayer(src) {
      var p = players[src.id];
      if (!p) { p = players[src.id] = { id: src.id }; order.push(src.id); }
      p.name = src.name;
      p.online = !!src.online;
      return p;
    }

    function onMessage(msg) {
      var p, i, list, seen, was, id;
      lastMsg = new Date().getTime();
      if (msg.t === 'hello') {
        // first connect: start from "now"; hub restarted: its numbering began again and
        // it replays everything it has logged since, so accept from zero
        if (boot === null) seq = msg.seq; else if (boot !== msg.boot) seq = 0;
        boot = msg.boot;
        if (msg.room && validLang(msg.room.lang)) room.lang = msg.room.lang;
        fails = 0; downSince = 0;
        if (!readyFired) {
          readyFired = true;
          call('onReady', { code: room.code, joinUrl: room.joinUrl, resumed: room.resumed, title: room.title, lang: lang });
        }
        list = msg.players || [];
        seen = {};
        for (i = 0; i < list.length; i++) {
          seen[list[i].id] = true;
          was = players[list[i].id] ? players[list[i].id].online : null;
          p = copyPlayer(list[i]);
          if (was === null) call('onJoin', p);
          else if (was && !p.online) call('onLeave', p);
          else if (!was && p.online) call('onRejoin', p);
        }
        for (i = order.length - 1; i >= 0; i--) {
          id = order[i];
          if (!seen[id]) { p = players[id]; forget(id); p.online = false; p.gone = true; call('onLeave', p); }
        }
        setStatus('connected');
        call('onPlayers', room.players());
        flush();
      } else if (msg.t === 'join') {
        was = !!players[msg.player.id];
        p = copyPlayer(msg.player);
        call(was ? 'onRejoin' : 'onJoin', p);
      } else if (msg.t === 'rejoin') {
        was = !!players[msg.player.id];
        p = copyPlayer(msg.player);
        call(was ? 'onRejoin' : 'onJoin', p);
      } else if (msg.t === 'leave') {
        p = players[msg.player.id];
        if (!p) return;
        p.online = false;
        if (msg.gone) { p.gone = true; forget(p.id); }
        call('onLeave', p);
      } else if (msg.t === 'event') {
        if (seq !== null && msg.seq <= seq) return;   // already delivered before a reconnect
        seq = msg.seq;
        p = players[msg.event.player];
        if (p && msg.event.type === 'action' && typeof msg.event.value === 'string' &&
            (msg.event.value === NEXT_VALUE || msg.event.value.indexOf(NEXT_VALUE + ':') === 0)) {   // «Next» from a phone (1.4.0)
          if (vote) vote.press(p, msg.event, msg.event.value.slice(NEXT_VALUE.length + 1));
          return;
        }
        if (p && msg.event.type === 'action' && typeof msg.event.value === 'string' && msg.event.value.indexOf(HOST_VALUE + ':') === 0) {
          if (hostR) hostR.press(p, msg.event, msg.event.value);          // the host box on a phone (1.5.0)
          return;
        }
        if (p) call('onEvent', p, msg.event);
      } else if (msg.t === 'draw') {
        // live strokes from a draw view: not numbered, not replayed (see room.sketch)
        p = players[msg.event.player];
        if (p) call(typeof cb.onDraw === 'function' ? 'onDraw' : 'onEvent', p, msg.event);
      } else if (msg.t === 'aim') {
        // a crosshair position from an aim view (1.8.0): not numbered, not replayed, only the latest one matters
        p = players[msg.event.player];
        if (p) call(typeof cb.onAim === 'function' ? 'onAim' : 'onEvent', p, msg.event);
      } else if (msg.t === 'replaced') {
        // the same room was opened by another host page; this one steps aside
        shutdown();
        setStatus('offline');
        fail('replaced', M('replaced'));
      } else if (msg.t === 'closed') {
        if (msg.reason === 'expired') roomLost();
        else { shutdown(); setStatus('offline'); }
      }
    }

    begin();
    return room;
  }

  /* --------------------------------------------------------------- ink */

  /* Drawings made with the phone's "draw" view. A drawing is a list of strokes
     {id, c, w, p}: c = '#rrggbb' or 'E' (eraser: paint with the paper colour),
     w = width and p = points, both in units of 1/1000 of the canvas width;
     each coordinate is two base64url digits (0..1023). */
  var INK_ABC = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
  var INK_VAL = {};
  (function () { for (var i = 0; i < INK_ABC.length; i++) INK_VAL[INK_ABC.charAt(i)] = i; })();

  var ink = {
    /* 'AbCd…' -> [x0, y0, x1, y1, …] */
    decode: function (p) {
      var out = [], i, s = String(p || '');
      for (i = 0; i + 1 < s.length; i += 2) out.push((INK_VAL[s.charAt(i)] || 0) * 64 + (INK_VAL[s.charAt(i + 1)] || 0));
      if (out.length % 2) out.pop();
      return out;
    },
    /* [x0, y0, …] -> 'AbCd…' (values clamped to 0..1023) */
    encode: function (nums) {
      var out = '', i, v;
      for (i = 0; i < nums.length; i++) {
        v = Math.max(0, Math.min(1023, Math.round(nums[i]) || 0));
        out += INK_ABC.charAt(v >> 6) + INK_ABC.charAt(v & 63);
      }
      return out;
    },
    /* Apply the ops of one draw event to a stroke list (in place). Returns the
       list of stroke ids touched, so a renderer can update only those. */
    apply: function (strokes, ops) {
      var touched = [], i, j, op;
      for (i = 0; i < (ops || []).length; i++) {
        op = ops[i];
        if (!isArray(op)) continue;
        if (op[0] === 'n') { strokes.push({ id: op[1], c: op[2], w: op[3], p: op[4] || '' }); touched.push(op[1]); }
        else if (op[0] === 'a') {
          for (j = strokes.length - 1; j >= 0; j--) if (strokes[j].id === op[1]) { strokes[j].p += op[2] || ''; break; }
          touched.push(op[1]);
        } else if (op[0] === 'u') {
          for (j = strokes.length - 1; j >= 0; j--) if (strokes[j].id === op[1]) strokes.splice(j, 1);
          touched.push(op[1]);
        } else if (op[0] === 'x') { strokes.length = 0; touched.push('*'); }
      }
      return touched;
    },
    /* SVG path data of one stroke ('M x y L x y …'); a single point becomes a dot
       (draw it with stroke-linecap="round"). */
    path: function (p) {
      var n = ink.decode(p), d = '', i;
      if (n.length < 2) return '';
      d = 'M' + n[0] + ' ' + n[1];
      if (n.length === 2) return d + 'l0 0.01';
      for (i = 2; i + 1 < n.length; i += 2) d += 'L' + n[i] + ' ' + n[i + 1];
      return d;
    },
    /* A whole drawing as an <svg> element (viewBox 1000 wide). opts: paper
       (eraser colour, also the background unless background === false), aspect
       (width / height, default 1). */
    svg: function (strokes, opts) {
      opts = opts || {};
      var NS = 'http://www.w3.org/2000/svg', aspect = Math.max(1, Math.min(2, +opts.aspect || 1));
      var paper = opts.paper || '#ffffff', h = Math.round(1000 / aspect), i, el, st;
      var svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('viewBox', '0 0 1000 ' + h);
      svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
      if (opts.background !== false) {
        el = document.createElementNS(NS, 'rect');
        el.setAttribute('width', '1000'); el.setAttribute('height', String(h)); el.setAttribute('fill', paper);
        svg.appendChild(el);
      }
      for (i = 0; i < (strokes || []).length; i++) {
        st = strokes[i];
        el = document.createElementNS(NS, 'path');
        el.setAttribute('d', ink.path(st.p));
        el.setAttribute('fill', 'none');
        el.setAttribute('stroke', st.c === 'E' ? paper : st.c);
        el.setAttribute('stroke-width', String(st.w));
        el.setAttribute('stroke-linecap', 'round');
        el.setAttribute('stroke-linejoin', 'round');
        svg.appendChild(el);
      }
      return svg;
    }
  };

  /* ---------------------------------------------------------------- qr */

  /* Returns an <svg> element with a QR code. Generated locally, no network. */
  function qr(text, sizePx, opts) {
    opts = opts || {};
    var NS = 'http://www.w3.org/2000/svg';
    var margin = typeof opts.margin === 'number' ? opts.margin : 4;
    var code = qrcode(0, opts.ecc || 'M');
    code.addData(String(text), 'Byte');
    code.make();
    var n = code.getModuleCount(), total = n + margin * 2;
    var d = '', r, c, run;
    for (r = 0; r < n; r++) {
      run = 0;
      for (c = 0; c <= n; c++) {
        if (c < n && code.isDark(r, c)) { run++; continue; }
        if (run) d += 'M' + (c - run + margin) + ' ' + (r + margin) + 'h' + run + 'v1h-' + run + 'z';
        run = 0;
      }
    }
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + total + ' ' + total);
    svg.setAttribute('width', String(sizePx || 256));
    svg.setAttribute('height', String(sizePx || 256));
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', msgFor(curLang(), 'qr'));
    var bg = document.createElementNS(NS, 'rect');
    bg.setAttribute('width', String(total));
    bg.setAttribute('height', String(total));
    bg.setAttribute('fill', opts.light || '#ffffff');
    var path = document.createElementNS(NS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', opts.dark || '#000000');
    svg.appendChild(bg);
    svg.appendChild(path);
    return svg;
  }

  /* --------------------------------------------------------- available */

  function available(cb, timeoutMs) {
    request('GET', baseUrl() + '/health', null, timeoutMs || 2500, function (st, json) {
      var ok = st === 200 && !!json && json.ok === true && json.name === 'party-hub';
      if (cb) cb(ok, ok ? json : null);
    });
  }

  /* -------------------------------------------------------------- pack */

  var PACK_CACHE_LIMIT = 1500000;      // characters; localStorage is ~5 MB of UTF-16

  function packUsable(data, opts) {
    if (data === null || data === undefined) return false;
    if (opts && opts.version !== undefined) return !!data && data.version === opts.version;
    return true;
  }

  /* Party.pack(name, fallbackData, cb [, opts])
     cb(data, source) is called exactly once; source is 'hub' | 'cache' | 'bundled'. */
  function pack(name, fallbackData, cb, opts) {
    opts = opts || {};
    var key = 'party:pack:' + name;
    var answered = false, finished = false;
    var wait = typeof opts.timeout === 'number' ? opts.timeout : 2500;

    function answer(data, source) {
      if (answered) return;
      answered = true;
      try { cb(data, source); } catch (e) {
        if (window.console && console.error) console.error('Party.pack callback failed', e);
      }
    }
    function fromCache() {
      var raw = lsGet(key), box = raw ? parse(raw) : null;
      if (box && packUsable(box.data, opts)) return answer(box.data, 'cache');
      answer(fallbackData, 'bundled');
    }
    function remember(text) {
      if (opts.cache === false) return;
      var box = '{"at":' + new Date().getTime() + ',"data":' + text + '}';
      if (box.length > PACK_CACHE_LIMIT) { lsSet(key, null); return; }   // too big: do not keep a stale copy either
      lsSet(key, box);                                                    // lsSet swallows quota errors
    }

    var timer = setTimeout(fromCache, wait);
    var x;
    function fin(ok, text) {
      if (finished) return;
      finished = true;
      var data = ok ? parse(text) : null;
      if (ok && packUsable(data, opts)) {
        remember(text);              // also when the answer came too late: next start gets it
        clearTimeout(timer);
        answer(data, 'hub');
      } else {
        clearTimeout(timer);
        fromCache();
      }
    }
    try {
      x = new XMLHttpRequest();
      x.open('GET', baseUrl() + '/packs/' + encodeURIComponent(name) + '.json', true);
      x.timeout = Math.max(wait, 20000);   // keep waiting in the background to refresh the cache
      x.onreadystatechange = function () {
        if (x.readyState === 4) fin(x.status === 200, x.responseText);
      };
      x.onerror = function () { fin(false); };
      x.ontimeout = function () { fin(false); };
      x.send(null);
    } catch (e) {
      fin(false);
    }
  }

  window.Party = {
    version: '1.9.0',
    /* «Next» vote (1.4.0): how many of n players must press «Next» — ceil(n / 2): 1→1, 2→1, 3→2, 4→2, 5→3 */
    nextNeed: function (n) { n = Math.max(0, Math.floor(Number(n) || 0)); return n ? Math.ceil(n / 2) : 0; },
    /* Colours of choice buttons on the phone, so the TV can paint the same ones. */
    colors: {
      red: '#e5484d', blue: '#3b82f6', green: '#1fa85c', yellow: '#f6b90b',
      purple: '#8b5cf6', orange: '#f97316', pink: '#ec4899', teal: '#12a594', gray: '#3a4066'
    },
    configure: function (o) {
      o = o || {};
      if (o.url) {
        cfg.url = trimUrl(o.url);
        if (o.remember) lsSet('PARTY_URL', cfg.url);
      }
      /* room language for Party.host: 'en' | 'ru' (default: TV.lang of tvkit 1.3, else 'ru') */
      if (o.lang !== undefined) cfg.lang = validLang(o.lang);
      /* 'ws' | 'sse' | 'auto': read by cloud/client/party-ws.js when it is included */
      if (o.transport) window.PARTY_TRANSPORT = String(o.transport);
      return window.Party;
    },
    url: baseUrl,
    /* the language a new room would get now: 'en' | 'ru' */
    lang: function () { return curLang(); },
    /* 'ws' when the cloud WebSocket shim carries the room, else 'sse' (for a hub-status line) */
    transport: function () {
      var w = window.__partyWs;
      return w && w.sockets() > 0 ? 'ws' : 'sse';
    },
    host: host,
    qr: qr,
    available: available,
    pack: pack,
    ink: ink
  };
})();

// تولید آیکون های PWA (بدون هیچ وابستگی خارجی)
// اجرا: node tools/generate-icons.js
var zlib = require('zlib');
var fs = require('fs');
var path = require('path');

var crcTable = null;
function crc32(buf) {
  if (!crcTable) {
    crcTable = new Int32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) {
        c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      }
      crcTable[n] = c;
    }
  }
  var c = 0xFFFFFFFF;
  for (var i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  }
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function chunk(type, data) {
  var len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  var typeBuf = Buffer.from(type, 'ascii');
  var crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePNG(width, height, rgba) {
  var sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  var ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  var stride = width * 4 + 1;
  var raw = Buffer.alloc(stride * height);
  for (var y = 0; y < height; y++) {
    raw[y * stride] = 0;
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }
  var idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

function setPx(px, W, H, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  var i = (y * W + x) * 4;
  px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = a;
}

function insideRoundedRect(x, y, x0, y0, x1, y1, r) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  var cx = Math.min(Math.max(x, x0 + r), x1 - r);
  var cy = Math.min(Math.max(y, y0 + r), y1 - r);
  var dx = x - cx, dy = y - cy;
  return dx * dx + dy * dy <= r * r;
}

function fillRoundedRect(px, W, H, x0, y0, x1, y1, r, color) {
  var xs = Math.max(0, Math.floor(x0)), xe = Math.min(W - 1, Math.ceil(x1));
  var ys = Math.max(0, Math.floor(y0)), ye = Math.min(H - 1, Math.ceil(y1));
  for (var y = ys; y <= ye; y++) {
    for (var x = xs; x <= xe; x++) {
      if (insideRoundedRect(x + 0.5, y + 0.5, x0, y0, x1, y1, r)) {
        setPx(px, W, H, x, y, color[0], color[1], color[2], color[3]);
      }
    }
  }
}

function distToSegment(px, py, ax, ay, bx, by) {
  var dx = bx - ax, dy = by - ay;
  var len2 = dx * dx + dy * dy;
  var t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  var cx = ax + t * dx, cy = ay + t * dy;
  var ex = px - cx, ey = py - cy;
  return Math.sqrt(ex * ex + ey * ey);
}

function strokeLine(px, W, H, ax, ay, bx, by, r, color) {
  var x0 = Math.max(0, Math.floor(Math.min(ax, bx) - r));
  var x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx) + r));
  var y0 = Math.max(0, Math.floor(Math.min(ay, by) - r));
  var y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by) + r));
  for (var y = y0; y <= y1; y++) {
    for (var x = x0; x <= x1; x++) {
      if (distToSegment(x + 0.5, y + 0.5, ax, ay, bx, by) <= r) {
        setPx(px, W, H, x, y, color[0], color[1], color[2], color[3]);
      }
    }
  }
}

function downsample(src, sw, sh, dw, dh) {
  var S = sw / dw;
  var out = new Uint8Array(dw * dh * 4);
  var cnt = S * S;
  for (var y = 0; y < dh; y++) {
    for (var x = 0; x < dw; x++) {
      var r = 0, g = 0, b = 0, a = 0;
      for (var sy = 0; sy < S; sy++) {
        for (var sx = 0; sx < S; sx++) {
          var si = ((y * S + sy) * sw + (x * S + sx)) * 4;
          r += src[si]; g += src[si + 1]; b += src[si + 2]; a += src[si + 3];
        }
      }
      var di = (y * dw + x) * 4;
      out[di] = Math.round(r / cnt);
      out[di + 1] = Math.round(g / cnt);
      out[di + 2] = Math.round(b / cnt);
      out[di + 3] = Math.round(a / cnt);
    }
  }
  return out;
}

function drawIcon(size) {
  var S = 4;
  var W = size * S, H = size * S;
  var px = new Uint8Array(W * H * 4);

  var top = [27, 42, 74], bot = [14, 22, 42];
  for (var y = 0; y < H; y++) {
    var t = y / (H - 1);
    var r = Math.round(top[0] + (bot[0] - top[0]) * t);
    var g = Math.round(top[1] + (bot[1] - top[1]) * t);
    var b = Math.round(top[2] + (bot[2] - top[2]) * t);
    for (var x = 0; x < W; x++) setPx(px, W, H, x, y, r, g, b, 255);
  }

  var sc = function (v) { return (v / 100) * W; };

  fillRoundedRect(px, W, H, sc(27), sc(27), sc(73), sc(73), sc(13), [255, 255, 255, 255]);
  strokeLine(px, W, H, sc(41), sc(52), sc(49), sc(60), sc(4.5), [22, 163, 74, 255]);
  strokeLine(px, W, H, sc(49), sc(60), sc(63), sc(39), sc(4.5), [22, 163, 74, 255]);

  return downsample(px, W, H, size, size);
}

function main() {
  var outDir = path.join(__dirname, '..', 'icons');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
  var sizes = [32, 96, 180, 192, 512];
  sizes.forEach(function (size) {
    var rgba = drawIcon(size);
    var png = encodePNG(size, size, Buffer.from(rgba.buffer));
    var file = path.join(outDir, 'icon-' + size + '.png');
    fs.writeFileSync(file, png);
    console.log('wrote ' + file);
  });
}

main();

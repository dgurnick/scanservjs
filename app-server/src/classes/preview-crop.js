const run = require('util').promisify(require('child_process').execFile);

// Coordinates are fractions of the rotated image, including its white corners.
function validate(crop) {
  const { angle, left, top, width, height } = crop;
  if (![angle, left, top, width, height].every(Number.isFinite) ||
      Math.abs(angle) > 15 || left < 0 || top < 0 || width < 0.001 || height < 0.001 ||
      left + width > 1.000001 || top + height > 1.000001) {
    throw Error('Invalid straightened crop');
  }
}

function rotation(angle) {
  return ['-background', 'white', '-rotate', String(angle), '+repage'];
}

async function apply(input, output, crop) {
  validate(crop);
  const pixels = (axis, ratio) => '%[fx:round(' + axis + '*' + ratio.toFixed(8) + ')]';
  const geometry = pixels('w', crop.width) + 'x' + pixels('h', crop.height) +
    '+' + pixels('w', crop.left) + '+' + pixels('h', crop.top);
  await run('magick', [input, ...rotation(crop.angle), '-crop', geometry, '+repage', output]);
}

// Look for long paper edges in a reduced grayscale image. With a white lid
// and no distinct edge, use the ink bounds plus a wider safety margin.
const W = 400;
const H = 550;
function receiptBounds(gray) {
  const columns = new Uint16Array(W);
  const rows = new Uint16Array(H);
  const vertical = new Uint16Array(W);
  const horizontal = new Uint16Array(H);
  for (let y = 4; y < H - 4; y++) {
    for (let x = 4; x < W - 4; x++) {
      const i = y * W + x;
      if (gray[i] < 155) {
        columns[x]++;
        rows[y]++;
      }
      if (Math.abs(gray[i - 2] - gray[i + 2]) > 18) vertical[x]++;
      if (Math.abs(gray[i - 2 * W] - gray[i + 2 * W]) > 18) horizontal[y]++;
    }
  }
  function extent(ink, edges, threshold) {
    const n = ink.length;
    const points = [];
    for (let i = 0; i < n; i++) {
      if (edges[i] >= threshold || ink[i] >= 4) points.push(i);
    }
    if (points.length < 10) return null;
    const start = points[0];
    const end = points[points.length - 1];
    if (end - start < n * 0.08) return null;
    const pad = i => edges[i] >= threshold ? 5 : 16;
    return [Math.max(0, start - pad(start)) / n, Math.min(n, end + pad(end) + 1) / n];
  }
  const x = extent(columns, vertical, 42);
  const y = extent(rows, horizontal, 25);
  if (!x || !y || (x[1] - x[0] > 0.94 && y[1] - y[0] > 0.94)) return null;
  return { left: x[0], top: y[0], width: x[1] - x[0], height: y[1] - y[0] };
}

async function preview(input) {
  const measured = await run('magick', [input, '-background', 'white', '-deskew', '40%',
    '-format', '%[deskew:angle]', 'info:']);
  const angle = Number(measured.stdout);
  if (!Number.isFinite(angle) || Math.abs(angle) > 15) throw Error('Invalid preview angle');
  const args = [input, ...rotation(angle)];
  const options = { encoding: 'buffer', maxBuffer: 16 * 1024 * 1024 };
  const jpg = await run('magick', [...args, '-quality', '85', 'jpg:-'], options);
  const gray = await run('magick', [...args, '-resize', W + 'x' + H + '!', '-depth', '8', 'gray:-'], options);
  return { angle, bounds: receiptBounds(gray.stdout), content: jpg.stdout.toString('base64') };
}

module.exports = { apply, preview, validate };

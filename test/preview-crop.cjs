// Run in the disposable scanner image, with the working directory set to /usr/lib/scanservjs.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const app = require('./server/application');
const api = require('./server/api');
const crop = require('./server/classes/preview-crop');
const config = app.config();
const temp = require('fs').mkdtempSync('/tmp/preview-crop-');
for (const key of ['previewDirectory', 'tempDirectory', 'outputDirectory']) {
  config[key] = temp + '/' + key;
  require('fs').mkdirSync(config[key]);
}
const magick = (...args) => execFileSync('magick', args).toString();
const preview = config.previewDirectory + '/preview.tif';
const scan = config.tempDirectory + '/sample.tif';
const pipeline = 'PNG';
app.context = async () => ({
  getDevice: () => ({ id: 'test', features: { '--resolution': { default: 300 } },
    settings: { filters: { default: [], options: [] }, batchMode: { options: ['manual'] },
      pipeline: { options: [pipeline] } } })
});

(async () => {
  const box = { angle: 0, left: 0, top: 0, width: 1, height: 1 };
  for (const bad of [{ angle: '4' }, { left: -1 }, { width: 0 }, { top: 0.4 }, { height: NaN }]) {
    assert.throws(() => crop.validate({ ...box, ...bad }));
  }
  magick('-size', '800x1100', 'xc:white', preview);
  assert.equal((await api.readPreview([], true)).bounds, null);
  for (const tilt of [-4, 3]) {
    magick('-size', '1600x2200', 'xc:white', '-fill', '#eee', '-stroke', '#777',
      '-strokewidth', '4', '-draw', 'rectangle 480,400 1120,1800', '-fill', 'black',
      '-stroke', 'none', '-font', 'AvantGarde-Book', '-pointsize', '52',
      '-annotate', '+540+560', 'RECEIPT 12345\nBread       2.45\nCoffee      3.99\nTOTAL       6.44',
      '-background', 'white', '-rotate', String(tilt), '+repage', scan);
    magick(scan, '-resize', '50%', preview);
    const { angle, bounds } = await api.readPreview([], true);
    console.log({ tilt, angle, bounds });
    assert(Math.abs(tilt + angle) < 0.5);
    assert(bounds && bounds.width < 0.55 && bounds.height < 0.77);
    const result = await api.scan({ batch: 'manual', index: -1, params: {}, pipeline,
      previewCrop: { angle, ...bounds } });
    const [w, h] = magick(result.file.fullname, '-format', '%w %h', 'info:').split(' ').map(Number);
    console.log({ w, h });
    assert(w >= 640 && h >= 1400 && w < 850 && h < 1700);
    const residual = magick(result.file.fullname, '-deskew', '40%', '-format', '%[deskew:angle]', 'info:');
    assert(Math.abs(Number(residual)) < 0.5);
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

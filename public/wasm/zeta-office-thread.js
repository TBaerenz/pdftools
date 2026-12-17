/**
 * ZetaJS / LibreOffice-WASM Office-Thread-Skript (läuft im Web Worker).
 * Führt die lokale UNO-Konvertierung (Word/ODT/Excel/ODS -> PDF) im Browser durch.
 */
import { ZetaHelperThread } from './zetaHelper.js';

const zHT = new ZetaHelperThread();
const css = zHT.css;
const bean_overwrite = new css.beans.PropertyValue({ Name: 'Overwrite', Value: true });
const bean_hidden = new css.beans.PropertyValue({ Name: 'Hidden', Value: true });

zHT.thrPort.onmessage = (e) => {
  const { cmd, inputPath, outputPath, isSpreadsheet } = e.data || {};
  if (cmd !== 'convert') return;

  try {
    const xModel = zHT.desktop.loadComponentFromURL(
      'file://' + inputPath,
      '_blank',
      0,
      [bean_hidden]
    );
    const filterName = isSpreadsheet ? 'calc_pdf_Export' : 'writer_pdf_Export';
    const bean_filter = new css.beans.PropertyValue({
      Name: 'FilterName',
      Value: filterName,
    });
    xModel.storeToURL('file://' + outputPath, [bean_overwrite, bean_filter]);
    xModel.close(true);
    zHT.thrPort.postMessage({ ok: true, outputPath });
  } catch (err) {
    zHT.thrPort.postMessage({
      ok: false,
      error: err?.message || 'LibreOffice UNO PDF-Export fehlgeschlagen.',
    });
  }
};

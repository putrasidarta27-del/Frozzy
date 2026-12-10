import JsBarcode from 'jsbarcode';

export function buatBarcodeCode128Unik() {
  const waktu = Date.now().toString(36).toUpperCase();
  const acak = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `FZ-${waktu}-${acak}`.slice(0, 20);
}

export function encodeCode128(value) {
  const text = String(value ?? '').trim();
  if (!text) return null;
  const Encoder = JsBarcode.getModule('CODE128');
  if (!Encoder) return null;
  try {
    const encoder = new Encoder(text, {});
    if (!encoder.valid()) return null;
    const encoded = encoder.encode();
    return encoded?.data || null;
  } catch {
    return null;
  }
}

export function buatSvgBarcode(value, height = 80, moduleWidth = 2) {
  const binary = encodeCode128(value);
  if (!binary) return null;

  const rects = [];
  let runStart = 0;
  for (let i = 0; i < binary.length; i += 1) {
    if (binary[i] === '1') {
      if (i === 0 || binary[i - 1] === '0') runStart = i;
      if (i === binary.length - 1 || binary[i + 1] === '0') {
        rects.push(
          `<rect x="${runStart * moduleWidth}" y="0" width="${(i - runStart + 1) * moduleWidth}" height="${height}"/>`
        );
      }
    }
  }
  return {
    width: binary.length * moduleWidth,
    rects,
  };
}

import JSZip from 'jszip';

/** Tabla de Excel con filtros: desde la fila de encabezados hasta `lastRow` (por defecto, la última). */
export interface Table {
  header: number;
  style: string;
  lastRow?: number;
}

/** Hoja de Excel: filas de texto o números. */
export interface Sheet {
  name: string;
  rows: (string | number | null)[][];
  /** Filas en negrita (índice desde 0). */
  bold?: number[];
  /** Fila de título (más grande, en negrita). */
  title?: number;
  /** Fila de totales (negrita, con línea arriba). */
  total?: number;
  widths?: number[];
  /** Tabla de Excel (con filtros y filas alternadas) desde la fila de encabezados hasta la última. */
  table?: Table;
  /** Varias tablas en la misma hoja (por ejemplo una por técnico, una debajo de la otra). */
  tables?: Table[];
  /** Filas de franja (negrita azul sobre fondo claro), como el subtítulo de cada tabla. */
  bands?: number[];
  /** Inmovilizar hasta esta fila (los encabezados quedan visibles al bajar). */
  freeze?: number;
  /** Color de la pestaña (RRGGBB). */
  tabColor?: string;
  /** Columna de días sin reportar (índice desde 0): verde < 7, amarillo 7–29, rojo ≥ 30. */
  daysCol?: number;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const col = (i: number) => {
  let s = '';
  for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
  return s;
};

/** Nombre de hoja válido para Excel: máximo 31 caracteres, sin []:*?/\ y sin repetir. */
function sheetNames(names: string[]): string[] {
  const used = new Set<string>();
  return names.map((n) => {
    const base = (n.replace(/[[\]:*?/\\]/g, ' ').trim() || 'Hoja').slice(0, 31);
    let name = base;
    for (let k = 2; used.has(name.toLowerCase()); k++) name = `${base.slice(0, 28)} ${k}`;
    used.add(name.toLowerCase());
    return name;
  });
}

const STYLES =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<fonts count="4"><font><sz val="11"/><name val="Aptos Narrow"/><family val="2"/></font><font><b/><sz val="11"/><name val="Aptos Narrow"/><family val="2"/></font><font><b/><sz val="14"/><color rgb="FF1F3864"/><name val="Aptos Narrow"/><family val="2"/></font><font><b/><sz val="11"/><color rgb="FF1F3864"/><name val="Aptos Narrow"/><family val="2"/></font></fonts>' +
  '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDDEBF7"/><bgColor indexed="64"/></patternFill></fill></fills>' +
  '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top style="medium"><color rgb="FF4472C4"/></top><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/></cellXfs>' +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
  // Formato condicional de DIAS: rojo, amarillo y verde de Excel.
  '<dxfs count="3"><dxf><font><color rgb="FF9C0006"/></font><fill><patternFill><bgColor rgb="FFFFC7CE"/></patternFill></fill></dxf><dxf><font><color rgb="FF9C5700"/></font><fill><patternFill><bgColor rgb="FFFFEB9C"/></patternFill></fill></dxf><dxf><font><color rgb="FF006100"/></font><fill><patternFill><bgColor rgb="FFC6EFCE"/></patternFill></fill></dxf></dxfs>' +
  '<tableStyles count="0" defaultTableStyle="TableStyleMedium2" defaultPivotStyle="PivotStyleMedium9"/></styleSheet>';

/** Arma un .xlsx de verdad (se abre en Excel sin avisos), con una hoja por elemento. */
export async function buildXlsx(sheets: Sheet[]): Promise<Blob> {
  const z = new JSZip();
  const names = sheetNames(sheets.map((s) => s.name));
  let tables = 0;
  /** Tablas de cada hoja con su número global (solo las que tienen al menos una fila de datos). */
  const tableOf = sheets.map((s) =>
    (s.tables ?? (s.table ? [s.table] : []))
      .map((t) => ({ ...t, last: t.lastRow ?? s.rows.length - 1 }))
      .filter((t) => t.last > t.header)
      .map((t) => ({ ...t, n: ++tables })),
  );
  z.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets
      .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
      .join('')}${Array.from({ length: tables }, (_, i) => `<Override PartName="/xl/tables/table${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml"/>`).join('')}</Types>`,
  );
  z.file(
    '_rels/.rels',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
  );
  z.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names
      .map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join('')}</sheets></workbook>`,
  );
  z.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets
      .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
      .join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
  );
  z.file('xl/styles.xml', STYLES);

  sheets.forEach((s, i) => {
    const bold = new Set(s.bold ?? []);
    const width = Math.max(1, ...s.rows.map((r) => r.length));
    const tl = tableOf[i];
    // Encabezados de cada tabla: únicos y sin vacíos (Excel lo exige).
    const headsOf = tl.map((t) => {
      const hr = (s.rows[t.header] = [...s.rows[t.header]]);
      const seen = new Set<string>();
      const heads: string[] = [];
      for (let k = 0; k < Math.max(1, hr.length); k++) {
        let h = String(hr[k] ?? '').trim() || `Columna${k + 1}`;
        for (let n = 2; seen.has(h.toLowerCase()); n++) h = `${String(hr[k] ?? '').trim() || 'Columna'}${n}`;
        seen.add(h.toLowerCase());
        hr[k] = h;
        heads.push(h);
      }
      return heads;
    });
    const bands = new Set(s.bands ?? []);
    const styleOf = (ri: number) => (ri === s.title ? 2 : ri === s.total || bands.has(ri) ? 3 : bold.has(ri) ? 1 : 0);
    const cols = s.widths?.length ? `<cols>${s.widths.map((w, k) => `<col min="${k + 1}" max="${k + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : '';
    const pane = s.freeze ? `<pane ySplit="${s.freeze}" topLeftCell="A${s.freeze + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${s.freeze + 1}" sqref="A${s.freeze + 1}"/>` : '';
    const rows = s.rows
      .map((r, ri) => {
        const st = styleOf(ri);
        const sa = st ? ` s="${st}"` : '';
        // Título y totales: el estilo llega hasta la última columna.
        const cells = Array.from({ length: st >= 2 ? width : r.length }, (_, ci) => {
          const v = r[ci];
          const ref = `${col(ci)}${ri + 1}`;
          if (v === null || v === undefined || v === '') return st >= 2 ? `<c r="${ref}"${sa}/>` : '';
          return typeof v === 'number' ? `<c r="${ref}"${sa}><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"${sa}><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
        }).join('');
        return `<row r="${ri + 1}">${cells}</row>`;
      })
      .join('');
    let cf = '';
    if (s.daysCol !== undefined && tl.length) {
      const c = col(s.daysCol);
      const rng = tl.map((t) => `${c}${t.header + 2}:${c}${t.last + 1}`).join(' ');
      const top = `${c}${tl[0].header + 2}`;
      // Reglas relativas a la primera celda del rango: valen para cada tabla.
      cf =
        `<conditionalFormatting sqref="${rng}"><cfRule type="expression" dxfId="0" priority="1"><formula>AND(ISNUMBER(${top}),${top}&gt;=30)</formula></cfRule>` +
        `<cfRule type="expression" dxfId="1" priority="2"><formula>AND(ISNUMBER(${top}),${top}&gt;=7)</formula></cfRule>` +
        `<cfRule type="expression" dxfId="2" priority="3"><formula>ISNUMBER(${top})</formula></cfRule></conditionalFormatting>`;
    }
    const sheetPr = `<sheetPr>${s.tabColor ? `<tabColor rgb="FF${s.tabColor}"/>` : ''}<pageSetUpPr fitToPage="1"/></sheetPr>`;
    z.file(
      `xl/worksheets/sheet${i + 1}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${sheetPr}<sheetViews><sheetView workbookViewId="0"${i === 0 ? ' tabSelected="1"' : ''}>${pane}</sheetView></sheetViews>${cols}<sheetData>${rows}</sheetData>${cf}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>${
        tl.length ? `<tableParts count="${tl.length}">${tl.map((_, k) => `<tablePart r:id="rId${k + 1}"/>`).join('')}</tableParts>` : ''
      }</worksheet>`,
    );
    tl.forEach((t, k) => {
      const heads = headsOf[k];
      const ref = `A${t.header + 1}:${col(heads.length - 1)}${t.last + 1}`;
      z.file(
        `xl/tables/table${t.n}.xml`,
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><table xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" id="${t.n}" name="Tabla${t.n}" displayName="Tabla${t.n}" ref="${ref}" totalsRowShown="0"><autoFilter ref="${ref}"/><tableColumns count="${heads.length}">${heads
          .map((h, j) => `<tableColumn id="${j + 1}" name="${esc(h)}"/>`)
          .join('')}</tableColumns><tableStyleInfo name="${t.style}" showFirstColumn="0" showLastColumn="0" showRowStripes="1" showColumnStripes="0"/></table>`,
      );
    });
    if (tl.length)
      z.file(
        `xl/worksheets/_rels/sheet${i + 1}.xml.rels`,
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${tl
          .map((t, k) => `<Relationship Id="rId${k + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/table" Target="../tables/table${t.n}.xml"/>`)
          .join('')}</Relationships>`,
      );
  });
  return z.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', compression: 'DEFLATE' });
}

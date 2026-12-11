/** A file that can't be imported, with the line (1-based) that is wrong and why. */
export class ImportFileError extends Error {
  constructor(
    readonly line: number,
    readonly reason: string,
    options?: ErrorOptions,
  ) {
    super(`Line ${line}: ${reason}`, options);
  }
}

/** A CSV record and the line of the file it starts on (1-based), for error messages. */
export type CsvRecord = { line: number; fields: string[] };

/**
 * Splits CSV text into records (RFC 4180: fields in double quotes may hold commas, line breaks
 * and doubled quotes). Blank lines are dropped. A small parser instead of a dependency: the
 * Splitwise export is the only CSV the server reads.
 */
export const parseCsv = (text: string): CsvRecord[] => {
  const records: CsvRecord[] = [];
  let fields: string[] = [];
  let field = '';
  let quoted = false;
  let line = 1;
  let recordLine = 1;

  const endRecord = () => {
    fields.push(field);
    if (1 < fields.length || '' !== fields[0]) {
      records.push({ line: recordLine, fields });
    }
    fields = [];
    field = '';
  };

  // A byte order mark is not part of the first header.
  const source = text.startsWith('\uFEFF') ? text.slice(1) : text;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if ('"' === char && '"' === source[index + 1]) {
        field += '"';
        index += 1;
      } else if ('"' === char) {
        quoted = false;
      } else {
        field += char;
        line += '\n' === char ? 1 : 0;
      }
    } else if ('"' === char) {
      quoted = true;
    } else if (',' === char) {
      fields.push(field);
      field = '';
    } else if ('\n' === char) {
      endRecord();
      line += 1;
      recordLine = line;
    } else if ('\r' !== char) {
      field += char;
    }
  }

  if (quoted) {
    throw new ImportFileError(
      recordLine,
      'a quoted field is never closed. Check the file is whole.',
    );
  }
  endRecord();
  return records;
};

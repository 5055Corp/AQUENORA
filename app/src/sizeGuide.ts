// A store's size guide: a small table shown next to Size on product pages.
export interface SizeGuide {
  unit: 'cm' | 'in';
  columns: string[];
  rows: string[][];
  note: string;
}

export const SIZE_TEMPLATES: Record<string, SizeGuide> = {
  "Women's clothing": {
    unit: 'cm', columns: ['Size', 'UK', 'Bust', 'Waist', 'Hips'],
    rows: [['XS', '6', '80', '62', '88'], ['S', '8', '84', '66', '92'], ['M', '10-12', '90', '72', '98'], ['L', '14', '96', '78', '104'], ['XL', '16', '102', '84', '110'], ['2XL', '18', '108', '90', '116']],
    note: 'Measure around the fullest part of your bust and hips, and your natural waist.',
  },
  "Men's clothing": {
    unit: 'cm', columns: ['Size', 'Chest', 'Waist', 'Neck'],
    rows: [['S', '92', '78', '37'], ['M', '98', '84', '39'], ['L', '104', '90', '41'], ['XL', '110', '96', '43'], ['2XL', '116', '102', '45']],
    note: 'Measure around your chest under the arms, and your waist where you wear your trousers.',
  },
  Shoes: {
    unit: 'cm', columns: ['EU', 'UK', 'US women', 'US men', 'Foot length'],
    rows: [['37', '4', '6.5', '5', '23.5'], ['38', '5', '7.5', '6', '24'], ['39', '6', '8.5', '7', '25'], ['40', '6.5', '9', '7.5', '25.5'], ['41', '7', '9.5', '8', '26'], ['42', '8', '10.5', '9', '27'], ['43', '9', '11.5', '10', '27.5'], ['44', '10', '12.5', '11', '28.5']],
    note: 'Stand on paper, mark your heel and longest toe, and measure the line.',
  },
  Kids: {
    unit: 'cm', columns: ['Age', 'Height', 'Chest', 'Waist'],
    rows: [['2-3', '92-98', '53', '51'], ['4-5', '104-110', '56', '53'], ['6-7', '116-122', '60', '55'], ['8-9', '128-134', '64', '58'], ['10-11', '140-146', '70', '61'], ['12-13', '152-158', '76', '64']],
    note: '',
  },
};

/** Does this option look like a size (Size, Length, Shoe size…)? */
export const isSizeOption = (name: string) => /size|length|fit|waist/i.test(name);

export function normalizeSizeGuide(raw: unknown): SizeGuide | null {
  const r = raw as Partial<SizeGuide> | null;
  if (!r || !Array.isArray(r.columns) || !Array.isArray(r.rows) || r.columns.length < 2) return null;
  const n = r.columns.length;
  return {
    unit: r.unit === 'in' ? 'in' : 'cm',
    columns: r.columns.map(c => String(c ?? '').slice(0, 24)),
    rows: r.rows.filter(Array.isArray).map(row => Array.from({ length: n }, (_, i) => String(row[i] ?? '').slice(0, 24))),
    note: typeof r.note === 'string' ? r.note.slice(0, 300) : '',
  };
}

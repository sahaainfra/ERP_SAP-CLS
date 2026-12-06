export const SOR_COLUMNS = [
  { key: 'bookCode', label: 'Book code', type: 'text', required: true, maxLength: 20 },
  { key: 'itemCode', label: 'Item code', type: 'text', required: true, maxLength: 30 },
  { key: 'parentCode', label: 'Parent item code', type: 'text', maxLength: 30 },
  { key: 'description', label: 'Description', type: 'text', required: true, maxLength: 2000 },
  { key: 'uom', label: 'Unit', type: 'text', maxLength: 10 },
  { key: 'rate', label: 'Rate', type: 'text', maxLength: 20, help: 'Empty for a heading' },
];

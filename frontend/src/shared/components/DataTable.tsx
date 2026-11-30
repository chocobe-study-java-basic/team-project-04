import { flexRender, type Table } from '@tanstack/react-table';

export default function DataTable<T>({ table, label, emptyMessage }: {
  table: Table<T>;
  label: string;
  emptyMessage: string;
}) {
  'use no memo';

  const rows = table.getRowModel().rows;

  return (
    <div className="min-w-0 rounded-2xl border border-slate-200 bg-white">
      <div className="overflow-x-auto rounded-2xl focus-visible:outline-2 focus-visible:outline-indigo-600"
        role="region" aria-label={label} tabIndex={0}>
        <table className="w-full text-left text-sm">
          <caption className="sr-only">{label}</caption>
          <thead className="bg-slate-50 text-slate-700">
            {table.getHeaderGroups().map(group => (
              <tr key={group.id} className="border-b border-slate-200">
                {group.headers.map(header => (
                  <th key={header.id} colSpan={header.colSpan}
                    scope={header.colSpan > 1 ? 'colgroup' : 'col'}
                    className="px-4 py-3 font-semibold whitespace-nowrap">
                    {!header.isPlaceholder && flexRender(header.column.columnDef.header, header.getContext())}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-slate-200 text-slate-700">
            {rows.length === 0 ? (
              <tr><td colSpan={table.getVisibleLeafColumns().length} className="px-4 py-6 text-center text-slate-600">
                {emptyMessage}
              </td></tr>
            ) : rows.map(row => (
              <tr key={row.id} className="hover:bg-slate-50">
                {row.getVisibleCells().map(cell => (
                  <td key={cell.id} className="px-4 py-3 align-middle">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

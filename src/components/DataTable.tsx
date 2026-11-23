export type TableData = {
  caption: string;
  columns: string[];
  rows: (string | number)[][];
};

const fmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

/** Collapsible table with the numbers behind a chart: the accessible alternative to the marks. */
export function DataTable({ table }: { table: TableData }) {
  return (
    <details className="data-table">
      <summary>Tabela · {table.caption}</summary>
      <div className="table-wrap">
        <table>
          <caption>{table.caption}</caption>
          <thead>
            <tr>
              {table.columns.map((column) => (
                <th key={column} scope="col">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, index) => (
              <tr key={index}>
                {row.map((cell, cellIndex) =>
                  cellIndex === 0 ? (
                    <th key={cellIndex} scope="row">
                      {cell}
                    </th>
                  ) : (
                    <td key={cellIndex}>{typeof cell === 'number' ? fmt.format(cell) : cell}</td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

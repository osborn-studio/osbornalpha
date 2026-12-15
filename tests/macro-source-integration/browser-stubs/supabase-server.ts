// The evidence fixtures exercise the authorized detail page. Keep viewerLevel
// and seriesAllowed real, with no cookies, database, or Next server in the bundle.
export function getServerSupabase() {
  const id = 'fixture-viewer';
  return {
    auth: { getUser: async () => ({ data: { user: { id } } }) },
    from(table: string) {
      if (table !== 'profiles') throw new Error('Unexpected fixture table');
      return {
        select(column: string) {
          if (column !== 'role') throw new Error('Unexpected fixture column');
          return {
            eq(key: string, value: string) {
              if (key !== 'id' || value !== id) throw new Error('Unexpected fixture viewer');
              return { maybeSingle: async () => ({ data: { role: 'admin' } }) };
            },
          };
        },
      };
    },
  };
}

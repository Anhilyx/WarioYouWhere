export function catalogController(service, repository, table) {
  const publicRow = row => {
    if (!row) return row;
    if (table === 'buildings') { const { geometry, ...building } = row; return building; }
    if (table === 'points_of_interest') { const { entrance_id, ...point } = row; return point; }
    return row;
  };
  return {
    list: async (req, res) => res.json((await repository.list(table)).map(publicRow)),
    create: async (req, res) => res.status(201).json(publicRow(await service.mutate(table, 'create', null, req.body))),
    update: async (req, res) => res.json(publicRow(await service.mutate(table, 'update', req.params.id, req.body))),
    delete: async (req, res) => { await service.mutate(table, 'delete', req.params.id); res.status(204).end(); },
  };
}

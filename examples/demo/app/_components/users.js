export const loadUser = (id) => fetch(`/api/users/${id}`);
export const updateUser = (id) =>
  fetch(`/api/users/${id}`, { method: 'PATCH' });

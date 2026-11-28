export const session = {
  token: () => sessionStorage.getItem('token'),
  role: () => sessionStorage.getItem('role') ?? '',
  save(token: string, role: string) {
    sessionStorage.setItem('token', token);
    sessionStorage.setItem('role', role);
  },
  clear: () => sessionStorage.clear(),
};

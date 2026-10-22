// Права сотрудника приходят с сервера (/api/auth/me); здесь — только чтобы спрятать лишние кнопки.
// Настоящая проверка всегда на сервере.
export const can = (user, perm) => !perm || Boolean(user?.can?.includes(perm));

export function validatePassword(password) {
  if (
    typeof password !== 'string' ||
    password.length < 8 ||
    password.length > 128 ||
    !/[a-z]/.test(password) ||
    !/[A-Z]/.test(password) ||
    !/[0-9]/.test(password) ||
    !/[^A-Za-z0-9]/.test(password)
  ) {
    throw Object.assign(
      new Error(
        '新密码需为 8 至 128 位，且包含大写字母、小写字母、数字和特殊字符',
      ),
      { status: 400 },
    );
  }
}

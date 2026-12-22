export const AVATAR_COLORS = ['coral', 'lime', 'lilac', 'sky', 'rose', 'mint', 'amber', 'sand'];

export const RESERVED_USERNAMES = new Set([
  'admin',
  'sulco',
  'api',
  'login',
  'entrar',
  'criar-conta',
  'u',
  'me',
  'dados',
  'suporte',
  'root',
]);

// Senhas triviais bloqueadas no cadastro (comparação em caixa baixa).
export const WEAK_PASSWORDS = new Set([
  'sulco1234',
  'password',
  'password1',
  'password12',
  'password123',
  'password1234',
  '1234567890',
  '123456789',
  '12345678',
  'qwerty123',
  'qwerty1234',
  'qwertyuiop',
  'senha123',
  'senha1234',
  'senha12345',
  'secreta123',
  'admin1234',
  'admin12345',
  'letmein123',
  'iloveyou1',
  'abcd123456',
  'trocar123',
  'sulco12345',
  'sulco123456',
]);

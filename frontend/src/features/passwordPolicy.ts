const minimumNewPasswordLength = 15;
export const maximumPasswordLength = 128;
export const newPasswordHint = `Use de ${minimumNewPasswordLength} a ${maximumPasswordLength} caracteres.`;

export function hasNewPasswordLength(password: string) {
  const count = [...password].length;
  return count >= minimumNewPasswordLength && count <= maximumPasswordLength;
}

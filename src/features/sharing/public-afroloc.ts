/** Accept an address code only. The AFROLOC catalogue decides whether its page is public. */
export function publicAfrolocUrl(raw: string) {
  const code = raw.trim().toUpperCase();
  if (code.length > 160 || !/^[A-Z]{2}(?:-[A-Z0-9]+){2,}$/.test(code)) return null;
  return `https://afroloc.ao/a/${code}`;
}

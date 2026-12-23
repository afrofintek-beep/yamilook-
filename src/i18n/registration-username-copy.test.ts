import { appLanguages } from './afroloc-languages';
import { registrationUsernameCopy } from './registration-username-copy';

describe('registration username copy', () => {
  it('includes the no-@ guidance and separate example for each active language', () => {
    expect(appLanguages).toHaveLength(10);
    const labels = appLanguages.map(({ code }) => {
      const copy = registrationUsernameCopy(code);
      expect(copy.hint).toContain('@');
      expect(copy.example).toContain('ana_manuel');
      expect(copy.available).not.toBe(copy.unknown);
      return copy.label;
    });
    expect(new Set(labels).size).toBe(10);
  });
});

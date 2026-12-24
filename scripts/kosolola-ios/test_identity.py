import unittest
from identity import PILOT, PROD, verify


class Distribution(unittest.TestCase):
    def test_isolation(self):
        for pilot in (False, True):
            expected, other = (PILOT, PROD) if pilot else (PROD, PILOT)
            meta = dict(CFBundleIdentifier=expected[0], CFBundleDisplayName=expected[1])
            cfg = dict(appId=expected[0], appName=expected[1])
            verify(meta, cfg, [expected[2]], pilot)
            for assets in ([], [other[2]], [expected[2], other[2]]):
                with self.assertRaises(ValueError):
                    verify(meta, cfg, assets, pilot)
            with self.assertRaises(ValueError):
                verify(dict(meta, CFBundleIdentifier=other[0]), cfg, [expected[2]], pilot)
            with self.assertRaises(ValueError):
                verify(meta, dict(cfg, appId=other[0]), [expected[2]], pilot)


if __name__ == '__main__':
    unittest.main()
